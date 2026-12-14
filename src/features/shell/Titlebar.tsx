import { useEffect, useState } from "react";
import { Activity, Moon, Sun } from "lucide-react";

import {
  closeWindow,
  isTauri,
  minimizeWindow,
  toggleMaximizeWindow,
} from "../../lib/bridge";
import { cx } from "../../lib/format";
import { useAppStore } from "../../store";
import { IconButton } from "../../ui";
import styles from "./Titlebar.module.css";

export function Titlebar() {
  const setDiagnosticsOpen = useAppStore((state) => state.setDiagnosticsOpen);
  const diagnostics = useAppStore((state) => state.boot?.diagnostics);
  const theme = useAppStore((state) => state.theme);
  const setTheme = useAppStore((state) => state.setTheme);
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    if (!isTauri()) return;
    let active = true;
    let unlisten: (() => void) | undefined;
    void (async () => {
      try {
        const { getCurrentWindow } = await import("@tauri-apps/api/window");
        const win = getCurrentWindow();
        if (active) setMaximized(await win.isMaximized());
        unlisten = await win.onResized(async () => {
          if (active) setMaximized(await win.isMaximized());
        });
      } catch {
        // window handle unavailable outside desktop shell
      }
    })();
    return () => {
      active = false;
      unlisten?.();
    };
  }, []);

  const isDark =
    theme.mode === "dark" ||
    (theme.mode === "system" &&
      typeof document !== "undefined" &&
      document.documentElement.dataset.theme === "dark");

  const issuesCount =
    diagnostics?.items.filter((item) => item.severity === "error" || item.severity === "warn")
      .length ?? 0;

  return (
    <header className={styles.bar} data-tauri-drag-region data-drag-region>
      <div className={styles.drag} data-tauri-drag-region data-drag-region />

      <div className={styles.tools}>
        {diagnostics && (
          <button
            type="button"
            className={cx(
              styles.healthBtn,
              issuesCount > 0 && styles.healthWarn,
              diagnostics.level === "danger" && styles.healthDanger,
            )}
            onClick={() => setDiagnosticsOpen(true)}
            aria-label={issuesCount > 0 ? `运行检查：${issuesCount} 项需关注` : "运行检查：环境正常"}
            title="运行环境与依赖检查 (Creeper Sense)"
          >
            <Activity size={13} />
            <span>{issuesCount > 0 ? `${issuesCount} 项提醒` : "环境就绪"}</span>
          </button>
        )}
        <IconButton
          size="sm"
          className={styles.themeBtn}
          label={isDark ? "切换到晨光浅色" : "切换到深林深色"}
          icon={isDark ? <Sun size={15} /> : <Moon size={15} />}
          onClick={() => setTheme({ mode: isDark ? "light" : "dark" })}
        />
      </div>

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
          aria-label={maximized ? "向下还原" : "最大化"}
          onClick={() => void toggleMaximizeWindow()}
        >
          {maximized ? (
            <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
              <path
                d="M2.5 3.5V8H7V3.5H2.5ZM4 2H8.5V6.5H7.5V3H4V2Z"
                fill="none"
                stroke="currentColor"
                strokeWidth="0.9"
              />
            </svg>
          ) : (
            <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
              <rect x="1.5" y="1.5" width="7" height="7" fill="none" stroke="currentColor" />
            </svg>
          )}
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
