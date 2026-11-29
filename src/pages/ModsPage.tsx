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
import {
  CCBadge,
  CCButton,
  CCPageHeader,
  CCSegmented,
  CCSwitch,
} from "../ui/primitives";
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
      toast("success", "模组已更新", `${update.name} ${update.latestVersion} · 重启游戏后生效`);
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
    <div className="cc-page cc-mods">
      <CCPageHeader
        eyebrow="INSTANCE CONTENT"
        title="模组管理"
        description="管理当前版本的模组、依赖和启用状态。"
        actions={
          <>
            <CCButton
              variant="ghost"
              size="sm"
              icon={<FolderOpen size={14} />}
              onClick={() => void openModsFolder()}
            >
              打开目录
            </CCButton>
            <CCButton
              variant="secondary"
              size="sm"
              icon={<RefreshCw size={14} />}
              onClick={() => void loadMods()}
              disabled={busyFile !== null}
            >
              刷新
            </CCButton>
            <CCButton
              variant="secondary"
              size="sm"
              icon={<RefreshCw size={14} className={checkingUpdates ? "spin" : undefined} />}
              onClick={() => void checkUpdates()}
              disabled={!selectedId || checkingUpdates || updatingFile !== null}
            >
              {checkingUpdates ? "检查中…" : "检查更新"}
            </CCButton>
            <CCButton
              variant="secondary"
              size="sm"
              icon={<DownloadCloud size={14} />}
              onClick={() => openDownloads("mods")}
            >
              下载新 Mod
            </CCButton>
            <CCButton
              variant="primary"
              size="sm"
              icon={importing ? <RefreshCw size={14} className="spin" /> : <Plus size={14} />}
              onClick={() => void importMods()}
              disabled={!selectedId || importing || busyFile !== null}
            >
              安装模组
            </CCButton>
          </>
        }
      />

      {!selectedId ? (
        <div className="cc-empty">
          <CreeperMark size={48} />
          <strong>先选择一个版本</strong>
          <p>模组属于具体的游戏版本。安装或选择一个带模组加载器的版本后再来。</p>
          <CCButton variant="primary" onClick={() => navigate("versions")}>
            前往版本管理
          </CCButton>
        </div>
      ) : (
        <>
          <div className="cc-context">
            <div className="cc-context-main">
              <span className="cc-context-icon"><Package size={16} /></span>
              <strong>{version ? version.id : selectedId}</strong>
              <CCBadge tone="neutral">{loaderLabel(version?.loader)}</CCBadge>
            </div>
            <div className="cc-context-stats">
              <span>已启用 {enabled.length}</span>
              <span>已禁用 {disabledCount}</span>
              <span>{formatBytes(totalSize)}</span>
            </div>
          </div>

          {updates.length > 0 && (
            <div className="cc-notice cc-notice-info">
              <RefreshCw size={15} />
              <div>
                <strong>{updates.length} 个模组可以更新</strong>
                <div className="cc-update-list">
                  {updates.map((update) => (
                    <div className="cc-update-row" key={update.fileName}>
                      <span title={update.fileName}>{update.name}</span>
                      <small>{update.currentVersion || "当前版本"} → {update.latestVersion}</small>
                      <CCButton
                        variant="secondary"
                        size="sm"
                        disabled={updatingFile !== null}
                        onClick={() => void installUpdate(update)}
                      >
                        {updatingFile === update.fileName ? "更新中…" : "更新"}
                      </CCButton>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {issueMods.length > 0 && (
            <div className="cc-notice cc-notice-warn">
              <AlertTriangle size={15} />
              <div>
                <strong>{issueMods.length} 个模组需要关注</strong>
                <p>
                  {issueMods.slice(0, 3).map((mod) =>
                    mod.dependencyIssues?.length
                      ? `${mod.name}：${mod.dependencyIssues[0]}`
                      : mod.conflicts?.length
                        ? `${mod.name}：${mod.conflicts[0]}`
                        : mod.missingDependencies.length > 0
                          ? `${mod.name} 缺少 ${mod.missingDependencies.join("、")}`
                          : `${mod.name} 存在重复或读取问题`,
                  ).join("；")}
                </p>
              </div>
              <div className="cc-notice-actions">
                {compatMods.length > 0 && (
                  <button type="button" className="cc-text-button" onClick={() => setShowConflictHelp((open) => !open)}>
                    {showConflictHelp ? "收起建议" : "兼容性建议"}
                  </button>
                )}
                <button type="button" className="cc-text-button" onClick={() => setFilter("issues")}>
                  只看问题
                </button>
              </div>
            </div>
          )}

          {showConflictHelp && compatMods.length > 0 && (
            <div className="cc-conflict-help">
              <strong>依赖与兼容性处理建议</strong>
              {compatMods.flatMap((mod) =>
                compatMessages(mod).map((message, index) => (
                  <div className="cc-conflict-row" key={`${mod.fileName}-${index}`}>
                    <span>{mod.name}</span>
                    <small>{message}</small>
                  </div>
                )),
              )}
              <CCButton variant="secondary" size="sm" onClick={() => openDownloads("mods")}>
                打开 Mod 下载
              </CCButton>
            </div>
          )}

          <div className="cc-toolbar">
            <label className="cc-search">
              <Search size={15} />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="搜索模组"
                aria-label="搜索模组"
              />
            </label>
            <CCSegmented
              value={filter}
              onChange={setFilter}
              label="模组筛选"
              options={[
                { value: "all", label: "全部" },
                { value: "enabled", label: "已启用" },
                { value: "disabled", label: "已禁用" },
                { value: "issues", label: "有问题" },
              ]}
            />
            <span className="cc-result-count">{filtered.length} 个模组</span>
          </div>

          {mods.length === 0 ? (
            <div className="cc-empty">
              <Package size={42} />
              <strong>还没有安装模组</strong>
              <p>从 Modrinth 下载，或选择一个本地 .jar 文件加入当前版本。</p>
              <div className="cc-empty-actions">
                <CCButton variant="secondary" onClick={() => openDownloads("mods")}>下载 Mod</CCButton>
                <CCButton variant="primary" onClick={() => void importMods()}>安装模组</CCButton>
              </div>
            </div>
          ) : filtered.length === 0 ? (
            <div className="cc-empty">
              <Search size={36} />
              <strong>没有匹配的模组</strong>
              <p>换一个搜索词或筛选条件。</p>
            </div>
          ) : (
            <div className="cc-mod-list">
              {filtered.map((mod) => {
                const issue = hasIssue(mod);
                const busy = busyFile === mod.fileName;
                return (
                  <article className={cx("cc-mod-card", !mod.enabled && "is-disabled")} key={mod.fileName}>
                    <span
                      className={cx("cc-mod-icon", mod.icon && "has-image")}
                      style={mod.icon ? undefined : {
                        background: `linear-gradient(135deg, ${modColor(mod.name)}, ${modColor(mod.modId ?? mod.name)})`,
                      }}
                    >
                      {mod.icon ? <img src={mod.icon} alt="" loading="lazy" /> : modInitial(mod.name)}
                    </span>
                    <div className="cc-mod-copy">
                      <div className="cc-mod-title">
                        <strong>{mod.name}</strong>
                        {mod.version && <span>v{mod.version}</span>}
                        {mod.duplicate && <CCBadge tone="warn">重复</CCBadge>}
                      </div>
                      <p title={mod.description ?? undefined}>
                        {mod.descriptionZh || mod.description || mod.fileName}
                      </p>
                      <div className="cc-mod-meta">
                        <span>{mod.modId ?? "未知 ID"}</span>
                        <span>{formatBytes(mod.size)}</span>
                        <span>{formatRelative(new Date(mod.modified).toISOString())}</span>
                        <span>{loaderLabel(mod.loader)}</span>
                      </div>
                      {issue && (
                        <div className="cc-mod-warning">
                          <AlertTriangle size={12} />
                          <span>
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
                        </div>
                      )}
                    </div>
                    <div className="cc-mod-actions">
                      <CCSwitch
                        checked={mod.enabled}
                        disabled={busy}
                        onChange={(next) => void toggle(mod, next)}
                        label={`${mod.enabled ? "禁用" : "启用"} ${mod.name}`}
                      />
                      <button
                        type="button"
                        className="cc-icon-button cc-danger"
                        title="删除模组"
                        disabled={busy}
                        onClick={() => void remove(mod)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          <p className="cc-note">
            <ShieldCheck size={13} />
            依赖检查基于本地模组元数据；文件修改在重启游戏后生效。
          </p>
        </>
      )}
    </div>
  );
}
