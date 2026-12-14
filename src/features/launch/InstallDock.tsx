import { useEffect, useState } from "react";
import { AlertTriangle, ChevronDown, ChevronUp, X } from "lucide-react";

import { api } from "../../lib/bridge";
import { cx, errorMessage } from "../../lib/format";
import { useAppStore } from "../../store";
import { Button, IconButton, ProgressBar, Spinner } from "../../ui";
import styles from "./InstallDock.module.css";

export function InstallDock() {
  const install = useAppStore((state) => state.install);
  const contentTask = useAppStore((state) => state.contentTask);
  const cancelInstall = useAppStore((state) => state.cancelInstall);
  const toast = useAppStore((state) => state.toast);
  const gameRunning = useAppStore((state) => state.game.running && !state.game.overlayOpen);
  const [hidden, setHidden] = useState(false);
  const [dismissedError, setDismissedError] = useState<string | null>(null);

  const running = Boolean(install?.running) || Boolean(contentTask);
  const error = install?.error ?? null;

  useEffect(() => {
    if (running) {
      setHidden(false);
      setDismissedError(null);
    }
  }, [running, install?.taskId, contentTask]);

  if (!running && (!error || dismissedError === error)) return null;

  const title = contentTask
    ? contentTask.title
    : error
      ? "任务未完成"
      : install?.loader === "fabric"
        ? "正在安装 Fabric"
        : install?.loader === "forge"
          ? "正在安装 Forge"
          : install?.loader === "neoforge"
            ? "正在安装 NeoForge"
            : "正在安装游戏版本";

  const detail = contentTask
    ? contentTask.detail
    : error
      ? error
      : install?.progress
        ? `${install.progress.label} · ${install.progress.phase}`
        : "正在准备下载";

  const percent =
    install?.progress && !error && !contentTask
      ? Math.round(install.progress.percent)
      : null;

  if (hidden && running) {
    return (
      <aside
        className={cx(styles.dock, styles.dockCompact)}
        aria-label="下载任务"
        style={gameRunning ? { bottom: "84px" } : undefined}
      >
        <button
          type="button"
          className={styles.compactBtn}
          onClick={() => setHidden(false)}
          title="展开任务进度"
        >
          <Spinner size={14} />
          <span className={styles.compactTitle}>{title}</span>
          {percent !== null && <span className={styles.percent}>{percent}%</span>}
          <ChevronUp size={15} className={styles.compactArrow} />
        </button>
      </aside>
    );
  }

  return (
    <aside
      className={styles.dock}
      aria-label="下载任务"
      style={gameRunning ? { bottom: "84px" } : undefined}
    >
      <div className={styles.inner}>
        <div className={styles.row}>
          <span className={cx(styles.icon, error && styles.iconError)}>
            {error ? <AlertTriangle size={16} /> : <Spinner size={16} />}
          </span>
          <div className={styles.copy}>
            <p className={styles.title}>{title}</p>
            <p className={styles.detail}>{detail}</p>
          </div>
          {percent !== null && <span className={styles.percent}>{percent}%</span>}
          <IconButton
            size="sm"
            label={running ? "收起任务面板" : "关闭"}
            icon={running ? <ChevronDown size={15} /> : <X size={15} />}
            onClick={() => {
              if (running) setHidden(true);
              else setDismissedError(error);
            }}
          />
        </div>
        {running && (
          <div className={styles.progress}>
            <ProgressBar
              value={install?.progress?.percent ?? 0}
              indeterminate={!install?.progress}
            />
          </div>
        )}
        {error && <p className={styles.errorText}>{error}</p>}
        <div className={styles.actions}>
          <span className={styles.hint}>
            {running ? "可以继续使用其他页面" : "安装失败不会影响已安装的文件"}
          </span>
          {running && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                if (contentTask) {
                  void api.cancelModrinthInstall().catch((reason) =>
                    toast("error", "取消失败", errorMessage(reason)),
                  );
                } else {
                  void cancelInstall();
                }
              }}
            >
              取消
            </Button>
          )}
        </div>
      </div>
    </aside>
  );
}