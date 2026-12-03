import { cx } from "../lib/format";
import styles from "./Slider.module.css";

export function Slider({
  value,
  onChange,
  min = 0,
  max = 100,
  step = 1,
  format,
  label,
  className,
  disabled = false,
}: {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  format?: (value: number) => string;
  label?: string;
  className?: string;
  disabled?: boolean;
}) {
  const percent = max === min ? 0 : ((value - min) / (max - min)) * 100;
  return (
    <div className={cx(styles.wrap, className)}>
      <input
        type="range"
        className={styles.input}
        style={{ "--fill": `${Math.max(0, Math.min(100, percent))}%` } as React.CSSProperties}
        value={value}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        aria-label={label}
        onChange={(event) => onChange(Number(event.target.value))}
      />
      {format && <span className={styles.value}>{format(value)}</span>}
    </div>
  );
}
