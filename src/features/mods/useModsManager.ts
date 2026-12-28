import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
} from "react";

import { api, isTauri, pickModFiles } from "../../lib/bridge";
import { errorMessage, instanceLabel, loaderLabel } from "../../lib/format";
import type { ModInfo, ModUpdateInfo } from "../../lib/types";
import { useAppStore } from "../../store";
import { modHasIssue, normalizeModFile, type ModBusyKind } from "./issues";

export type ModFilter = "all" | "enabled" | "disabled" | "issues";
export type ModSort = "name" | "modified" | "size" | "issues";
export type ModView = "grid" | "list";

export interface ModBusyAction {
  fileName: string;
  kind: ModBusyKind;
}

export function useModsManager() {
  const boot = useAppStore((state) => state.boot);
  const game = useAppStore((state) => state.game);
  const selectVersion = useAppStore((state) => state.selectVersion);
  const refresh = useAppStore((state) => state.refresh);
  const toast = useAppStore((state) => state.toast);
  const askConfirm = useAppStore((state) => state.askConfirm);
  const aesthetic = useAppStore((state) => state.theme.aesthetic);

  const versions = useMemo(() => boot?.versions ?? [], [boot]);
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
  const [busyAction, setBusyAction] = useState<ModBusyAction | null>(null);
  const [detailFile, setDetailFile] = useState<string | null>(null);
  const [filter, setFilter] = useState<ModFilter>("all");
  const [sort, setSort] = useState<ModSort>("name");
  const [view, setView] = useState<ModView>(aesthetic === "editorial" ? "list" : "grid");
  const [query, setQuery] = useState("");
  const [dragging, setDragging] = useState(false);
  const [highlightFile, setHighlightFile] = useState<string | null>(null);

  useEffect(() => {
    setView(aesthetic === "editorial" ? "list" : "grid");
  }, [aesthetic]);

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

  const modsKey = useMemo(() => mods.map((mod) => mod.fileName).join("|"), [mods]);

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
          `发现 ${result.length} 个可更新模组`,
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
        toast("success", "导入完成", `${report.changed.length} 个模组已加入 mods 目录`);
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
        game.running ? `${mod.name} · 重启游戏后生效` : mod.name,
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
      (item) => normalizeModFile(item.fileName) === normalizeModFile(mod.fileName),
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
          `${mod.name} ${update.latestVersion} · 重启游戏后生效`,
        );
      } else if (report.skipped.length > 0) {
        toast("info", "文件已是最新", mod.name);
      }
      setUpdates((current) =>
        current.filter(
          (item) => normalizeModFile(item.fileName) !== normalizeModFile(mod.fileName),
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
    if (detailFile && normalizeModFile(detailFile) === normalizeModFile(mod.fileName)) {
      setDetailFile(null);
    }
    const accepted = await askConfirm({
      title: `删除模组「${mod.name}」？`,
      description: `文件 ${mod.fileName} 会从当前实例的 mods 目录永久删除，无法恢复。`,
      confirmLabel: "永久删除",
      danger: true,
    });
    if (!accepted) return;
    setBusyAction({ fileName: mod.fileName, kind: "delete" });
    try {
      await api.deleteMod(activeId, mod.fileName);
      setMods((current) => current.filter((item) => item.fileName !== mod.fileName));
      setUpdates((current) =>
        current.filter(
          (item) => normalizeModFile(item.fileName) !== normalizeModFile(mod.fileName),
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
        `[data-mod-key="${CSS.escape(key)}"]`,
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

  const enabledCount = useMemo(() => mods.filter((mod) => mod.enabled).length, [mods]);
  const disabledCount = mods.length - enabledCount;
  const issueMods = useMemo(() => mods.filter(modHasIssue), [mods]);
  const totalSize = useMemo(() => mods.reduce((sum, mod) => sum + mod.size, 0), [mods]);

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

  return {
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
  };
}
