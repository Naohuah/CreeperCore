import {
  useEffect,
  useId,
  useRef,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { motion } from "framer-motion";
import { X } from "lucide-react";

import { cx } from "../lib/format";
import { SPRING_SNAPPY } from "../components/MotionKit";
import { IconButton } from "./Button";
import styles from "./Overlay.module.css";

const FOCUSABLE =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Only the topmost overlay reacts to Escape or traps Tab. Without this, a
 * confirmation dialog stacked on a drawer would close both on one Esc.
 */
const overlayStack: symbol[] = [];

function isTopOverlay(id: symbol): boolean {
  return overlayStack[overlayStack.length - 1] === id;
}

function useFocusTrap(
  open: boolean,
  panelRef: React.RefObject<HTMLElement | null>,
  onClose: () => void,
  dismissible: boolean,
  stackId: symbol,
) {
  useEffect(() => {
    if (!open) return;
    overlayStack.push(stackId);
    const previous = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;
    const focusFirst = () => {
      const candidates = panel?.querySelectorAll<HTMLElement>(FOCUSABLE);
      const first = candidates && candidates.length > 0 ? candidates[0] : panel;
      first?.focus?.();
    };
    const frame = window.requestAnimationFrame(focusFirst);
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isTopOverlay(stackId)) return;
      if (event.key === "Escape" && dismissible) {
        event.preventDefault();
        event.stopPropagation();
        onClose();
        return;
      }
      if (event.key !== "Tab") return;
      const candidates = panelRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE);
      if (!candidates || candidates.length === 0) return;
      const items = Array.from(candidates).filter((item) => item.offsetParent !== null);
      if (items.length === 0) return;
      const index = items.indexOf(document.activeElement as HTMLElement);
      if (event.shiftKey) {
        if (index <= 0) {
          event.preventDefault();
          items[items.length - 1].focus();
        }
      } else if (index === items.length - 1 || index === -1) {
        event.preventDefault();
        items[0].focus();
      }
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener("keydown", onKeyDown, true);
      const index = overlayStack.lastIndexOf(stackId);
      if (index >= 0) overlayStack.splice(index, 1);
      previous?.focus?.();
    };
  }, [open, onClose, dismissible, panelRef, stackId]);
}

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  description?: ReactNode;
  icon?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  size?: "sm" | "md" | "lg" | "xl";
  dismissible?: boolean;
  className?: string;
  headerExtra?: ReactNode;
}

export function Dialog({
  open,
  onClose,
  title,
  description,
  icon,
  children,
  footer,
  size = "md",
  dismissible = true,
  className,
  headerExtra,
}: DialogProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const stackId = useRef(Symbol("dialog")).current;
  useFocusTrap(open, panelRef, onClose, dismissible, stackId);
  if (!open) return null;
  return createPortal(
    <div
      className={styles.backdrop}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && dismissible) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        tabIndex={-1}
        className={cx(styles.panel, styles[size], className)}
      >
        {(title || headerExtra) && (
          <header className={styles.header}>
            {icon && <span className={styles.headerIcon}>{icon}</span>}
            <div className={styles.headerCopy}>
              {title && (
                <h2 id={titleId} className={styles.title}>
                  {title}
                </h2>
              )}
              {description && <p className={styles.description}>{description}</p>}
            </div>
            {headerExtra}
            {dismissible && (
              <IconButton size="sm" label="关闭" icon={<X size={16} />} onClick={onClose} />
            )}
          </header>
        )}
        <div className={styles.body}>{children}</div>
        {footer && <footer className={styles.footer}>{footer}</footer>}
      </div>
    </div>,
    document.body,
  );
}

export interface DrawerProps {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  width?: number;
  className?: string;
  headerExtra?: ReactNode;
}

export function Drawer({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  width = 600,
  className,
  headerExtra,
}: DrawerProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const stackId = useRef(Symbol("drawer")).current;
  useFocusTrap(open, panelRef, onClose, true, stackId);
  if (!open) return null;
  return createPortal(
    <div
      className={styles.drawerBackdrop}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <motion.div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        tabIndex={-1}
        className={cx(styles.drawer, className)}
        style={{ maxWidth: Math.max(width, 580) }}
        initial={{ opacity: 0, y: 12, scale: 0.982 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={SPRING_SNAPPY}
      >
        <header className={styles.drawerHeader}>
          <div className={styles.headerCopy}>
            {title && (
              <h2 id={titleId} className={styles.title}>
                {title}
              </h2>
            )}
            {description && <p className={styles.description}>{description}</p>}
          </div>
          {headerExtra}
          <IconButton size="sm" label="关闭" icon={<X size={16} />} onClick={onClose} />
        </header>
        <div className={styles.drawerBody}>{children}</div>
        {footer && <footer className={styles.drawerFooter}>{footer}</footer>}
      </motion.div>
    </div>,
    document.body,
  );
}