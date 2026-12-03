import { FolderOpen, Play, Square, RotateCcw, EllipsisVertical } from "lucide-react";

import { api } from "../../lib/bridge";
import { errorMessage, formatElapsed, instanceLabel } from "../../lib/format";
import { useNow } from "../../lib/useNow";
import { useAppStore } from "../../store";
import { IconButton, InstanceIcon, Menu, MenuItem, MenuSeparator } from "../../ui";
import styles from "./GamePill.module.css";

export function GamePill() {
  const game = useAppStore((state) => state.game);
  const boot = useAppStore((state) => state.boot);
  const showOverlay = useAppStore((state) => state.showOverlay);
  const confirmStopGame = useAppStore((state) => state.confirmStopGame);
  const restartGame = useAppStore((state) => state.restartGame);
  const toast = useAppStore((state) => state.toast);
  const route = useAppStore((state) => state.route);
  const now = useNow(1000, game.running);

  if (!game.running || game.overlayOpen || route === "home") return null;
  const version = boot?.versions.find((item) => item.id === game.versionId);
  const label = version
    ? instanceLabel(version.id, version.inheritsFrom, version.loader)
    : game.versionId ?? "游戏";

  return (
    <div className={styles.pill}>
      <InstanceIcon versionId={game.versionId ?? ""} loader={version?.loader} size={34} />
      <div className={styles.copy}>
        <p className={styles.name}>{label}</p>
        <p className={styles.meta}>
          <span className={styles.dot} />
          {game.stopping ? "正在停止…" : "运行中"}
          {game.startedAt && <span className={styles.time}>{formatElapsed(game.startedAt, now)}</span>}
        </p>
      </div>
      <div className={styles.actions}>
        <IconButton
          size="sm"
          label="回到游戏"
          icon={<Play size={15} fill="currentColor" />}
          onClick={showOverlay}
        />
        <Menu
          trigger={<IconButton size="sm" label="更多" icon={<EllipsisVertical size={15} />} />}
        >
          <MenuItem icon={<Play size={15} />} onSelect={showOverlay}>
            打开启动面板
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
      </div>
    </div>
  );
}