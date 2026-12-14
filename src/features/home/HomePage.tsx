import { useEffect, useState } from "react";
import {
  Boxes,
  Check,
  ChevronDown,
  Download,
  FolderOpen,
  Globe,
  Play,
  RotateCcw,
  Settings2,
  Square,
  UserPlus,
} from "lucide-react";

import { api } from "../../lib/bridge";
import {
  cx,
  errorMessage,
  formatElapsed,
  formatMemory,
  formatRelative,
  instanceLabel,
  loaderLabel,
  relativeFrom,
} from "../../lib/format";
import { useLocalData } from "../../lib/history";
import { useAccountSkin } from "../../lib/useAccountSkin";
import { useNow } from "../../lib/useNow";
import { useAppStore } from "../../store";
import type { InstanceEntry } from "../../lib/types";
import { Button, InstanceIcon } from "../../ui";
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
  const openInstanceDrawer = useAppStore((state) => state.openInstanceDrawer);
  const openDownloads = useAppStore((state) => state.openDownloads);
  const navigate = useAppStore((state) => state.navigate);
  const confirmStopGame = useAppStore((state) => state.confirmStopGame);
  const toast = useAppStore((state) => state.toast);

  const { history } = useLocalData();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [latestWorld, setLatestWorld] = useState<InstanceEntry | null>(null);
  const now = useNow(1000, game.running);

  const versions = boot?.versions ?? [];
  const account = boot?.config.accounts.find(
    (item) => item.id === boot?.config.activeAccountId,
  );
  const selected =
    versions.find((version) => version.id === boot?.config.selectedVersion) ??
    versions[0] ??
    null;
  const skin = useAccountSkin(account);
  const selectedId = selected?.id ?? null;

  useEffect(() => {
    if (!selectedId) {
      setLatestWorld(null);
      return;
    }
    let active = true;
    void api
      .listInstanceEntries(selectedId, "saves")
      .then((entries) => {
        if (!active) return;
        const dirs = entries
          .filter((entry) => entry.isDir)
          .sort((a, b) => (b.modified ?? "").localeCompare(a.modified ?? ""));
        setLatestWorld(dirs[0] ?? null);
      })
      .catch(() => {
        if (active) setLatestWorld(null);
      });
    return () => {
      active = false;
    };
  }, [selectedId]);

  if (!boot) return null;

  const launching = game.launching;
  const running = game.running;
  const ready = game.ready;

  // 首次运行（未创建账户或尚未安装任何版本）保持清晰的两步向导
  if (!account || !selected) {
    return (
      <div className={styles.stage}>
        <section className={styles.onboardCard}>
          <div className={styles.onboardHead}>
            <CreeperMark size={52} halo />
            <div className={styles.onboardCopy}>
              <h1 className={styles.onboardTitle}>欢迎使用苦力怕启动器</h1>
              <p className={styles.onboardDesc}>
                本地优先的 Minecraft 启动器。完成下面两步即可开始游玩。
              </p>
            </div>
          </div>

          <div className={styles.stepList}>
            <div className={cx(styles.stepItem, Boolean(account) && styles.stepDone)}>
              <span className={styles.stepNum}>{account ? <Check size={14} /> : "1"}</span>
              <div className={styles.stepInfo}>
                <p className={styles.stepTitle}>
                  {account ? `已登录玩家：${account.username}` : "创建或登录玩家账户"}
                </p>
                <p className={styles.stepSub}>
                  支持 Microsoft 正版登录与离线账户，随时可在左下角切换。
                </p>
              </div>
              {!account && (
                <Button
                  variant="primary"
                  size="sm"
                  icon={<UserPlus size={14} />}
                  onClick={() => setAccountDialogOpen(true)}
                >
                  添加账户
                </Button>
              )}
            </div>

            <div className={cx(styles.stepItem, Boolean(selected) && styles.stepDone)}>
              <span className={styles.stepNum}>{selected ? <Check size={14} /> : "2"}</span>
              <div className={styles.stepInfo}>
                <p className={styles.stepTitle}>
                  {selected
                    ? `已就绪实例：${instanceLabel(selected.id, selected.inheritsFrom, selected.loader)}`
                    : "安装一个游戏版本"}
                </p>
                <p className={styles.stepSub}>
                  前往资源中心下载原版、Fabric、Forge 或 NeoForge，也可在设置指向已有目录。
                </p>
              </div>
              {!selected && (
                <div className={styles.stepActions}>
                  <Button
                    variant={account ? "primary" : "secondary"}
                    size="sm"
                    icon={<Download size={14} />}
                    onClick={() => openDownloads("game")}
                  >
                    安装版本
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => navigate("settings")}>
                    已有目录
                  </Button>
                </div>
              )}
            </div>
          </div>
        </section>
      </div>
    );
  }

  const label = instanceLabel(selected.id, selected.inheritsFrom, selected.loader);
  const baseVersion = selected.inheritsFrom ?? selected.id;
  const isModded = selected.loader !== "vanilla" && selected.loader !== "unknown";
  const versionSettings = boot.config.versionSettings?.[selected.id];
  const effectiveMemory = versionSettings?.memoryMb ?? boot.config.memoryMb;
  const effectiveJava = selected.javaMajor ?? boot.selectedJava?.major ?? null;
  const lastPlayed = history[selected.id]?.lastPlayedAt ?? null;
  const modsCount =
    boot.config.selectedVersion === selected.id ? boot.mods.length : null;
  const enabledMods =
    boot.config.selectedVersion === selected.id
      ? boot.mods.filter((item) => item.enabled).length
      : null;

  const mainLabel = launching
    ? "正在启动…"
    : running
      ? "回到游戏"
      : "进入游戏";

  const handleMain = () => {
    if (launching) return;
    if (running) {
      showOverlay();
      return;
    }
    void launch(selected.id);
  };

  const openGameDir = () => {
    void api
      .openPath("game", selected.id)
      .catch((error) => toast("error", "无法打开游戏目录", errorMessage(error)));
  };

  return (
    <div className={styles.stage}>
      <section className={styles.hubStage} aria-label="游戏启动面板">
        {/* 简洁玩家头像 + 玩家名（无外框，直接融入背景/壁纸） */}
        <button
          type="button"
          className={styles.profileBtn}
          onClick={() => setAccountDialogOpen(true)}
          title="点击切换或管理账户"
        >
          <span className={styles.avatarFrame}>
            <SkinHead skin={skin} size={76} label={account.username} />
          </span>
          <span className={styles.playerName}>{account.username}</span>
          <span className={styles.accountBadge}>
            <span
              className={cx(
                styles.accountDot,
                account.kind === "msa" && styles.accountDotMsa,
              )}
              aria-hidden="true"
            />
            {account.kind === "msa" ? "正版账户" : "离线账户"}
            <span className={styles.switchHint}>切换</span>
          </span>
        </button>

        {/* 实例选择 + 主启动按钮 */}
        <div className={styles.controls}>
          <button
            type="button"
            className={styles.instanceRow}
            onClick={() => setPickerOpen(true)}
            title="点击切换默认启动实例"
          >
            <InstanceIcon versionId={selected.id} loader={selected.loader} size={36} />
            <span className={styles.instanceCopy}>
              <span className={styles.instanceName}>{label}</span>
              <span className={styles.instanceMeta}>
                <span>{loaderLabel(selected.loader)}</span>
                {selected.loaderVersion ? <span>{selected.loaderVersion}</span> : null}
                <span aria-hidden="true">·</span>
                <span className="sl-mono">{baseVersion}</span>
              </span>
            </span>
            <span className={styles.instanceSwitch}>
              切换实例
              <ChevronDown size={14} />
            </span>
          </button>

          <div className={styles.playRow}>
            <Button
              size="xl"
              variant="primary"
              className={styles.playBtn}
              icon={
                launching ? (
                  <RotateCcw size={18} className="sl-spin" />
                ) : (
                  <Play size={18} fill="currentColor" />
                )
              }
              disabled={launching}
              onClick={handleMain}
            >
              {mainLabel}
            </Button>
            {running && (
              <Button
                size="xl"
                variant="secondary"
                icon={<Square size={15} />}
                onClick={() => void confirmStopGame()}
                title="强制停止游戏"
              >
                停止
              </Button>
            )}
          </div>

          {running && game.startedAt ? (
            <div className={styles.runningStrip} role="status">
              <span className={styles.runningDot} aria-hidden="true" />
              <span className={styles.runningText}>
                {ready ? "游戏运行中" : "等待窗口就绪"}
              </span>
              <span className={cx(styles.runningTime, "sl-mono")}>
                {formatElapsed(game.startedAt, now)}
              </span>
              <button type="button" className={styles.runningLink} onClick={showOverlay}>
                查看启动日志
              </button>
            </div>
          ) : (
            <div className={styles.quickLinks}>
              <button
                type="button"
                className={styles.quickLink}
                onClick={() => openInstanceDrawer(selected.id)}
              >
                <Settings2 size={13} />
                <span>实例设置</span>
              </button>
              {isModded && (
                <button
                  type="button"
                  className={styles.quickLink}
                  onClick={() => navigate("mods")}
                >
                  <Boxes size={13} />
                  <span>
                    {modsCount !== null ? `模组 (${enabledMods}/${modsCount})` : "管理模组"}
                  </span>
                </button>
              )}
              <button type="button" className={styles.quickLink} onClick={openGameDir}>
                <FolderOpen size={13} />
                <span>游戏目录</span>
              </button>
            </div>
          )}
        </div>

        {/* 底部一行运行时参数 */}
        <div className={styles.metaFoot}>
          <span>{effectiveJava ? `Java ${effectiveJava}` : "Java 自动"}</span>
          <span aria-hidden="true">·</span>
          <span className="sl-tabular">{formatMemory(effectiveMemory)}</span>
          <span aria-hidden="true">·</span>
          <span>{lastPlayed ? `上次游玩 ${relativeFrom(lastPlayed)}` : "尚未启动过"}</span>
        </div>
      </section>

      {latestWorld && !running && (
        <div className={styles.worldPill}>
          <Globe size={14} className={styles.worldIcon} aria-hidden="true" />
          <span className={styles.worldName}>{latestWorld.name}</span>
          {latestWorld.modified && (
            <span className={styles.worldTime}>{formatRelative(latestWorld.modified)}</span>
          )}
          <Button
            size="sm"
            variant="secondary"
            disabled={launching}
            icon={<Play size={12} fill="currentColor" />}
            onClick={() => void launch(selected.id, latestWorld.name)}
          >
            直达世界
          </Button>
        </div>
      )}

      <InstancePicker open={pickerOpen} onClose={() => setPickerOpen(false)} />
    </div>
  );
}
