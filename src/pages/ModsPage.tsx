import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  DownloadCloud,
  FolderOpen,
  Package,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { useAppStore } from "../store";
import { api, isTauri, pickModFiles } from "../lib/bridge";
import {
  cx,
  errorMessage,
  formatBytes,
  formatRelative,
  loaderLabel,
  modColor,
  modInitial,
} from "../lib/format";
import { CreeperMark } from "../components/CreeperMark";
import { EmptyState, LoaderBadge, PageHeader, Toggle } from "../components/Ui";
import type { ModInfo, ModUpdateInfo } from "../lib/types";

type ModFilter = "all" | "enabled" | "disabled" | "issues";

export function ModsPage() {
  const boot = useAppStore((s) => s.boot);
  const navigate = useAppStore((s) => s.navigate);
  const openDownloads = useAppStore((s) => s.openDownloads);
  const toast = useAppStore((s) => s.toast);
  const askConfirm = useAppStore((s) => s.askConfirm);
  const selectedId = boot?.config.selectedVersion ?? null;
  const version = boot?.versions.find((item) => item.id === selectedId);
  const [mods, setMods] = useState<ModInfo[]>(boot?.mods ?? []);
  const [query, setQuery] = useState("");
  const [showConflictHelp, setShowConflictHelp] = useState(false);
  const [filter, setFilter] = useState<ModFilter>("all");
  const [busyFile, setBusyFile] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [updates, setUpdates] = useState<ModUpdateInfo[]>([]);
  const [checkingUpdates, setCheckingUpdates] = useState(false);
  const [updatingFile, setUpdatingFile] = useState<string | null>(null);

  useEffect(() => {
    setMods(boot?.mods ?? []);
  }, [boot?.mods]);

  const loadMods = useCallback(async () => {
    if (!selectedId) return;
    try {
      setMods(await api.listMods(selectedId));
    } catch (error) {
      toast("error", "无法读取模组目录", errorMessage(error));
    }
  }, [selectedId, toast]);

  useEffect(() => {
    if (selectedId) void loadMods();
  }, [selectedId, loadMods]);

  useEffect(() => {
    const refresh = () => {
      if (selectedId) void loadMods();
    };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [selectedId, loadMods]);

  useEffect(() => {
    setUpdates([]);
  }, [selectedId]);

  const modsKey = mods.map((mod) => mod.fileName).join("|");
  useEffect(() => {
    if (!selectedId || mods.length === 0) return;
    let cancelled = false;
    void api
      .translateInstalledMods(selectedId)
      .then((translations) => {
        if (cancelled || Object.keys(translations).length === 0) return;
        setMods((items) =>
          items.map((mod) =>
            translations[mod.fileName]
              ? { ...mod, descriptionZh: translations[mod.fileName] }
              : mod,
          ),
        );
      })
      .catch(() => {
        // Offline or translation service unavailable: keep the original description.
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId, modsKey]);

  const checkUpdates = async () => {
    if (!selectedId || checkingUpdates) return;
    setCheckingUpdates(true);
    try {
      const result = await api.checkModUpdates(selectedId);
      setUpdates(result);
      toast(
        result.length > 0 ? "info" : "success",
        result.length > 0 ? `发现 ${result.length} 个模组可更新` : "模组已是最新",
      );
    } catch (error) {
      toast("error", "检查更新失败", errorMessage(error));
    } finally {
      setCheckingUpdates(false);
    }
  };

  const installUpdate = async (update: ModUpdateInfo) => {
    if (!selectedId || updatingFile) return;
    setUpdatingFile(update.fileName);
    try {
      await api.updateModrinthMod(
        selectedId,
        update.fileName,
        update.latestVersionId,
      );
      setUpdates((items) => items.filter((item) => item.fileName !== update.fileName));
      await loadMods();
      toast("success", "模组已更新", `${update.name} ${update.latestVersion} · 下次启动生效`);
    } catch (error) {
      toast("error", "更新模组失败", errorMessage(error));
    } finally {
      setUpdatingFile(null);
    }
  };

  const enabled = mods.filter((mod) => mod.enabled);
  const hasIssue = (mod: ModInfo) =>
    mod.missingDependencies.length > 0 ||
    (mod.dependencyIssues?.length ?? 0) > 0 ||
    (mod.conflicts?.length ?? 0) > 0 ||
    mod.duplicate ||
    Boolean(mod.readError);
  const issueMods = mods.filter((mod) => mod.enabled && hasIssue(mod));
  const compatMods = mods.filter(
    (mod) =>
      mod.enabled &&
      ((mod.dependencyIssues?.length ?? 0) > 0 || (mod.conflicts?.length ?? 0) > 0),
  );
  const compatMessages = (mod: ModInfo) => [
    ...(mod.dependencyIssues ?? []),
    ...(mod.conflicts ?? []),
  ];
  const disabledCount = mods.length - enabled.length;
  const totalSize = mods.reduce((sum, mod) => sum + mod.size, 0);

  const filtered = useMemo(() => {
    return mods.filter((mod) => {
      if (
        query.trim() &&
        !`${mod.name} ${mod.modId ?? ""} ${mod.fileName}`
          .toLowerCase()
          .includes(query.trim().toLowerCase())
      ) {
        return false;
      }
      if (filter === "enabled") return mod.enabled;
      if (filter === "disabled") return !mod.enabled;
      if (filter === "issues") return hasIssue(mod);
      return true;
    });
  }, [mods, query, filter]);

  const openModsFolder = async () => {
    try {
      await api.openPath("mods", selectedId);
    } catch (error) {
      toast("error", "无法打开模组目录", errorMessage(error));
    }
  };

  const toggle = async (mod: ModInfo, next: boolean) => {
    if (!selectedId) return;
    setBusyFile(mod.fileName);
    try {
      await api.toggleMod(selectedId, mod.fileName, next);
      await loadMods();
      toast("success", next ? "已启用" : "已禁用", mod.name);
    } catch (error) {
      toast("error", "无法修改模组", errorMessage(error));
    } finally {
      setBusyFile(null);
    }
  };

  const remove = async (mod: ModInfo) => {
    if (!selectedId) return;
    const accepted = await askConfirm({
      title: `删除模组 ${mod.name}？`,
      description: "模组文件会被永久删除，无法恢复。",
      confirmLabel: "永久删除",
      danger: true,
    });
    if (!accepted) return;
    setBusyFile(mod.fileName);
    try {
      await api.deleteMod(selectedId, mod.fileName);
      await loadMods();
      toast("success", "模组已删除", mod.name);
    } catch (error) {
      toast("error", "无法删除模组", errorMessage(error));
    } finally {
      setBusyFile(null);
    }
  };

  const importMods = async () => {
    if (!selectedId) return;
    if (!isTauri()) {
      toast("info", "浏览器预览模式", "文件选择器只在桌面版中可用");
      return;
    }
    setImporting(true);
    try {
      const files = await pickModFiles();
      if (files.length === 0) return;
      const report = await api.importMods(selectedId, files);
      await loadMods();
      if (report.errors.length > 0) {
        toast("error", "部分模组未导入", report.errors.join("；"));
      } else if (report.skipped.length > 0) {
        toast("warning", "已跳过重复文件", report.skipped.join("；"));
      } else {
        toast("success", "安装完成", `${report.changed.length} 个模组已放入 mods 目录`);
      }
    } catch (error) {
      toast("error", "导入失败", errorMessage(error));
    } finally {
      setImporting(false);
    }
  };

  if (!boot) return null;

  return (
    <div className="page mods-page">
      <PageHeader
        title="模组管理"
        description="管理当前版本的模组、依赖和启用状态。"
        actions={
          <div className="page-action-row">
            <button type="button" className="btn btn-ghost" onClick={() => void openModsFolder()}>
              <FolderOpen size={15} />
              打开目录
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => void loadMods()}
              disabled={busyFile !== null}
            >
              <RefreshCw size={15} />
              刷新
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => void checkUpdates()}
              disabled={!selectedId || checkingUpdates || updatingFile !== null}
            >
              <RefreshCw size={15} className={checkingUpdates ? "spin" : undefined} />
              {checkingUpdates ? "检查中…" : "检查更新"}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => openDownloads("mods")}
            >
              <DownloadCloud size={15} />
              下载新 Mod
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void importMods()}
              disabled={!selectedId || importing || busyFile !== null}
            >
              {importing ? <RefreshCw size={15} className="spin" /> : <Plus size={15} />}
              安装模组
            </button>
          </div>
        }
      />

      {!selectedId ? (
        <section className="panel">
          <EmptyState
            art={<CreeperMark size={56} />}
            title="先选择一个版本"
            description="模组属于具体的游戏版本。安装或选择一个带模组加载器的版本后再来。"
            action={
              <button type="button" className="btn btn-primary" onClick={() => navigate("versions")}>
                前往版本管理
              </button>
            }
          />
        </section>
      ) : (
        <>
          <div className="context-bar">
            <div className="context-main">
              <CreeperMark size={28} />
              <strong>{version ? version.id : selectedId}</strong>
              <LoaderBadge loader={version?.loader ?? "vanilla"} compact />
              <span>{loaderLabel(version?.loader)}</span>
            </div>
            <div className="context-stats">
              <span>已启用 {enabled.length}</span>
              <span>已禁用 {disabledCount}</span>
              <span>{formatBytes(totalSize)}</span>
            </div>
          </div>

          {updates.length > 0 && (
            <div className="inline-alert info mod-update-alert">
              <RefreshCw size={16} />
              <div className="mod-update-copy">
                <strong>{updates.length} 个模组可以更新</strong>
                <span>更新会替换旧文件，进入游戏前生效；正在运行的游戏不受影响。</span>
                <div className="mod-update-list">
                  {updates.map((update) => (
                    <div className="mod-update-row" key={update.fileName}>
                      <span title={update.fileName}>{update.name}</span>
                      <small>
                        {update.currentVersion || "当前版本"} → {update.latestVersion}
                      </small>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={updatingFile !== null}
                        onClick={() => void installUpdate(update)}
                      >
                        {updatingFile === update.fileName ? "更新中…" : "更新"}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {issueMods.length > 0 && (
            <div className="inline-alert warn">
              <AlertTriangle size={16} />
              <div>
                <strong>{issueMods.length} 个模组需要关注</strong>
                <span>
                  {issueMods
                    .slice(0, 3)
                    .map((mod) =>
                      mod.dependencyIssues?.length
                        ? `${mod.name}：${mod.dependencyIssues[0]}`
                        : mod.conflicts?.length
                          ? `${mod.name}：${mod.conflicts[0]}`
                          : mod.missingDependencies.length > 0
                            ? `${mod.name} 缺少 ${mod.missingDependencies.join("、")}`
                            : `${mod.name} 存在重复或读取问题`,
                    )
                    .join("；")}
                </span>
              </div>
              <div className="mod-issue-actions">
                {compatMods.length > 0 && (
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => setShowConflictHelp((open) => !open)}
                  >
                    {showConflictHelp ? "收起建议" : "查看兼容性建议"}
                  </button>
                )}
                <button type="button" className="text-button" onClick={() => setFilter("issues")}>
                  只看有问题的
                </button>
              </div>
            </div>
          )}

          {showConflictHelp && compatMods.length > 0 && (
            <div className="mod-conflict-help">
              <div className="mod-conflict-help-head">
                <AlertTriangle size={15} />
                <div>
                  <strong>模组依赖与兼容性处理建议</strong>
                  <span>这些提示来自依赖版本范围和 breaks / conflicts 声明，已按当前安装版本匹配。</span>
                </div>
              </div>
              <div className="mod-conflict-list">
                {compatMods.flatMap((mod) =>
                  compatMessages(mod).map((message, index) => (
                    <div className="mod-conflict-item" key={`${mod.fileName}-${index}`}>
                      <strong>{mod.name}</strong>
                      <span>{message}</span>
                    </div>
                  )),
                )}
              </div>
              <p>
                优先更新被声明不兼容的模组到更高版本；如果暂时没有兼容版本，再到“有问题”中禁用其中一个模组。
              </p>
              <div className="mod-conflict-actions">
                <button type="button" className="btn btn-primary btn-sm" onClick={() => openDownloads("mods")}>
                  打开 Mod 下载
                </button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setFilter("issues")}>
                  只看问题模组
                </button>
              </div>
            </div>
          )}

          <div className="toolbar">
            <label className="search-box">
              <Search size={15} />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="搜索模组"
                aria-label="搜索模组"
              />
            </label>
            <div className="filter-pills">
              {(
                [
                  ["all", "全部"],
                  ["enabled", "已启用"],
                  ["disabled", "已禁用"],
                  ["issues", "有问题"],
                ] as Array<[ModFilter, string]>
              ).map(([value, label]) => (
                <button
                  type="button"
                  key={value}
                  className={cx("filter-pill", filter === value && "is-active")}
                  onClick={() => setFilter(value)}
                >
                  {label}
                </button>
              ))}
            </div>
            <span className="result-count">{filtered.length} 个模组</span>
          </div>

          {mods.length === 0 ? (
            <section className="panel mods-empty-panel empty-fill-panel">
              <EmptyState
                art={<Package size={30} />}
                title="还没有安装模组"
                description="从 Modrinth 下载，或选择一个本地 .jar 文件加入当前版本。"
                action={
                  <div className="empty-actions">
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => openDownloads("mods")}
                    >
                      <DownloadCloud size={15} />
                      下载 Mod
                    </button>
                    <button type="button" className="btn btn-primary" onClick={() => void importMods()}>
                      <Plus size={15} />
                      安装模组
                    </button>
                  </div>
                }
              />
            </section>
          ) : filtered.length === 0 ? (
            <section className="panel mods-empty-panel empty-fill-panel">
              <EmptyState art={<Search size={28} />} title="没有匹配的模组" description="换一个搜索词或筛选条件。" />
            </section>
          ) : (
            <section className="panel data-panel">
              <div className="data-head mod-table">
                <span>模组</span>
                <span>加载器</span>
                <span>状态</span>
                <span />
              </div>
              {filtered.map((mod) => {
                const issue = hasIssue(mod);
                const busy = busyFile === mod.fileName;
                return (
                  <div className={cx("data-row mod-table", !mod.enabled && "is-disabled")} key={mod.fileName}>
                    <div className="mod-primary">
                      <span
                        className={cx("mod-tile", mod.icon && "has-image")}
                        style={
                          mod.icon
                            ? undefined
                            : {
                                background: `linear-gradient(135deg, ${modColor(
                                  mod.name,
                                )}, ${modColor(mod.modId ?? mod.name)})`,
                              }
                        }
                      >
                        {mod.icon ? (
                          <img src={mod.icon} alt="" loading="lazy" />
                        ) : (
                          modInitial(mod.name)
                        )}
                      </span>
                      <div className="mod-copy">
                        <div className="mod-title">
                          <strong>{mod.name}</strong>
                          {mod.version && <span>v{mod.version}</span>}
                          {mod.duplicate && <span className="tag tag-danger">重复</span>}
                        </div>
                        <span className="mod-description" title={mod.description ?? undefined}>
                          {mod.descriptionZh || mod.description || mod.fileName}
                        </span>
                        <span className="mod-meta">
                          {mod.modId ?? "未知 ID"} · {formatBytes(mod.size)} ·{" "}
                          {formatRelative(new Date(mod.modified).toISOString())}
                        </span>
                        {issue && (
                          <span className="mod-warning">
                            <AlertTriangle size={12} />
                            {mod.dependencyIssues?.length
                              ? `依赖版本：${mod.dependencyIssues[0]}`
                              : mod.conflicts?.length
                                ? `兼容性：${mod.conflicts[0]}`
                                : mod.readError
                                ? "无法读取模组信息"
                                : mod.missingDependencies.length > 0
                                  ? `缺少依赖：${mod.missingDependencies.join("、")}`
                                  : "存在重复的 mod ID"}
                          </span>
                        )}
                      </div>
                    </div>
                    <div>
                      <LoaderBadge loader={mod.loader === "unknown" ? "unknown" : mod.loader} compact />
                    </div>
                    <div className="mod-toggle">
                      <Toggle
                        checked={mod.enabled}
                        disabled={busy}
                        onChange={(next) => void toggle(mod, next)}
                        label={`${mod.enabled ? "禁用" : "启用"} ${mod.name}`}
                      />
                      <span>{mod.enabled ? "启用" : "禁用"}</span>
                    </div>
                    <div className="row-actions">
                      <button
                        type="button"
                        className="icon-button subtle danger-hover"
                        title="删除模组"
                        disabled={busy}
                        onClick={() => void remove(mod)}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </section>
          )}

          <p className="page-note">
            <ShieldCheck size={13} />
            依赖检查基于本地模组元数据；文件修改会在下次启动游戏时生效。
          </p>
        </>
      )}
    </div>
  );
}
