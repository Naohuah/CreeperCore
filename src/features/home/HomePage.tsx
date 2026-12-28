import { useEffect, useState } from "react";
import {
  Boxes,
  Check,
  ChevronDown,
  Download,
  FolderOpen,
  Globe,
  Play,
  Settings2,
  Square,
  Terminal,
  UserPlus,
  X,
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
import type { InstanceEntry, LaunchStageKey } from "../../lib/types";
import { Button, InstanceIcon } from "../../ui";
import { CreeperLoader, CreeperMark } from "../../components/CreeperMark";
import { SkinHead } from "../../components/SkinCanvas";
import { InstancePicker } from "./InstancePicker";
import styles from "./HomePage.module.css";

function inlineStageRank(stage: LaunchStageKey | null, running: boolean, ready: boolean): number {
  if (ready) return 4;
  if (running || stage === "window") return 3;
  if (stage === "spawn") return 2;
  if (stage === "java" || stage === "prepare") return 1;
  return 0;
}

const INLINE_STEPS = ["会话", "准备", "进程", "窗口"] as const;

export function HomePage() {
  const boot = useAppStore((state) => state.boot);
  const game = useAppStore((state) => state.game);
  const dockLayout = useAppStore((state) => state.theme.dockLayout);
  const hasWallpaper = useAppStore((state) => Boolean(state.theme.background));
  const launch = useAppStore((state) => state.launch);
  const cancelLaunch = useAppStore((state) => state.cancelLaunch);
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
  const now = useNow(1000, game.running || game.launching);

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

  // First-run onboarding: crisp architectural checklist
  if (!account || !selected) {
    return (
      <div className={cx(styles.canvas, styles.canvasCenter)}>
        <section className={styles.onboardCard}>
          <div className={styles.onboardHead}>
            <CreeperMark size={44} halo />
            <div className={styles.onboardCopy}>
              <h1 className={styles.onboardTitle}>欢迎使用苦力怕启动器</h1>
              <p className={styles.onboardDesc}>
                完成下面两步即可启动 Minecraft，所有数据均保存在本机。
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
                  支持 Microsoft 正版登录（DPAPI 本地加密存储）与离线档案。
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
                  前往资源中心下载原版、Fabric、Quilt、Forge 或 NeoForge，或在设置指向已有目录。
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

  const activeLaunch = launching || running;
  const stageIndex = inlineStageRank(game.launchStage, running, ready);
  const inlineProgress = ready
    ? 100
    : stageIndex === 3
      ? 84
      : stageIndex === 2
        ? 62
        : stageIndex === 1
          ? 38
          : 18;
  const liveStageText = game.stopping
    ? "正在停止游戏…"
    : game.cancellingLaunch
      ? "正在取消…"
      : ready
        ? "游戏运行中"
        : running
          ? "等待游戏窗口…"
          : game.launchStageLabel ?? "正在准备启动…";

  const handleMain = () => {
    if (activeLaunch) {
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

  const isCentered = dockLayout === "center";

  return (
    <div className={cx(styles.canvas, isCentered ? styles.canvasCenter : styles.canvasGallery)}>
      {/* Targeted bottom horizon scrim only when wallpaper is active — upper artwork stays 100% vivid */}
      {hasWallpaper && !isCentered && <div className={styles.horizonScrim} aria-hidden="true" />}

      {/* Calm editorial studio title when no wallpaper is active in gallery mode */}
      {!hasWallpaper && !isCentered && (
        <div className={styles.editorialStage} aria-hidden="true">
          <span className={styles.editorialKicker}>CREEPER CORE</span>
          <h1 className={styles.editorialTitle}>{label}</h1>
          <p className={styles.editorialMeta}>
            <span>{loaderLabel(selected.loader)}</span>
            {selected.loaderVersion ? <span>{selected.loaderVersion}</span> : null}
            <span>·</span>
            <span className="sl-mono">Minecraft {baseVersion}</span>
            <span>·</span>
            <span>{lastPlayed ? `上次游玩 ${relativeFrom(lastPlayed)}` : "准备就绪"}</span>
          </p>
        </div>
      )}

      <div className={cx(styles.dockRow, isCentered && styles.dockRowCenter)}>
        {/* Unified architectural launch vessel — consistent 14px outer / 9px inner geometry */}
        <section className={styles.console} aria-label="游戏启动控制台">
          {/* Player strip */}
          <button
            type="button"
            className={styles.profileRow}
            onClick={() => setAccountDialogOpen(true)}
            title="点击切换或管理账户"
          >
            <span className={styles.avatarFrame}>
              <SkinHead skin={skin} size={40} label={account.username} />
            </span>
            <span className={styles.profileCopy}>
              <span className={styles.playerName}>{account.username}</span>
              <span className={styles.accountMeta}>
                <span
                  className={cx(
                    styles.accountDot,
                    account.kind === "msa" && styles.accountDotMsa,
                  )}
                  aria-hidden="true"
                />
                <span>{account.kind === "msa" ? "Microsoft 正版" : "离线档案"}</span>
              </span>
            </span>
            <span className={styles.switchTag}>切换</span>
          </button>

          <div className={styles.consoleDivider} aria-hidden="true" />

          {/* Instance selector */}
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
            <ChevronDown size={15} className={styles.instanceChevron} aria-hidden="true" />
          </button>

          {/* Primary tactile play / inline progress morph */}
          <div className={styles.playRow}>
            {activeLaunch ? (
              <>
                <button
                  type="button"
                  className={cx(
                    styles.launchBar,
                    ready && styles.launchBarReady,
                    running && !ready && styles.launchBarWaiting,
                  )}
                  onClick={handleMain}
                  title="点击查看实时启动日志与详情"
                >
                  <span
                    className={styles.launchFill}
                    style={{ width: `${inlineProgress}%` }}
                    aria-hidden="true"
                  />
                  {!ready && <span className={styles.launchBeam} aria-hidden="true" />}
                  <span className={styles.launchBarInner}>
                    <span className={styles.launchEmblem} aria-hidden="true">
                      {ready ? (
                        <Check size={16} strokeWidth={2.6} className={styles.launchReadyCheck} />
                      ) : (
                        <CreeperLoader size={18} label={liveStageText} />
                      )}
                    </span>
                    <span className={styles.launchStatus}>{liveStageText}</span>
                    {game.startedAt && (
                      <span className={cx(styles.launchTimer, "sl-mono")}>
                        {formatElapsed(game.startedAt, now)}
                      </span>
                    )}
                  </span>
                </button>
                {launching ? (
                  <Button
                    size="xl"
                    variant="secondary"
                    className={styles.stopBtn}
                    icon={<X size={15} />}
                    loading={game.cancellingLaunch}
                    onClick={() => void cancelLaunch()}
                    title="取消启动"
                  >
                    取消
                  </Button>
                ) : (
                  <Button
                    size="xl"
                    variant="secondary"
                    className={styles.stopBtn}
                    icon={<Square size={13} />}
                    loading={game.stopping}
                    onClick={() => void confirmStopGame()}
                    title="停止游戏"
                  >
                    停止
                  </Button>
                )}
              </>
            ) : (
              <Button
                size="xl"
                variant="primary"
                className={styles.playBtn}
                icon={<Play size={16} fill="currentColor" />}
                onClick={handleMain}
              >
                进入游戏
              </Button>
            )}
          </div>

          {/* Inline stage telemetry during launch OR quiet utility footer when idle */}
          {activeLaunch ? (
            <div className={styles.launchFooter} role="status" aria-live="polite">
              {ready ? (
                <div className={styles.miniSteps}>
                  <span className={cx(styles.miniStep, styles.miniStepDone)}>
                    <span className={styles.miniDot} aria-hidden="true" />
                    <span>窗口已就绪</span>
                  </span>
                  {game.pid ? (
                    <span className={cx(styles.miniStep, "sl-mono")}>PID {game.pid}</span>
                  ) : null}
                </div>
              ) : (
                <div className={styles.miniSteps} aria-label="启动进度">
                  {INLINE_STEPS.map((stepLabel, idx) => {
                    const done = stageIndex > idx;
                    const active = stageIndex === idx;
                    return (
                      <span
                        key={stepLabel}
                        className={cx(
                          styles.miniStep,
                          done && styles.miniStepDone,
                          active && styles.miniStepActive,
                        )}
                      >
                        <span className={styles.miniDot} aria-hidden="true" />
                        <span>{stepLabel}</span>
                      </span>
                    );
                  })}
                </div>
              )}
              <div className={styles.launchActions}>
                <button
                  type="button"
                  className={styles.footerBtn}
                  onClick={showOverlay}
                  title="查看实时日志"
                >
                  <Terminal size={12} />
                  <span>日志</span>
                </button>
                <button
                  type="button"
                  className={styles.footerBtn}
                  onClick={openGameDir}
                  title="打开游戏目录"
                >
                  <FolderOpen size={12} />
                </button>
              </div>
            </div>
          ) : (
            <div className={styles.utilityRow}>
              <div className={styles.utilityLinks}>
                <button
                  type="button"
                  className={styles.footerBtn}
                  onClick={() => openInstanceDrawer(selected.id)}
                >
                  <Settings2 size={12} />
                  <span>设置</span>
                </button>
                {isModded && (
                  <button
                    type="button"
                    className={styles.footerBtn}
                    onClick={() => navigate("mods")}
                  >
                    <Boxes size={12} />
                    <span>
                      {modsCount !== null ? `模组 ${enabledMods}/${modsCount}` : "模组"}
                    </span>
                  </button>
                )}
                <button type="button" className={styles.footerBtn} onClick={openGameDir}>
                  <FolderOpen size={12} />
                  <span>目录</span>
                </button>
              </div>
              <div className={styles.runtimeMeta}>
                <span>{effectiveJava ? `Java ${effectiveJava}` : "Java 自动"}</span>
                <span aria-hidden="true">·</span>
                <span className="sl-tabular">{formatMemory(effectiveMemory)}</span>
              </div>
            </div>
          )}
        </section>

        {/* Bottom-right companion world resume card — balances gallery horizon */}
        {latestWorld && !activeLaunch && (
          <aside className={styles.worldCard} aria-label="快速继续世界">
            <div className={styles.worldHead}>
              <span className={styles.worldIconWrap} aria-hidden="true">
                <Globe size={14} />
              </span>
              <div className={styles.worldCopy}>
                <span className={styles.worldKicker}>继续上次世界</span>
                <span className={styles.worldName}>{latestWorld.name}</span>
              </div>
            </div>
            <div className={styles.worldFoot}>
              {latestWorld.modified && (
                <span className={styles.worldTime}>{formatRelative(latestWorld.modified)}</span>
              )}
              <Button
                size="sm"
                variant="secondary"
                disabled={launching}
                icon={<Play size={11} fill="currentColor" />}
                onClick={() => void launch(selected.id, latestWorld.name)}
              >
                直达
              </Button>
            </div>
          </aside>
        )}
      </div>

      <InstancePicker open={pickerOpen} onClose={() => setPickerOpen(false)} />
    </div>
  );
}
