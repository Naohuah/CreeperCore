import { api } from "../lib/bridge";
import { readCachedBootstrap, writeCachedBootstrap } from "../lib/bootCache";
import { errorMessage } from "../lib/format";
import { applyTheme, hydrateDiskWallpaper } from "../lib/theme";
import type { BootstrapData } from "../lib/types";
import { connectEvents } from "./events";
import type { BootSlice, SliceCreator } from "./types";

let refreshSeq = 0;
const cachedBoot = readCachedBootstrap();

export const createBootSlice: SliceCreator<BootSlice> = (set, get) => ({
  boot: cachedBoot,
  loading: cachedBoot === null,
  refreshing: false,
  bootError: null,

  initialize: async () => {
    // Hydrate disk-backed wallpaper in parallel so localStorage stays lean.
    void hydrateDiskWallpaper(get().theme, (background) => {
      const next = { ...get().theme, background };
      applyTheme(next);
      set({ theme: next });
    });
    try {
      await connectEvents(() => get(), set);
    } catch (error) {
      console.error("event bridge failed", error);
    }
    await get().refresh();
  },

  refresh: async (quiet = false) => {
    const seq = ++refreshSeq;
    if (quiet) {
      set({ refreshing: true });
    } else {
      set({ loading: get().boot === null, bootError: null });
    }
    try {
      const boot = await api.bootstrap();
      if (seq !== refreshSeq) return;
      const previous = get().game;
      let game = previous;
      const runningSessions =
        boot.runningSessions ?? (boot.gameStatus ? [boot.gameStatus] : []);
      const primarySession =
        runningSessions.find((session) => session.pid === previous.pid) ??
        runningSessions[0] ??
        boot.gameStatus;
      if (primarySession) {
        game = {
          ...previous,
          running: true,
          ready: primarySession.ready ?? previous.ready,
          launching: false,
          cancellingLaunch: false,
          stopping: false,
          pid: primarySession.pid,
          versionId: primarySession.versionId,
          startedAt: primarySession.startedAt,
          logPath: primarySession.logPath,
          sessions: runningSessions,
          logs:
            previous.logs.length > 0 && previous.pid === primarySession.pid
              ? previous.logs
              : boot.logs.map((line) => ({
                  line,
                  stream: "stdout",
                  timestamp: new Date().toISOString(),
                })),
        };
      } else if (!previous.launching) {
        game = {
          ...previous,
          running: false,
          ready: false,
          launching: false,
          cancellingLaunch: false,
          stopping: false,
          pid: null,
          sessions: [],
          launchStage: null,
          launchStageLabel: null,
          launchStageDetail: null,
          versionId: previous.result ? previous.versionId : null,
          startedAt: null,
          logPath: previous.result ? previous.logPath : null,
          logs: previous.result ? previous.logs : [],
        };
      }
      let install = get().install;
      if (boot.activeInstall && !install?.running) {
        install = {
          taskId: boot.activeInstall.taskId,
          versionId: boot.config.selectedVersion ?? "",
          loader: "unknown",
          progress: null,
          running: true,
          error: null,
        };
      } else if (!boot.activeInstall && install?.running) {
        install = { ...install, running: false };
      }
      writeCachedBootstrap(boot);
      set({
        boot,
        bootError: null,
        loading: false,
        refreshing: false,
        game,
        install,
      });
    } catch (error) {
      if (seq !== refreshSeq) return;
      set({
        loading: false,
        refreshing: false,
        bootError: get().boot ? null : errorMessage(error),
      });
      if (quiet || get().boot) {
        get().toast("error", "刷新失败", errorMessage(error));
      }
    }
  },

  applyConfig: (config) => {
    const boot = get().boot;
    if (!boot) return;
    const next: BootstrapData = { ...boot, config };
    writeCachedBootstrap(next);
    set({ boot: next });
  },

  selectVersion: async (versionId) => {
    try {
      await api.selectVersion(versionId);
      await get().refresh(true);
      get().toast("success", "已切换实例", versionId);
    } catch (error) {
      get().toast("error", "切换实例失败", errorMessage(error));
    }
  },
});
