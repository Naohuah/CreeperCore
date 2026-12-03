import type { ReactNode } from "react";
import { ChevronLeft } from "lucide-react";

import { cx } from "../lib/format";
import { IconButton } from "./Button";
import styles from "./PageHeader.module.css";

export function PageHeader({
  title,
  description,
  actions,
  badge,
  onBack,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  badge?: ReactNode;
  onBack?: () => void;
  className?: string;
}) {
  return (
    <header className={cx(styles.header, className)}>
      <div className={styles.copy}>
        <div className={styles.titleRow}>
          {onBack && (
            <IconButton
              className={styles.back}
              label="返回"
              icon={<ChevronLeft size={18} />}
              onClick={onBack}
            />
          )}
          <h1 className={styles.title}>{title}</h1>
          {badge}
        </div>
        {description && <p className={styles.description}>{description}</p>}
      </div>
      {actions && <div className={styles.actions}>{actions}</div>}
    </header>
  );
}
