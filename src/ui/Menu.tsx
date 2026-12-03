import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactElement,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";

import { cx } from "../lib/format";
import { useAnchoredPopover, type PopoverAlign } from "./popover";
import styles from "./Menu.module.css";

const MenuCloseContext = createContext<() => void>(() => undefined);

export function Menu({
  trigger,
  children,
  align = "end",
  className,
}: {
  trigger: ReactElement;
  children: ReactNode;
  align?: PopoverAlign;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const { triggerRef, panelRef, style } = useAnchoredPopover<HTMLSpanElement>(open, setOpen, align);

  useEffect(() => {
    if (!open) return;
    const frame = window.requestAnimationFrame(() => {
      panelRef.current?.focus();
      panelRef.current
        ?.querySelector<HTMLElement>('[role="menuitem"]:not(:disabled)')
        ?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [open, panelRef]);

  const onKeyDown = (event: React.KeyboardEvent) => {
    const items = Array.from(
      panelRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)') ?? [],
    );
    const index = items.indexOf(document.activeElement as HTMLElement);
    if (event.key === "ArrowDown") {
      event.preventDefault();
      items[(index + 1) % items.length]?.focus();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      items[(index - 1 + items.length) % items.length]?.focus();
    } else if (event.key === "Home") {
      event.preventDefault();
      items[0]?.focus();
    } else if (event.key === "End") {
      event.preventDefault();
      items[items.length - 1]?.focus();
    } else if (event.key === "Tab") {
      setOpen(false);
    }
  };

  return (
    <span
      ref={triggerRef}
      className={cx(styles.wrap, className)}
      onClick={() => setOpen((current) => !current)}
    >
      {trigger}
      {open &&
        createPortal(
          <MenuCloseContext.Provider value={() => setOpen(false)}>
            <div
              ref={panelRef}
              className={styles.panel}
              style={style}
              role="menu"
              tabIndex={-1}
              onKeyDown={onKeyDown}
            >
              {children}
            </div>
          </MenuCloseContext.Provider>,
          document.body,
        )}
    </span>
  );
}

export function MenuItem({
  icon,
  children,
  hint,
  danger = false,
  disabled = false,
  selected = false,
  onSelect,
}: {
  icon?: ReactNode;
  children: ReactNode;
  hint?: string;
  danger?: boolean;
  disabled?: boolean;
  selected?: boolean;
  onSelect: () => void;
}) {
  const close = useContext(MenuCloseContext);
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      className={cx(styles.item, danger && styles.danger, selected && styles.selected)}
      onClick={(event) => {
        event.stopPropagation();
        close();
        onSelect();
      }}
    >
      {icon && <span className={styles.itemIcon}>{icon}</span>}
      <span className={styles.itemLabel}>{children}</span>
      {hint && <span className={styles.itemHint}>{hint}</span>}
    </button>
  );
}

export function MenuSeparator() {
  return <div className={styles.separator} role="separator" />;
}

export function MenuHeading({ children }: { children: ReactNode }) {
  return <div className={styles.heading}>{children}</div>;
}
