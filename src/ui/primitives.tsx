import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cx } from "../lib/format";

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
type ButtonSize = "sm" | "md";

export function CCButton({
  variant = "secondary",
  size = "md",
  icon,
  className,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: ReactNode;
}) {
  return (
    <button
      type="button"
      className={cx("cc-button", `cc-button-${variant}`, `cc-button-${size}`, className)}
      {...props}
    >
      {icon}
      {children}
    </button>
  );
}

export function CCCard({
  children,
  className,
  interactive = false,
}: {
  children: ReactNode;
  className?: string;
  interactive?: boolean;
}) {
  return (
    <div className={cx("cc-card", interactive && "cc-card-interactive", className)}>
      {children}
    </div>
  );
}

export function CCPageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <header className="cc-page-header">
      <div className="cc-page-heading">
        {eyebrow && <span className="cc-eyebrow">{eyebrow}</span>}
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {actions && <div className="cc-page-actions">{actions}</div>}
    </header>
  );
}

export function CCSegmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (value: T) => void;
  label?: string;
}) {
  return (
    <div className="cc-segmented" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          type="button"
          key={option.value}
          className={cx(option.value === value && "is-active")}
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function CCTabs<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (value: T) => void;
}) {
  return (
    <nav className="cc-tabs" aria-label="内容分类">
      {options.map((option) => (
        <button
          type="button"
          key={option.value}
          className={cx(option.value === value && "is-active")}
          aria-current={option.value === value ? "page" : undefined}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </nav>
  );
}

export function CCBadge({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: "neutral" | "accent" | "warn";
}) {
  return <span className={cx("cc-badge", `cc-badge-${tone}`)}>{children}</span>;
}

export function CCEntityRow({
  leading,
  title,
  meta,
  trailing,
  onClick,
}: {
  leading?: ReactNode;
  title: ReactNode;
  meta?: ReactNode;
  trailing?: ReactNode;
  onClick?: () => void;
}) {
  const content = (
    <>
      {leading && <span className="cc-entity-leading">{leading}</span>}
      <span className="cc-entity-copy">
        <strong>{title}</strong>
        {meta && <small>{meta}</small>}
      </span>
      {trailing && <span className="cc-entity-trailing">{trailing}</span>}
    </>
  );

  return onClick ? (
    <button type="button" className="cc-entity cc-entity-clickable" onClick={onClick}>
      {content}
    </button>
  ) : (
    <div className="cc-entity">{content}</div>
  );
}

export function CCToolbar({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return <div className={cx("cc-toolbar", className)}>{children}</div>;
}


export function CCSwitch({
  checked,
  onChange,
  label,
  disabled = false,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className={cx("cc-switch", checked && "is-on")}
      disabled={disabled}
      onClick={() => onChange(!checked)}
    >
      <span />
    </button>
  );
}
