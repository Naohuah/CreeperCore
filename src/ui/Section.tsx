import type { ReactNode } from "react";

import { cx } from "../lib/format";
import styles from "./Section.module.css";

export function Section({
  title,
  description,
  action,
  children,
  className,
  id,
}: {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <section className={cx(styles.section, className)} id={id}>
      <header className={styles.header}>
        <div className={styles.copy}>
          <h2 className={styles.title}>{title}</h2>
          {description && <span className={styles.description}>{description}</span>}
        </div>
        {action && <div className={styles.action}>{action}</div>}
      </header>
      <div className={styles.body}>{children}</div>
    </section>
  );
}
