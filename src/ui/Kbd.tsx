import type { ReactNode } from "react";

import { cx } from "../lib/format";
import styles from "./Kbd.module.css";

export function Kbd({ children, className }: { children: ReactNode; className?: string }) {
  return <kbd className={cx(styles.kbd, className)}>{children}</kbd>;
}
