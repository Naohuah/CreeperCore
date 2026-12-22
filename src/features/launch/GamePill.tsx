import {
  EllipsisVertical,
  FolderOpen,
  RotateCcw,
  Square,
  Terminal,
  X,
} from "lucide-react";

import { api } from "../../lib/bridge";
import { cx, errorMessage, formatElapsed, instanceLabel } from "../../lib/format";
import { useNow } from "../../lib/useNow";
import { useAppStore } from "../../store";
import { CreeperLoader } from "../../components/CreeperMark";
import { IconButton, InstanceIcon, Menu, MenuItem, MenuSeparator } from "../../ui";
import styles from "./GamePill.module.css";

export function GamePill() {
  const game = useAppStore((state) => state.game);
  const boot = useAppStore((state) => state.boot);
  const showOverlay = useAppStore((state) => state.showOverlay);
  const cancelLaunch = useAppStore((state) => state.cancelLaunch);
  const confirmStopGame = useAppStore((state) => state.confirmStopGame);
  const restartGame = useAppStore((state) => state.restartGame);
  const toast = useAppStore((state) => state.toast);
  const route = useAppStore((state) => state.route);
  const now = useNow(1000, game.running || game.launching);

  if ((!game.running && !game.launching) || game.overlayOpen || route === "home") return null;

  const version = boot?.versions.find((item) => item.id === game.versionId);
  const label = version
    ? instanceLabel(version.id, version.inheritsFrom, version.loader)
    : game.versionId ?? "游戏";
  const isPreparing = game.launching || (game.running && !game.ready);
  const statusText = game.stopping
    ? "正在停止…"
    : game.cancellingLaunch
      ? "正在取消…"
      : game.launching
        ? game.launchStageLabel ?? "准备启动…"
        : game.ready
          ? "运行中"
          : "等待窗口…";

  return (
    <div className={styles.pill} role="status" aria-live="polite">
      <div className={styles.visual}>
        {isPreparing ? (
          <span className={styles.spinnerSlot}>
            <CreeperLoader size={22} label={statusText} />
          </span>
        ) : (
          <InstanceIcon versionId={game.versionId ?? ""} loader={version?.loader} size={34} />
        )}
      </div>
      <div className={styles.copy}>
        <p className={styles.name}>{label}</p>
        <p className={styles.meta}>
          <span className={cx(styles.dot, isPreparing && styles.dotLoading)} />
          <span className={styles.status}>{statusText}</span>
          {game.startedAt && (
            <span className={styles.time}>{formatElapsed(game.startedAt, now)}</span>
          )}
        </p>
      </div>
      <div className={styles.actions}>
        <IconButton
          size="sm"
          label="查看实时日志"
          icon={<Terminal size={14} />}
          onClick={showOverlay}
        />
        {game.launching ? (
          <IconButton
            size="sm"
            label="取消启动"
            disabled={game.cancellingLaunch}
            icon={<X size={15} />}
            onClick={() => void cancelLaunch()}
          />
        ) : (
          <Menu
            trigger={<IconButton size="sm" label="更多" icon={<EllipsisVertical size={15} />} />}
          >
            <MenuItem icon={<Terminal size={15} />} onSelect={showOverlay}>
              查看实时日志
            </MenuItem>
            <MenuItem
              icon={<FolderOpen size={15} />}
              onSelect={() => {
                void api.openPath("game", game.versionId ?? undefined).catch((error) =>
                  toast("error", "无法打开目录", errorMessage(error)),
                );
              }}
            >
              打开游戏目录
            </MenuItem>
            <MenuItem icon={<RotateCcw size={15} />} onSelect={() => void restartGame()}>
              重启游戏
            </MenuItem>
            <MenuSeparator />
            <MenuItem
              danger
              icon={<Square size={15} />}
              disabled={game.stopping}
              onSelect={() => void confirmStopGame()}
            >
              停止游戏
            </MenuItem>
          </Menu>
        )}
      </div>
      {isPreparing && <span className={styles.edgeProgress} aria-hidden="true" />}
    </div>
  );
}
