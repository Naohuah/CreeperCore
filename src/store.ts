import { create } from "zustand";

import { api, listenEvent } from "./lib/bridge";
import { readCachedBootstrap, writeCachedBootstrap } from "./lib/bootCache";
import { errorMessage } from "./lib/format";
import { recordLaunch, recordSession } from "./lib/history";
import {
  applyTheme,
  readTheme,
  saveTheme,
  type ThemePrefs,
} from "./lib/theme";
import type {
  AppConfig,
  BootstrapData,
  CrashReport,
  GameLaunchStagePayload,
  GameLogPayload,
  GameStartPayload,
  InstallProgress,
  InstallStartPayload,
  LaunchStageKey,
  ModInfo,
  PageId,
} from "./lib/types";

export type DownloadSection =
  | "game"
  | "mods"
  | "packs"
  | "resourcepack"
  | "shader"
  | "datapack";

export type SettingsSectionId =
  | "appearance"
  | "game"
  | "java"
  | "network"
  | "data"
  | "about";

export const PAGES: PageId[] = [
  "home",
  "instances",
  "downloads",
  "mods",
  "backups",
  "skin",
  "settings",
];

const LEGACY_ROUTES: Record<string, PageId> = {
  launch: "home",
  home: "home",
  versions: "instances",
  instances: "instances",
  downloads: "downloads",
  mods: "mods",
  backups: "backups",
  skin: "skin",
  settings: "settings",
  about: "settings",
};

export function pageFromHash(hash = window.location.hash): PageId {
  const raw = hash.replace(/^#\/?/, "").split("?")[0].trim();
  return LEGACY_ROUTES[raw] ?? "home";
}

export type ToastKind = "info" | "success" | "warning" | "error";

export interface ToastMessage {
  id: number;
  kind: ToastKind;
  title: string;
  detail?: string;
}

export interface ConfirmOptions {
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

interface ConfirmState extends ConfirmOptions {
  resolve: (value: boolean) => void;
}

export interface GameLogLine {
  line: string;
  stream: string;
  timestamp: string;
}

export interface InstallUiState {
  taskId: string | null;
  versionId: string;
  loader: string;
  progress: InstallProgress | null;
  running: boolean;
  error: string | null;
}

export interface ContentTask {
  title: string;
  detail: string;
}

export interface GameUiState {
  launching: boolean;
  cancellingLaunch: boolean;
  running: boolean;
  ready: boolean;
  stopping: boolean;
  pid: number | null;
  versionId: string | null;
  startedAt: string | null;
  logPath: string | null;
  launchStage: LaunchStageKey | null;
  launchStageLabel: string | null;
  launchStageDetail: string | null;
  logs: GameLogLine[];
  result: CrashReport | null;
  overlayOpen: boolean;
  collapsed: boolean;
  warnings: string[];
}

interface AppStore {
  route: PageId;
  downloadSection: DownloadSection;
  downloadQuery: string;
  settingsSection: SettingsSectionId;
  boot: BootstrapData | null;
  loading: boolean;
  refreshing: boolean;
  bootError: string | null;
  toasts: ToastMessage[];
  confirmDialog: ConfirmState | null;
  accountDialogOpen: boolean;
  paletteOpen: boolean;
  instanceDrawerId: string | null;
  diagnosticsOpen: boolean;
  theme: ThemePrefs;
  sidebarCollapsed: boolean;
  install: InstallUiState | null;
  contentTask: ContentTask | null;
  game: GameUiState;
  initialize: () => Promise<void>;
  refresh: (quiet?: boolean) => Promise<void>;
  navigate: (page: PageId) => void;
  setDownloadSection: (section: DownloadSection) => void;
  setDownloadQuery: (query: string) => void;
  openDownloads: (section: DownloadSection, query?: string) => void;
  setSettingsSection: (section: SettingsSectionId) => void;
  openSettings: (section?: SettingsSectionId) => void;
  toast: (kind: ToastKind, title: string, detail?: string) => void;
  dismissToast: (id: number) => void;
  askConfirm: (options: ConfirmOptions) => Promise<boolean>;
  finishConfirm: (value: boolean) => void;
  setAccountDialogOpen: (open: boolean) => void;
  setPaletteOpen: (open: boolean) => void;
  openInstanceDrawer: (versionId: string) => void;
  closeInstanceDrawer: () => void;
  setDiagnosticsOpen: (open: boolean) => void;
  setTheme: (patch: Partial<ThemePrefs>) => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  setContentTask: (task: ContentTask | null) => void;
  selectVersion: (versionId: string) => Promise<void>;
  startInstall: (
    versionId: string,
    loader: "vanilla" | "fabric" | "forge" | "neoforge",
  ) => Promise<void>;
  cancelInstall: () => Promise<void>;
  repair: (versionId?: string) => Promise<void>;
  launch: (versionId?: string, quickPlayWorld?: string) => Promise<void>;
  cancelLaunch: () => Promise<void>;
  stopGame: () => Promise<void>;
  syncGameStatus: () => Promise<void>;
  confirmStopGame: () => Promise<void>;
  restartGame: () => Promise<void>;
  showOverlay: () => void;
  hideOverlay: () => void;
  dismissGameResult: () => void;
  noteLaunchStage: (payload: GameLaunchStagePayload) => void;
  noteGameStarted: (payload: GameStartPayload, warnings?: string[]) => void;
  noteGameLog: (payload: GameLogPayload) => void;
  noteGameExit: (report: CrashReport) => void;
  applyConfig: (config: AppConfig) => void;
}

const emptyGame: GameUiState = {
  launching: false,
  cancellingLaunch: false,
  running: false,
  ready: false,
  stopping: false,
  pid: null,
  versionId: null,
  startedAt: null,
  logPath: null,
  launchStage: null,
  launchStageLabel: null,
  launchStageDetail: null,
  logs: [],
  result: null,
  overlayOpen: false,
  collapsed: false,
  warnings: [],
};

const SIDEBAR_KEY = "creeper-sidebar-collapsed";

function readSidebarCollapsed(): boolean {
  try {
    const stored = window.localStorage.getItem(SIDEBAR_KEY);
    if (stored === "1") return true;
    if (stored === "0") return false;
    // Default: labels are useful; only collapse automatically on narrow screens.
    return window.innerWidth < 920;
  } catch {
    return false;
  }
}

let toastSeq = 0;
let refreshSeq = 0;
let launchSeq = 0;
const MAX_GAME_LOGS = 1200;
const LOG_FLUSH_INTERVAL_MS = 60;
let pendingGameLogs: GameLogLine[] = [];
let logFlushTimer: number | null = null;

function clearPendingGameLogs(): void {
  pendingGameLogs = [];
  if (logFlushTimer !== null) {
    window.clearTimeout(logFlushTimer);
    logFlushTimer = null;
  }
}

function drainPendingGameLogs(existing: GameLogLine[]): GameLogLine[] {
  if (pendingGameLogs.length === 0) return existing;
  const batch = pendingGameLogs;
  pendingGameLogs = [];
  if (logFlushTimer !== null) {
    window.clearTimeout(logFlushTimer);
    logFlushTimer = null;
  }
  const combined = existing.length + batch.length;
  return combined > MAX_GAME_LOGS
    ? [...existing, ...batch].slice(-MAX_GAME_LOGS)
    : [...existing, ...batch];
}
const initialTheme = readTheme();
applyTheme(initialTheme);
const cachedBoot = readCachedBootstrap();

export const useAppStore = create<AppStore>((set, get) => ({
  route: pageFromHash(),
  downloadSection: "game",
  downloadQuery: "",
  settingsSection: "appearance",
  boot: cachedBoot,
  loading: cachedBoot === null,
  refreshing: false,
  bootError: null,
  toasts: [],
  confirmDialog: null,
  accountDialogOpen: false,
  paletteOpen: false,
  instanceDrawerId: null,
  diagnosticsOpen: false,
  theme: initialTheme,
  sidebarCollapsed: readSidebarCollapsed(),
  install: null,
  contentTask: null,
  game: { ...emptyGame },

  setContentTask: (task) => set({ contentTask: task }),

  setTheme: (patch) => {
    const theme: ThemePrefs = { ...get().theme, ...patch };
    saveTheme(theme);
    set({ theme });
  },

  setSidebarCollapsed: (collapsed) => {
    try {
      window.localStorage.setItem(SIDEBAR_KEY, collapsed ? "1" : "0");
    } catch {
      // preference-only
    }
    set({ sidebarCollapsed: collapsed });
  },

  initialize: async () => {
    try {
      await connectEvents();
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
      if (boot.gameStatus) {
        game = {
          ...previous,
          running: true,
          ready: boot.gameStatus.ready ?? previous.ready,
          launching: false,
          cancellingLaunch: false,
          stopping: false,
          pid: boot.gameStatus.pid,
          versionId: boot.gameStatus.versionId,
          startedAt: boot.gameStatus.startedAt,
          logPath: boot.gameStatus.logPath,
          logs:
            previous.logs.length > 0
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

  navigate: (page) => {
    const current = get().route;
    if (current === page) return;
    window.location.hash = `#/${page}`;
    set({ route: page });
  },

  setDownloadSection: (section) => set({ downloadSection: section }),

  setDownloadQuery: (query) => set({ downloadQuery: query }),

  openDownloads: (section, query) => {
    set({
      downloadSection: section,
      downloadQuery: typeof query === "string" ? query : "",
    });
    get().navigate("downloads");
  },

  setSettingsSection: (section) => set({ settingsSection: section }),

  openSettings: (section) => {
    if (section) set({ settingsSection: section });
    get().navigate("settings");
  },

  toast: (kind, title, detail) => {
    const id = ++toastSeq;
    set((state) => ({
      toasts: [...state.toasts.slice(-3), { id, kind, title, detail }],
    }));
    window.setTimeout(
      () => {
        set((state) => ({ toasts: state.toasts.filter((item) => item.id !== id) }));
      },
      kind === "error" ? 6500 : 4200,
    );
  },

  dismissToast: (id) => {
    set((state) => ({ toasts: state.toasts.filter((item) => item.id !== id) }));
  },

  askConfirm: (options) =>
    new Promise<boolean>((resolve) => {
      set({ confirmDialog: { ...options, resolve } });
    }),

  finishConfirm: (value) => {
    const dialog = get().confirmDialog;
    if (dialog) dialog.resolve(value);
    set({ confirmDialog: null });
  },

  setAccountDialogOpen: (open) => set({ accountDialogOpen: open }),
  setPaletteOpen: (open) => set({ paletteOpen: open }),
  openInstanceDrawer: (versionId) => set({ instanceDrawerId: versionId }),
  closeInstanceDrawer: () => set({ instanceDrawerId: null }),
  setDiagnosticsOpen: (open) => set({ diagnosticsOpen: open }),

  selectVersion: async (versionId) => {
    try {
      await api.selectVersion(versionId);
      await get().refresh(true);
      get().toast("success", "已切换实例", versionId);
    } catch (error) {
      get().toast("error", "切换实例失败", errorMessage(error));
    }
  },

  startInstall: async (versionId, loader) => {
    const current = get().install;
    if (current?.running) {
      get().toast("warning", "已有任务正在进行", "请等待当前安装或修复完成");
      return;
    }
    set({
      install: {
        taskId: null,
        versionId,
        loader,
        progress: null,
        running: true,
        error: null,
      },
    });
    try {
      await api.installGame(versionId, loader, true);
      set((state) => ({
        install: state.install
          ? { ...state.install, running: false, progress: state.install.progress }
          : null,
      }));
      await get().refresh(true);
    } catch (error) {
      const message = errorMessage(error);
      const cancelled = message.includes("已取消") || /cancel/i.test(message);
      if (cancelled) {
        set((state) => ({
          install: state.install
            ? { ...state.install, running: false, error: null, progress: null }
            : null,
        }));
        get().toast("info", "已取消安装", "未完成的文件会在下次安装时重新校验");
        return;
      }
      const alreadyNotified = get().install?.error === message;
      set((state) => ({
        install: state.install
          ? { ...state.install, running: false, error: message }
          : null,
      }));
      if (!alreadyNotified) {
        get().toast("error", "安装失败", message);
      }
    }
  },

  cancelInstall: async () => {
    try {
      await api.cancelInstall();
    } catch (error) {
      get().toast("error", "取消失败", errorMessage(error));
    }
  },

  repair: async (versionId) => {
    const boot = get().boot;
    const target = versionId ?? boot?.config.selectedVersion;
    if (!target) {
      get().toast("warning", "还没有选择实例", "先安装或选择一个实例再修复");
      return;
    }
    if (get().install?.running) {
      get().toast("warning", "已有任务正在进行");
      return;
    }
    set({
      install: {
        taskId: null,
        versionId: target,
        loader: "repair",
        progress: null,
        running: true,
        error: null,
      },
    });
    try {
      await api.repairGame(target);
      await get().refresh(true);
      get().toast("success", "文件校验完成", "缺失文件已补全，索引已刷新");
    } catch (error) {
      const message = errorMessage(error);
      set((state) => ({
        install: state.install
          ? { ...state.install, running: false, error: message }
          : null,
      }));
      get().toast("error", "修复未完成", message);
    }
  },

  launch: async (versionId, quickPlayWorld) => {
    const boot = get().boot;
    if (!boot) return;
    const target = versionId ?? boot.config.selectedVersion;
    if (!target) {
      get().toast("warning", "没有可启动的实例", "先在资源中心安装一个游戏版本");
      return;
    }
    if (get().game.running || get().game.launching) {
      set((state) => ({ game: { ...state.game, overlayOpen: true } }));
      return;
    }
    try {
      const installed = await api.listMods(target);
      const issues = installed.filter(
        (mod: ModInfo) =>
          mod.enabled &&
          (mod.missingDependencies.length > 0 ||
            (mod.dependencyIssues?.length ?? 0) > 0 ||
            (mod.conflicts?.length ?? 0) > 0),
      );
      if (issues.length > 0) {
        const first = issues[0];
        const detail =
          first.dependencyIssues?.[0] ??
          first.conflicts?.[0] ??
          `缺少依赖：${first.missingDependencies.join("、")}`;
        const proceed = await get().askConfirm({
          title: `检测到 ${issues.length} 个模组问题`,
          description: `${first.name}：${detail}。仍然启动游戏吗？建议先到模组页处理。`,
          confirmLabel: "仍然启动",
          cancelLabel: "去处理",
          danger: true,
        });
        if (!proceed) {
          get().navigate("mods");
          return;
        }
      }
    } catch {
      // 模组扫描失败不应阻止正常启动。
    }
    clearPendingGameLogs();
    const currentLaunchSeq = ++launchSeq;
    const launchClock = new Date().toISOString();
    set((state) => ({
      game: {
        ...state.game,
        launching: true,
        cancellingLaunch: false,
        running: false,
        ready: false,
        stopping: false,
        pid: null,
        startedAt: launchClock,
        logPath: null,
        launchStage: "auth",
        launchStageLabel: "校验玩家会话",
        launchStageDetail: "正在读取账户信息与启动配置",
        overlayOpen: false,
        collapsed: false,
        result: null,
        warnings: [],
        versionId: target,
        logs: [
          {
            line: "正在准备启动环境…",
            stream: "system",
            timestamp: launchClock,
          },
        ],
      },
    }));
    try {
      const result = await api.launchGame(target, quickPlayWorld);
      if (currentLaunchSeq !== launchSeq) return;
      recordLaunch(target);
      set((state) => {
        // If the game process already exited before launch_game returned,
        // never clobber the exit state back into "running".
        if (state.game.result !== null) {
          return state;
        }
        return {
          game: {
            ...state.game,
            launching: false,
            cancellingLaunch: false,
            running: true,
            ready: state.game.ready,
            stopping: false,
            pid: result.pid,
            versionId: result.versionId,
            startedAt: result.startedAt,
            logPath: result.logPath,
            launchStage: "window",
            warnings: result.warnings,
          },
        };
      });
    } catch (error) {
      if (currentLaunchSeq !== launchSeq) return;
      const message = errorMessage(error);
      if (message.includes("已取消启动")) {
        set((state) => ({
          game: {
            ...state.game,
            launching: false,
            cancellingLaunch: false,
            running: false,
            ready: false,
            pid: null,
            startedAt: null,
            launchStage: null,
            launchStageLabel: null,
            launchStageDetail: null,
            overlayOpen: false,
            collapsed: false,
          },
        }));
        get().toast("info", "已取消启动");
        return;
      }
      set((state) => ({
        game: {
          ...state.game,
          launching: false,
          cancellingLaunch: false,
          running: false,
          ready: false,
          pid: null,
          startedAt: null,
          launchStage: null,
          launchStageLabel: null,
          launchStageDetail: null,
          overlayOpen: true,
          result: {
            level: "error",
            kind: "launch",
            exitCode: null,
            title: "游戏启动失败",
            summary: message,
            suggestions: [
              "打开「运行检查」检查 Java、核心文件与模组依赖",
              "尝试在设置中选择与版本匹配的 Java",
            ],
            logPath: state.game.logPath ?? "",
            signalLine: null,
            playTimeSecs: 0,
          },
        },
      }));
      get().toast("error", "启动失败", message);
    }
  },

  cancelLaunch: async () => {
    if (!get().game.launching || get().game.cancellingLaunch) return;
    set((state) => ({
      game: { ...state.game, cancellingLaunch: true },
    }));
    try {
      await api.cancelLaunch();
    } catch (error) {
      get().toast("error", "取消启动失败", errorMessage(error));
      set((state) => ({
        game: { ...state.game, cancellingLaunch: false },
      }));
    }
  },

  syncGameStatus: async () => {
    const current = get().game;
    if (!current.running || current.launching) return;
    try {
      const status = await api.getGameStatus();
      const latest = get().game;
      if (!latest.running || latest.launching) return;
      if (!status) {
        clearPendingGameLogs();
        set((state) => ({
          game: {
            ...state.game,
            launching: false,
            cancellingLaunch: false,
            running: false,
            ready: false,
            stopping: false,
            pid: null,
            startedAt: null,
            launchStage: null,
            launchStageLabel: null,
            launchStageDetail: null,
            overlayOpen: false,
            collapsed: false,
          },
        }));
      } else if (status.ready && !latest.ready) {
        set((state) => ({
          game: { ...state.game, ready: true },
        }));
      }
    } catch {
      // background status reconciliation should stay silent
    }
  },

  stopGame: async () => {
    if (!get().game.running) return;
    set((state) => ({ game: { ...state.game, stopping: true } }));
    try {
      await api.stopGame();
    } catch (error) {
      const message = errorMessage(error);
      if (message.includes("尚未运行")) {
        set((state) => ({
          game: {
            ...state.game,
            running: false,
            ready: false,
            stopping: false,
            pid: null,
            startedAt: null,
            overlayOpen: false,
            collapsed: false,
          },
        }));
        return;
      }
      get().toast("error", "终止失败", message);
      set((state) => ({ game: { ...state.game, stopping: false } }));
    }
  },

  confirmStopGame: async () => {
    if (!get().game.running) return;
    const proceed = await get().askConfirm({
      title: "停止游戏？",
      description:
        "将强制结束游戏进程。世界通常会保留最近一次自动保存，但未保存的进度可能丢失。",
      confirmLabel: "停止游戏",
      cancelLabel: "继续游戏",
      danger: true,
    });
    if (proceed) await get().stopGame();
  },

  restartGame: async () => {
    const current = get().game;
    const versionId = current.versionId ?? get().boot?.config.selectedVersion;
    if (!versionId) {
      get().toast("warning", "没有可重启的实例", "先选择一个游戏版本");
      return;
    }
    if (current.launching) return;
    if (!current.running) {
      await get().launch(versionId);
      return;
    }
    await get().stopGame();
    for (let attempt = 0; attempt < 40 && get().game.running; attempt += 1) {
      await new Promise((resolve) => window.setTimeout(resolve, 150));
    }
    if (get().game.running) {
      get().toast("warning", "游戏还没有退出", "请稍后再试或手动结束游戏");
      return;
    }
    await new Promise((resolve) => window.setTimeout(resolve, 700));
    await get().launch(versionId);
  },

  showOverlay: () => set((state) => ({ game: { ...state.game, overlayOpen: true } })),
  hideOverlay: () =>
    set((state) => ({
      game: {
        ...state.game,
        overlayOpen: false,
        collapsed: state.game.running || state.game.launching,
      },
    })),
  dismissGameResult: () => {
    if (!get().game.running) {
      clearPendingGameLogs();
    }
    set((state) => ({
      game: {
        ...state.game,
        overlayOpen: false,
        collapsed: false,
        result: null,
        logs: state.game.running ? state.game.logs : [],
      },
    }));
  },

  noteLaunchStage: (payload) => {
    set((state) => ({
      game: {
        ...state.game,
        launchStage: payload.stage,
        launchStageLabel: payload.label,
        launchStageDetail: payload.detail,
      },
    }));
  },

  noteGameStarted: (payload, warnings = []) => {
    set((state) => ({
      game: {
        ...state.game,
        launching: false,
        cancellingLaunch: false,
        running: true,
        ready: state.game.ready && state.game.pid === payload.pid,
        stopping: false,
        overlayOpen: state.game.overlayOpen,
        pid: payload.pid,
        versionId: payload.versionId,
        startedAt: payload.startedAt,
        logPath: payload.logPath,
        launchStage: "window",
        warnings: warnings.length > 0 ? warnings : state.game.warnings,
      },
    }));
  },

  noteGameLog: (payload) => {
    pendingGameLogs.push({
      line: payload.line,
      stream: payload.stream,
      timestamp: payload.timestamp,
    });
    if (pendingGameLogs.length > MAX_GAME_LOGS) {
      pendingGameLogs = pendingGameLogs.slice(-MAX_GAME_LOGS);
    }
    if (logFlushTimer === null) {
      logFlushTimer = window.setTimeout(() => {
        logFlushTimer = null;
        set((state) => ({
          game: {
            ...state.game,
            logs: drainPendingGameLogs(state.game.logs),
          },
        }));
      }, LOG_FLUSH_INTERVAL_MS);
    }
  },

  noteGameExit: (report) => {
    const state = get();
    const versionId = state.game.versionId;
    if (versionId) {
      const started = state.game.startedAt ? new Date(state.game.startedAt).getTime() : null;
      const fallback = started ? (Date.now() - started) / 1000 : 0;
      recordSession(versionId, report.playTimeSecs || fallback);
    }
    const showPanel = state.boot?.config.showLogOnCrash ?? true;
    set((current) => ({
      game: {
        ...current.game,
        launching: false,
        cancellingLaunch: false,
        running: false,
        ready: false,
        stopping: false,
        pid: null,
        startedAt: null,
        launchStage: null,
        launchStageLabel: null,
        launchStageDetail: null,
        result: report,
        logs: drainPendingGameLogs(current.game.logs),
        overlayOpen: report.level !== "info" && showPanel,
        collapsed: false,
      },
    }));
    if (report.level === "info") {
      state.toast("info", report.title, report.summary);
    } else {
      state.toast("error", report.title, report.summary);
    }
  },
}));

let eventsConnected: Promise<void> | null = null;

async function connectEvents(): Promise<void> {
  if (eventsConnected) return eventsConnected;
  eventsConnected = (async () => {
    await listenEvent<InstallStartPayload>("install-start", (payload) => {
      useAppStore.setState({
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
      const state = useAppStore.getState();
      useAppStore.setState({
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
      useAppStore.setState((state) => ({
        install: state.install ? { ...state.install, running: false, error: null } : null,
      }));
      useAppStore
        .getState()
        .toast(
          "success",
          "安装完成",
          payload?.versionId ? `${payload.versionId} 已加入实例库` : "文件已就绪",
        );
      window.setTimeout(() => {
        void useAppStore.getState().refresh(true);
      }, 600);
    });
    await listenEvent<string>("install-error", (message) => {
      useAppStore.setState((state) => ({
        install: state.install ? { ...state.install, running: false, error: message } : null,
      }));
      if (!message.includes("已取消")) {
        useAppStore.getState().toast("error", "任务中断", message);
      }
    });
    await listenEvent<GameLaunchStagePayload>("game-launch-stage", (payload) => {
      useAppStore.getState().noteLaunchStage(payload);
    });
    await listenEvent<GameStartPayload & { warnings?: string[] }>("game-start", (payload) => {
      useAppStore.getState().noteGameStarted(payload, payload.warnings ?? []);
    });
    await listenEvent<{ pid: number; versionId: string }>("game-ready", (payload) => {
      const state = useAppStore.getState();
      if (state.game.pid !== null && state.game.pid !== payload.pid) return;
      useAppStore.setState((current) => ({
        game: {
          ...current.game,
          launching: false,
          running: true,
          ready: true,
          launchStage: "window",
        },
      }));
      if (!state.game.overlayOpen) {
        state.toast("success", "游戏已打开", "窗口已经出现，可以开始游戏了");
      }
    });
    await listenEvent<GameLogPayload>("game-log", (payload) => {
      useAppStore.getState().noteGameLog(payload);
    });
    await listenEvent<CrashReport>("game-exit", (report) => {
      useAppStore.getState().noteGameExit(report);
    });
    await listenEvent<{ pid: number }>("game-stopping", () => {
      useAppStore.setState((state) => ({ game: { ...state.game, stopping: true } }));
    });
  })();
  return eventsConnected;
}