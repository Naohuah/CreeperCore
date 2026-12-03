import type { ReactNode } from "react";
import { Info, TriangleAlert } from "lucide-react";

import { cx } from "../../lib/format";
import styles from "./Settings.module.css";

export interface SettingsRowProps {
  label: ReactNode;
  description?: ReactNode;
  control?: ReactNode;
  /** 控件换到标签下方，占满整行（主题预览、背景图、JVM 参数等）。 */
  stacked?: boolean;
  error?: string;
  className?: string;
}

export function SettingsRow({
  label,
  description,
  control,
  stacked = false,
  error,
  className,
}: SettingsRowProps) {
  return (
    <div className={cx(styles.row, stacked && styles.rowStacked, className)}>
      <div className={styles.rowCopy}>
        <span className={styles.rowLabel}>{label}</span>
        {description && <span className={styles.rowDesc}>{description}</span>}
        {error && (
          <span className={styles.rowError} role="alert">
            {error}
          </span>
        )}
      </div>
      {control !== undefined && <div className={styles.rowControl}>{control}</div>}
    </div>
  );
}

export function SettingsNote({
  tone = "info",
  children,
  action,
}: {
  tone?: "info" | "warning" | "danger";
  children: ReactNode;
  action?: ReactNode;
}) {
  const Icon = tone === "info" ? Info : TriangleAlert;
  return (
    <div className={cx(styles.note, styles[`note${tone[0].toUpperCase()}${tone.slice(1)}`])}>
      <Icon size={14} className={styles.noteIcon} />
      <div className={styles.noteCopy}>{children}</div>
      {action && <div className={styles.noteAction}>{action}</div>}
    </div>
  );
}
