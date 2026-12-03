import type { ReactNode } from "react";

import { cx } from "../lib/format";
import styles from "./Badge.module.css";

export type BadgeTone = "neutral" | "accent" | "success" | "warning" | "danger" | "info";

export function Badge({
  tone = "neutral",
  dot = false,
  icon,
  children,
  className,
}: {
  tone?: BadgeTone;
  dot?: boolean;
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span className={cx(styles.badge, styles[tone], className)}>
      {dot && <span className={styles.dot} />}
      {icon}
      {children}
    </span>
  );
}

export function Chip({
  accent = false,
  icon,
  children,
  className,
  title,
}: {
  accent?: boolean;
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
  title?: string;
}) {
  return (
    <span className={cx(styles.chip, accent && styles.chipAccent, className)} title={title}>
      {icon}
      {children}
    </span>
  );
}
