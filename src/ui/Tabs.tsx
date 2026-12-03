import type { ReactNode } from "react";

import { cx } from "../lib/format";
import styles from "./Tabs.module.css";

export interface TabOption<T extends string> {
  value: T;
  label: string;
  icon?: ReactNode;
  count?: number;
}

export function Tabs<T extends string>({
  value,
  onChange,
  options,
  className,
  ariaLabel = "页面分区",
  variant = "underline",
}: {
  value: T;
  onChange: (value: T) => void;
  options: TabOption<T>[];
  className?: string;
  ariaLabel?: string;
  variant?: "underline" | "pill";
}) {
  return (
    <nav
      className={cx(styles.tabs, variant === "pill" && styles.pill, className)}
      role="tablist"
      aria-label={ariaLabel}
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="tab"
          aria-selected={option.value === value}
          className={cx(styles.tab, variant === "pill" && styles.pillTab)}
          onClick={() => onChange(option.value)}
        >
          {option.icon}
          {option.label}
          {typeof option.count === "number" && <span className={styles.count}>{option.count}</span>}
        </button>
      ))}
    </nav>
  );
}

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  className,
  ariaLabel = "选项",
  accent = false,
}: {
  value: T;
  onChange: (value: T) => void;
  options: TabOption<T>[];
  className?: string;
  ariaLabel?: string;
  accent?: boolean;
}) {
  return (
    <div className={cx(styles.segmented, className)} role="group" aria-label={ariaLabel}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          className={cx(styles.segment, accent && styles.segmentAccent)}
          onClick={() => onChange(option.value)}
        >
          {option.icon}
          {option.label}
        </button>
      ))}
    </div>
  );
}