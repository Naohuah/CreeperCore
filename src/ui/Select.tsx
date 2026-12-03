import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";

import { cx } from "../lib/format";
import { useAnchoredPopover } from "./popover";
import styles from "./Select.module.css";

export interface SelectOption {
  value: string;
  label: string;
  icon?: ReactNode;
  hint?: string;
  disabled?: boolean;
}

export interface SelectProps {
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  size?: "md" | "lg";
  disabled?: boolean;
  className?: string;
  ariaLabel?: string;
  minWidth?: number;
}

export function Select({
  value,
  onChange,
  options,
  placeholder = "请选择",
  size = "md",
  disabled = false,
  className,
  ariaLabel,
  minWidth,
}: SelectProps) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const { triggerRef, panelRef, style } = useAnchoredPopover<HTMLButtonElement>(open, setOpen, "start");
  const selected = options.find((option) => option.value === value);

  useEffect(() => {
    if (!open) return;
    const index = options.findIndex((option) => option.value === value && !option.disabled);
    setActive(index >= 0 ? index : options.findIndex((option) => !option.disabled));
    const frame = window.requestAnimationFrame(() => panelRef.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [open, options, value, panelRef]);

  const choose = (option: SelectOption) => {
    if (option.disabled) return;
    onChange(option.value);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const move = (delta: number) => {
    if (options.length === 0) return;
    setActive((current) => {
      let next = current;
      for (let step = 0; step < options.length; step += 1) {
        next = (next + delta + options.length) % options.length;
        if (!options[next].disabled) return next;
      }
      return current;
    });
  };

  const onListKey = (event: React.KeyboardEvent) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      move(1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      move(-1);
    } else if (event.key === "Home") {
      event.preventDefault();
      setActive(Math.max(0, options.findIndex((option) => !option.disabled)));
    } else if (event.key === "End") {
      event.preventDefault();
      const reversed = [...options].reverse();
      const found = reversed.find((option) => !option.disabled);
      setActive(found ? options.indexOf(found) : 0);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      const option = options[active];
      if (option) choose(option);
    } else if (event.key === "Tab") {
      setOpen(false);
    }
  };

  return (
    <div className={cx(styles.wrap, className)} style={minWidth ? { minWidth } : undefined}>
      <button
        ref={triggerRef}
        type="button"
        className={cx(styles.trigger, size === "lg" && styles.lg)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => setOpen((current) => !current)}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            setOpen(true);
          }
        }}
      >
        <span className={cx(styles.value, !selected && styles.placeholder)}>
          {selected?.icon}
          {selected?.label ?? placeholder}
        </span>
        <ChevronDown size={14} className={styles.chevron} />
      </button>
      {open &&
        createPortal(
          <div
            ref={panelRef}
            className={styles.panel}
            style={style}
            role="listbox"
            tabIndex={-1}
            aria-label={ariaLabel}
            aria-activedescendant={options[active] ? `select-${active}` : undefined}
            onKeyDown={onListKey}
          >
            {options.map((option, index) => (
              <button
                key={option.value}
                id={`select-${index}`}
                type="button"
                role="option"
                aria-selected={option.value === value}
                disabled={option.disabled}
                data-active={index === active}
                className={styles.option}
                onMouseEnter={() => setActive(index)}
                onClick={() => choose(option)}
              >
                {option.icon}
                <span className={styles.optionLabel}>{option.label}</span>
                {option.hint && <span className={styles.optionHint}>{option.hint}</span>}
                {option.value === value && <Check size={14} className={styles.check} />}
              </button>
            ))}
          </div>,
          document.body,
        )}
    </div>
  );
}
