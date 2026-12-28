import { AnimatePresence, motion } from "framer-motion";
import { Check, Square, Terminal, X } from "lucide-react";

import { EASE_FLUID, SPRING_FLUID } from "../../components/MotionKit";
import { cx } from "../../lib/format";
import styles from "./HomePage.module.css";

const INLINE_STEPS = ["会话", "准备", "进程", "窗口"] as const;

export interface HomeLaunchRibbonProps {
  compact?: boolean;
  ready: boolean;
  launching: boolean;
  cancellingLaunch: boolean;
  stopping: boolean;
  stageIndex: number;
  inlineProgress: number;
  liveStageText: string;
  liveDetailText: string;
  onShowOverlay: () => void;
  onCancelLaunch: () => void;
  onStopGame: () => void;
}

export function HomeLaunchRibbon({
  compact = false,
  ready,
  launching,
  cancellingLaunch,
  stopping,
  stageIndex,
  inlineProgress,
  liveStageText,
  liveDetailText,
  onShowOverlay,
  onCancelLaunch,
  onStopGame,
}: HomeLaunchRibbonProps) {
  return (
    <motion.div
      layout
      transition={SPRING_FLUID}
      className={cx(
        styles.launchRibbon,
        compact && styles.launchRibbonCompact,
        !ready && styles.launchRibbonActive,
      )}
      role="status"
      aria-live="polite"
    >
      {!ready && <span className={styles.ribbonAmbientSweep} aria-hidden="true" />}

      <div className={styles.ribbonTop}>
        <div className={styles.ribbonStatus}>
          <div className={styles.ribbonCopy}>
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={`${liveStageText}-${ready ? "ready" : stageIndex}`}
                className={styles.ribbonTextGroup}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -5 }}
                transition={{ duration: 0.22, ease: EASE_FLUID }}
              >
                <span className={styles.ribbonTitle}>
                  <span>{liveStageText}</span>
                  <span className={cx(styles.ribbonPct, "sl-mono")}>{inlineProgress}%</span>
                </span>
                <span className={styles.ribbonSub}>{liveDetailText}</span>
              </motion.div>
            </AnimatePresence>
          </div>
        </div>

        <div className={styles.ribbonActions}>
          <button
            type="button"
            className={styles.ribbonGhostBtn}
            onClick={onShowOverlay}
            title="查看实时启动日志"
          >
            <Terminal size={13} />
            <span>日志</span>
          </button>
          {launching ? (
            <button
              type="button"
              className={styles.ribbonStopBtn}
              disabled={cancellingLaunch}
              onClick={onCancelLaunch}
            >
              <X size={13} />
              <span>取消</span>
            </button>
          ) : (
            <button
              type="button"
              className={styles.ribbonStopBtn}
              disabled={stopping}
              onClick={onStopGame}
            >
              <Square size={11} fill="currentColor" />
              <span>停止</span>
            </button>
          )}
        </div>
      </div>

      <div className={styles.ribbonTrack}>
        <motion.div
          className={cx(styles.ribbonFill, !ready && styles.ribbonFillLive)}
          initial={false}
          animate={{ width: `${inlineProgress}%` }}
          transition={SPRING_FLUID}
        />
      </div>

      {!ready && (
        <div className={styles.ribbonSteps} aria-label="启动阶段">
          {INLINE_STEPS.map((stepLabel, idx) => {
            const done = stageIndex > idx;
            const active = stageIndex === idx;
            return (
              <div key={stepLabel} className={styles.ribbonStepNode}>
                <span
                  className={cx(
                    styles.ribbonStep,
                    done && styles.ribbonStepDone,
                    active && styles.ribbonStepActive,
                  )}
                >
                  <span className={styles.ribbonStepIndicator} aria-hidden="true">
                    {done ? (
                      <Check size={9} strokeWidth={3.2} />
                    ) : (
                      <span className={styles.ribbonStepCore} />
                    )}
                  </span>
                  <span>{stepLabel}</span>
                </span>
                {idx < INLINE_STEPS.length - 1 && (
                  <span
                    className={cx(styles.ribbonConnector, done && styles.ribbonConnectorDone)}
                    aria-hidden="true"
                  />
                )}
              </div>
            );
          })}
        </div>
      )}
    </motion.div>
  );
}
