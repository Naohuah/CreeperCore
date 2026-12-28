import { useMemo } from "react";
import { createPortal } from "react-dom";
import {
  AlertTriangle,
  Boxes,
  FolderOpen,
  Info,
  LayoutGrid,
  List,
  PackageSearch,
  RefreshCw,
  Upload,
} from "lucide-react";

import { cx, formatBytes } from "../../lib/format";
import { useAppStore } from "../../store";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  IconButton,
  InstanceIcon,
  PageHeader,
  SearchInput,
  Select,
  Tabs,
} from "../../ui";
import { ModCardItem, ModListRow, ModsSkeletonGrid } from "./ModCard";
import { ModDetailDialog } from "./ModDetailDialog";
import { ModIssuesBanner } from "./ModIssuesBanner";
import { normalizeModFile, type ModBusyKind } from "./issues";
import { useModsManager, type ModFilter, type ModSort } from "./useModsManager";
import styles from "./ModsPage.module.css";

const SORT_OPTIONS = [
  { value: "name", label: "按名称" },
  { value: "modified", label: "最近修改" },
  { value: "size", label: "文件大小" },
  { value: "issues", label: "问题优先" },
];

export function ModsPage() {
  const openDownloads = useAppStore((state) => state.openDownloads);
  const navigate = useAppStore((state) => state.navigate);
  const {
    boot,
    game,
    versions,
    activeId,
    version,
    mods,
    loading,
    loadError,
    updates,
    checkingUpdates,
    updatingAll,
    importing,
    busyAction,
    detailFile,
    setDetailFile,
    filter,
    setFilter,
    sort,
    setSort,
    view,
    setView,
    query,
    setQuery,
    dragging,
    highlightFile,
    enabledCount,
    disabledCount,
    issueMods,
    totalSize,
    updateMap,
    descriptionFor,
    filtered,
    versionOptions,
    handleSelectInstance,
    handleRefresh,
    handleOpenFolder,
    handleCheckUpdates,
    handleImport,
    handleToggle,
    handleUpdate,
    handleUpdateAll,
    handleDelete,
    locateMod,
    handleDragEnter,
    handleDragOver,
    handleDragLeave,
    handleDrop,
  } = useModsManager();

  const detailMod = useMemo(
    () =>
      detailFile
        ? mods.find((mod) => mod.fileName === detailFile) ?? null
        : null,
    [detailFile, mods],
  );
  const detailUpdate = detailMod
    ? updateMap.get(normalizeModFile(detailMod.fileName)) ?? null
    : null;
  const detailBusyKind: ModBusyKind | null =
    busyAction &&
    detailMod &&
    normalizeModFile(busyAction.fileName) === normalizeModFile(detailMod.fileName)
      ? busyAction.kind
      : null;

  if (!boot) return null;

  const pageHeader = (
    <PageHeader
      title="模组"
      description="管理当前实例的模组开关、依赖完整性与版本更新，支持直接拖拽 .jar 导入。"
      actions={
        <>
          <IconButton
            label="刷新模组列表"
            icon={<RefreshCw size={16} className={cx(loading && "sl-spin")} />}
            onClick={handleRefresh}
            disabled={!activeId}
          />
          <IconButton
            label="打开模组目录"
            icon={<FolderOpen size={16} />}
            onClick={handleOpenFolder}
            disabled={!activeId}
          />
          <Button
            variant="secondary"
            loading={checkingUpdates}
            onClick={() => void handleCheckUpdates()}
            disabled={!activeId || loading || mods.length === 0}
          >
            检查更新
          </Button>
          <Button
            variant="primary"
            loading={importing}
            onClick={() => void handleImport()}
            disabled={!activeId}
          >
            导入 Mod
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
            art={<Boxes size={24} />}
            title="还没有安装游戏版本"
            description="模组属于具体的游戏实例。先安装一个带加载器的版本，或者让启动器指向已有的 .minecraft 目录。"
            action={
              <div className={styles.emptyActions}>
                <Button variant="primary" onClick={() => openDownloads("game")}>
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
    <div
      className={styles.page}
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {pageHeader}

      {!activeId ? (
        <Card padded={false} className={styles.stateCard}>
          <EmptyState
            art={<Boxes size={24} />}
            title="还没有选择当前实例"
            description="模组属于具体的游戏实例。选择一个实例后，才能查看和管理它的模组。"
            action={
              <Button variant="primary" onClick={() => navigate("instances")}>
                打开实例库
              </Button>
            }
          />
        </Card>
      ) : (
        <div className={styles.body}>
          {/* Frameless inline context bar */}
          <div className={styles.contextStrip}>
            <div className={styles.contextLeft}>
              {version ? (
                <InstanceIcon
                  versionId={version.id}
                  loader={version.loader}
                  size={30}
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
              <span className={styles.contextStats}>
                {loading
                  ? "正在扫描…"
                  : `${mods.length} 个模组 · 启用 ${enabledCount} · ${formatBytes(totalSize)}`}
              </span>
            </div>
            <div className={styles.contextAside}>
              {game.running ? (
                <Badge tone="success">游戏运行中</Badge>
              ) : null}
              {updates.length > 0 ? (
                <Button
                  size="sm"
                  variant="soft"
                  loading={updatingAll}
                  onClick={() => void handleUpdateAll()}
                >
                  全部更新 ({updates.length})
                </Button>
              ) : null}
            </div>
          </div>

          {version && (version.loader === "vanilla" || version.loader === "unknown") ? (
            <div className={cx(styles.notice, styles.noticeWarn)}>
              <span className={styles.noticeIcon}>
                <AlertTriangle size={15} />
              </span>
              <span>当前实例没有模组加载器，mods 目录里的文件不会被游戏读取。</span>
              <span className={styles.noticeAction}>
                <Button variant="ghost" size="sm" onClick={() => openDownloads("game")}>
                  安装加载器
                </Button>
              </span>
            </div>
          ) : null}

          {game.running ? (
            <div className={styles.notice}>
              <span className={styles.noticeIcon}>
                <Info size={15} />
              </span>
              <span>游戏正在运行，启用、禁用或更新模组后需要重启游戏才会生效。</span>
            </div>
          ) : null}

          {!loading && issueMods.length > 0 ? (
            <ModIssuesBanner
              mods={issueMods}
              onLocate={locateMod}
              onSearchDep={(dep) => openDownloads("mods", dep)}
            />
          ) : null}

          {mods.length > 0 ? (
            <div className={styles.toolbar}>
              <Tabs<ModFilter>
                value={filter}
                onChange={setFilter}
                ariaLabel="模组筛选"
                className={styles.toolbarTabs}
                options={[
                  { value: "all", label: "全部", count: mods.length },
                  { value: "enabled", label: "已启用", count: enabledCount },
                  { value: "disabled", label: "已禁用", count: disabledCount },
                  { value: "issues", label: "有问题", count: issueMods.length },
                ]}
              />
              <div className={styles.toolbarActions}>
                <SearchInput
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  onClear={() => setQuery("")}
                  placeholder="搜索名称、ID 或文件名"
                  aria-label="搜索模组"
                  className={styles.search}
                />
                <Select
                  value={sort}
                  onChange={(value) => setSort(value as ModSort)}
                  options={SORT_OPTIONS}
                  minWidth={106}
                  ariaLabel="排序方式"
                />
                <div className={styles.viewToggle} role="group" aria-label="视图切换">
                  <button
                    type="button"
                    className={styles.viewButton}
                    aria-pressed={view === "grid"}
                    aria-label="卡片视图"
                    title="卡片视图"
                    onClick={() => setView("grid")}
                  >
                    <LayoutGrid size={14} />
                  </button>
                  <button
                    type="button"
                    className={styles.viewButton}
                    aria-pressed={view === "list"}
                    aria-label="列表视图"
                    title="列表视图"
                    onClick={() => setView("list")}
                  >
                    <List size={14} />
                  </button>
                </div>
              </div>
            </div>
          ) : null}

          {loadError && mods.length > 0 ? (
            <div className={cx(styles.notice, styles.noticeDanger)}>
              <span className={styles.noticeIcon}>
                <AlertTriangle size={15} />
              </span>
              <span>无法刷新模组列表：{loadError}</span>
              <span className={styles.noticeAction}>
                <Button variant="ghost" size="sm" onClick={handleRefresh}>
                  重试
                </Button>
              </span>
            </div>
          ) : null}

          {loadError && mods.length === 0 ? (
            <Card padded={false} className={styles.stateCard}>
              <EmptyState
                art={
                  <span className={styles.stateArtError}>
                    <AlertTriangle size={26} />
                  </span>
                }
                title="无法读取模组目录"
                description={loadError}
                action={
                  <Button
                    variant="secondary"
                    icon={<RefreshCw size={14} />}
                    onClick={handleRefresh}
                  >
                    重试
                  </Button>
                }
              />
            </Card>
          ) : loading && mods.length === 0 ? (
            <ModsSkeletonGrid />
          ) : mods.length === 0 ? (
            <Card padded={false} className={styles.stateCard}>
              <EmptyState
                art={<Boxes size={24} />}
                title="这个实例还没有模组"
                description="把 .jar 拖到页面上，或从本地导入，也可以到资源中心下载。启用的模组会在下次启动游戏时加载。"
                action={
                  <div className={styles.emptyActions}>
                    <Button variant="primary" onClick={() => void handleImport()}>
                      导入 Mod
                    </Button>
                    <Button variant="secondary" onClick={() => openDownloads("mods")}>
                      去下载 Mod
                    </Button>
                  </div>
                }
              />
            </Card>
          ) : filtered.length === 0 ? (
            <Card padded={false} className={styles.stateCard}>
              <EmptyState
                compact
                art={
                  <span className={styles.stateArtNeutral}>
                    <PackageSearch size={24} />
                  </span>
                }
                title="没有匹配的模组"
                description="换一个关键词，或者清除筛选条件。"
                action={
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setFilter("all");
                      setQuery("");
                    }}
                  >
                    清除筛选
                  </Button>
                }
              />
            </Card>
          ) : view === "grid" ? (
            <div className={styles.grid}>
              {filtered.map((mod) => (
                <ModCardItem
                  key={mod.fileName}
                  mod={mod}
                  description={descriptionFor(mod)}
                  update={updateMap.get(normalizeModFile(mod.fileName))}
                  busy={busyAction !== null}
                  highlighted={highlightFile === normalizeModFile(mod.fileName)}
                  onOpen={() => setDetailFile(mod.fileName)}
                  onToggle={(next) => void handleToggle(mod, next)}
                  onUpdate={() => void handleUpdate(mod)}
                  onDelete={() => void handleDelete(mod)}
                  onSearchDep={(dep) => openDownloads("mods", dep)}
                />
              ))}
            </div>
          ) : (
            <Card padded={false} className={styles.listCard}>
              <div className={styles.list}>
                {filtered.map((mod) => (
                  <ModListRow
                    key={mod.fileName}
                    mod={mod}
                    description={descriptionFor(mod)}
                    update={updateMap.get(normalizeModFile(mod.fileName))}
                    busy={busyAction !== null}
                    highlighted={highlightFile === normalizeModFile(mod.fileName)}
                    onOpen={() => setDetailFile(mod.fileName)}
                    onToggle={(next) => void handleToggle(mod, next)}
                    onUpdate={() => void handleUpdate(mod)}
                    onDelete={() => void handleDelete(mod)}
                  />
                ))}
              </div>
            </Card>
          )}
        </div>
      )}

      {detailMod ? (
        <ModDetailDialog
          mod={detailMod}
          description={descriptionFor(detailMod)}
          update={detailUpdate}
          busy={detailBusyKind}
          gameRunning={game.running}
          onClose={() => setDetailFile(null)}
          onToggle={(mod, next) => void handleToggle(mod, next)}
          onDelete={(mod) => void handleDelete(mod)}
          onUpdate={(mod) => void handleUpdate(mod)}
          onOpenDownloads={() => {
            const firstDep = detailMod.missingDependencies[0];
            setDetailFile(null);
            openDownloads("mods", firstDep);
          }}
        />
      ) : null}

      {dragging
        ? createPortal(
            <div
              className={styles.dropOverlay}
              onDragEnter={handleDragEnter}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
            >
              <div className={styles.dropCard}>
                <span className={styles.dropIcon}>
                  <Upload size={28} />
                </span>
                <p className={styles.dropTitle}>松开以导入模组</p>
                <p className={styles.dropText}>
                  支持 .jar 文件，导入后会被复制到当前实例的 mods 目录；重复文件会自动跳过。
                </p>
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
