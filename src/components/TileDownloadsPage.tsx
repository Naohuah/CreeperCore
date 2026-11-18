import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import { useAppStore } from "../store";
import { api } from "../lib/bridge";
import { cx, errorMessage, formatDate, typeLabel } from "../lib/format";
import type { RemoteVersion, VersionManifest } from "../lib/types";
import { CreeperMark } from "./CreeperMark";
import { TileRail } from "./TileRail";
import { tileWallpaperFor } from "../lib/tileWallpapers";
import { ModrinthBrowser } from "./ModrinthBrowser";
import { ModpackBrowser } from "./ModpackBrowser";
import { ContentBrowser } from "./ContentBrowser";

type Channel = "release" | "snapshot" | "all";
type LoaderMode = "vanilla" | "fabric" | "forge" | "neoforge";
type DownloadSection =
  | "game"
  | "mods"
  | "packs"
  | "resourcepack"
  | "shader"
  | "datapack";

export function TileDownloadsPage() {
  const boot = useAppStore((s) => s.boot);
  const appearance = useAppStore((s) => s.appearance);
  const install = useAppStore((s) => s.install);
  const contentTask = useAppStore((s) => s.contentTask);
  const cancelInstall = useAppStore((s) => s.cancelInstall);
  const startInstall = useAppStore((s) => s.startInstall);
  const navigate = useAppStore((s) => s.navigate);
  const toast = useAppStore((s) => s.toast);
  const selectedInstalled = useAppStore((s) => s.boot?.config.selectedVersion);
  const communitySource = useAppStore(
    (s) => s.boot?.config.communitySource ?? "official",
  );
  const section = useAppStore((s) => s.downloadSection);
  const setSection = useAppStore((s) => s.setDownloadSection);
  const [manifest, setManifest] = useState<VersionManifest | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [channel, setChannel] = useState<Channel>("release");
  const [loaderMode, setLoaderMode] = useState<LoaderMode>("vanilla");
  const [visible, setVisible] = useState(24);

  const loadManifest = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setManifest(await api.fetchRemoteVersions());
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (section === "game") void loadManifest();
  }, [loadManifest, section]);

  const installedSet = useMemo(() => {
    const map = new Map<string, string>();
    for (const version of boot?.versions ?? []) {
      if (version.loader !== "fabric") map.set(version.id, version.id);
    }
    return map;
  }, [boot?.versions]);

  const filtered = useMemo(() => {
    if (!manifest) return [];
    return manifest.versions.filter((version) => {
      if (query.trim() && !version.id.toLowerCase().includes(query.trim().toLowerCase())) {
        return false;
      }
      if (channel === "release") return version.type === "release";
      if (channel === "snapshot") return version.type === "snapshot";
      return true;
    });
  }, [manifest, query, channel]);

  if (!boot) return null;

  const busy = install?.running ?? false;

  const matchedInstalled = (remote: RemoteVersion): string | undefined =>
    loaderMode === "vanilla"
      ? installedSet.get(remote.id)
      : boot.versions.find(
          (version) =>
            version.loader === loaderMode &&
            (version.inheritsFrom === remote.id || version.id.endsWith(`-${remote.id}`)),
        )?.id;

  const installRemote = async (remote: RemoteVersion) => {
    if (busy) {
      toast("warning", "已有任务正在进行", "请等待当前安装完成");
      return;
    }
    await startInstall(remote.id, loaderMode);
  };

  const tabs: Array<[DownloadSection, string]> = [
    ["game", "游戏"],
    ["mods", "Mod"],
    ["packs", "整合包"],
    ["resourcepack", "资源包"],
    ["shader", "光影"],
    ["datapack", "数据包"],
  ];

  return (
    <div className="tile-versions-page tile-downloads-page">
      <header className="tile-downloads-bar">
        <div className="tile-downloads-row">
          <div className="tile-versions-title">
            <span>获取</span>
            <strong>下载</strong>
          </div>

          <div className="tile-download-tabs">
            {tabs.map(([id, label]) => (
              <button
                type="button"
                key={id}
                className={cx("tile-version-filter", section === id && "is-active")}
                onClick={() => setSection(id)}
              >
                {label}
              </button>
            ))}
          </div>

          <span className="tile-version-count">
            {section === "game" ? `${filtered.length} 个版本` : "列表视图"}
          </span>
        </div>

        {section === "game" && <div className="tile-downloads-row is-controls">
          <div className="tile-version-filters">
            {(
              [
                ["vanilla", "原版"],
                ["fabric", "Fabric"],
                ["forge", "Forge"],
                ["neoforge", "NeoForge"],
              ] as Array<[LoaderMode, string]>
            ).map(([id, label]) => (
              <button
                type="button"
                key={id}
                className={cx("tile-version-filter", loaderMode === id && "is-active")}
                onClick={() => setLoaderMode(id)}
              >
                {label}
              </button>
            ))}
          </div>

          <label className="tile-version-search">
            <Search size={14} />
            <input
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setVisible(24);
              }}
              placeholder="搜索版本"
              aria-label="搜索版本"
            />
          </label>

          <div className="tile-version-filters">
            {(
              [
                ["release", "正式版"],
                ["snapshot", "快照"],
                ["all", "全部"],
              ] as Array<[Channel, string]>
            ).map(([id, label]) => (
              <button
                type="button"
                key={id}
                className={cx("tile-version-filter", channel === id && "is-active")}
                onClick={() => {
                  setChannel(id);
                  setVisible(24);
                }}
              >
                {label}
              </button>
            ))}
          </div>

          <span className="tile-source-chip">
            {section === "game"
              ? boot.config.downloadSource === "bmclapi"
                ? "BMCLAPI"
                : "MOJANG"
              : communitySource === "mcim"
                ? "MCIM"
                : "MODRINTH"}
          </span>

          <button
            type="button"
            className="tile-page-action"
            title="刷新版本清单"
            onClick={() => void loadManifest()}
            disabled={loading}
          >
            <RefreshCw size={13} className={loading ? "spin" : undefined} />
          </button>
        </div>}
      </header>

      {(install?.running || contentTask) && (
        <div className="tile-download-task">
          <Loader2 size={16} className="spin" />
          <div>
            <strong>
              {contentTask
                ? contentTask.title
                : install?.loader === "fabric"
                  ? "正在安装 Fabric"
                  : install?.loader === "forge"
                    ? "正在安装 Forge"
                    : install?.loader === "neoforge"
                      ? "正在安装 NeoForge"
                      : "正在安装游戏版本"}
            </strong>
            <span>
              {contentTask
                ? contentTask.detail
                : install?.progress
                  ? `${install.progress.label} · ${install.progress.percent.toFixed(0)}%`
                  : "正在准备下载"}
            </span>
          </div>
          <button
            type="button"
            onClick={() =>
              void (contentTask ? api.cancelModrinthInstall() : cancelInstall())
            }
          >
            <X size={12} />
            取消
          </button>
        </div>
      )}

      {section !== "game" ? (
        <div className="tile-download-browser">
          {section === "mods" ? (
            <ModrinthBrowser
              versions={boot.versions}
              currentId={selectedInstalled}
              onNeedGameVersions={() => setSection("game")}
              showCovers
            />
          ) : section === "packs" ? (
            <ModpackBrowser
              versions={boot.versions}
              currentId={selectedInstalled}
              onNeedGameVersions={() => setSection("game")}
            />
          ) : section === "resourcepack" || section === "shader" || section === "datapack" ? (
            <ContentBrowser
              kind={section}
              versions={boot.versions}
              currentId={selectedInstalled}
              onNeedGameVersions={() => setSection("game")}
            />
          ) : null}
        </div>
      ) : error ? (
        <div className="tile-versions-empty">
          <AlertTriangle size={30} />
          <strong>无法获取版本清单</strong>
          <span>{error}。已安装的版本不受影响。</span>
          <button type="button" className="wall-launch-button" onClick={() => void loadManifest()}>
            重试
          </button>
        </div>
      ) : loading ? (
        <div className="tile-versions-empty">
          <Loader2 size={26} className="spin" />
          <strong>正在获取版本清单…</strong>
        </div>
      ) : filtered.length === 0 ? (
        <div className="tile-versions-empty">
          <Search size={30} />
          <strong>没有匹配的版本</strong>
          <span>换一个搜索词或筛选条件。</span>
        </div>
      ) : (
        <div className="download-wall">
          {filtered.slice(0, visible).map((remote, index) => {
            const installedId = matchedInstalled(remote);
            const current = installedId && installedId === selectedInstalled;
            return (
              <article
                key={remote.id}
                className={cx(
                  "wall-tile",
                  "wall-download",
                  `type-${remote.type}`,
                  installedId && "is-installed",
                  index % 7 === 0 && "is-tall",
                )}
              >
                <div className="wall-tile-art" aria-hidden="true">
                  <img
                    className="wall-tile-wallpaper"
                    src={tileWallpaperFor(appearance, index)}
                    alt=""
                  />
                  <span className="wall-grid" />
                  <span className="wall-download-number">{remote.id}</span>
                  <CreeperMark size={110} muted className="wall-mark" />
                </div>

                <div className="wall-top">
                  <span className="wall-kicker">
                    {remote.type === "release" ? "正式版" : typeLabel(remote.type)}
                  </span>
                  {current ? (
                    <span className="wall-badge">当前</span>
                  ) : installedId ? (
                    <span className="wall-badge is-soft">已安装</span>
                  ) : null}
                </div>

                <div className="wall-download-copy">
                  <strong>{remote.id}</strong>
                  <span>{formatDate(remote.releaseTime)}</span>
                  <small>
                    {loaderMode === "vanilla" ? "原版" : loaderMode.toUpperCase()}
                  </small>
                </div>

                <div className="wall-download-actions">
                  {installedId ? (
                    <button
                      type="button"
                      className="wall-version-action is-primary"
                      onClick={() => {
                        if (current) navigate("launch");
                        else void useAppStore.getState().selectVersion(installedId);
                      }}
                    >
                      {current ? "去启动" : "设为当前"}
                      <ArrowUpRight size={11} />
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="wall-version-action is-primary"
                      disabled={busy}
                      onClick={() => void installRemote(remote)}
                    >
                      <Plus size={11} />
                      安装
                    </button>
                  )}
                </div>
              </article>
            );
          })}

          {filtered.length > visible && (
            <button
              type="button"
              className="wall-tile wall-add"
              onClick={() => setVisible((count) => count + 24)}
            >
              <span className="wall-add-icon"><Plus size={18} /></span>
              <strong>加载更多</strong>
              <span>还有 {filtered.length - visible} 个版本</span>
            </button>
          )}
        </div>
      )}

      <TileRail active="downloads" />
    </div>
  );
}
