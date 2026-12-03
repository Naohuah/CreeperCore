import { PanelLeft } from "lucide-react";

import {
  closeWindow,
  minimizeWindow,
  toggleMaximizeWindow,
} from "../../lib/bridge";
import { cx } from "../../lib/format";
import { useAppStore } from "../../store";
import { CreeperMark } from "../../components/CreeperMark";
import { IconButton } from "../../ui";
import styles from "./Titlebar.module.css";

const APP_VERSION = "0.1.7";

export function Titlebar() {
  const sidebarCollapsed = useAppStore((state) => state.sidebarCollapsed);
  const setSidebarCollapsed = useAppStore((state) => state.setSidebarCollapsed);

  return (
    <header className={styles.bar} data-tauri-drag-region data-drag-region>
      <div className={styles.brand}>
        <CreeperMark size={20} />
        <span className={styles.name}>苦力怕启动器</span>
        <span className={styles.version}>v{APP_VERSION}</span>
      </div>
      <IconButton
        size="sm"
        className={styles.collapseToggle}
        label={sidebarCollapsed ? "展开导航" : "收起导航"}
        icon={<PanelLeft size={16} />}
        onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
      />
      <div className={styles.drag} data-tauri-drag-region data-drag-region />
      <div className={styles.controls}>
        <button
          type="button"
          className={styles.control}
          aria-label="最小化"
          onClick={() => void minimizeWindow()}
        >
          <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
            <rect x="1" y="4.6" width="8" height="1" fill="currentColor" />
          </svg>
        </button>
        <button
          type="button"
          className={styles.control}
          aria-label="最大化"
          onClick={() => void toggleMaximizeWindow()}
        >
          <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
            <rect x="1.5" y="1.5" width="7" height="7" fill="none" stroke="currentColor" />
          </svg>
        </button>
        <button
          type="button"
          className={cx(styles.control, styles.close)}
          aria-label="关闭"
          onClick={() => void closeWindow()}
        >
          <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
            <path d="M1.6 1.6 L8.4 8.4 M8.4 1.6 L1.6 8.4" stroke="currentColor" />
          </svg>
        </button>
      </div>
    </header>
  );
}
