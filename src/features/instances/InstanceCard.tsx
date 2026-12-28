import { motion } from "framer-motion";
import {
  Archive,
  CircleAlert,
  Copy,
  EllipsisVertical,
  FolderOpen,
  LogIn,
  MonitorPlay,
  Play,
  Settings2,
  Trash,
  Wrench,
} from "lucide-react";

import {
  cx,
  formatRelative,
  instanceLabel,
  loaderLabel,
} from "../../lib/format";
import { useAppStore } from "../../store";
import type { VersionSummary } from "../../lib/types";
import {
  Button,
  IconButton,
  InstanceIcon,
  Menu,
  MenuItem,
  MenuSeparator,
  Skeleton,
  Spinner,
} from "../../ui";
import { EASE_FLUID } from "../../components/MotionKit";
import type { InstanceMeta } from "./useInstanceMeta";
import { BUSY_LABEL, useInstanceActions } from "./useInstanceActions";
import styles from "./InstancesPage.module.css";

export type InstanceView = "grid" | "list";

export function gameVersionOf(version: VersionSummary): string {
  return version.inheritsFrom ?? version.id;
}

export function isInstanceBroken(version: VersionSummary): boolean {
  return !version.hasJson || !version.hasClient || Boolean(version.readError);
}

interface InstanceMenuProps {
  current: boolean;
  disabled: boolean;
  onSetCurrent: () => void;
  onOpenDirectory: () => void;
  onBackup: () => void;
  onClone: () => void;
  onRepair: () => void;
  onDelete: () => void;
}

function InstanceMenuItems({
  current,
  disabled,
  onSetCurrent,
  onOpenDirectory,
  onBackup,
  onClone,
  onRepair,
  onDelete,
}: InstanceMenuProps) {
  return (
    <>
      <MenuItem
        icon={<MonitorPlay size={15} />}
        disabled={current || disabled}
        hint={current ? "当前" : undefined}
        onSelect={onSetCurrent}
      >
        设为当前实例
      </MenuItem>
      <MenuSeparator />
      <MenuItem icon={<FolderOpen size={15} />} disabled={disabled} onSelect={onOpenDirectory}>
        打开游戏目录
      </MenuItem>
      <MenuItem icon={<Copy size={15} />} disabled={disabled} onSelect={onClone}>
        克隆独立副本
      </MenuItem>
      <MenuItem icon={<Archive size={15} />} disabled={disabled} onSelect={onBackup}>
        创建去重快照
      </MenuItem>
      <MenuItem icon={<Wrench size={15} />} disabled={disabled} onSelect={onRepair}>
        校验并修复
      </MenuItem>
      <MenuSeparator />
      <MenuItem danger icon={<Trash size={15} />} disabled={disabled} onSelect={onDelete}>
        删除实例
      </MenuItem>
    </>
  );
}

interface InstanceItemProps {
  index?: number;
  version: VersionSummary;
  view: InstanceView;
  coverUrl?: string | null;
  current: boolean;
  running: boolean;
  launching: boolean;
  locked: boolean;
  lastPlayedAt: number | null;
  meta: InstanceMeta | undefined;
  onOpenSettings: () => void;
}

export function InstanceItem({
  index = 0,
  version,
  view,
  coverUrl,
  current,
  running,
  launching,
  locked,
  lastPlayedAt,
  meta,
  onOpenSettings,
}: InstanceItemProps) {
  const actions = useInstanceActions();
  const launch = useAppStore((state) => state.launch);
  const showOverlay = useAppStore((state) => state.showOverlay);
  const openAccountDialog = useAppStore((state) => state.setAccountDialogOpen);
  const hasAccount = useAppStore((state) => (state.boot?.config.accounts.length ?? 0) > 0);

  const label = instanceLabel(version.id, version.inheritsFrom, version.loader);
  const gameVersion = gameVersionOf(version);
  const broken = isInstanceBroken(version);
  const busy = actions.busy?.versionId === version.id ? actions.busy : null;
  const isModded = version.loader !== "vanilla" && version.loader !== "unknown";

  const play = () => {
    if (running) {
      showOverlay();
      return;
    }
    if (launching || busy) return;
    if (broken) {
      void actions.repairFiles(version);
      return;
    }
    if (!hasAccount) {
      openAccountDialog(true);
      return;
    }
    void launch(version.id);
  };

  // Restraint: only the active/current or running card holds the high-emphasis accent button.
  const playButton = running
    ? {
        label: "查看日志",
        variant: "primary" as const,
        icon: <MonitorPlay size={14} />,
        loading: false,
        disabled: false,
      }
    : launching
      ? {
          label: "正在启动…",
          variant: "primary" as const,
          icon: null,
          loading: true,
          disabled: true,
        }
      : broken
        ? {
            label: "校验并修复",
            variant: "secondary" as const,
            icon: <Wrench size={14} />,
            loading: busy?.kind === "repair",
            disabled: Boolean(busy),
          }
        : locked
          ? {
              label: "进入游戏",
              variant: "secondary" as const,
              icon: null,
              loading: false,
              disabled: true,
            }
          : !hasAccount
            ? {
                label: "创建账户",
                variant: current ? ("primary" as const) : ("secondary" as const),
                icon: null,
                loading: false,
                disabled: false,
              }
            : {
                label: current ? "进入游戏" : "启动",
                variant: current ? ("soft" as const) : ("secondary" as const),
                icon: null,
                loading: false,
                disabled: false,
              };

  const metaParts: string[] = [];
  if (meta && !meta.error && !meta.loading) {
    if (isModded && (meta.mods ?? 0) > 0) metaParts.push(`${meta.mods} 个模组`);
    if ((meta.saves ?? 0) > 0) metaParts.push(`${meta.saves} 个存档`);
  }
  if (metaParts.length === 0) {
    metaParts.push(`Java ${version.javaMajor ?? "自动"}`);
  }
  const recent = lastPlayedAt
    ? formatRelative(new Date(lastPlayedAt).toISOString())
    : "从未启动";

  const menu = (
    <InstanceMenuItems
      current={current}
      disabled={Boolean(busy)}
      onSetCurrent={() => actions.setCurrent(version.id)}
      onOpenDirectory={() => actions.openDirectory(version.id)}
      onBackup={() => void actions.createBackup(version)}
      onClone={() => void actions.cloneInstance(version)}
      onRepair={() => void actions.repairFiles(version)}
      onDelete={() => void actions.deleteInstance(version)}
    />
  );

  if (view === "list") {
    return (
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, delay: Math.min(index * 0.035, 0.22), ease: EASE_FLUID }}
        className={cx(styles.row, current && styles.rowCurrent, running && styles.rowRunning)}
        aria-busy={Boolean(busy)}
      >
        <button
          type="button"
          className={styles.rowMain}
          onClick={onOpenSettings}
          title={`${version.id} · 打开实例设置`}
        >
          <InstanceIcon
            versionId={version.id}
            loader={version.loader}
            coverUrl={coverUrl}
            size={38}
          />
          <span className={styles.rowCopy}>
            <span className={styles.rowTitle}>
              <span className={styles.rowName}>{label}</span>
              {running && (
                <span className={cx(styles.miniBadge, styles.miniRunning)}>
                  <span className={styles.statusDot} />
                  运行中
                </span>
              )}
              {!running && launching && <span className={styles.miniBadge}>启动中</span>}
              {!running && !launching && broken && (
                <span className={cx(styles.miniBadge, styles.miniDanger)}>文件缺失</span>
              )}
              {!running && !launching && !broken && current && (
                <span className={cx(styles.miniBadge, styles.miniCurrent)}>当前</span>
              )}
            </span>
            <span className={styles.rowMeta}>
              <span>{loaderLabel(version.loader)}</span>
              <span className={styles.metaDot}>·</span>
              <span className="sl-mono">{gameVersion}</span>
              <span className={styles.metaDot}>·</span>
              {!meta || meta.loading ? (
                <Skeleton width={68} height={9} style={{ display: "inline-block" }} />
              ) : (
                <span>{metaParts.join(" · ")}</span>
              )}
            </span>
          </span>
        </button>
        <span className={styles.rowTime} title={busy ? undefined : "最近游玩"}>
          {busy ? BUSY_LABEL[busy.kind] : recent}
        </span>
        <div className={styles.rowActions}>
          {busy || launching ? (
            <span className={styles.rowSpinner}>
              <Spinner size={16} />
            </span>
          ) : (
            <IconButton
              size="sm"
              variant={current ? "solid" : "ghost"}
              label={
                running
                  ? "查看日志"
                  : broken
                    ? "校验并修复"
                    : locked
                      ? "另一个实例正在运行"
                      : hasAccount
                        ? `启动 ${label}`
                        : "创建账户"
              }
              disabled={locked}
              icon={
                running ? (
                  <MonitorPlay size={15} />
                ) : broken ? (
                  <Wrench size={15} />
                ) : hasAccount ? (
                  <Play size={15} fill="currentColor" />
                ) : (
                  <LogIn size={15} />
                )
              }
              onClick={play}
            />
          )}
          <IconButton
            size="sm"
            label="实例设置"
            icon={<Settings2 size={15} />}
            onClick={onOpenSettings}
          />
          <Menu
            trigger={
              <IconButton
                size="sm"
                label={`${label} 的更多操作`}
                icon={<EllipsisVertical size={15} />}
              />
            }
          >
            {menu}
          </Menu>
        </div>
      </motion.div>
    );
  }

  return (
    <motion.article
      initial={{ opacity: 0, y: 14, scale: 0.988 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.32, delay: Math.min(index * 0.04, 0.24), ease: EASE_FLUID }}
      className={cx(
        styles.card,
        current && styles.cardCurrent,
        running && styles.cardRunning,
      )}
      aria-busy={Boolean(busy)}
    >
      <div className={styles.cardBody}>
        <div className={styles.cardHead}>
          <button
            type="button"
            className={styles.cardIdentity}
            onClick={onOpenSettings}
            aria-label={`打开 ${label} 设置`}
            title={`${version.id} · 点击配置此实例`}
          >
            <InstanceIcon
              versionId={version.id}
              loader={version.loader}
              coverUrl={coverUrl}
              size={42}
            />
            <span className={styles.cardTitleGroup}>
              <span className={styles.cardTitleRow}>
                <span className={styles.nameText}>{label}</span>
              </span>
              <span className={styles.subRow}>
                <span>{loaderLabel(version.loader)}</span>
                <span className={styles.metaDot}>·</span>
                <span className="sl-mono">{gameVersion}</span>
                {version.versionType === "snapshot" && (
                  <span className={styles.snapshotTag}>快照</span>
                )}
              </span>
            </span>
          </button>
          <div className={styles.cardHeadRight}>
            {running ? (
              <span className={cx(styles.miniBadge, styles.miniRunning)}>
                <span className={styles.statusDot} />
                运行中
              </span>
            ) : broken ? (
              <span className={cx(styles.miniBadge, styles.miniDanger)}>
                <CircleAlert size={11} />
                缺失
              </span>
            ) : current ? (
              <span className={cx(styles.miniBadge, styles.miniCurrent)}>当前</span>
            ) : null}
            <Menu
              trigger={
                <IconButton
                  size="sm"
                  label={`${label} 的更多操作`}
                  icon={<EllipsisVertical size={15} />}
                />
              }
            >
              {menu}
            </Menu>
          </div>
        </div>

        <div className={styles.meta}>
          {busy ? (
            <span className={styles.busyText}>
              <Spinner size={11} />
              {BUSY_LABEL[busy.kind]}
            </span>
          ) : (
            <>
              {!meta || meta.loading ? (
                <Skeleton width={76} height={10} style={{ display: "inline-block" }} />
              ) : (
                <span>{metaParts.join(" · ")}</span>
              )}
              <span className={styles.metaDot}>·</span>
              <span>{recent}</span>
            </>
          )}
        </div>

        <div className={styles.cardActions}>
          <Button
            className={styles.playButton}
            size="sm"
            variant={playButton.variant}
            icon={playButton.icon ?? undefined}
            loading={playButton.loading}
            disabled={playButton.disabled || Boolean(busy)}
            title={locked ? "另一个实例正在运行，请先停止游戏" : undefined}
            onClick={play}
          >
            {playButton.label}
          </Button>
          {!current && !broken && (
            <Button
              size="sm"
              variant="ghost"
              disabled={Boolean(busy)}
              onClick={() => actions.setCurrent(version.id)}
              title="设为默认启动实例"
            >
              设为当前
            </Button>
          )}
          <IconButton
            size="sm"
            variant="soft"
            label="实例设置"
            icon={<Settings2 size={15} />}
            onClick={onOpenSettings}
          />
        </div>
      </div>

      {busy && (
        <div className={styles.busyOverlay} role="status" aria-live="polite">
          <Spinner size={20} />
          <span>{BUSY_LABEL[busy.kind]}</span>
        </div>
      )}
    </motion.article>
  );
}
