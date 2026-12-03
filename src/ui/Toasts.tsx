import { CheckCircle2, Info, AlertTriangle, XCircle, X } from "lucide-react";

import { cx } from "../lib/format";
import { useAppStore } from "../store";
import styles from "./Toasts.module.css";

const ICONS = {
  info: Info,
  success: CheckCircle2,
  warning: AlertTriangle,
  error: XCircle,
};

export function Toasts() {
  const toasts = useAppStore((state) => state.toasts);
  const dismiss = useAppStore((state) => state.dismissToast);
  if (toasts.length === 0) return null;
  return (
    <div className={styles.container} role="status" aria-live="polite">
      {toasts.map((toast) => {
        const Icon = ICONS[toast.kind];
        return (
          <div key={toast.id} className={cx(styles.toast, styles[toast.kind])}>
            <Icon size={17} className={styles.icon} />
            <div className={styles.copy}>
              <p className={styles.title}>{toast.title}</p>
              {toast.detail && <p className={styles.detail}>{toast.detail}</p>}
            </div>
            <button
              type="button"
              className={styles.close}
              aria-label="关闭通知"
              onClick={() => dismiss(toast.id)}
            >
              <X size={14} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
