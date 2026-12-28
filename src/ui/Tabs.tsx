import { useId, type ReactNode } from "react";
import { motion } from "framer-motion";

import { cx } from "../lib/format";
import { SPRING_SNAPPY } from "../components/MotionKit";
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
  const layoutGroupId = useId();
  const isPill = variant === "pill";

  return (
    <nav
      className={cx(styles.tabs, isPill && styles.pill, className)}
      role="tablist"
      aria-label={ariaLabel}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={active}
            className={cx(styles.tab, isPill && styles.pillTab, active && styles.tabActive)}
            onClick={() => onChange(option.value)}
          >
            {active && (
              <motion.span
                layoutId={`tabs-${layoutGroupId}`}
                className={isPill ? styles.pillIndicator : styles.underlineIndicator}
                transition={SPRING_SNAPPY}
              />
            )}
            <span className={styles.tabContent}>
              {option.label}
              {typeof option.count === "number" && (
                <span className={styles.count}>{option.count}</span>
              )}
            </span>
          </button>
        );
      })}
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
  const layoutGroupId = useId();

  return (
    <div className={cx(styles.segmented, className)} role="group" aria-label={ariaLabel}>
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            className={cx(
              styles.segment,
              active && styles.segmentActive,
              accent && styles.segmentAccent,
            )}
            onClick={() => onChange(option.value)}
          >
            {active && (
              <motion.span
                layoutId={`seg-${layoutGroupId}`}
                className={cx(styles.segmentIndicator, accent && styles.segmentIndicatorAccent)}
                transition={SPRING_SNAPPY}
              />
            )}
            <span className={styles.tabContent}>{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}
