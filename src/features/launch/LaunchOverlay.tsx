import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  FileDown,
  FolderOpen,
  RotateCcw,
  Square,
  Terminal,
  Wrench,
  X,
} from "lucide-react";

import { api } from "../../lib/bridge";
import {
  cx,
  errorMessage,
  formatElapsed,
  instanceLabel,
  loaderLabel,
} from "../../lib/format";
import type { CrashFixAction, LaunchStageKey } from "../../lib/types";
import { useNow } from "../../lib/useNow";
import { useAppStore } from "../../store";
import { Button, IconButton, InstanceIcon, ProgressBar } from "../../ui";
import { executeCrashFix } from "./crashActions";
import styles from "./LaunchOverlay.module.css";

interface Milestone {
  id: string;
  label: string;
  state: "done" | "active" | "pending";
}

function stageRank(stage: LaunchStageKey | null, running: boolean, ready: boolean): number {
  if (ready) return 4;
  if (running || stage === "window") return 3;
  if (stage === "spawn") return 2;
  if (stage === "java" || stage === "prepare") return 1;
  return 0;
}

export function LaunchOverlay() {
  const game = useAppStore((state) => state.game);
  const boot = useAppStore((state) => state.boot);
  const hideOverlay = useAppStore((state) => state.hideOverlay);
  const dismissGameResult = useAppStore((state) => state.dismissGameResult);
  const cancelLaunch = useAppStore((state) => state.cancelLaunch);
  const confirmStopGame = useAppStore((state) => state.confirmStopGame);
  const selectSession = useAppStore((state) => state.selectSession);
  const launch = useAppStore((state) => state.launch);
  const repair = useAppStore((state) => state.repair);
  const toast = useAppStore((state) => state.toast);
  const [logOpen, setLogOpen] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [exportingDiag, setExportingDiag] = useState(false);
  const logRef = useRef<HTMLDivElement>(null);
  const now = useNow(1000, game.overlayOpen && (game.launching || game.running));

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
      setBusyAction(null);
      return;
    }
    if (!error) {
      setLogOpen(true);
    }
  }, [open, error]);

  useEffect(() => {
    if (open && logOpen && logRef.current) {
      logRef.current.scrollTop = logRef.current.scrollHeight;
    }
  }, [game.logs, logOpen, open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (document.querySelectorAll('[role="dialog"]').length > 1) return;
      event.preventDefault();
      if (error) dismissGameResult();
      else hideOverlay();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, error, hideOverlay, dismissGameResult]);

  if (!open) return null;

  const currentRank = stageRank(game.launchStage, game.running, game.ready);
  const milestones: Milestone[] = [
    { id: "auth", label: "会话", state: currentRank > 0 ? "done" : "active" },
    {
      id: "prepare",
      label: "准备",
      state: currentRank > 1 ? "done" : currentRank === 1 ? "active" : "pending",
    },
    {
      id: "spawn",
      label: "进程",
      state: currentRank > 2 ? "done" : currentRank === 2 ? "active" : "pending",
    },
    {
      id: "window",
      label: "窗口",
      state: currentRank > 3 ? "done" : currentRank === 3 ? "active" : "pending",
    },
  ];

  const recentLogs = game.logs.slice(-18);
  const progressValue = succeeded
    ? 100
    : currentRank === 3
      ? 78
      : currentRank === 2
        ? 58
        : currentRank === 1
          ? 34
          : 14;

  const stageTitle = succeeded
    ? "游戏窗口已就绪"
    : waiting
      ? "正在等待游戏窗口"
      : game.launchStageLabel ?? "正在准备启动";

  const stageDetail = succeeded
    ? "可以切入游戏开始游玩，面板将自动收起"
    : waiting
      ? "游戏进程已启动，正在加载模组与世界资源"
      : game.launchStageDetail ?? "正在校验运行环境与启动参数";

  const openLogFolder = async () => {
    try {
      await api.openPath("logs", game.versionId);
    } catch (err) {
      toast("error", "无法打开日志目录", errorMessage(err));
    }
  };

  const runFixAction = async (action: CrashFixAction) => {
    if (busyAction) return;
    const key = `${action.kind}:${action.value ?? action.label}`;
    setBusyAction(key);
    try {
      await executeCrashFix(action, game.versionId);
    } finally {
      setBusyAction(null);
    }
  };

  const exportDiag = async () => {
    if (exportingDiag) return;
    setExportingDiag(true);
    try {
      const saved = await api.exportDiagnosticBundle();
      toast("success", "诊断报告已导出", saved);
    } catch (err) {
      toast("error", "导出诊断报告失败", errorMessage(err));
    } finally {
      setExportingDiag(false);
    }
  };

  const crashActions = error?.actions ?? [];
  const hasRepairAction = crashActions.some((item) => item.kind === "repair_files");
  const hasDiagAction = crashActions.some((item) => item.kind === "export_diagnostics");
  const missingMods = error?.missingMods ?? [];
  const culprits = (error?.culprits ?? []).filter((m) => !missingMods.includes(m));
  const evidence = error?.evidence ?? [];

  const loaderText = version ? loaderLabel(version.loader) : null;
  const showLoaderTag = Boolean(
    loaderText && !label.toLowerCase().includes(loaderText.toLowerCase()),
  );

  return (
    <div className={styles.overlay}>
      <div
        className={cx(styles.panel, (logOpen || Boolean(error)) && styles.panelExpanded)}
        role="dialog"
        aria-modal="true"
        aria-label="启动游戏"
      >
        <div className={styles.topBar}>
          <div className={styles.instancePill}>
            <span className={styles.instanceDot} aria-hidden="true" />
            <span className={styles.instanceText}>{label}</span>
            {showLoaderTag && (
              <span className={styles.instanceLoader}>{loaderText}</span>
            )}
          </div>
          <IconButton
            size="sm"
            label={error ? "关闭" : "转入后台"}
            icon={<X size={15} />}
            onClick={error ? dismissGameResult : hideOverlay}
          />
        </div>

        {game.sessions.length > 1 && (
          <div className={styles.sessionBar} role="tablist" aria-label="运行中的游戏会话">
            {game.sessions.map((session) => {
              const active = session.pid === game.pid;
              return (
                <button
                  key={session.pid}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={cx(styles.sessionChip, active && styles.sessionChipActive)}
                  onClick={() => void selectSession(session.pid)}
                >
                  <span className={styles.sessionChipName}>{session.versionId}</span>
                  <span className={cx(styles.sessionChipPid, "sl-mono")}>#{session.pid}</span>
                </button>
              );
            })}
          </div>
        )}

        <div className={styles.body}>
          {error ? (
            <div className={styles.stageCenter}>
              <div className={styles.errorOrb}>
                <AlertTriangle size={24} />
              </div>
              <h2 className={styles.title}>{error.title}</h2>
              <p className={styles.subtitle}>{error.summary}</p>

              {(error.exitCode !== null || error.confidence) && (
                <div className={styles.diagMeta}>
                  {error.confidence === "high" && (
                    <span className={styles.diagTagStrong}>已定位原因</span>
                  )}
                  {error.confidence === "medium" && (
                    <span className={styles.diagTag}>可能原因</span>
                  )}
                  {error.exitCode !== null && (
                    <span className={cx(styles.diagTag, "sl-mono")}>
                      退出码 {error.exitCode}
                    </span>
                  )}
                  {error.requiredJava ? (
                    <span className={cx(styles.diagTag, "sl-mono")}>
                      要求 Java {error.requiredJava}
                    </span>
                  ) : null}
                </div>
              )}

              {crashActions.length > 0 && (
                <div className={styles.fixStrip}>
                  {crashActions.map((act) => {
                    const key = `${act.kind}:${act.value ?? act.label}`;
                    const loading = busyAction === key;
                    return (
                      <Button
                        key={key}
                        size="sm"
                        variant={act.primary ? "primary" : "secondary"}
                        icon={act.primary ? <Wrench size={13} /> : undefined}
                        loading={loading}
                        disabled={busyAction !== null && !loading}
                        title={act.detail ?? undefined}
                        onClick={() => void runFixAction(act)}
                      >
                        {act.label}
                      </Button>
                    );
                  })}
                </div>
              )}

              {(missingMods.length > 0 || culprits.length > 0) && (
                <div className={styles.culpritBlock}>
                  {missingMods.length > 0 && (
                    <div className={styles.culpritGroup}>
                      <span className={styles.culpritLabel}>缺失前置</span>
                      <div className={styles.culpritChips}>
                        {missingMods.map((mod) => (
                          <span key={mod} className={cx(styles.culpritChip, "sl-mono")}>
                            {mod}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                  {culprits.length > 0 && (
                    <div className={styles.culpritGroup}>
                      <span className={styles.culpritLabel}>疑似涉及模组</span>
                      <div className={styles.culpritChips}>
                        {culprits.map((mod) => (
                          <span key={mod} className={cx(styles.culpritChip, "sl-mono")}>
                            {mod}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {error.suggestions.length > 0 && (
                <div className={styles.suggestions}>
                  {error.suggestions.map((suggestion) => (
                    <p key={suggestion} className={styles.suggestion}>
                      {suggestion}
                    </p>
                  ))}
                </div>
              )}

              {evidence.length > 0 && (
                <div className={styles.evidenceBox}>
                  <span className={styles.evidenceLabel}>关键崩溃线索</span>
                  {evidence.map((line, index) => (
                    <span key={index} className={cx(styles.evidenceLine, "sl-mono")}>
                      {line}
                    </span>
                  ))}
                </div>
              )}

              {game.logs.length > 0 && (
                <>
                  <button
                    type="button"
                    className={styles.logToggle}
                    onClick={() => setLogOpen((current) => !current)}
                  >
                    <span className={styles.logToggleLeft}>
                      <Terminal size={13} />
                      <span>最近日志</span>
                      <span className={cx(styles.logCount, "sl-mono")}>
                        {Math.min(game.logs.length, 16)}
                      </span>
                    </span>
                    {logOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                  </button>
                  {logOpen && (
                    <div className={styles.log}>
                      {game.logs.slice(-16).map((line, index) => (
                        <span
                          key={index}
                          className={cx(
                            styles.logLine,
                            /error|exception|failed/i.test(line.line) && styles.logLineError,
                          )}
                        >
                          {line.line}
                        </span>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          ) : succeeded ? (
            <div className={styles.stageCenter}>
              <div className={styles.readyOrb}>
                <span className={styles.readyRipple} aria-hidden="true" />
                <svg
                  className={styles.readyCheck}
                  viewBox="0 0 36 36"
                  width="36"
                  height="36"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="M8.5 18.5L15 25L27.5 11.5"
                    stroke="currentColor"
                    strokeWidth="3.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>
              <h2 className={styles.title}>游戏运行中</h2>
              <p className={styles.subtitle}>窗口已就绪，以下是实时游戏日志</p>
              <div className={styles.metaLine}>
                <span className={cx(styles.elapsedPill, "sl-mono")}>
                  {game.startedAt ? formatElapsed(game.startedAt, now) : "00:00"}
                </span>
                {game.pid ? (
                  <span className={cx(styles.pidPill, "sl-mono")}>PID {game.pid}</span>
                ) : null}
              </div>
              <div className={cx(styles.log, styles.logInline)} ref={logRef}>
                {recentLogs.length === 0 ? (
                  <span className={styles.logLine}>暂无日志输出…</span>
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
            </div>
          ) : (
            <div className={styles.stageCenter}>
              <div className={styles.orbitStage} aria-hidden="true">
                <span className={styles.orbitAura} />
                <svg className={styles.orbitSvg} viewBox="0 0 112 112" fill="none">
                  <circle
                    cx="56"
                    cy="56"
                    r="50"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    opacity="0.14"
                  />
                  <circle
                    className={styles.orbitArcPrimary}
                    cx="56"
                    cy="56"
                    r="50"
                    stroke="currentColor"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeDasharray="78 240"
                  />
                  <circle
                    className={styles.orbitArcSecondary}
                    cx="56"
                    cy="56"
                    r="42"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeDasharray="36 228"
                    opacity="0.45"
                  />
                </svg>
                <div className={styles.emblemCradle}>
                  <InstanceIcon
                    versionId={game.versionId ?? ""}
                    loader={version?.loader}
                    size={54}
                  />
                </div>
              </div>

              <h2 className={styles.title}>{stageTitle}</h2>
              <p className={styles.subtitle}>{stageDetail}</p>

              <div className={styles.metaLine}>
                <span className={cx(styles.elapsedPill, "sl-mono")}>
                  {game.startedAt ? formatElapsed(game.startedAt, now) : "00:00"}
                </span>
                {game.pid ? (
                  <span className={cx(styles.pidPill, "sl-mono")}>PID {game.pid}</span>
                ) : null}
              </div>

              <div className={styles.progressWrap}>
                <ProgressBar
                  indeterminate={waiting}
                  value={progressValue}
                />
              </div>

              <ol className={styles.rail} aria-label="启动阶段">
                {milestones.map((step, index) => (
                  <li
                    key={step.id}
                    className={cx(
                      styles.railItem,
                      step.state === "done" && styles.railDone,
                      step.state === "active" && styles.railActive,
                    )}
                  >
                    <span className={styles.railNode}>
                      {step.state === "done" ? <Check size={11} strokeWidth={2.8} /> : index + 1}
                    </span>
                    <span className={styles.railLabel}>{step.label}</span>
                  </li>
                ))}
              </ol>

              {game.warnings.length > 0 && (
                <div className={styles.warnings}>
                  {game.warnings.slice(0, 2).map((warning) => (
                    <p key={warning}>{warning}</p>
                  ))}
                </div>
              )}

              <button
                type="button"
                className={styles.logToggle}
                onClick={() => setLogOpen((current) => !current)}
              >
                <span className={styles.logToggleLeft}>
                  <Terminal size={13} />
                  <span>实时日志</span>
                  <span className={cx(styles.logCount, "sl-mono")}>{recentLogs.length}</span>
                </span>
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
          <div className={styles.footerLeft}>
            <Button
              size="sm"
              variant="ghost"
              icon={<FolderOpen size={14} />}
              onClick={() => void openLogFolder()}
            >
              日志目录
            </Button>
            {error && !hasDiagAction && (
              <Button
                size="sm"
                variant="ghost"
                icon={<FileDown size={14} />}
                loading={exportingDiag}
                onClick={() => void exportDiag()}
              >
                诊断报告
              </Button>
            )}
          </div>
          <div className={styles.footerActions}>
            {error ? (
              <>
                {!hasRepairAction && (
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busyAction !== null}
                    onClick={() => {
                      dismissGameResult();
                      void repair(game.versionId ?? undefined);
                    }}
                  >
                    修复文件
                  </Button>
                )}
                <Button
                  size="sm"
                  variant={crashActions.some((a) => a.primary) ? "secondary" : "primary"}
                  icon={<RotateCcw size={14} />}
                  disabled={busyAction !== null}
                  onClick={() => {
                    dismissGameResult();
                    void launch(game.versionId ?? undefined);
                  }}
                >
                  重试
                </Button>
              </>
            ) : succeeded ? (
              <>
                <Button
                  size="sm"
                  variant="secondary"
                  icon={<Square size={12} />}
                  loading={game.stopping}
                  onClick={() => void confirmStopGame()}
                >
                  停止游戏
                </Button>
                <Button size="sm" variant="primary" onClick={hideOverlay}>
                  收起
                </Button>
              </>
            ) : (
              <>
                {game.launching ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={game.cancellingLaunch}
                    onClick={() => void cancelLaunch()}
                  >
                    取消启动
                  </Button>
                ) : waiting ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    icon={<Square size={12} />}
                    loading={game.stopping}
                    onClick={() => void confirmStopGame()}
                  >
                    停止游戏
                  </Button>
                ) : null}
                <Button size="sm" variant="primary" onClick={hideOverlay}>
                  转入后台
                </Button>
              </>
            )}
          </div>
        </footer>
      </div>
    </div>
  );
}
