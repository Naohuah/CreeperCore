import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Check,
  FolderOpen,
  Play,
  RotateCcw,
  Square,
  Terminal,
  X,
} from "lucide-react";
import { useAppStore } from "../store";
import { useNow } from "../lib/useNow";
import { cx, formatElapsed, loaderLabel, versionTitle } from "../lib/format";
import { api, minimizeWindow } from "../lib/bridge";
import { CreeperMark } from "./CreeperMark";
import { CCBadge, CCButton } from "../ui/primitives";

export function LaunchOverlay() {
  const game = useAppStore((s) => s.game);
  const boot = useAppStore((s) => s.boot);
  const stopGame = useAppStore((s) => s.stopGame);
  const hideOverlay = useAppStore((s) => s.hideOverlay);
  const dismissGameResult = useAppStore((s) => s.dismissGameResult);
  const launch = useAppStore((s) => s.launch);
  const askConfirm = useAppStore((s) => s.askConfirm);
  const toast = useAppStore((s) => s.toast);
  const now = useNow(game.overlayOpen && game.running);
  const logRef = useRef<HTMLDivElement>(null);
  const readyRef = useRef(false);
  const [celebrating, setCelebrating] = useState(false);

  useEffect(() => {
    const node = logRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [game.logs, game.overlayOpen]);

  useEffect(() => {
    const wasReady = readyRef.current;
    readyRef.current = game.ready;
    if (!game.overlayOpen) {
      setCelebrating(false);
      return;
    }
    if (!game.ready || game.result) {
      setCelebrating(false);
      return;
    }
    if (wasReady) return;
    setCelebrating(true);
    const timer = window.setTimeout(() => {
      setCelebrating(false);
      hideOverlay();
      if (useAppStore.getState().boot?.config.minimizeOnLaunch) {
        void minimizeWindow();
      }
    }, 1900);
    return () => window.clearTimeout(timer);
  }, [game.ready, game.overlayOpen, game.result, hideOverlay]);

  useEffect(() => {
    if (!game.overlayOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (game.running) hideOverlay();
      else if (game.result) dismissGameResult();
    };
    document.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [game.overlayOpen, game.running, game.result, hideOverlay, dismissGameResult]);

  if (!game.overlayOpen) return null;

  const version = boot?.versions.find((item) => item.id === game.versionId);
  const title = version
    ? versionTitle(version.id, version.inheritsFrom, version.loader)
    : game.versionId ?? "Minecraft";
  const mode = game.result ? "result" : game.ready ? "running" : "launching";
  const showSuccess = celebrating && game.ready && !game.result;
  const isError = Boolean(game.result && game.result.level !== "info");
  const visibleLogs = game.logs.slice(-300);
  const activeAccount = boot?.config.accounts.find(
    (item) => item.id === boot.config.activeAccountId,
  );
  const loginLabel = activeAccount?.kind === "msa" ? "正版登录" : "离线登录";
  const logText = visibleLogs.map((item) => item.line.toLowerCase()).join("\n");
  let launchPercent = 8;
  let launchStep = "准备启动";
  if (game.running) {
    launchPercent = 24;
    launchStep = "启动 Java";
  }
  if (logText.includes("backend library")) {
    launchPercent = 38;
    launchStep = "初始化图形环境";
  }
  if (logText.includes("created window")) {
    launchPercent = 55;
    launchStep = "创建游戏窗口";
  }
  if (logText.includes("reloading resourcemanager")) {
    launchPercent = 70;
    launchStep = "加载资源包";
  }
  if (logText.includes("sound engine started")) {
    launchPercent = 84;
    launchStep = "初始化声音";
  }
  if (logText.includes("creating pipeline for dimension")) {
    launchPercent = 94;
    launchStep = "进入主界面";
  }
  if (game.ready) {
    launchPercent = 100;
    launchStep = "游戏已打开";
  }

  const openLogs = async () => {
    try {
      await api.openPath("logs", game.versionId);
    } catch (error) {
      toast("error", "无法打开日志目录", String(error));
    }
  };

  const requestStop = async () => {
    const accepted = await askConfirm({
      title: "结束当前游戏？",
      description: "未保存的游戏进度可能丢失。",
      confirmLabel: "结束游戏",
      danger: true,
    });
    if (accepted) await stopGame();
  };

  const close = () => {
    setCelebrating(false);
    if (mode === "result") dismissGameResult();
    else hideOverlay();
  };

  const restart = () => {
    const id = game.versionId;
    dismissGameResult();
    if (id) void launch(id);
  };

  return createPortal(
    <div className={cx("cc-launch-backdrop", showSuccess && "is-success")} role="presentation">
      <section
        className={cx(
          "cc-launch-panel",
          `is-${mode}`,
          showSuccess && "is-success",
        )}
        role="dialog"
        aria-modal="true"
        aria-label="游戏运行状态"
      >
        <header className="cc-launch-panel-head">
          <div className="cc-launch-panel-title">
            <CreeperMark size={27} />
            <div>
              <strong>{title}</strong>
              <span>
                {showSuccess
                  ? "游戏已打开"
                  : mode === "running"
                    ? `运行中 · ${formatElapsed(game.startedAt, now)}`
                    : mode === "launching"
                      ? "正在打开游戏"
                      : game.result?.title ?? "游戏已退出"}
              </span>
            </div>
          </div>
          <div className="cc-launch-panel-tools">
            {mode === "running" && <CCBadge tone="accent">已进入游戏</CCBadge>}
            <button type="button" className="cc-icon-button" onClick={close} aria-label="关闭">
              <X size={16} />
            </button>
          </div>
        </header>

        {showSuccess ? (
          <div className="cc-launch-success" aria-live="polite">
            <div className="cc-launch-success-mark">
              <CreeperMark size={62} />
              <span><Check size={15} strokeWidth={3} /></span>
            </div>
            <strong>游戏已打开</strong>
            <span>{title}</span>
            <small>可以关闭启动器，游戏会继续运行。</small>
          </div>
        ) : mode === "result" && game.result ? (
          <div className="cc-launch-result">
            <div className={cx("cc-launch-result-summary", isError && "is-error")}>
              <strong>{game.result.title}</strong>
              <p>{game.result.summary}</p>
            </div>
            {game.result.suggestions.length > 0 && (
              <div className="cc-launch-suggestions">
                <span>建议</span>
                <ul>
                  {game.result.suggestions.map((suggestion) => (
                    <li key={suggestion}>{suggestion}</li>
                  ))}
                </ul>
              </div>
            )}
            <div className="cc-launch-log-box">
              <div className="cc-launch-log-head">
                <span><Terminal size={13} /> 日志</span>
                <button type="button" className="cc-text-button" onClick={() => void openLogs()}>
                  <FolderOpen size={12} />
                  打开目录
                </button>
              </div>
              <pre>
                {visibleLogs.length
                  ? visibleLogs
                      .slice(-10)
                      .map((item) => item.line)
                      .join("\n")
                  : game.result.logPath || "没有日志内容"}
              </pre>
            </div>
            <div className="cc-launch-actions">
              <CCButton variant="secondary" icon={<FolderOpen size={14} />} onClick={() => void openLogs()}>
                打开日志
              </CCButton>
              <CCButton variant="primary" icon={<RotateCcw size={14} />} onClick={restart}>
                重新启动
              </CCButton>
              <CCButton variant="ghost" icon={<Square size={13} fill="currentColor" />} onClick={close}>
                关闭
              </CCButton>
            </div>
          </div>
        ) : mode === "launching" ? (
          <div className="cc-launching">
            <div className="cc-launching-mark">
              <span />
              <CreeperMark size={48} />
            </div>
            <strong>正在启动游戏</strong>
            <span className="cc-launching-version">{title}</span>
            <div
              className="cc-launch-progress"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={launchPercent}
            >
              <i style={{ width: `${launchPercent}%` }} />
            </div>
            <div className="cc-launch-steps">
              <div><span>当前步骤</span><strong>{launchStep}</strong></div>
              <div><span>登录方式</span><strong>{loginLabel}</strong></div>
              <div><span>启动进度</span><strong>{launchPercent}%</strong></div>
            </div>
            <small>检测到游戏窗口后才会显示完成</small>
            <div className="cc-launch-actions">
              <CCButton
                variant="secondary"
                disabled={game.stopping}
                onClick={() => {
                  if (game.running) void stopGame();
                  else hideOverlay();
                }}
              >
                {game.stopping ? "正在取消…" : "取消启动"}
              </CCButton>
            </div>
          </div>
        ) : (
          <div className="cc-launch-running">
            <div className="cc-launch-running-meta">
              <span>{loaderLabel(version?.loader)}</span>
              <span>{boot?.selectedJava?.major ? `Java ${boot.selectedJava.major}` : "Java 自动"}</span>
              <span>{formatMemoryLabel(boot?.config.memoryMb ?? 0)}</span>
            </div>
            {game.warnings.length > 0 && (
              <div className="cc-launch-warning">{game.warnings.join(" · ")}</div>
            )}
            <div className="cc-launch-log" ref={logRef}>
              {visibleLogs.length === 0 ? (
                <span className="cc-launch-log-empty">等待游戏输出…</span>
              ) : (
                visibleLogs.map((item, index) => (
                  <div
                    className={cx(
                      "cc-launch-log-line",
                      item.stream === "stderr" && "is-error",
                      /ERROR|Exception/i.test(item.line) && "is-error",
                      /WARN/i.test(item.line) && "is-warn",
                    )}
                    key={`${item.timestamp}-${index}`}
                  >
                    {item.line}
                  </div>
                ))
              )}
            </div>
            <div className="cc-launch-actions">
              <CCButton variant="ghost" onClick={hideOverlay}>
                后台运行
              </CCButton>
              <CCButton
                variant="danger"
                icon={<Square size={13} fill="currentColor" />}
                disabled={game.stopping}
                onClick={() => void requestStop()}
              >
                {game.stopping ? "正在结束…" : "停止游戏"}
              </CCButton>
            </div>
          </div>
        )}
      </section>
    </div>,
    document.body,
  );
}

function formatMemoryLabel(mb: number): string {
  if (mb >= 1024) return `${(mb / 1024).toFixed(mb % 1024 === 0 ? 0 : 1)} GB`;
  return `${mb} MB`;
}

export function GamePill() {
  const game = useAppStore((s) => s.game);
  const boot = useAppStore((s) => s.boot);
  const showOverlay = useAppStore((s) => s.showOverlay);
  const stopGame = useAppStore((s) => s.stopGame);
  const dismissGameResult = useAppStore((s) => s.dismissGameResult);
  const now = useNow(game.running && !game.overlayOpen);
  const ended = !game.running && Boolean(game.result) && !game.overlayOpen;
  if ((!game.running && !ended) || game.overlayOpen) return null;
  const version = boot?.versions.find((item) => item.id === game.versionId);
  return (
    <div className={cx("cc-game-pill", ended && "is-ended")}>
      <button type="button" className="cc-game-pill-main" onClick={showOverlay}>
        <CreeperMark size={23} />
        <span>
          <strong>
            {ended
              ? game.result?.title
              : version
                ? versionTitle(version.id, version.inheritsFrom, version.loader)
                : "游戏"}
          </strong>
          <small>
            {ended
              ? "查看运行日志"
              : game.ready
                ? `${formatElapsed(game.startedAt, now)} · 运行中`
                : "正在启动 · 等待游戏窗口"}
          </small>
        </span>
        <Play size={12} />
      </button>
      {game.running ? (
        <button
          type="button"
          className="cc-game-pill-stop"
          aria-label="停止游戏"
          onClick={() => void stopGame()}
        >
          <Square size={10} fill="currentColor" />
        </button>
      ) : (
        <button
          type="button"
          className="cc-game-pill-stop"
          aria-label="关闭"
          onClick={dismissGameResult}
        >
          <X size={11} />
        </button>
      )}
    </div>
  );
}
