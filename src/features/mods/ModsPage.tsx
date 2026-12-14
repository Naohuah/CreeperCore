import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
} from "react";
import { createPortal } from "react-dom";
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  DownloadCloud,
  EllipsisVertical,
  FolderOpen,
  Info,
  LayoutGrid,
  List,
  PackageSearch,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
} from "lucide-react";

import { api, isTauri, pickModFiles } from "../../lib/bridge";
import {
  cx,
  errorMessage,
  formatBytes,
  instanceLabel,
  loaderAccent,
  loaderLabel,
  relativeFrom,
} from "../../lib/format";
import { useAppStore } from "../../store";
import type { ModInfo, ModUpdateInfo } from "../../lib/types";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  IconButton,
  InstanceIcon,
  Menu,
  MenuItem,
  MenuSeparator,
  PageHeader,
  SearchInput,
  Select,
  Skeleton,
  Switch,
  Tabs,
} from "../../ui";
import { CreeperMark } from "../../components/CreeperMark";
import { ModDetailDialog } from "./ModDetailDialog";
import { ModIcon } from "./ModIcon";
import {
  modHasIssue,
  modIssues,
  modWarningLabels,
  normalizeModFile,
  summarizeIssueKinds,
  type ModBusyKind,
} from "./issues";
import styles from "./ModsPage.module.css";

type ModFilter = "all" | "enabled" | "disabled" | "issues";
type ModSort = "name" | "modified" | "size" | "issues";
type ModView = "grid" | "list";

interface BusyAction {
  fileName: string;
  kind: ModBusyKind;
}

const SORT_OPTIONS = [
  { value: "name", label: "按名称" },
  { value: "modified", label: "最近修改" },
  { value: "size", label: "文件大小" },
  { value: "issues", label: "问题优先" },
];

export function ModsPage() {
  const boot = useAppStore((state) => state.boot);
  const game = useAppStore((state) => state.game);
  const selectVersion = useAppStore((state) => state.selectVersion);
  const refresh = useAppStore((state) => state.refresh);
  const toast = useAppStore((state) => state.toast);
  const askConfirm = useAppStore((state) => state.askConfirm);
  const openDownloads = useAppStore((state) => state.openDownloads);
  const navigate = useAppStore((state) => state.navigate);

  const versions = boot?.versions ?? [];
  const configuredId = boot?.config.selectedVersion ?? null;
  const [activeId, setActiveId] = useState<string | null>(configuredId);
  const version = versions.find((item) => item.id === activeId) ?? null;

  const [mods, setMods] = useState<ModInfo[]>(
    () => useAppStore.getState().boot?.mods ?? [],
  );
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const loadedForRef = useRef<string | null>(
    useAppStore.getState().boot?.config.selectedVersion ?? null,
  );

  const [translations, setTranslations] = useState<Record<string, string>>({});
  const [updates, setUpdates] = useState<ModUpdateInfo[]>([]);
  const [checkingUpdates, setCheckingUpdates] = useState(false);
  const [updatingAll, setUpdatingAll] = useState(false);
  const [importing, setImporting] = useState(false);
  const [busyAction, setBusyAction] = useState<BusyAction | null>(null);
  const [detailFile, setDetailFile] = useState<string | null>(null);
  const [filter, setFilter] = useState<ModFilter>("all");
  const [sort, setSort] = useState<ModSort>("name");
  const [view, setView] = useState<ModView>("grid");
  const [query, setQuery] = useState("");
  const [dragging, setDragging] = useState(false);
  const [highlightFile, setHighlightFile] = useState<string | null>(null);

  const dragDepth = useRef(0);
  const highlightTimer = useRef<number | null>(null);

  useEffect(() => {
    setActiveId(configuredId);
  }, [configuredId]);

  useEffect(() => {
    if (!activeId) {
      setMods([]);
      setLoading(false);
      setLoadError(null);
      loadedForRef.current = null;
      return;
    }
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    if (loadedForRef.current !== activeId) setMods([]);
    void api
      .listMods(activeId)
      .then((list) => {
        if (cancelled) return;
        setMods(list);
        loadedForRef.current = activeId;
        setLoading(false);
      })
      .catch((error) => {
        if (cancelled) return;
        setLoadError(errorMessage(error));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeId, reloadToken]);

  useEffect(() => {
    setTranslations({});
    setUpdates([]);
    setDetailFile(null);
    setFilter("all");
    setQuery("");
  }, [activeId]);

  const modsKey = useMemo(
    () => mods.map((mod) => mod.fileName).join("|"),
    [mods],
  );

  useEffect(() => {
    if (!activeId || modsKey.length === 0) return;
    let cancelled = false;
    void api
      .translateInstalledMods(activeId)
      .then((map) => {
        if (cancelled) return;
        if (Object.keys(map).length > 0) setTranslations(map);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [activeId, modsKey]);

  useEffect(
    () => () => {
      if (highlightTimer.current) window.clearTimeout(highlightTimer.current);
    },
    [],
  );

  const handleSelectInstance = async (value: string) => {
    if (value === activeId) return;
    setActiveId(value);
    await selectVersion(value);
    const latest = useAppStore.getState().boot?.config.selectedVersion ?? null;
    if (latest !== value) setActiveId(latest);
  };

  const handleRefresh = useCallback(() => {
    setReloadToken((token) => token + 1);
    void refresh(true);
  }, [refresh]);

  const handleOpenFolder = () => {
    if (!activeId) return;
    void api
      .openPath("mods", activeId)
      .catch((error) => toast("error", "无法打开模组目录", errorMessage(error)));
  };

  const handleCheckUpdates = async () => {
    if (!activeId || checkingUpdates) return;
    setCheckingUpdates(true);
    try {
      const result = await api.checkModUpdates(activeId);
      setUpdates(result);
      if (result.length === 0) {
        toast("success", "模组已是最新", "没有检测到可用的更新");
      } else {
        toast(
          "info",
          "发现 " + result.length + " 个可更新模组",
          result.slice(0, 3).map((item) => item.name).join("、"),
        );
      }
    } catch (error) {
      toast("error", "检查更新失败", errorMessage(error));
    } finally {
      setCheckingUpdates(false);
    }
  };

  const importPaths = useCallback(
    async (paths: string[]) => {
      if (!activeId || paths.length === 0) return;
      const report = await api.importMods(activeId, paths);
      if (report.errors.length > 0) {
        toast("error", "部分模组未导入", report.errors.slice(0, 3).join("；"));
      }
      if (report.skipped.length > 0) {
        toast("warning", "已跳过重复文件", report.skipped.slice(0, 3).join("；"));
      }
      if (report.changed.length > 0) {
        toast("success", "导入完成", report.changed.length + " 个模组已加入 mods 目录");
      } else if (report.errors.length === 0 && report.skipped.length === 0) {
        toast("info", "没有导入任何文件", "选择的文件可能不是有效的模组包");
      }
      setReloadToken((token) => token + 1);
    },
    [activeId, toast],
  );

  const handleImport = async () => {
    if (!activeId || importing) return;
    if (!isTauri()) {
      toast("info", "浏览器预览模式", "文件选择与导入只会在桌面版中执行。");
      return;
    }
    setImporting(true);
    try {
      const files = await pickModFiles();
      if (files.length > 0) await importPaths(files);
    } catch (error) {
      toast("error", "导入失败", errorMessage(error));
    } finally {
      setImporting(false);
    }
  };

  const handleToggle = async (mod: ModInfo, next: boolean) => {
    if (!activeId || busyAction) return;
    const originalFile = mod.fileName;
    setBusyAction({ fileName: originalFile, kind: "toggle" });
    setMods((current) =>
      current.map((item) =>
        item.fileName === originalFile ? { ...item, enabled: next } : item,
      ),
    );
    try {
      const renamed = await api.toggleMod(activeId, originalFile, next);
      const nextFile = renamed || originalFile;
      setMods((current) =>
        current.map((item) =>
          item.fileName === originalFile
            ? { ...item, enabled: next, fileName: nextFile }
            : item,
        ),
      );
      setDetailFile((current) => (current === originalFile ? nextFile : current));
      toast(
        "success",
        next ? "已启用模组" : "已禁用模组",
        game.running ? mod.name + " · 重启游戏后生效" : mod.name,
      );
    } catch (error) {
      setMods((current) =>
        current.map((item) =>
          item.fileName === originalFile ? { ...item, enabled: !next } : item,
        ),
      );
      toast("error", next ? "无法启用模组" : "无法禁用模组", errorMessage(error));
    } finally {
      setBusyAction(null);
    }
  };

  const handleUpdate = async (mod: ModInfo) => {
    if (!activeId || busyAction) return;
    const update = updates.find(
      (item) =>
        normalizeModFile(item.fileName) === normalizeModFile(mod.fileName),
    );
    if (!update) return;
    setBusyAction({ fileName: mod.fileName, kind: "update" });
    try {
      const report = await api.updateModrinthMod(
        activeId,
        mod.fileName,
        update.latestVersionId,
      );
      if (report.warnings.length > 0) {
        toast("warning", "更新提示", report.warnings.slice(0, 2).join("；"));
      }
      if (report.installed.length > 0) {
        toast(
          "success",
          "模组已更新",
          mod.name + " " + update.latestVersion + " · 重启游戏后生效",
        );
      } else if (report.skipped.length > 0) {
        toast("info", "文件已是最新", mod.name);
      }
      setUpdates((current) =>
        current.filter(
          (item) =>
            normalizeModFile(item.fileName) !== normalizeModFile(mod.fileName),
        ),
      );
      setDetailFile(null);
      setReloadToken((token) => token + 1);
    } catch (error) {
      toast("error", "更新失败", errorMessage(error));
    } finally {
      setBusyAction(null);
    }
  };

  const handleUpdateAll = async () => {
    if (!activeId || updatingAll || updates.length === 0) return;
    setUpdatingAll(true);
    let success = 0;
    const remaining: ModUpdateInfo[] = [];
    for (const item of updates) {
      try {
        await api.updateModrinthMod(activeId, item.fileName, item.latestVersionId);
        success += 1;
      } catch {
        remaining.push(item);
      }
    }
    setUpdates(remaining);
    setUpdatingAll(false);
    setReloadToken((token) => token + 1);
    if (success > 0) {
      toast("success", `已更新 ${success} 个模组`, "重启游戏后生效");
    }
    if (remaining.length > 0) {
      toast("warning", `${remaining.length} 个模组未能更新`, "可在详情中单独重试");
    }
  };

  const handleDelete = async (mod: ModInfo) => {
    if (!activeId || busyAction) return;
    if (
      detailFile &&
      normalizeModFile(detailFile) === normalizeModFile(mod.fileName)
    ) {
      setDetailFile(null);
    }
    const accepted = await askConfirm({
      title: "删除模组「" + mod.name + "」？",
      description:
        "文件 " + mod.fileName + " 会从当前实例的 mods 目录永久删除，无法恢复。",
      confirmLabel: "永久删除",
      danger: true,
    });
    if (!accepted) return;
    setBusyAction({ fileName: mod.fileName, kind: "delete" });
    try {
      await api.deleteMod(activeId, mod.fileName);
      setMods((current) =>
        current.filter((item) => item.fileName !== mod.fileName),
      );
      setUpdates((current) =>
        current.filter(
          (item) =>
            normalizeModFile(item.fileName) !== normalizeModFile(mod.fileName),
        ),
      );
      toast("success", "模组已删除", mod.name);
      setReloadToken((token) => token + 1);
    } catch (error) {
      toast("error", "无法删除模组", errorMessage(error));
    } finally {
      setBusyAction(null);
    }
  };

  const locateMod = (fileName: string) => {
    const key = normalizeModFile(fileName);
    setFilter("all");
    setQuery("");
    setHighlightFile(key);
    if (highlightTimer.current) window.clearTimeout(highlightTimer.current);
    window.setTimeout(() => {
      const node = document.querySelector<HTMLElement>(
        '[data-mod-key="' + CSS.escape(key) + '"]',
      );
      node?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 80);
    highlightTimer.current = window.setTimeout(() => setHighlightFile(null), 2400);
  };

  const hasFileDrag = (event: DragEvent<HTMLDivElement>) =>
    Array.from(event.dataTransfer.types).includes("Files");

  const handleDragEnter = (event: DragEvent<HTMLDivElement>) => {
    if (!hasFileDrag(event)) return;
    event.preventDefault();
    dragDepth.current += 1;
    setDragging(true);
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (!hasFileDrag(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    if (!hasFileDrag(event)) return;
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setDragging(false);
  };

  const handleDrop = async (event: DragEvent<HTMLDivElement>) => {
    if (!hasFileDrag(event)) return;
    event.preventDefault();
    dragDepth.current = 0;
    setDragging(false);
    const files = Array.from(event.dataTransfer.files);
    const jars = files.filter((file) => /\.jar(\.disabled)?$/i.test(file.name));
    if (jars.length === 0) {
      toast("warning", "只支持 .jar 文件", "拖入的文件里没有可导入的模组");
      return;
    }
    if (!isTauri()) {
      toast("info", "浏览器预览模式", "拖入导入只会在桌面版中执行。");
      return;
    }
    const paths = jars
      .map((file) => (file as File & { path?: string }).path)
      .filter((path): path is string => Boolean(path));
    if (paths.length === 0) {
      toast("info", "无法读取文件路径", "请使用「导入 Mod」按钮选择文件。");
      return;
    }
    try {
      await importPaths(paths);
    } catch (error) {
      toast("error", "导入失败", errorMessage(error));
    }
  };

  // Tauri v2 with dragDropEnabled intercepts native OS file drops via onDragDropEvent
  // instead of exposing file.path on DOM DataTransfer items.
  const importPathsRef = useRef(importPaths);
  const toastRef = useRef(toast);
  importPathsRef.current = importPaths;
  toastRef.current = toast;

  useEffect(() => {
    if (!isTauri()) return;
    let active = true;
    let unlisten: (() => void) | undefined;
    void (async () => {
      try {
        const { getCurrentWindow } = await import("@tauri-apps/api/window");
        unlisten = await getCurrentWindow().onDragDropEvent(async (event) => {
          if (!active) return;
          const payload = event.payload;
          if (payload.type === "enter" || payload.type === "over") {
            setDragging(true);
            return;
          }
          if (payload.type === "leave") {
            setDragging(false);
            return;
          }
          if (payload.type === "drop") {
            setDragging(false);
            const jars = payload.paths.filter((item) => /\.jar(\.disabled)?$/i.test(item));
            if (jars.length === 0) {
              toastRef.current("warning", "只支持 .jar 文件", "拖入的文件里没有可导入的模组");
              return;
            }
            try {
              await importPathsRef.current(jars);
            } catch (error) {
              toastRef.current("error", "导入失败", errorMessage(error));
            }
          }
        });
      } catch {
        // outside desktop webview
      }
    })();
    return () => {
      active = false;
      unlisten?.();
    };
  }, []);

  const enabledCount = useMemo(
    () => mods.filter((mod) => mod.enabled).length,
    [mods],
  );
  const disabledCount = mods.length - enabledCount;
  const issueMods = useMemo(() => mods.filter(modHasIssue), [mods]);
  const totalSize = useMemo(
    () => mods.reduce((sum, mod) => sum + mod.size, 0),
    [mods],
  );

  const updateMap = useMemo(() => {
    const map = new Map<string, ModUpdateInfo>();
    for (const item of updates) map.set(normalizeModFile(item.fileName), item);
    return map;
  }, [updates]);

  const translationMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const [file, text] of Object.entries(translations)) {
      map.set(normalizeModFile(file), text);
    }
    return map;
  }, [translations]);

  const descriptionFor = useCallback(
    (mod: ModInfo) =>
      translationMap.get(normalizeModFile(mod.fileName)) ??
      mod.descriptionZh ??
      mod.description ??
      "这个模组没有提供简介。",
    [translationMap],
  );

  const filtered = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    const list = mods.filter((mod) => {
      if (filter === "enabled" && !mod.enabled) return false;
      if (filter === "disabled" && mod.enabled) return false;
      if (filter === "issues" && !modHasIssue(mod)) return false;
      if (keyword) {
        const haystack = (
          mod.name +
          " " +
          (mod.modId ?? "") +
          " " +
          mod.fileName +
          " " +
          mod.authors.join(" ") +
          " " +
          (mod.description ?? "")
        ).toLowerCase();
        if (!haystack.includes(keyword)) return false;
      }
      return true;
    });
    return [...list].sort((left, right) => {
      switch (sort) {
        case "modified":
          return right.modified - left.modified;
        case "size":
          return right.size - left.size;
        case "issues": {
          const leftIssue = modHasIssue(left) ? 1 : 0;
          const rightIssue = modHasIssue(right) ? 1 : 0;
          if (leftIssue !== rightIssue) return rightIssue - leftIssue;
          return left.name.localeCompare(right.name, "zh-CN");
        }
        default:
          return left.name.localeCompare(right.name, "zh-CN");
      }
    });
  }, [mods, query, filter, sort]);

  const versionOptions = useMemo(
    () =>
      versions.map((item) => ({
        value: item.id,
        label: instanceLabel(item.id, item.inheritsFrom, item.loader),
        hint: loaderLabel(item.loader),
      })),
    [versions],
  );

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
            icon={<DownloadCloud size={14} />}
            loading={checkingUpdates}
            onClick={() => void handleCheckUpdates()}
            disabled={!activeId || loading || mods.length === 0}
          >
            检查更新
          </Button>
          <Button
            variant="primary"
            icon={<Plus size={15} />}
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
            art={<CreeperMark size={40} />}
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
            art={<CreeperMark size={40} />}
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
          {/* Slim Context Strip */}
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
              <span className={styles.contextStats}>
                {loading
                  ? "正在扫描…"
                  : `${mods.length} 个模组 · 启用 ${enabledCount} · ${formatBytes(totalSize)}`}
              </span>
            </div>
            <div className={styles.contextAside}>
              {game.running ? (
                <Badge tone="success" dot>
                  游戏运行中
                </Badge>
              ) : null}
              {updates.length > 0 ? (
                <Button
                  size="sm"
                  variant="soft"
                  icon={<DownloadCloud size={13} />}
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
            <IssueBanner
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
                art={<CreeperMark size={40} />}
                title="这个实例还没有模组"
                description="把 .jar 拖到页面上，或从本地导入，也可以到资源中心下载。启用的模组会在下次启动游戏时加载。"
                action={
                  <div className={styles.emptyActions}>
                    <Button
                      variant="primary"
                      icon={<Plus size={15} />}
                      onClick={() => void handleImport()}
                    >
                      导入 Mod
                    </Button>
                    <Button
                      variant="secondary"
                      icon={<DownloadCloud size={14} />}
                      onClick={() => openDownloads("mods")}
                    >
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

function ModCardItem({
  mod,
  description,
  update,
  busy,
  highlighted,
  onOpen,
  onToggle,
  onUpdate,
  onDelete,
  onSearchDep,
}: {
  mod: ModInfo;
  description: string;
  update?: ModUpdateInfo;
  busy: boolean;
  highlighted: boolean;
  onOpen: () => void;
  onToggle: (next: boolean) => void;
  onUpdate: () => void;
  onDelete: () => void;
  onSearchDep: (dep: string) => void;
}) {
  const warnings = modWarningLabels(mod);
  return (
    <Card
      surface={1}
      padded={false}
      data-mod-key={normalizeModFile(mod.fileName)}
      className={cx(
        styles.card,
        !mod.enabled && styles.cardDisabled,
        highlighted && styles.cardHighlight,
      )}
    >
      <div className={styles.cardHead}>
        <button
          type="button"
          className={styles.cardMain}
          onClick={onOpen}
          title={"查看 " + mod.name + " 的详情"}
        >
          <ModIcon mod={mod} size={38} className={styles.cardIcon} />
          <span className={styles.cardCopy}>
            <span className={styles.cardTitleRow}>
              <span className={styles.cardName}>{mod.name}</span>
              {update ? (
                <Badge tone="info" icon={<DownloadCloud size={10} />}>
                  可更新
                </Badge>
              ) : null}
            </span>
            <span className={styles.cardSub}>
              <span className={styles.cardVersion}>
                {mod.version ? "v" + mod.version : "版本未知"}
              </span>
              {mod.authors.length > 0
                ? " · " + mod.authors.slice(0, 2).join("、")
                : ""}
            </span>
          </span>
        </button>
        <span className={styles.cardTools}>
          <Switch
            checked={mod.enabled}
            onChange={onToggle}
            label={(mod.enabled ? "禁用 " : "启用 ") + mod.name}
            disabled={busy}
          />
          <Menu
            trigger={
              <IconButton
                size="sm"
                label={mod.name + " 的更多操作"}
                icon={<EllipsisVertical size={15} />}
              />
            }
          >
            <MenuItem icon={<Info size={15} />} onSelect={onOpen}>
              查看详情
            </MenuItem>
            {update ? (
              <MenuItem
                icon={<DownloadCloud size={15} />}
                onSelect={onUpdate}
                disabled={busy}
              >
                更新到 {update.latestVersion}
              </MenuItem>
            ) : null}
            <MenuSeparator />
            <MenuItem
              danger
              icon={<Trash2 size={15} />}
              onSelect={onDelete}
              disabled={busy}
            >
              删除模组
            </MenuItem>
          </Menu>
        </span>
      </div>
      <p className={styles.cardDesc} title={description}>
        {description}
      </p>
      {warnings.length > 0 ? (
        <div className={styles.cardWarnings}>
          {warnings.slice(0, 2).map((warning) => (
            <Badge
              key={warning}
              tone="warning"
              icon={<AlertTriangle size={10} />}
            >
              {warning}
            </Badge>
          ))}
          {mod.missingDependencies.length > 0 && (
            <button
              type="button"
              className={styles.fixDepBtn}
              onClick={() => onSearchDep(mod.missingDependencies[0])}
              title={`去资源中心搜索 ${mod.missingDependencies[0]}`}
            >
              <Search size={10} />
              补齐前置
            </button>
          )}
        </div>
      ) : null}
      <div className={styles.cardFoot}>
        <span className={styles.cardFile} title={mod.fileName}>
          {mod.fileName}
        </span>
        <span className={styles.cardMetaRow}>
          <span>{formatBytes(mod.size)}</span>
          <span className={styles.metaDot}>·</span>
          <span>{relativeFrom(mod.modified)}</span>
        </span>
      </div>
    </Card>
  );
}

function ModListRow({
  mod,
  description,
  update,
  busy,
  highlighted,
  onOpen,
  onToggle,
  onUpdate,
  onDelete,
}: {
  mod: ModInfo;
  description: string;
  update?: ModUpdateInfo;
  busy: boolean;
  highlighted: boolean;
  onOpen: () => void;
  onToggle: (next: boolean) => void;
  onUpdate: () => void;
  onDelete: () => void;
}) {
  const warnings = modWarningLabels(mod);
  return (
    <div
      data-mod-key={normalizeModFile(mod.fileName)}
      className={cx(
        styles.listRow,
        !mod.enabled && styles.cardDisabled,
        highlighted && styles.listRowHighlight,
      )}
    >
      <button type="button" className={styles.listMain} onClick={onOpen}>
        <ModIcon mod={mod} size={32} className={styles.cardIcon} />
        <div className={styles.listCopy}>
          <div className={styles.listTitleRow}>
            <span className={styles.cardName}>{mod.name}</span>
            <span className={styles.listVer}>{mod.version ? "v" + mod.version : ""}</span>
            {update ? <Badge tone="info">可更新</Badge> : null}
            {warnings[0] ? <Badge tone="warning">{warnings[0]}</Badge> : null}
          </div>
          <p className={styles.listSub}>{description}</p>
        </div>
      </button>
      <span className={styles.listSize}>{formatBytes(mod.size)}</span>
      <div className={styles.listActions}>
        <Switch
          checked={mod.enabled}
          onChange={onToggle}
          label={(mod.enabled ? "禁用 " : "启用 ") + mod.name}
          disabled={busy}
        />
        <Menu
          trigger={
            <IconButton
              size="sm"
              label={mod.name + " 的更多操作"}
              icon={<EllipsisVertical size={15} />}
            />
          }
        >
          <MenuItem icon={<Info size={15} />} onSelect={onOpen}>
            查看详情
          </MenuItem>
          {update ? (
            <MenuItem icon={<DownloadCloud size={15} />} onSelect={onUpdate} disabled={busy}>
              更新到 {update.latestVersion}
            </MenuItem>
          ) : null}
          <MenuSeparator />
          <MenuItem danger icon={<Trash2 size={15} />} onSelect={onDelete} disabled={busy}>
            删除模组
          </MenuItem>
        </Menu>
      </div>
    </div>
  );
}

function ModsSkeletonGrid() {
  return (
    <div className={styles.grid} role="status" aria-label="正在读取模组列表">
      {Array.from({ length: 6 }, (_, index) => (
        <Card key={index} padded={false} className={styles.skeletonCard}>
          <div className={styles.skeletonHead}>
            <Skeleton width={38} height={38} radius={9} />
            <div className={styles.skeletonCopy}>
              <Skeleton width="62%" height={14} />
              <Skeleton width="40%" height={11} />
            </div>
          </div>
          <Skeleton width="100%" height={11} />
          <Skeleton width="84%" height={11} />
          <div className={styles.skeletonFoot}>
            <Skeleton width="52%" height={10} />
            <Skeleton width={48} height={10} />
          </div>
        </Card>
      ))}
    </div>
  );
}

function IssueBanner({
  mods,
  onLocate,
  onSearchDep,
}: {
  mods: ModInfo[];
  onLocate: (fileName: string) => void;
  onSearchDep: (dep: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const entries = useMemo(
    () =>
      mods.flatMap((mod) =>
        modIssues(mod).map((issue) => ({ mod, issue })),
      ),
    [mods],
  );
  if (entries.length === 0) return null;
  const firstMissingDep =
    mods.find((m) => m.missingDependencies.length > 0)?.missingDependencies[0] ?? "";

  return (
    <div className={styles.issueBanner}>
      <div className={styles.issueHead}>
        <span className={styles.issueIcon}>
          <AlertTriangle size={16} />
        </span>
        <div className={styles.issueCopy}>
          <p className={styles.issueTitle}>{mods.length} 个模组需要处理</p>
          <p className={styles.issueSummary}>{summarizeIssueKinds(mods)}</p>
        </div>
        <Button
          variant="ghost"
          size="sm"
          aria-expanded={expanded}
          iconRight={
            expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />
          }
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? "收起问题" : "查看问题"}
        </Button>
      </div>
      {expanded ? (
        <div className={styles.issueBody}>
          <ul className={styles.issueList}>
            {entries.map(({ mod, issue }, index) => (
              <li
                className={styles.issueRow}
                key={mod.fileName + "-" + issue.kind + "-" + index}
              >
                <span className={styles.issueRowName}>
                  {mod.name}
                  {!mod.enabled ? (
                    <span className={styles.issueRowDisabled}>已禁用</span>
                  ) : null}
                </span>
                <Badge tone="warning">{issue.label}</Badge>
                <span className={styles.issueRowDetail} title={issue.detail}>
                  {issue.detail}
                </span>
                {issue.kind === "dependency" && mod.missingDependencies[0] ? (
                  <Button
                    variant="soft"
                    size="sm"
                    icon={<Search size={12} />}
                    onClick={() => onSearchDep(mod.missingDependencies[0])}
                  >
                    搜索 {mod.missingDependencies[0]}
                  </Button>
                ) : null}
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => onLocate(mod.fileName)}
                >
                  定位
                </Button>
              </li>
            ))}
          </ul>
          <div className={styles.issueFoot}>
            <span className={styles.issueHint}>
              安装缺失的前置模组，或禁用、删除冲突的模组后再启动游戏。
            </span>
            <Button
              variant="secondary"
              size="sm"
              icon={<DownloadCloud size={13} />}
              onClick={() => onSearchDep(firstMissingDep)}
            >
              去资源中心找前置
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
