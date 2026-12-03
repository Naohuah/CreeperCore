import { useState } from "react";
import { ChevronDown, Download, Play, RotateCcw, UserPlus } from "lucide-react";

import { formatElapsed, instanceLabel } from "../../lib/format";
import { useAccountSkin } from "../../lib/useAccountSkin";
import { useNow } from "../../lib/useNow";
import { useAppStore } from "../../store";
import { CreeperMark } from "../../components/CreeperMark";
import { SkinHead } from "../../components/SkinCanvas";
import { InstancePicker } from "./InstancePicker";
import styles from "./HomePage.module.css";

export function HomePage() {
  const boot = useAppStore((state) => state.boot);
  const game = useAppStore((state) => state.game);
  const launch = useAppStore((state) => state.launch);
  const showOverlay = useAppStore((state) => state.showOverlay);
  const setAccountDialogOpen = useAppStore((state) => state.setAccountDialogOpen);
  const openDownloads = useAppStore((state) => state.openDownloads);
  const confirmStopGame = useAppStore((state) => state.confirmStopGame);
  const [pickerOpen, setPickerOpen] = useState(false);
  const now = useNow(1000, game.running);

  const account = boot?.config.accounts.find(
    (item) => item.id === boot?.config.activeAccountId,
  );
  const selected = boot?.versions.find(
    (version) => version.id === boot?.config.selectedVersion,
  );
  const skin = useAccountSkin(account);

  if (!boot) return null;

  const launching = game.launching;
  const running = game.running;
  const ready = game.ready;
  const canPick = Boolean(account && selected);

  const mainLabel = launching
    ? "正在启动…"
    : !account
      ? "创建账户"
      : !selected
        ? "安装游戏版本"
        : running
          ? "回到游戏"
          : "进入游戏";

  const mainIcon = launching ? (
    <RotateCcw size={20} className="sl-spin" />
  ) : !account ? (
    <UserPlus size={19} />
  ) : !selected ? (
    <Download size={19} />
  ) : (
    <Play size={20} fill="currentColor" />
  );

  const handleMain = () => {
    if (launching) return;
    if (!account) {
      setAccountDialogOpen(true);
      return;
    }
    if (!selected) {
      openDownloads("game");
      return;
    }
    if (running) {
      showOverlay();
      return;
    }
    void launch(selected.id);
  };

  return (
    <div className={styles.root}>
      <div className={styles.glow} aria-hidden="true" />
      <div className={styles.center}>
        <button
          type="button"
          className={styles.avatar}
          onClick={() => setAccountDialogOpen(true)}
          aria-label={account ? `切换账户：${account.username}` : "创建或登录账户"}
          title={account ? `${account.username} · 点击切换账户` : "创建或登录账户"}
        >
          {account && skin ? (
            <SkinHead skin={skin} size={136} label={account.username} />
          ) : (
            <CreeperMark size={136} className={styles.avatarArt} />
          )}
          {running && <span className={styles.avatarDot} aria-label="游戏运行中" />}
        </button>

        <p className={styles.playerName} title={account?.username ?? "未登录"}>
          {account?.username ?? "未登录"}
        </p>

        <button
          type="button"
          className={styles.play}
          onClick={handleMain}
          disabled={launching}
        >
          {mainIcon}
          {mainLabel}
        </button>

        {canPick && selected ? (
          <div className={styles.metaRow}>
            <button
              type="button"
              className={styles.picker}
              onClick={() => setPickerOpen(true)}
              title="切换实例"
            >
              {instanceLabel(selected.id, selected.inheritsFrom, selected.loader)}
              <ChevronDown size={12} />
            </button>
            {running && game.startedAt && (
              <p className={styles.runningLine}>
                <span className={styles.runningDot} aria-hidden="true" />
                {ready ? "运行中" : "正在启动"} {formatElapsed(game.startedAt, now)}
                <span className={styles.sep}>·</span>
                <button
                  type="button"
                  className={styles.stop}
                  onClick={() => void confirmStopGame()}
                >
                  停止游戏
                </button>
              </p>
            )}
          </div>
        ) : null}
      </div>

      <InstancePicker open={pickerOpen} onClose={() => setPickerOpen(false)} />
    </div>
  );
}