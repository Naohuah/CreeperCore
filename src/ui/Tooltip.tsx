import { useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { cx } from "../lib/format";
import styles from "./Tooltip.module.css";

/**
 * Hover/focus tooltip rendered in a fixed-position portal so it never expands
 * the page's scroll width, even near the right or bottom edge.
 */
export function Tooltip({
  label,
  children,
  side = "top",
}: {
  label: string;
  children: ReactNode;
  side?: "top" | "bottom";
}) {
  const anchorRef = useRef<HTMLSpanElement>(null);
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null);

  const show = () => {
    const rect = anchorRef.current?.getBoundingClientRect();
    if (!rect) return;
    const left = Math.min(window.innerWidth - 12, Math.max(12, rect.left + rect.width / 2));
    setPosition({ left, top: side === "top" ? rect.top - 8 : rect.bottom + 8 });
  };

  const hide = () => setPosition(null);

  return (
    <span
      ref={anchorRef}
      className={styles.wrap}
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocusCapture={show}
      onBlurCapture={hide}
    >
      {children}
      {position &&
        createPortal(
          <span
            role="tooltip"
            className={cx(styles.bubble, side === "top" ? styles.top : styles.bottom)}
            style={{ left: position.left, top: position.top }}
          >
            {label}
          </span>,
          document.body,
        )}
    </span>
  );
}
