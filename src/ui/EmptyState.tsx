import type { ReactNode } from "react";

import { cx } from "../lib/format";
import styles from "./EmptyState.module.css";

export function EmptyState({
  art,
  title,
  description,
  action,
  className,
  compact = false,
}: {
  art?: ReactNode;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
  compact?: boolean;
}) {
  return (
    <div className={cx(styles.empty, compact && styles.compact, className)}>
      {art && <div className={styles.art}>{art}</div>}
      <p className={styles.title}>{title}</p>
      {description && <p className={styles.description}>{description}</p>}
      {action && <div className={styles.action}>{action}</div>}
    </div>
  );
}