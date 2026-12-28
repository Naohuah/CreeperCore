import type { ReactNode, RefObject } from "react";
import { motion } from "framer-motion";
import {
  Boxes,
  ChevronDown,
  FolderOpen,
  Globe,
  Play,
  Settings2,
} from "lucide-react";

import { SPRING_FLUID } from "../../components/MotionKit";
import { SkinHead } from "../../components/SkinCanvas";
import { cx, formatMemory, loaderLabel } from "../../lib/format";
import type { AccountProfile, InstanceEntry, PageId, VersionSummary } from "../../lib/types";
import { InstanceIcon } from "../../ui";
import { InstancePicker } from "./InstancePicker";
import styles from "./HomePage.module.css";

export interface HomeViewProps {
  account: AccountProfile;
  skin: string | null;
  selected: VersionSummary;
  versionsCount: number;
  label: string;
  baseVersion: string;
  isModded: boolean;
  effectiveMemory: number;
  effectiveJava: number | null;
  lastPlayedLabel: string;
  modsSummary: string;
  latestWorld: InstanceEntry | null;
  activeLaunch: boolean;
  pickerOpen: boolean;
  pickerAnchorRef: RefObject<HTMLButtonElement | null>;
  onTogglePicker: () => void;
  onClosePicker: () => void;
  onOpenAccount: () => void;
  onLaunch: () => void;
  onQuickPlay: (worldName: string) => void;
  onNavigate: (page: PageId) => void;
  onOpenInstanceDrawer: () => void;
  onOpenGameDir: () => void;
  renderRibbon: (compact?: boolean) => ReactNode;
}

function accountSubtitle(account: AccountProfile, style: "long" | "short"): string {
  if (account.kind === "msa") {
    return style === "long" ? "Microsoft 正版账户 · 皮肤已同步" : "正版账户";
  }
  if (account.kind === "authlib") {
    const server = account.serverName ? ` · ${account.serverName}` : "";
    return style === "long" ? `外置登录账户${server}` : `外置${server}`;
  }
  return style === "long" ? "离线档案 · 本地存储" : "离线档案";
}

export function HomeObsidian(props: HomeViewProps) {
  const {
    selected,
    versionsCount,
    label,
    baseVersion,
    isModded,
    effectiveMemory,
    effectiveJava,
    lastPlayedLabel,
    modsSummary,
    latestWorld,
    activeLaunch,
    pickerOpen,
    pickerAnchorRef,
    onTogglePicker,
    onClosePicker,
    onLaunch,
    onQuickPlay,
    onNavigate,
    onOpenInstanceDrawer,
    onOpenGameDir,
    renderRibbon,
  } = props;

  return (
    <div className={styles.obsidianCanvas}>
      <div className={styles.obsidianBottom}>
        <div className={styles.obsidianHero}>
          <div className={styles.obsidianPillBadge}>
            <span className={styles.obsidianLiveDot} aria-hidden="true" />
            <span>
              {loaderLabel(selected.loader)}
              {selected.loaderVersion ? ` ${selected.loaderVersion}` : ""} · {baseVersion}
            </span>
          </div>

          <div className={styles.obsidianHeading}>
            <h1 className={styles.obsidianTitle}>{label}</h1>
            <p className={cx(styles.obsidianSpec, "sl-mono")}>
              {effectiveJava ? `Java ${effectiveJava}` : "Java AUTO"}
              <span>·</span>
              ALLOC {formatMemory(effectiveMemory)}
              <span>·</span>
              MODS {modsSummary}
              <span>·</span>
              {lastPlayedLabel}
            </p>
          </div>

          {activeLaunch ? (
            <div className={styles.obsidianRibbonBox}>{renderRibbon(true)}</div>
          ) : (
            <div className={styles.obsidianActions}>
              <button type="button" className={styles.ctaPrimary} onClick={onLaunch}>
                <Play size={15} fill="currentColor" />
                <span>启动游戏</span>
              </button>

              {latestWorld && (
                <button
                  type="button"
                  className={styles.obsidianGhostBtn}
                  onClick={() => onQuickPlay(latestWorld.name)}
                  title={`直接载入世界：${latestWorld.name}`}
                >
                  <Globe size={14} />
                  <span>直达「{latestWorld.name}」</span>
                </button>
              )}

              <button
                ref={pickerAnchorRef}
                type="button"
                className={styles.obsidianGhostBtn}
                onClick={onTogglePicker}
                aria-expanded={pickerOpen}
                title="切换启动实例"
              >
                <span>切换</span>
                <ChevronDown size={14} />
              </button>
            </div>
          )}
        </div>

        <div className={styles.obsidianTiles}>
          <button
            type="button"
            className={styles.obsidianTile}
            onClick={() => onNavigate("mods")}
          >
            <span className={styles.tileKicker}>活跃模组</span>
            <span className={cx(styles.tileValue, "sl-mono")}>{modsSummary}</span>
            <span className={styles.tileAccent}>{isModded ? "管理模组 →" : "纯净原版"}</span>
          </button>

          <button
            type="button"
            className={styles.obsidianTile}
            onClick={() => onNavigate("instances")}
          >
            <span className={styles.tileKicker}>实例阵列</span>
            <span className={cx(styles.tileValue, "sl-mono")}>
              {String(versionsCount).padStart(2, "0")}
            </span>
            <span className={styles.tileMuted}>独立隔离</span>
          </button>

          <button
            type="button"
            className={styles.obsidianMicroBtn}
            onClick={onOpenInstanceDrawer}
          >
            <Settings2 size={13} />
            <span>实例设定</span>
          </button>

          <button type="button" className={styles.obsidianMicroBtn} onClick={onOpenGameDir}>
            <FolderOpen size={13} />
            <span>游戏目录</span>
          </button>
        </div>
      </div>

      <InstancePicker open={pickerOpen} anchorRef={pickerAnchorRef} onClose={onClosePicker} />
    </div>
  );
}

export function HomeEditorial(props: HomeViewProps) {
  const {
    account,
    skin,
    selected,
    label,
    baseVersion,
    isModded,
    effectiveMemory,
    effectiveJava,
    lastPlayedLabel,
    modsSummary,
    latestWorld,
    activeLaunch,
    pickerOpen,
    pickerAnchorRef,
    onTogglePicker,
    onClosePicker,
    onOpenAccount,
    onLaunch,
    onQuickPlay,
    onNavigate,
    onOpenInstanceDrawer,
    onOpenGameDir,
    renderRibbon,
  } = props;

  return (
    <div className={styles.editorialCanvas}>
      <div className={styles.editorialDock}>
        <div className={styles.editorialTopRow}>
          <button
            type="button"
            className={styles.editorialIdentity}
            onClick={onOpenAccount}
            title="切换或管理玩家账户"
          >
            <span className={styles.editorialAvatarFrame}>
              <SkinHead skin={skin} size={46} label={account.username} />
            </span>
            <span className={styles.editorialIdentityCopy}>
              <span className={styles.editorialNameRow}>
                <span className={styles.editorialName}>{account.username}</span>
                <span className={styles.editorialTag}>
                  {account.kind === "msa"
                    ? "正版"
                    : account.kind === "authlib"
                      ? account.serverName ?? "外置"
                      : "离线"}
                </span>
              </span>
              <span className={styles.editorialSub}>
                {latestWorld
                  ? `上次游玩：${latestWorld.name} · ${lastPlayedLabel}`
                  : `当前实例：${label} · ${lastPlayedLabel}`}
              </span>
            </span>
          </button>

          <div className={cx(styles.editorialSpecs, "sl-mono")}>
            <span>
              {effectiveJava ? `Java ${effectiveJava}` : "Java 自动"} ·{" "}
              {formatMemory(effectiveMemory)}
            </span>
            <span>模组 {modsSummary}</span>
          </div>
        </div>

        <motion.div layout transition={SPRING_FLUID} className={styles.editorialBar}>
          {activeLaunch ? (
            renderRibbon()
          ) : (
            <div className={styles.editorialBarInner}>
              <button
                ref={pickerAnchorRef}
                type="button"
                className={styles.editorialSelect}
                onClick={onTogglePicker}
                aria-expanded={pickerOpen}
                title="点击切换默认启动实例"
              >
                <span className={styles.editorialSelectCopy}>
                  <span className={styles.editorialInstName}>{label}</span>
                  <span className={styles.editorialInstMeta}>
                    {loaderLabel(selected.loader)}
                    {selected.loaderVersion ? ` ${selected.loaderVersion}` : ""} · Minecraft{" "}
                    {baseVersion}
                  </span>
                </span>
                <ChevronDown size={16} className={styles.selectChevron} />
              </button>

              <span className={styles.editorialVRule} aria-hidden="true" />

              <button type="button" className={styles.editorialPlayBtn} onClick={onLaunch}>
                <Play size={15} fill="currentColor" />
                <span>进入游戏</span>
              </button>
            </div>
          )}
        </motion.div>

        <div className={styles.editorialFooter}>
          <div className={styles.editorialLinks}>
            {latestWorld && !activeLaunch && (
              <button
                type="button"
                className={styles.editorialLink}
                onClick={() => onQuickPlay(latestWorld.name)}
              >
                直接进入「{latestWorld.name}」
              </button>
            )}
            {isModded && (
              <button
                type="button"
                className={styles.editorialLink}
                onClick={() => onNavigate("mods")}
              >
                管理模组
              </button>
            )}
            <button type="button" className={styles.editorialLink} onClick={onOpenInstanceDrawer}>
              实例设置
            </button>
            <button type="button" className={styles.editorialLink} onClick={onOpenGameDir}>
              打开目录
            </button>
          </div>
          <span className={styles.editorialHint}>点击实例名可快速切换</span>
        </div>
      </div>

      <InstancePicker open={pickerOpen} anchorRef={pickerAnchorRef} onClose={onClosePicker} />
    </div>
  );
}

export function HomeCompact(props: HomeViewProps) {
  const {
    account,
    skin,
    selected,
    label,
    isModded,
    effectiveMemory,
    effectiveJava,
    lastPlayedLabel,
    modsSummary,
    latestWorld,
    activeLaunch,
    pickerOpen,
    pickerAnchorRef,
    onTogglePicker,
    onClosePicker,
    onOpenAccount,
    onLaunch,
    onQuickPlay,
    onNavigate,
    onOpenInstanceDrawer,
    onOpenGameDir,
    renderRibbon,
  } = props;

  return (
    <div className={styles.compactCanvas}>
      <div className={styles.compactIdentityWrap}>
        <button
          type="button"
          className={styles.compactIdentity}
          onClick={onOpenAccount}
          title="点击切换或管理玩家账户"
        >
          <span className={styles.compactAvatarFrame}>
            <SkinHead skin={skin} size={60} label={account.username} />
            <span
              className={cx(
                styles.liquidOnlineDot,
                (account.kind === "msa" || account.kind === "authlib") &&
                  styles.liquidOnlineDotMsa,
              )}
              aria-hidden="true"
            />
          </span>
          <span className={styles.compactPlayerName}>{account.username}</span>
          <span className={styles.compactPlayerSub}>
            {accountSubtitle(account, "short")} · {lastPlayedLabel}
          </span>
        </button>
      </div>

      <div className={styles.compactDeck}>
        <motion.div layout transition={SPRING_FLUID} className={styles.compactPanel}>
          {activeLaunch ? (
            renderRibbon(true)
          ) : (
            <div className={styles.compactStack}>
              <button
                ref={pickerAnchorRef}
                type="button"
                className={styles.compactInstanceBtn}
                onClick={onTogglePicker}
                aria-expanded={pickerOpen}
                title="点击切换默认启动实例"
              >
                <InstanceIcon versionId={selected.id} loader={selected.loader} size={34} />
                <span className={styles.compactInstCopy}>
                  <span className={styles.compactInstName}>{label}</span>
                  <span className={styles.compactInstMeta}>
                    {loaderLabel(selected.loader)} ·{" "}
                    {effectiveJava ? `Java ${effectiveJava}` : "Java 自动"} ·{" "}
                    {formatMemory(effectiveMemory)}
                  </span>
                </span>
                <ChevronDown size={15} className={styles.selectChevron} />
              </button>

              <button
                type="button"
                className={cx(styles.ctaPrimary, styles.compactPlayBtn)}
                onClick={onLaunch}
              >
                <Play size={15} fill="currentColor" />
                <span>进入游戏</span>
              </button>
            </div>
          )}
        </motion.div>

        <div className={styles.compactQuickRow}>
          {latestWorld && !activeLaunch && (
            <>
              <button
                type="button"
                className={styles.compactQuickLink}
                onClick={() => onQuickPlay(latestWorld.name)}
              >
                直达「{latestWorld.name}」
              </button>
              <span className={styles.quickDot} aria-hidden="true">·</span>
            </>
          )}
          {isModded && (
            <>
              <button
                type="button"
                className={styles.compactQuickLink}
                onClick={() => onNavigate("mods")}
              >
                模组 {modsSummary}
              </button>
              <span className={styles.quickDot} aria-hidden="true">·</span>
            </>
          )}
          <button
            type="button"
            className={styles.compactQuickLink}
            onClick={onOpenInstanceDrawer}
          >
            实例设置
          </button>
          <span className={styles.quickDot} aria-hidden="true">·</span>
          <button type="button" className={styles.compactQuickLink} onClick={onOpenGameDir}>
            目录
          </button>
        </div>
      </div>

      <InstancePicker open={pickerOpen} anchorRef={pickerAnchorRef} onClose={onClosePicker} />
    </div>
  );
}

export function HomeLiquid(props: HomeViewProps) {
  const {
    account,
    skin,
    selected,
    label,
    isModded,
    effectiveMemory,
    effectiveJava,
    modsSummary,
    latestWorld,
    activeLaunch,
    pickerOpen,
    pickerAnchorRef,
    onTogglePicker,
    onClosePicker,
    onOpenAccount,
    onLaunch,
    onQuickPlay,
    onNavigate,
    onOpenInstanceDrawer,
    onOpenGameDir,
    renderRibbon,
  } = props;

  return (
    <div className={styles.liquidCanvas}>
      <button
        type="button"
        className={styles.liquidIdentity}
        onClick={onOpenAccount}
        title="点击切换或管理玩家账户"
      >
        <span className={styles.liquidAvatarRing}>
          <SkinHead skin={skin} size={52} label={account.username} />
          <span
            className={cx(
              styles.liquidOnlineDot,
              (account.kind === "msa" || account.kind === "authlib") &&
                styles.liquidOnlineDotMsa,
            )}
            aria-hidden="true"
          />
        </span>
        <span className={styles.liquidPlayerName}>{account.username}</span>
        <span className={styles.liquidPlayerSub}>{accountSubtitle(account, "long")}</span>
      </button>

      <motion.div layout transition={SPRING_FLUID} className={styles.liquidCapsule}>
        {activeLaunch ? (
          renderRibbon()
        ) : (
          <div className={styles.liquidCapsuleInner}>
            <button
              ref={pickerAnchorRef}
              type="button"
              className={styles.liquidInstanceBtn}
              onClick={onTogglePicker}
              aria-expanded={pickerOpen}
              title="点击切换默认启动实例"
            >
              <InstanceIcon versionId={selected.id} loader={selected.loader} size={40} />
              <span className={styles.liquidInstCopy}>
                <span className={styles.liquidInstName}>{label}</span>
                <span className={styles.liquidInstMeta}>
                  {loaderLabel(selected.loader)} ·{" "}
                  {effectiveJava ? `Java ${effectiveJava}` : "Java 自动"} ·{" "}
                  {formatMemory(effectiveMemory)}
                </span>
              </span>
              <ChevronDown size={16} className={styles.selectChevron} />
            </button>

            <button type="button" className={styles.ctaPrimary} onClick={onLaunch}>
              <Play size={15} fill="currentColor" />
              <span>进入游戏</span>
            </button>
          </div>
        )}
      </motion.div>

      <div className={styles.liquidQuickRow}>
        {latestWorld && !activeLaunch && (
          <>
            <button
              type="button"
              className={styles.liquidQuickBtn}
              onClick={() => onQuickPlay(latestWorld.name)}
            >
              <Globe size={13} />
              <span>直达「{latestWorld.name}」</span>
            </button>
            <span className={styles.quickDot} aria-hidden="true">·</span>
          </>
        )}
        {isModded && (
          <>
            <button
              type="button"
              className={styles.liquidQuickBtn}
              onClick={() => onNavigate("mods")}
            >
              <Boxes size={13} />
              <span>模组 {modsSummary}</span>
            </button>
            <span className={styles.quickDot} aria-hidden="true">·</span>
          </>
        )}
        <button
          type="button"
          className={styles.liquidQuickBtn}
          onClick={onOpenInstanceDrawer}
        >
          <Settings2 size={13} />
          <span>实例设置</span>
        </button>
        <span className={styles.quickDot} aria-hidden="true">·</span>
        <button type="button" className={styles.liquidQuickBtn} onClick={onOpenGameDir}>
          <FolderOpen size={13} />
          <span>游戏目录</span>
        </button>
      </div>

      <InstancePicker open={pickerOpen} anchorRef={pickerAnchorRef} onClose={onClosePicker} />
    </div>
  );
}
