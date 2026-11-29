import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Check,
  ChevronRight,
  Download,
  Loader2,
  Play,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import { useAppStore } from "../store";
import { api } from "../lib/bridge";
import { cx, errorMessage, formatDate, typeLabel } from "../lib/format";
import { PageHeader, StatusPill } from "../components/Ui";
import { ContentBrowser } from "../components/ContentBrowser";
import { ModrinthBrowser } from "../components/ModrinthBrowser";
import { ModpackBrowser } from "../components/ModpackBrowser";
import type { RemoteVersion, VersionManifest } from "../lib/types";

type Channel = "release" | "snapshot" | "all";
type LoaderMode = "vanilla" | "fabric" | "forge" | "neoforge";

export function DownloadsPage() {
  const boot = useAppStore((s) => s.boot);
  const install = useAppStore((s) => s.install);
  const game = useAppStore((s) => s.game);
  const contentTask = useAppStore((s) => s.contentTask);
  const cancelInstall = useAppStore((s) => s.cancelInstall);
  const startInstall = useAppStore((s) => s.startInstall);
  const navigate = useAppStore((s) => s.navigate);
  const toast = useAppStore((s) => s.toast);
  const selectedInstalled = useAppStore((s) => s.boot?.config.selectedVersion);
  const [manifest, setManifest] = useState<VersionManifest | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [channel, setChannel] = useState<Channel>("release");
  const [loaderMode, setLoaderMode] = useState<LoaderMode>("vanilla");
  const [visible, setVisible] = useState(24);
  const section = useAppStore((s) => s.downloadSection);
  const setSection = useAppStore((s) => s.setDownloadSection);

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
    void loadManifest();
  }, [loadManifest]);

  const installedSet = useMemo(() => {
    const map = new Map<string, string>();
    for (const version of boot?.versions ?? []) {
      if (version.loader !== "fabric") {
        map.set(version.id, version.id);
      }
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

  const busy = install?.running ?? false;

  const matchedInstalled = (remote: RemoteVersion): string | undefined =>
    loaderMode === "vanilla"
      ? installedSet.get(remote.id)
      : boot?.versions.find(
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


  const sectionDescription =
    section === "game"
      ? "安装和管理 Minecraft 游戏版本。"
      : section === "mods"
        ? "浏览并安装 Modrinth 模组。"
        : section === "packs"
          ? "安装整合包，创建独立实例。"
          : section === "resourcepack"
            ? "安装资源包，重启游戏后生效。"
            : section === "shader"
              ? "安装光影包，重启游戏后生效。"
              : "安装数据包，放入存档或实例。";

  return (
    <div className="page downloads-page">
      <PageHeader
        title="下载"
        description={sectionDescription}
        actions={
          section === "game" ? (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => void loadManifest()}
              disabled={loading}
            >
              <RefreshCw size={15} className={loading ? "spin" : undefined} />
              刷新清单
            </button>
          ) : undefined
        }
      />

      <div className="download-sectionbar">
        <nav className="download-tabs" aria-label="下载内容分类">
          {([
            ["game", "游戏"],
            ["mods", "Mod"],
            ["packs", "整合包"],
            ["resourcepack", "资源包"],
            ["shader", "光影"],
            ["datapack", "数据包"],
          ] as const).map(([value, label]) => (
            <button
              type="button"
              key={value}
              className={cx(section === value && "is-active")}
              onClick={() => setSection(value)}
            >
              {label}
            </button>
          ))}
        </nav>
      </div>

      {game.running && (
        <div className="download-running-note">
          <span>游戏正在运行</span>
          新安装的 Mod、光影和资源包会写入磁盘；游戏正在运行时，点标题栏重启后生效。
          整合包会创建独立实例，不影响当前进程。
        </div>
      )}

      {(install?.running || contentTask) && (
        <div className="download-task">
          <span className="download-task-icon">
            <Loader2 size={17} className="spin" />
          </span>
          <div className="download-task-copy">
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
            className="btn btn-secondary btn-sm"
            onClick={() =>
              void (contentTask
                ? api.cancelModrinthInstall()
                : cancelInstall())
            }
          >
            <X size={13} />
            取消下载
          </button>
        </div>
      )}

      {section === "mods" ? (
        <ModrinthBrowser
          versions={boot?.versions ?? []}
          currentId={selectedInstalled}
          onNeedGameVersions={() => setSection("game")}
        />
      ) : section === "packs" ? (
        <ModpackBrowser
          versions={boot?.versions ?? []}
          currentId={selectedInstalled}
          onNeedGameVersions={() => setSection("game")}
        />
      ) : section === "resourcepack" || section === "shader" || section === "datapack" ? (
        <ContentBrowser
          kind={section}
          versions={boot?.versions ?? []}
          currentId={selectedInstalled}
          onNeedGameVersions={() => setSection("game")}
        />
      ) : (
        <>
      <div className="download-filter">
        <div className="segmented segmented-sm">
          <button
            type="button"
            className={cx(loaderMode === "vanilla" && "is-active")}
            onClick={() => setLoaderMode("vanilla")}
          >
            原版
          </button>
          <button
            type="button"
            className={cx(loaderMode === "fabric" && "is-active")}
            onClick={() => setLoaderMode("fabric")}
          >
            Fabric
          </button>
          <button
            type="button"
            className={cx(loaderMode === "forge" && "is-active")}
            onClick={() => setLoaderMode("forge")}
          >
            Forge
          </button>
          <button
            type="button"
            className={cx(loaderMode === "neoforge" && "is-active")}
            onClick={() => setLoaderMode("neoforge")}
          >
            NeoForge
          </button>
        </div>
        <label className="search-box">
          <Search size={15} />
          <input
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setVisible(24);
            }}
            placeholder="搜索版本"
            aria-label="搜索官方版本"
          />
        </label>
        <div className="filter-pills">
          {(
            [
              ["release", "正式版"],
              ["snapshot", "快照"],
              ["all", "全部"],
            ] as Array<[Channel, string]>
          ).map(([value, label]) => (
            <button
              type="button"
              key={value}
              className={cx("filter-pill", channel === value && "is-active")}
              onClick={() => {
                setChannel(value);
                setVisible(24);
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="inline-alert warn">
          <AlertTriangle size={16} />
          <div>
            <strong>无法获取版本清单</strong>
            <span>{error}。已安装的版本不受影响。</span>
          </div>
          <button type="button" className="text-button" onClick={() => void loadManifest()}>
            重试
          </button>
        </div>
      )}

      {loading ? (
        <div className="panel loading-panel">
          <Loader2 size={20} className="spin" />
          正在获取版本清单…
        </div>
      ) : (
        <section className="panel data-panel">
          {filtered.length === 0 ? (
            <div className="table-empty">没有找到匹配的版本。</div>
          ) : (
            filtered.slice(0, visible).map((remote) => {
              const installedId = matchedInstalled(remote);
              const current = installedId && installedId === selectedInstalled;
              return (
                <div
                  className={cx(
                    "data-row remote-table",
                    current && "is-current",
                    installedId && "is-installed",
                  )}
                  key={remote.id}
                >
                  <div className="remote-version-name">
                    <strong>{remote.id}</strong>
                    {remote.type !== "release" && (
                      <span className={cx("tag", `tag-${remote.type}`)}>{typeLabel(remote.type)}</span>
                    )}
                  </div>
                  <span className="cell-muted">{formatDate(remote.releaseTime)}</span>
                  <span>
                    {installedId ? (
                      <StatusPill tone={current ? "ok" : "info"}>
                        {current ? "当前版本" : "已安装"}
                      </StatusPill>
                    ) : (
                      <span className="version-status-missing">未安装</span>
                    )}
                  </span>
                  <div className="row-actions">
                    {installedId ? (
                      <button
                        type="button"
                        className={cx("version-row-action", current && "is-primary")}
                        onClick={() => {
                          if (current) navigate("launch");
                          else void useAppStore.getState().selectVersion(installedId);
                        }}
                      >
                        {current ? <Play size={12} fill="currentColor" /> : <Check size={12} />}
                        {current ? "去启动" : "设为当前"}
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="version-row-action is-install"
                        disabled={busy}
                        onClick={() => void installRemote(remote)}
                      >
                        <Download size={12} />
                        安装
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
          {visible < filtered.length && (
            <button
              type="button"
              className="load-more"
              onClick={() => setVisible((value) => value + 24)}
            >
              显示更多
              <ChevronRight size={13} />
            </button>
          )}
        </section>
      )}

        </>
      )}
    </div>
  );
}
