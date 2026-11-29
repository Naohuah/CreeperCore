import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Check,
  ChevronRight,
  Download,
  Layers3,
  Loader2,
  Play,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import { useAppStore } from "../store";
import { api } from "../lib/bridge";
import { cx, errorMessage, formatDate, typeLabel } from "../lib/format";
import { CCBadge, CCButton, CCPageHeader, CCSegmented, CCTabs } from "../ui/primitives";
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
    <div className="cc-page cc-downloads">
      <CCPageHeader
        eyebrow="RESOURCE CENTER"
        title="下载"
        description={sectionDescription}
        actions={
          section === "game" ? (
            <CCButton
              variant="secondary"
              icon={<RefreshCw size={14} className={loading ? "spin" : undefined} />}
              onClick={() => void loadManifest()}
              disabled={loading}
            >
              刷新清单
            </CCButton>
          ) : undefined
        }
      />

      <CCTabs
        value={section}
        onChange={setSection}
        options={[
          { value: "game", label: "游戏" },
          { value: "mods", label: "Mod" },
          { value: "packs", label: "整合包" },
          { value: "resourcepack", label: "资源包" },
          { value: "shader", label: "光影" },
          { value: "datapack", label: "数据包" },
        ]}
      />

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
      <div className="cc-download-toolbar">
        <CCSegmented
          value={loaderMode}
          onChange={setLoaderMode}
          label="加载器"
          options={[
            { value: "vanilla", label: "原版" },
            { value: "fabric", label: "Fabric" },
            { value: "forge", label: "Forge" },
            { value: "neoforge", label: "NeoForge" },
          ]}
        />
        <label className="cc-search">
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
        <CCSegmented
          value={channel}
          onChange={(value) => {
            setChannel(value);
            setVisible(24);
          }}
          label="版本类型"
          options={[
            { value: "release", label: "正式版" },
            { value: "snapshot", label: "快照" },
            { value: "all", label: "全部" },
          ]}
        />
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
        <div className="cc-empty">
          <Loader2 size={20} className="spin" />
          <p>正在获取版本清单…</p>
        </div>
      ) : (
        <div className="cc-version-list">
          {filtered.length === 0 ? (
            <div className="cc-empty">
              <strong>没有找到匹配的版本</strong>
              <p>换个版本号或切换正式版 / 快照筛选。</p>
            </div>
          ) : (
            filtered.slice(0, visible).map((remote) => {
              const installedId = matchedInstalled(remote);
              const current = Boolean(installedId && installedId === selectedInstalled);
              return (
                <article className={cx("cc-version-card", current && "is-current")} key={remote.id}>
                  <div className="cc-version-main">
                    <span className="cc-version-mark">
                      <Layers3 size={17} />
                    </span>
                    <div className="cc-version-copy">
                      <strong>{remote.id}</strong>
                      <div className="cc-version-meta">
                        {installedId ? (
                          <CCBadge tone={current ? "accent" : "neutral"}>
                            {current ? "当前版本" : "已安装"}
                          </CCBadge>
                        ) : (
                          <CCBadge tone="neutral">未安装</CCBadge>
                        )}
                        {remote.type !== "release" && (
                          <CCBadge tone="warn">{typeLabel(remote.type)}</CCBadge>
                        )}
                        <span>{formatDate(remote.releaseTime)}</span>
                      </div>
                    </div>
                  </div>
                  <div className="cc-version-side">
                    <div className="cc-version-actions">
                      {installedId ? (
                        <CCButton
                          size="sm"
                          variant={current ? "primary" : "secondary"}
                          icon={current ? <Play size={12} fill="currentColor" /> : <Check size={12} />}
                          onClick={() => {
                            if (current) navigate("launch");
                            else void useAppStore.getState().selectVersion(installedId);
                          }}
                        >
                          {current ? "去启动" : "设为当前"}
                        </CCButton>
                      ) : (
                        <CCButton
                          size="sm"
                          variant="primary"
                          icon={<Download size={12} />}
                          disabled={busy}
                          onClick={() => void installRemote(remote)}
                        >
                          安装
                        </CCButton>
                      )}
                    </div>
                  </div>
                </article>
              );
            })
          )}
          {visible < filtered.length && (
            <CCButton
              variant="ghost"
              icon={<ChevronRight size={13} />}
              onClick={() => setVisible((value) => value + 24)}
            >
              显示更多版本
            </CCButton>
          )}
        </div>
      )}

        </>
      )}
    </div>
  );
}
