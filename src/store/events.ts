import { listenEvent } from "../lib/bridge";
import type {
  CrashReport,
  GameLaunchStagePayload,
  GameLogPayload,
  GameStartPayload,
  InstallProgress,
  InstallStartPayload,
} from "../lib/types";
import type { AppStore } from "./types";

type StoreSetter = (
  partial: Partial<AppStore> | ((state: AppStore) => Partial<AppStore>),
) => void;

let eventsConnected: Promise<void> | null = null;

export async function connectEvents(
  get: () => AppStore,
  set: StoreSetter,
): Promise<void> {
  if (eventsConnected) return eventsConnected;
  eventsConnected = (async () => {
    await listenEvent<InstallStartPayload>("install-start", (payload) => {
      set({
        install: {
          taskId: payload.taskId,
          versionId: payload.versionId,
          loader: payload.loader,
          progress: null,
          running: true,
          error: null,
        },
      });
    });
    await listenEvent<InstallProgress>("install-progress", (payload) => {
      const state = get();
      set({
        install: {
          taskId: payload.taskId,
          versionId: state.install?.versionId ?? "",
          loader: state.install?.loader ?? "unknown",
          progress: payload,
          running: true,
          error: null,
        },
      });
    });
    await listenEvent<{ versionId?: string }>("install-finish", (payload) => {
      set((state) => ({
        install: state.install ? { ...state.install, running: false, error: null } : null,
      }));
      get().toast(
        "success",
        "安装完成",
        payload?.versionId ? `${payload.versionId} 已加入实例库` : "文件已就绪",
      );
      window.setTimeout(() => {
        void get().refresh(true);
      }, 600);
    });
    await listenEvent<string>("install-error", (message) => {
      set((state) => ({
        install: state.install ? { ...state.install, running: false, error: message } : null,
      }));
      if (!message.includes("已取消")) {
        get().toast("error", "任务中断", message);
      }
    });
    await listenEvent<GameLaunchStagePayload>("game-launch-stage", (payload) => {
      get().noteLaunchStage(payload);
    });
    await listenEvent<GameStartPayload & { warnings?: string[] }>("game-start", (payload) => {
      get().noteGameStarted(payload, payload.warnings ?? []);
    });
    await listenEvent<{ pid: number; versionId: string }>("game-ready", (payload) => {
      const state = get();
      set((current) => {
        const nextSessions = current.game.sessions.map((session) =>
          session.pid === payload.pid ? { ...session, ready: true } : session,
        );
        const isCurrent = current.game.pid === null || current.game.pid === payload.pid;
        return {
          game: {
            ...current.game,
            sessions: nextSessions,
            ...(isCurrent
              ? {
                  launching: false,
                  running: true,
                  ready: true,
                  launchStage: "window" as const,
                }
              : {}),
          },
        };
      });
      if (!state.game.overlayOpen) {
        state.toast("success", "游戏已打开", "窗口已经出现，可以开始游戏了");
      }
    });
    await listenEvent<GameLogPayload>("game-log", (payload) => {
      get().noteGameLog(payload);
    });
    let lastHandledExitPid: number | null = null;
    await listenEvent<{ pid: number; report: CrashReport }>("game-session-exit", (payload) => {
      lastHandledExitPid = payload.pid;
      get().noteGameExit(payload.report, payload.pid);
    });
    await listenEvent<CrashReport>("game-exit", (report) => {
      if (lastHandledExitPid !== null) {
        lastHandledExitPid = null;
        return;
      }
      get().noteGameExit(report);
    });
    await listenEvent<{ pid: number }>("game-stopping", (payload) => {
      set((state) =>
        state.game.pid === null || state.game.pid === payload.pid
          ? { game: { ...state.game, stopping: true } }
          : state,
      );
    });
  })();
  return eventsConnected;
}
