import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  FileText,
  RotateCcw,
  X,
} from "lucide-react";

import { api } from "../../lib/bridge";
import {
  cx,
  errorMessage,
  formatElapsed,
  instanceLabel,
} from "../../lib/format";
import { useNow } from "../../lib/useNow";
import { useAppStore } from "../../store";
import { Button, IconButton, InstanceIcon, ProgressBar } from "../../ui";
import { CreeperLoader, CreeperMark } from "../../components/CreeperMark";
import styles from "./LaunchOverlay.module.css";

interface Step {
  label: string;
  detail: string;
  state: "done" | "active" | "pending";
}

export function LaunchOverlay() {
  const game = useAppStore((state) => state.game);
  const boot = useAppStore((state) => state.boot);
  const hideOverlay = useAppStore((state) => state.hideOverlay);
  const dismissGameResult = useAppStore((state) => state.dismissGameResult);
  const confirmStopGame = useAppStore((state) => state.confirmStopGame);
  const launch = useAppStore((state) => state.launch);
  const repair = useAppStore((state) => state.repair);
  const toast = useAppStore((state) => state.toast);
  const [logOpen, setLogOpen] = useState(false);
  const logRef = useRef<HTMLDivElement>(null);
  const now = useNow(1000, game.overlayOpen);

  const open = game.overlayOpen;
  const error = game.result && game.result.level !== "info" ? game.result : null;
  const succeeded = game.running && game.ready;
  const waiting = game.running && !game.ready;

  const version = boot?.versions.find((item) => item.id === game.versionId);
  const label = version
    ? instanceLabel(version.id, version.inheritsFrom, version.loader)
    : game.versionId ?? "游戏实例";

  useEffect(() => {
    if (!open) {
      setLogOpen(false);
      return;
    }
    if (logOpen && logRef.current) {
      logRef.current.scrollTop = logRef.current.scrollHeight;
    }
  }, [game.logs, logOpen, open]);

  useEffect(() => {
    if (!succeeded || !open) return;
    const timer = window.setTimeout(() => hideOverlay(), 1800);
    return () => window.clearTimeout(timer);
  }, [succeeded, open, hideOverlay]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      // A confirmation/dialog stacked above us owns Escape.
      if (document.querySelectorAll('[role="dialog"]').length > 1) return;
      event.preventDefault();
      hideOverlay();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, hideOverlay]);

  if (!open) return null;

  const steps: Step[] = [
    {
      label: "准备启动",
      detail: "读取实例配置、账户与 Java 运行时",
      state: game.launching || game.running ? "done" : "active",
    },
    {
      label: "构建启动链",
      detail: "解析版本继承、类路径与启动参数",
      state: game.running ? "done" : game.launching ? "active" : "pending",
    },
    {
      label: "启动 Java 进程",
      detail: "创建游戏进程并接管日志输出",
      state: game.running ? "done" : game.launching ? "pending" : "pending",
    },
    {
      label: "等待游戏窗口",
      detail: "检测到窗口后即可进入游戏",
      state: game.ready ? "done" : game.running ? "active" : "pending",
    },
    {
      label: "进入游戏",
      detail: "窗口已就绪，可以开始游玩",
      state: game.ready ? "done" : "pending",
    },
  ];

  const recentLogs = game.logs.slice(-14);

  const openLogFolder = async () => {
    try {
      await api.openPath("logs", game.versionId);
    } catch (err) {
      toast("error", "无法打开日志目录", errorMessage(err));
    }
  };

  return (
    <div className={styles.overlay}>
      <div className={styles.panel} role="dialog" aria-modal="true" aria-label="启动游戏">
        <header className={styles.header}>
          <span className={styles.headerIcon}>
            <InstanceIcon
              versionId={game.versionId ?? ""}
              loader={version?.loader}
              size={40}
            />
          </span>
          <div className={styles.headerCopy}>
            <p className={styles.headerTitle}>{label}</p>
            <p className={styles.headerMeta}>
              {succeeded
                ? "游戏已启动"
                : waiting
                  ? "正在启动 · 等待窗口"
                  : error
                    ? "启动失败"
                    : "正在启动游戏"}
            </p>
          </div>
          <IconButton size="sm" label="收起" icon={<X size={16} />} onClick={hideOverlay} />
        </header>
        <div className={styles.body}>
          {error ? (
            <div className={styles.center}>
              <span className={styles.errorMark}>
                <AlertTriangle size={34} />
              </span>
              <p className={styles.title}>{error.title}</p>
              <p className={styles.subtitle}>{error.summary}</p>
              {error.suggestions.length > 0 && (
                <div className={styles.suggestions}>
                  {error.suggestions.map((suggestion) => (
                    <p key={suggestion} className={styles.suggestion}>
                      {suggestion}
                    </p>
                  ))}
                </div>
              )}
              {game.logs.length > 0 && (
                <div className={styles.log} style={{ width: "100%", marginTop: 14 }}>
                  {game.logs.slice(-10).map((line, index) => (
                    <span key={index} className={styles.logLine}>
                      {line.line}
                    </span>
                  ))}
                </div>
              )}
            </div>
          ) : succeeded ? (
            <div className={styles.center}>
              <span className={styles.successMark}>
                <Check size={44} strokeWidth={2.6} />
              </span>
              <p className={styles.title}>已进入游戏</p>
              <p className={styles.subtitle}>窗口已经出现，可以开始游玩</p>
            </div>
          ) : (
            <div className={styles.center}>
              <CreeperLoader size={64} label="正在启动游戏" />
              <p className={styles.title}>{waiting ? "正在等待游戏窗口" : "正在启动游戏"}</p>
              <p className={styles.subtitle}>
                {label}
                {game.startedAt ? ` · 已等待 ${formatElapsed(game.startedAt, now)}` : " · 正在准备"}
              </p>
              <div className={styles.progress}>
                <ProgressBar indeterminate label={waiting ? "等待窗口" : "启动进度"} />
              </div>
              <div className={styles.steps}>
                {steps.map((step, index) => (
                  <div
                    key={step.label}
                    className={cx(
                      styles.step,
                      step.state === "active" && styles.stepActive,
                      step.state === "done" && styles.stepDone,
                    )}
                  >
                    <span className={styles.stepMark}>
                      {step.state === "done" ? <Check size={12} /> : index + 1}
                    </span>
                    <div className={styles.stepCopy}>
                      <p className={styles.stepLabel}>{step.label}</p>
                      <p className={styles.stepDetail}>{step.detail}</p>
                    </div>
                  </div>
                ))}
              </div>
              {game.warnings.length > 0 && (
                <div className={styles.warnings}>
                  {game.warnings.slice(0, 3).map((warning) => (
                    <p key={warning}>{warning}</p>
                  ))}
                </div>
              )}
              <button
                type="button"
                className={styles.logToggle}
                onClick={() => setLogOpen((current) => !current)}
              >
                <span>启动日志 · 最近 {recentLogs.length} 行</span>
                {logOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </button>
              {logOpen && (
                <div className={styles.log} ref={logRef}>
                  {recentLogs.length === 0 ? (
                    <span className={styles.logLine}>等待日志输出…</span>
                  ) : (
                    recentLogs.map((line, index) => (
                      <span
                        key={index}
                        className={cx(
                          styles.logLine,
                          line.stream === "system" && styles.logLineSystem,
                          /error|exception|failed/i.test(line.line) && styles.logLineError,
                        )}
                      >
                        {line.line}
                      </span>
                    ))
                  )}
                </div>
              )}
            </div>
          )}
        </div>
        <footer className={styles.footer}>
          <span className={styles.footerHint}>
            {error
              ? "可以打开日志定位问题，或修复文件后重试"
              : succeeded
                ? "这个面板会自动收起，也可以立即关闭"
                : "检测到游戏窗口后才会显示启动完成"}
          </span>
          {error ? (
            <>
              <Button
                variant="ghost"
                icon={<FileText size={15} />}
                onClick={() => void openLogFolder()}
              >
                打开日志
              </Button>
              <Button variant="secondary" onClick={() => void repair(game.versionId ?? undefined)}>
                修复文件
              </Button>
              <Button
                variant="primary"
                icon={<RotateCcw size={15} />}
                onClick={() => {
                  dismissGameResult();
                  void launch(game.versionId ?? undefined);
                }}
              >
                重试
              </Button>
            </>
          ) : succeeded ? (
            <Button variant="primary" onClick={hideOverlay}>
              进入游戏
            </Button>
          ) : (
            <>
              <Button
                variant="ghost"
                icon={<CreeperMark size={15} />}
                onClick={() => void openLogFolder()}
              >
                日志目录
              </Button>
              {waiting ? (
                <Button variant="secondary" onClick={() => void confirmStopGame()}>
                  停止游戏
                </Button>
              ) : null}
              <Button variant="primary" onClick={hideOverlay}>
                转入后台
              </Button>
            </>
          )}
        </footer>
      </div>
    </div>
  );
}