import { api } from "../lib/bridge";
import { errorMessage } from "../lib/format";
import { recordLaunch, recordSession } from "../lib/history";
import type { ModInfo } from "../lib/types";
import {
  EMPTY_GAME_STATE,
  type GameLogLine,
  type GameSlice,
  type SliceCreator,
} from "./types";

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

export const createGameSlice: SliceCreator<GameSlice> = (set, get) => ({
  game: { ...EMPTY_GAME_STATE },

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
      // Mod inspection errors never block game launch.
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
        if (state.game.result !== null) return state;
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
              "在「设置 → Java」一键安装托管版 Java 运行时",
            ],
            logPath: state.game.logPath ?? "",
            signalLine: null,
            playTimeSecs: 0,
            culprits: [],
            causeChain: [],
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
      // background status sync remains silent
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
});
