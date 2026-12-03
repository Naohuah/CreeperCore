import { cx } from "../lib/format";
import styles from "./Progress.module.css";

export function Spinner({ size = 16, className }: { size?: number; className?: string }) {
  return (
    <span
      className={cx(styles.spinner, className)}
      style={{ width: size, height: size, borderWidth: Math.max(1.5, Math.round(size / 8)) }}
      aria-hidden="true"
    />
  );
}

export function ProgressBar({
  value = 0,
  indeterminate = false,
  label,
  size = "md",
  className,
}: {
  value?: number;
  indeterminate?: boolean;
  label?: string;
  size?: "md" | "lg";
  className?: string;
}) {
  const safe = Math.max(0, Math.min(100, value));
  return (
    <div className={className}>
      {label !== undefined && (
        <div className={styles.labelRow}>
          <span>{label}</span>
          {!indeterminate && <span className={styles.value}>{Math.round(safe)}%</span>}
        </div>
      )}
      <div
        className={cx(styles.track, size === "lg" && styles.lg, indeterminate && styles.indeterminate)}
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={indeterminate ? undefined : Math.round(safe)}
        aria-label={label ?? "进度"}
      >
        <div className={styles.fill} style={indeterminate ? undefined : { width: `${safe}%` }} />
      </div>
    </div>
  );
}
