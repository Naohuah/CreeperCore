import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  DownloadCloud,
  FolderOpen,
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
import type { ModInfo } from "../lib/types";
import { CreeperMark } from "./CreeperMark";
import { TileRail } from "./TileRail";
import { tileWallpaperFor } from "../lib/tileWallpapers";

type ModFilter = "all" | "enabled" | "disabled" | "issues";

export function TileModsPage() {
  const boot = useAppStore((s) => s.boot);
  const appearance = useAppStore((s) => s.appearance);
  const openDownloads = useAppStore((s) => s.openDownloads);
  const toast = useAppStore((s) => s.toast);
  const askConfirm = useAppStore((s) => s.askConfirm);
  const selectedId = boot?.config.selectedVersion ?? null;
  const version = boot?.versions.find((item) => item.id === selectedId);
  const [mods, setMods] = useState<ModInfo[]>(boot?.mods ?? []);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<ModFilter>("all");
  const [busyFile, setBusyFile] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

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

  const enabled = mods.filter((mod) => mod.enabled);
  const disabledCount = mods.length - enabled.length;
  const totalSize = mods.reduce((sum, mod) => sum + mod.size, 0);
  const issueMods = mods.filter(
    (mod) =>
      mod.enabled &&
      (mod.missingDependencies.length > 0 || mod.duplicate || mod.readError),
  );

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
      if (filter === "issues") {
        return (
          mod.missingDependencies.length > 0 ||
          mod.duplicate ||
          Boolean(mod.readError)
        );
      }
      return true;
    });
  }, [mods, query, filter]);

  const openFolder = async () => {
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
    <div className="tile-versions-page tile-mods-page">
      <header className="tile-versions-bar">
        <div className="tile-versions-title">
          <span>内容</span>
          <strong>模组</strong>
        </div>

        <label className="tile-version-search">
          <Search size={14} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索模组"
            aria-label="搜索模组"
          />
        </label>

        <div className="tile-version-filters">
          {(
            [
              ["all", "全部"],
              ["enabled", "启用"],
              ["disabled", "禁用"],
              ["issues", "问题"],
            ] as Array<[ModFilter, string]>
          ).map(([value, label]) => (
            <button
              type="button"
              key={value}
              className={cx("tile-version-filter", filter === value && "is-active")}
              onClick={() => setFilter(value)}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="tile-page-actions">
          <button type="button" className="tile-page-action" title="打开目录" onClick={() => void openFolder()}>
            <FolderOpen size={13} />
          </button>
          <button type="button" className="tile-page-action" title="刷新" onClick={() => void loadMods()} disabled={busyFile !== null}>
            <RefreshCw size={13} />
          </button>
          <button type="button" className="tile-page-action is-text" onClick={() => openDownloads("mods")}>
            <DownloadCloud size={13} />
            下载 Mod
          </button>
          <button type="button" className="tile-page-action is-primary" onClick={() => void importMods()} disabled={!selectedId || importing || busyFile !== null}>
            {importing ? <RefreshCw size={13} className="spin" /> : <Plus size={13} />}
            安装
          </button>
        </div>

        <span className="tile-version-count">{filtered.length} 个</span>
      </header>

      {!selectedId ? (
        <div className="tile-versions-empty">
          <CreeperMark size={56} />
          <strong>先选择一个版本</strong>
          <span>模组属于具体版本，选择一个已安装版本后再来。</span>
        </div>
      ) : mods.length === 0 ? (
        <div className="tile-versions-empty">
          <CreeperMark size={56} />
          <strong>还没有安装模组</strong>
          <span>从 Modrinth 下载，或导入本地 .jar。</span>
          <button type="button" className="wall-launch-button" onClick={() => void importMods()}>
            <Plus size={15} />
            安装模组
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="tile-versions-empty">
          <Search size={30} />
          <strong>没有匹配的模组</strong>
          <span>换一个搜索词或筛选条件。</span>
          <button type="button" className="wall-launch-button" onClick={() => { setQuery(""); setFilter("all"); }}>
            清除筛选
          </button>
        </div>
      ) : (
        <div className="mod-wall">
          <div className="mod-wall-context">
            <span>{version ? version.id : selectedId}</span>
            <span>{loaderLabel(version?.loader)}</span>
            <span>启用 {enabled.length}</span>
            <span>禁用 {disabledCount}</span>
            <span>{formatBytes(totalSize)}</span>
            {issueMods.length > 0 && (
              <span className="is-warn"><AlertTriangle size={11} />{issueMods.length} 个需关注</span>
            )}
          </div>

          <div className="mod-wall-grid">
            {filtered.map((mod, index) => {
              const issue =
                mod.missingDependencies.length > 0 ||
                mod.duplicate ||
                Boolean(mod.readError);
              const busy = busyFile === mod.fileName;
              const colorA = modColor(mod.name);
              const colorB = modColor(mod.modId ?? mod.name);
              return (
                <article
                  key={mod.fileName}
                  className={cx(
                    "wall-tile",
                    "wall-mod",
                    !mod.enabled && "is-disabled",
                    issue && "has-issue",
                    index % 5 === 0 && "is-tall",
                  )}
                  style={{
                    background: `linear-gradient(140deg, ${colorA}, ${colorB})`,
                  }}
                >
                  <img
                    className="wall-tile-wallpaper"
                    src={tileWallpaperFor(appearance, index)}
                    alt=""
                  />
                  <div className="wall-mod-pattern" aria-hidden="true" />
                  <div className="wall-top">
                    <span className="wall-kicker">{loaderLabel(mod.loader)}</span>
                    {issue ? (
                      <span className="wall-badge is-warn"><AlertTriangle size={9} />问题</span>
                    ) : mod.enabled ? (
                      <span className="wall-badge">启用</span>
                    ) : (
                      <span className="wall-badge is-soft">禁用</span>
                    )}
                  </div>

                  <div className="wall-mod-mark" aria-hidden="true">
                    {modInitial(mod.name)}
                  </div>

                  <div className="wall-mod-copy">
                    <strong>{mod.name}</strong>
                    <span>
                      {mod.version ? `v${mod.version}` : mod.modId ?? mod.fileName}
                    </span>
                    <p>{mod.descriptionZh || mod.description || mod.fileName}</p>
                    <small>{formatBytes(mod.size)} · {formatRelative(new Date(mod.modified).toISOString())}</small>
                    {issue && (
                      <em>
                        {mod.readError
                          ? "无法读取模组信息"
                          : mod.missingDependencies.length > 0
                            ? `缺少：${mod.missingDependencies.join("、")}`
                            : "重复的 mod ID"}
                      </em>
                    )}
                  </div>

                  <div className="wall-mod-actions">
                    <button
                      type="button"
                      className={cx("wall-mod-switch", mod.enabled && "is-on")}
                      disabled={busy}
                      onClick={() => void toggle(mod, !mod.enabled)}
                    >
                      <span />
                      {mod.enabled ? "已启用" : "已禁用"}
                    </button>
                    <button
                      type="button"
                      className="wall-mod-delete"
                      title="删除模组"
                      disabled={busy}
                      onClick={() => void remove(mod)}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>

          <p className="mod-wall-note">
            <ShieldCheck size={12} />
            依赖检查基于本地元数据；文件修改会在下次启动游戏时生效。
          </p>
        </div>
      )}

      <TileRail active="mods" />
    </div>
  );
}
