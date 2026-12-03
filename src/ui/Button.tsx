import { type ButtonHTMLAttributes, type ReactNode } from "react";

import { cx } from "../lib/format";
import { Spinner } from "./Progress";
import styles from "./Button.module.css";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "soft" | "danger";
export type ButtonSize = "sm" | "md" | "lg" | "xl";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: ReactNode;
  iconRight?: ReactNode;
  full?: boolean;
}

export function Button({
  variant = "secondary",
  size = "md",
  loading = false,
  icon,
  iconRight,
  full = false,
  className,
  children,
  disabled,
  type = "button",
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cx(styles.button, styles[variant], styles[size], full && styles.full, className)}
      disabled={disabled || loading}
      {...props}
    >
      {loading ? (
        <span className={styles.icon}>
          <Spinner size={14} />
        </span>
      ) : (
        icon && <span className={styles.icon}>{icon}</span>
      )}
      {children}
      {iconRight && <span className={cx(styles.icon, styles.iconRight)}>{iconRight}</span>}
    </button>
  );
}

export type IconButtonVariant = "ghost" | "soft" | "solid" | "danger";

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  icon: ReactNode;
  variant?: IconButtonVariant;
  size?: "sm" | "md" | "lg";
}

export function IconButton({
  label,
  icon,
  variant = "ghost",
  size = "md",
  className,
  type = "button",
  ...props
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={cx(
        styles.iconButton,
        styles[`icon${size === "sm" ? "Sm" : size === "lg" ? "Lg" : "Md"}`],
        styles[`icon${variant === "ghost" ? "Ghost" : variant === "soft" ? "Soft" : variant === "solid" ? "Solid" : "Danger"}`],
        className,
      )}
      {...props}
    >
      {icon}
    </button>
  );
}