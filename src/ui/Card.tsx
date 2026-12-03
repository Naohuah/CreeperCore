import type { HTMLAttributes, ReactNode } from "react";

import { cx } from "../lib/format";
import styles from "./Card.module.css";

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  surface?: 1 | 2 | 3;
  padded?: boolean;
  interactive?: boolean;
  flat?: boolean;
  children?: ReactNode;
}

export function Card({
  surface = 1,
  padded = true,
  interactive = false,
  flat = false,
  className,
  children,
  ...props
}: CardProps) {
  return (
    <div
      className={cx(
        styles.card,
        padded && styles.padded,
        surface === 2 && styles.surface2,
        surface === 3 && styles.surface3,
        interactive && styles.interactive,
        flat && styles.flat,
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}
