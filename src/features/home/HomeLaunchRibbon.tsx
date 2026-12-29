import { AnimatePresence, motion } from "framer-motion";
import { Square, Terminal, X } from "lucide-react";

import { EASE_FLUID, SPRING_FLUID } from "../../components/MotionKit";
import { cx } from "../../lib/format";
import styles from "./HomePage.module.css";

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
    <div
      className={cx(
        styles.launchRibbon,
        compact && styles.launchRibbonCompact,
        ready && styles.launchRibbonReady,
      )}
      role="status"
      aria-live="polite"
      title={liveDetailText}
    >
      {/* Full-height soft progress wash */}
      <motion.span
        className={styles.ribbonWash}
        aria-hidden="true"
        initial={false}
        animate={{ width: `${inlineProgress}%` }}
        transition={SPRING_FLUID}
      />

      {/* Crisp bottom progress hairline */}
      <span className={styles.ribbonLineTrack} aria-hidden="true">
        <motion.span
          className={styles.ribbonLineFill}
          initial={false}
          animate={{ width: `${inlineProgress}%` }}
          transition={SPRING_FLUID}
        />
      </span>

      <div className={styles.ribbonRow}>
        <div className={styles.ribbonStatus}>
          <span
            className={cx(styles.ribbonDot, !ready && styles.ribbonDotLive)}
            aria-hidden="true"
          />
          <AnimatePresence mode="wait" initial={false}>
            <motion.span
              key={`${liveStageText}-${ready ? "ready" : stageIndex}`}
              className={styles.ribbonTitle}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.18, ease: EASE_FLUID }}
            >
              {liveStageText}
            </motion.span>
          </AnimatePresence>
          <span className={cx(styles.ribbonPct, "sl-mono")}>
            {ready ? liveDetailText.split("·")[1]?.trim() ?? "运行中" : `${inlineProgress}%`}
          </span>
        </div>

        <div className={styles.ribbonActions}>
          <button
            type="button"
            className={styles.ribbonIconBtn}
            onClick={onShowOverlay}
            aria-label="查看实时日志"
            title="查看实时日志"
          >
            <Terminal size={13} />
            {!compact && <span>日志</span>}
          </button>
          {launching ? (
            <button
              type="button"
              className={cx(styles.ribbonIconBtn, styles.ribbonStopBtn)}
              disabled={cancellingLaunch}
              onClick={onCancelLaunch}
              aria-label="取消启动"
              title="取消启动"
            >
              <X size={13} />
              {!compact && <span>取消</span>}
            </button>
          ) : (
            <button
              type="button"
              className={cx(styles.ribbonIconBtn, styles.ribbonStopBtn)}
              disabled={stopping}
              onClick={onStopGame}
              aria-label="停止游戏"
              title="停止游戏"
            >
              <Square size={11} fill="currentColor" />
              {!compact && <span>停止</span>}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
