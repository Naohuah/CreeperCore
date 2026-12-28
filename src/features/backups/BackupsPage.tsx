import { useEffect, useMemo, useRef, useState } from "react";
import {
  Archive,
  ArchiveRestore,
  FolderOpen,
  Plus,
  RefreshCw,
  Trash2,
  TriangleAlert,
} from "lucide-react";

import { api } from "../../lib/bridge";
import {
  cx,
  errorMessage,
  formatBytes,
  formatDateTime,
  instanceLabel,
  loaderAccent,
  loaderLabel,
  relativeFrom,
} from "../../lib/format";
import { useAppStore } from "../../store";
import type { BackupInfo } from "../../lib/types";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  IconButton,
  InstanceIcon,
  PageHeader,
  Select,
  Skeleton,
} from "../../ui";
import { CreateBackupDialog } from "./CreateBackupDialog";
import { RestoreBackupDialog } from "./RestoreBackupDialog";
import styles from "./BackupsPage.module.css";

type BackupLoadStatus = "idle" | "loading" | "ready" | "error";

export function BackupsPage() {
  const boot = useAppStore((state) => state.boot);
  const game = useAppStore((state) => state.game);
  const selectVersion = useAppStore((state) => state.selectVersion);
  const refresh = useAppStore((state) => state.refresh);
  const toast = useAppStore((state) => state.toast);
  const askConfirm = useAppStore((state) => state.askConfirm);
  const navigate = useAppStore((state) => state.navigate);

  const versions = boot?.versions ?? [];
  const configuredId = boot?.config.selectedVersion ?? null;
  const [activeId, setActiveId] = useState<string | null>(configuredId);
  const version = versions.find((item) => item.id === activeId) ?? null;

  const [backups, setBackups] = useState<BackupInfo[]>(() => {
    const state = useAppStore.getState();
    return state.boot ? state.boot.backups : [];
  });
  const [status, setStatus] = useState<BackupLoadStatus>("idle");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const loadedForRef = useRef<string | null>(
    useAppStore.getState().boot?.config.selectedVersion ?? null,
  );

  const [restoreTarget, setRestoreTarget] = useState<BackupInfo | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  useEffect(() => {
    setActiveId(configuredId);
  }, [configuredId]);

  useEffect(() => {
    if (!activeId) {
      setBackups([]);
      setStatus("idle");
      setLoadError(null);
      loadedForRef.current = null;
      return;
    }
    let cancelled = false;
    setStatus("loading");
    setLoadError(null);
    if (loadedForRef.current !== activeId) setBackups([]);
    void api
      .listBackups(activeId)
      .then((list) => {
        if (cancelled) return;
        setBackups(list);
        loadedForRef.current = activeId;
        setStatus("ready");
      })
      .catch((error) => {
        if (cancelled) return;
        setLoadError(errorMessage(error));
        setStatus("error");
      });
    return () => {
      cancelled = true;
    };
  }, [activeId, reloadToken]);

  useEffect(() => {
    setCreateOpen(false);
    setCreateError(null);
  }, [activeId]);

  const handleSelectInstance = async (value: string) => {
    if (value === activeId) return;
    setActiveId(value);
    await selectVersion(value);
    const latest = useAppStore.getState().boot?.config.selectedVersion ?? null;
    if (latest !== value) setActiveId(latest);
  };

  const handleOpenFolder = () => {
    if (!activeId) return;
    void api
      .openPath("backups", activeId)
      .catch((error) => toast("error", "无法打开备份位置", errorMessage(error)));
  };

  const handleCreate = async (values: {
    name: string;
    note: string;
    includeMods: boolean;
  }) => {
    if (!activeId || creating) return;
    setCreating(true);
    setCreateError(null);
    try {
      const backup = await api.createBackup(
        activeId,
        values.name,
        values.note,
        values.includeMods,
      );
      setBackups((current) => [
        backup,
        ...current.filter((item) => item.id !== backup.id),
      ]);
      setCreateOpen(false);
      toast(
        "success",
        "备份已创建",
        backup.fileCount + " 个文件 · " + formatBytes(backup.sizeBytes),
      );
      void refresh(true);
    } catch (error) {
      setCreateError(errorMessage(error));
    } finally {
      setCreating(false);
    }
  };

  const openRestore = (backup: BackupInfo) => {
    if (!activeId || restoring || deletingId !== null) return;
    setRestoreError(null);
    setRestoreTarget(backup);
  };

  const closeRestore = () => {
    if (restoring) return;
    setRestoreTarget(null);
    setRestoreError(null);
  };

  const confirmRestore = async () => {
    if (!activeId || !restoreTarget || restoring) return;
    setRestoring(true);
    setRestoreError(null);
    try {
      const report = await api.restoreBackup(activeId, restoreTarget.id);
      const detail = report.safetyBackup
        ? report.message + "（安全快照：" + report.safetyBackup.name + "）"
        : report.message;
      toast("success", "恢复完成", detail);
      if (report.filesSkipped > 0) {
        toast(
          "warning",
          "部分文件被跳过",
          report.filesSkipped + " 个文件因路径不安全被跳过",
        );
      }
      setRestoreTarget(null);
      setReloadToken((token) => token + 1);
      void refresh(true);
    } catch (error) {
      setRestoreError(errorMessage(error));
    } finally {
      setRestoring(false);
    }
  };

  const handleDelete = async (backup: BackupInfo) => {
    if (!activeId || restoring || deletingId !== null) return;
    const accepted = await askConfirm({
      title: "删除备份「" + backup.name + "」？",
      description:
        "备份归档会从磁盘永久删除，无法恢复；当前游戏存档不会受到影响。",
      confirmLabel: "永久删除",
      danger: true,
    });
    if (!accepted) return;
    setDeletingId(backup.id);
    try {
      await api.deleteBackup(activeId, backup.id);
      setBackups((current) => current.filter((item) => item.id !== backup.id));
      toast("success", "备份已删除", backup.name);
      void refresh(true);
    } catch (error) {
      toast("error", "删除失败", errorMessage(error));
    } finally {
      setDeletingId(null);
    }
  };

  const sortedBackups = useMemo(
    () =>
      [...backups].sort((left, right) =>
        right.createdAt.localeCompare(left.createdAt),
      ),
    [backups],
  );
  const totalSize = useMemo(
    () => backups.reduce((sum, item) => sum + item.sizeBytes, 0),
    [backups],
  );
  const latest = sortedBackups[0] ?? null;
  const savesCount = backups.filter((item) => item.kind !== "full").length;
  const fullCount = backups.length - savesCount;
  const busy = restoring || deletingId !== null;
  const latestRelative = latest
    ? relativeFrom(new Date(latest.createdAt).getTime())
    : null;

  const versionOptions = useMemo(
    () =>
      versions.map((item) => ({
        value: item.id,
        label: instanceLabel(item.id, item.inheritsFrom, item.loader),
        hint: loaderLabel(item.loader),
      })),
    [versions],
  );

  if (!boot) return null;

  const pageHeader = (
    <PageHeader
      title="备份"
      description="为当前实例的存档与配置创建快照，随时回到某个时间点。"
      badge={
        backups.length > 0 ? (
          <Badge tone="neutral">{backups.length} 份备份</Badge>
        ) : undefined
      }
      actions={
        <>
          <IconButton
            label="刷新备份列表"
            icon={
              <RefreshCw
                size={16}
                className={cx(status === "loading" && "sl-spin")}
              />
            }
            onClick={() => setReloadToken((token) => token + 1)}
            disabled={!activeId}
          />
          <Button
            variant="primary"
            icon={<Plus size={15} />}
            onClick={() => {
              if (!activeId) return;
              setCreateError(null);
              setCreateOpen(true);
            }}
            disabled={!activeId}
          >
            创建备份
          </Button>
        </>
      }
    />
  );

  if (versions.length === 0) {
    return (
      <div className={styles.page}>
        {pageHeader}
        <Card padded={false} className={styles.stateCard}>
          <EmptyState
            art={<Archive size={24} />}
            title="还没有安装游戏版本"
            description="备份属于具体的游戏实例。先安装一个版本，之后就能在这里为存档和配置保存快照。"
            action={
              <div className={styles.emptyActions}>
                <Button
                  variant="primary"
                  onClick={() => useAppStore.getState().openDownloads("game")}
                >
                  安装游戏版本
                </Button>
                <Button variant="secondary" onClick={() => navigate("settings")}>
                  使用已有游戏目录
                </Button>
              </div>
            }
          />
        </Card>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      {pageHeader}

      {!activeId ? (
        <Card padded={false} className={styles.stateCard}>
          <EmptyState
            art={<Archive size={24} />}
            title="还没有选择当前实例"
            description="备份属于具体的游戏实例。选择一个实例后，才能查看和创建它的备份。"
            action={
              <Button variant="primary" onClick={() => navigate("instances")}>
                打开实例库
              </Button>
            }
          />
        </Card>
      ) : (
        <div className={styles.body}>
          <div className={styles.contextStrip}>
            <div className={styles.contextLeft}>
              {version ? (
                <InstanceIcon
                  versionId={version.id}
                  loader={version.loader}
                  size={32}
                />
              ) : null}
              <Select
                value={activeId}
                onChange={(value) => void handleSelectInstance(value)}
                options={versionOptions}
                minWidth={210}
                ariaLabel="切换实例"
                className={styles.instanceSelect}
              />
              {version ? (
                <span className={styles.loaderChip}>
                  <span
                    className={styles.loaderDot}
                    style={{ background: loaderAccent(version.loader) }}
                  />
                  {loaderLabel(version.loader)}
                </span>
              ) : null}
              <span className={styles.metaItem}>
                快照独立保存在启动器数据目录，不占用游戏存档路径
              </span>
            </div>
            <div className={styles.contextAside}>
              {game.running ? (
                <Badge tone="warning" dot>
                  游戏运行中
                </Badge>
              ) : null}
            </div>
          </div>

          <div className={styles.stats}>
            <div className={styles.stat}>
              <span className={styles.statLabel}>备份数量</span>
              <span className={styles.statValue}>
                {backups.length}
                <small>份</small>
              </span>
              <span className={styles.statHint}>
                {backups.length > 0
                  ? savesCount + " 份存档 · " + fullCount + " 份完整"
                  : "创建后显示明细"}
              </span>
            </div>
            <div className={styles.stat}>
              <span className={styles.statLabel}>占用空间</span>
              <span className={styles.statValue}>{formatBytes(totalSize)}</span>
              <span className={styles.statHint}>压缩后的归档大小</span>
            </div>
            <div className={styles.stat}>
              <span className={styles.statLabel}>最近备份</span>
              <span className={cx(styles.statValue, styles.statValueText)}>
                {latestRelative ?? "—"}
              </span>
              <span className={styles.statHint}>
                {latest
                  ? formatDateTime(latest.createdAt) + " · " + latest.name
                  : "还没有备份"}
              </span>
            </div>
          </div>

          {game.running ? (
            <div className={cx(styles.notice, styles.noticeWarn)}>
              <TriangleAlert size={15} />
              <span>
                游戏正在运行，恢复备份可能因文件占用而失败，建议先退出游戏。
              </span>
            </div>
          ) : null}

          {status === "error" && backups.length > 0 ? (
            <div className={cx(styles.notice, styles.noticeDanger)}>
              <TriangleAlert size={15} />
              <span>无法刷新备份列表：{loadError}</span>
              <span className={styles.noticeAction}>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setReloadToken((token) => token + 1)}
                >
                  重试
                </Button>
              </span>
            </div>
          ) : null}

          {sortedBackups.length === 0 && status === "loading" ? (
            <div
              className={styles.listSkeleton}
              role="status"
              aria-label="正在读取备份列表"
            >
              {Array.from({ length: 3 }, (_, index) => (
                <Card
                  key={index}
                  padded={false}
                  className={styles.skeletonRow}
                >
                  <Skeleton width={36} height={36} radius={10} />
                  <div className={styles.skeletonCopy}>
                    <Skeleton width="38%" height={14} />
                    <Skeleton width="56%" height={11} />
                  </div>
                  <Skeleton width={170} height={11} />
                  <Skeleton width={104} height={28} radius={8} />
                </Card>
              ))}
            </div>
          ) : null}

          {sortedBackups.length === 0 && status === "error" ? (
            <Card padded={false} className={styles.stateCard}>
              <EmptyState
                art={
                  <span className={styles.stateArtError}>
                    <TriangleAlert size={26} />
                  </span>
                }
                title="无法读取备份列表"
                description={loadError ?? "请稍后重试。"}
                action={
                  <Button
                    variant="secondary"
                    icon={<RefreshCw size={14} />}
                    onClick={() => setReloadToken((token) => token + 1)}
                  >
                    重试
                  </Button>
                }
              />
            </Card>
          ) : null}

          {sortedBackups.length === 0 && status === "ready" ? (
            <Card padded={false} className={styles.stateCard}>
              <EmptyState
                art={<Archive size={24} />}
                title="还没有备份"
                description="备份会保存当前实例的存档、设置和（可选）模组，在误删、崩溃或换了整合包后可以回退。每次恢复前还会自动留一份安全快照。"
                action={
                  <div className={styles.emptyActions}>
                    <Button
                      variant="primary"
                      icon={<Plus size={15} />}
                      onClick={() => {
                        setCreateError(null);
                        setCreateOpen(true);
                      }}
                    >
                      创建第一个备份
                    </Button>
                    <Button
                      variant="secondary"
                      icon={<FolderOpen size={14} />}
                      onClick={handleOpenFolder}
                    >
                      打开备份目录
                    </Button>
                  </div>
                }
              />
            </Card>
          ) : null}

          {sortedBackups.length > 0 ? (
            <Card padded={false} className={styles.listCard}>
              <div className={styles.list}>
                {sortedBackups.map((backup) => (
                  <article className={styles.row} key={backup.id}>
                    <span className={styles.rowIcon}>
                      <Archive size={17} />
                    </span>
                    <div className={styles.rowCopy}>
                      <div className={styles.rowTitleRow}>
                        <span className={styles.rowName} title={backup.name}>
                          {backup.name}
                        </span>
                        <Badge
                          tone={backup.kind === "full" ? "accent" : "neutral"}
                        >
                          {backup.kind === "full" ? "完整快照" : "存档快照"}
                        </Badge>
                        {backup.format === "cas" ? (
                          <Badge tone="success">
                            {(backup.savedBytes ?? 0) > 0
                              ? `去重省 ${formatBytes(backup.savedBytes ?? 0)}`
                              : "内容去重"}
                          </Badge>
                        ) : null}
                        {restoring && restoreTarget?.id === backup.id ? (
                          <Badge tone="info" dot>
                            正在恢复
                          </Badge>
                        ) : null}
                      </div>
                      {backup.note ? (
                        <p
                          className={styles.rowNote}
                          title={backup.note}
                        >
                          {backup.note}
                        </p>
                      ) : null}
                    </div>
                    <div className={styles.rowMeta}>
                      <span>{formatDateTime(backup.createdAt)}</span>
                      <span>{formatBytes(backup.sizeBytes)}</span>
                      <span>{backup.fileCount} 个文件</span>
                    </div>
                    <div className={styles.rowActions}>
                      <Button
                        size="sm"
                        variant="secondary"
                        icon={<ArchiveRestore size={13} />}
                        loading={restoring && restoreTarget?.id === backup.id}
                        disabled={busy}
                        onClick={() => openRestore(backup)}
                      >
                        恢复
                      </Button>
                      <IconButton
                        size="sm"
                        label="打开备份位置"
                        icon={<FolderOpen size={15} />}
                        disabled={busy}
                        onClick={handleOpenFolder}
                      />
                      <IconButton
                        size="sm"
                        variant="danger"
                        label={"删除备份 " + backup.name}
                        icon={<Trash2 size={15} />}
                        disabled={busy}
                        onClick={() => void handleDelete(backup)}
                      />
                    </div>
                  </article>
                ))}
              </div>
            </Card>
          ) : null}
        </div>
      )}

      <CreateBackupDialog
        open={createOpen}
        versionLabel={
          version
            ? instanceLabel(version.id, version.inheritsFrom, version.loader)
            : "当前实例"
        }
        creating={creating}
        error={createError}
        onClose={() => {
          if (creating) return;
          setCreateOpen(false);
        }}
        onSubmit={(values) => void handleCreate(values)}
      />

      <RestoreBackupDialog
        backup={restoreTarget}
        targetLabel={
          version
            ? instanceLabel(version.id, version.inheritsFrom, version.loader)
            : "当前实例"
        }
        gameRunning={game.running}
        restoring={restoring}
        error={restoreError}
        onClose={closeRestore}
        onConfirm={() => void confirmRestore()}
      />
    </div>
  );
}
