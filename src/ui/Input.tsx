import {
  forwardRef,
  type InputHTMLAttributes,
  type ReactNode,
  type TextareaHTMLAttributes,
} from "react";
import { Search, X } from "lucide-react";

import { cx } from "../lib/format";
import styles from "./Input.module.css";

export interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "size"> {
  icon?: ReactNode;
  invalid?: boolean;
  size?: "md" | "lg";
  trailing?: ReactNode;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { icon, invalid = false, size = "md", trailing, className, ...props },
  ref,
) {
  return (
    <label
      className={cx(
        styles.field,
        size === "lg" && styles.lg,
        invalid && styles.invalid,
        className,
      )}
    >
      {icon && <span className={styles.leading}>{icon}</span>}
      <input ref={ref} {...props} />
      {trailing && <span className={styles.trailing}>{trailing}</span>}
    </label>
  );
});

export interface SearchInputProps extends Omit<InputProps, "icon" | "type"> {
  onClear?: () => void;
}

export function SearchInput({ value, onClear, ...props }: SearchInputProps) {
  const showClear = typeof value === "string" && value.length > 0 && Boolean(onClear);
  return (
    <Input
      type="search"
      value={value}
      icon={<Search size={15} />}
      trailing={
        showClear ? (
          <button
            type="button"
            className={styles.clearButton}
            aria-label="清除搜索"
            onClick={onClear}
          >
            <X size={13} />
          </button>
        ) : undefined
      }
      {...props}
    />
  );
}

export const Textarea = forwardRef<
  HTMLTextAreaElement,
  TextareaHTMLAttributes<HTMLTextAreaElement>
>(function Textarea({ className, ...props }, ref) {
  return <textarea ref={ref} className={cx(styles.textarea, className)} {...props} />;
});

export function FieldHint({ children, error = false }: { children: ReactNode; error?: boolean }) {
  return <p className={error ? styles.error : styles.hint}>{children}</p>;
}