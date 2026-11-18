import { useMemo, useState, type CSSProperties } from "react";
import { flushSync } from "react-dom";
import {
  AlertTriangle,
  Archive,
  Check,
  FolderOpen,
  Play,
  Plus,
  Search,
  Settings2,
  ShieldCheck,
  Trash2,
  UserRound,
} from "lucide-react";
import { useAppStore } from "../store";
import { api } from "../lib/bridge";
import {
  cx,
  formatRelative,
  loaderLabel,
  versionTitle,
} from "../lib/format";
import type { VersionSummary } from "../lib/types";
import { CreeperMark } from "./CreeperMark";
import { tileWallpaperFor } from "../lib/tileWallpapers";
import { InstanceDialog } from "./InstanceDialog";
import { TileRail } from "./TileRail";

type Filter = "all" | "vanilla" | "modded" | "snapshot";

function toneFor(loader: string | null | undefined): string {
  return ["vanilla", "fabric", "forge", "neoforge"].includes(loader ?? "")
    ? (loader as string)
    : "unknown";
}

type ViewTransitionDocument = Document & {
  startViewTransition?: (callback: () => void) => void;
};

function withViewTransition(callback: () => void) {
  const doc = document as ViewTransitionDocument;
  if (doc.startViewTransition) {
    doc.startViewTransition(() => flushSync(callback));
  } else {
    callback();
  }
}

function bigVersion(version: VersionSummary): string {
  const source = version.inheritsFrom || version.displayName || version.id;
  const match = source.match(/\d+(?:\.\d+)+|\d{2}w\d{2}[a-z]/i);
  if (match?.[0]) return match[0];
  const tail = version.id.match(/(\d+(?:\.\d+)+)$/);
  return tail?.[1] ?? version.id.slice(0, 8);
}

export function TileVersionsPage() {
  const boot = useAppStore((s) => s.boot);
  const game = useAppStore((s) => s.game);
  const appearance = useAppStore((s) => s.appearance);
  const navigate = useAppStore((s) => s.navigate);
  const setAccountDialogOpen = useAppStore((s) => s.setAccountDialogOpen);
  const launch = useAppStore((s) => s.launch);
  const showOverlay = useAppStore((s) => s.showOverlay);
  const selectVersion = useAppStore((s) => s.selectVersion);
  const refresh = useAppStore((s) => s.refresh);
  const askConfirm = useAppStore((s) => s.askConfirm);
  const toast = useAppStore((s) => s.toast);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [manageId, setManageId] = useState<string | null>(null);

  const openInstance = (versionId: string) => {
    withViewTransition(() => setManageId(versionId));
  };
  const closeInstance = () => {
    withViewTransition(() => setManageId(null));
  };

  const versions = boot?.versions ?? [];
  const selectedId = boot?.config.selectedVersion;

  const filtered = useMemo(() => {
    return versions.filter((version) => {
      if (query.trim() && !version.id.toLowerCase().includes(query.trim().toLowerCase())) {
        return false;
      }
      if (filter === "vanilla") return version.loader === "vanilla";
      if (filter === "modded") {
        return version.loader !== "vanilla" && version.loader !== "unknown";
      }
      if (filter === "snapshot") return version.versionType === "snapshot";
      return true;
    });
  }, [versions, filter, query]);

  if (!boot) return null;

  const openFolder = async (versionId: string) => {
    try {
      await api.openPath("version", versionId);
    } catch (error) {
      toast("error", "无法打开版本目录", String(error));
    }
  };

  const removeVersion = async (versionId: string) => {
    const accepted = await askConfirm({
      title: `删除版本 ${versionId}？`,
      description: "版本目录会被永久删除，无法恢复。共享的 assets 与 libraries 不受影响。",
      confirmLabel: "永久删除",
      danger: true,
    });
    if (!accepted) return;
    try {
      await api.deleteVersion(versionId);
      await refresh(true);
      toast("success", "版本已删除");
    } catch (error) {
      toast("error", "无法删除版本", String(error));
    }
  };

  return (
    <div className="tile-versions-page">
      <header className="tile-versions-bar">
        <div className="tile-versions-title">
          <span>实例库</span>
          <strong>版本</strong>
        </div>

        <label className="tile-version-search">
          <Search size={14} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索版本"
            aria-label="搜索版本"
          />
        </label>

        <div className="tile-version-filters">
          {(
            [
              ["all", "全部"],
              ["vanilla", "原版"],
              ["modded", "模组"],
              ["snapshot", "快照"],
            ] as Array<[Filter, string]>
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

        <span className="tile-version-count">{filtered.length} 个</span>
      </header>

      {versions.length === 0 ? (
        <div className="tile-versions-empty">
          <CreeperMark size={58} />
          <strong>还没有版本</strong>
          <span>安装一个 Minecraft 版本，把它放上墙。</span>
          <button type="button" className="wall-launch-button" onClick={() => navigate("downloads")}>
            <Plus size={15} />
            安装版本
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="tile-versions-empty">
          <Search size={30} />
          <strong>没有匹配的版本</strong>
          <span>换一个搜索词，或清除筛选。</span>
          <button
            type="button"
            className="wall-launch-button"
            onClick={() => {
              setQuery("");
              setFilter("all");
            }}
          >
            清除筛选
          </button>
        </div>
      ) : (
        <div className="version-wall" aria-label="版本磁贴墙">
          {filtered.map((version, index) => {
            const active = version.id === selectedId;
            const running = game.running && game.versionId === version.id;
            const title = versionTitle(
              version.id,
              version.inheritsFrom,
              version.loader,
            );
            return (
              <article
                key={version.id}
                className={cx(
                  "wall-tile",
                  "wall-version",
                  `tone-${toneFor(version.loader)}`,
                  active && "is-current",
                  running && "is-running",
                  index === 0 && "is-large",
                  index % 3 === 1 && "is-tall",
                  index % 4 === 2 && "is-short",
                )}
                tabIndex={0}
                role="button"
                aria-label={`${title}，打开实例管理`}
                onClick={() => openInstance(version.id)}
                onKeyDown={(event) => {
                  if (event.target !== event.currentTarget) return;
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    openInstance(version.id);
                  }
                }}
              >
                <div
                  className="wall-tile-art"
                  aria-hidden="true"
                  style={
                    {
                      viewTransitionName: `instance-cover-${version.id}`,
                    } as CSSProperties
                  }
                >
                  <img
                    className="wall-tile-wallpaper"
                    src={tileWallpaperFor(appearance, index)}
                    alt=""
                  />
                  <span className="wall-grid" />
                  <CreeperMark size={130} muted className="wall-mark" />
                  <span className="wall-version-watermark">{bigVersion(version)}</span>
                </div>
                <div className="wall-top">
                  <span className="wall-kicker">{loaderLabel(version.loader)}</span>
                  <div className="wall-badges">
                    {running ? (
                      <span className="wall-live"><span />运行中</span>
                    ) : active ? (
                      <span className="wall-badge"><Check size={9} />当前</span>
                    ) : !version.hasClient ? (
                      <span className="wall-badge is-warn"><AlertTriangle size={9} />文件不全</span>
                    ) : null}
                  </div>
                </div>

                <div className="wall-version-copy">
                  <strong>{title}</strong>
                  <span>{version.id}</span>
                  <small>
                    Java {version.javaMajor ?? "自动"} ·{" "}
                    {version.lastModified
                      ? formatRelative(new Date(version.lastModified).toISOString())
                      : "未知"}
                  </small>
                </div>

                <div className="wall-version-actions">
                  <button
                    type="button"
                    className="wall-version-action is-primary"
                    onClick={(event) => {
                      event.stopPropagation();
                      if (running) showOverlay();
                      else void launch(version.id);
                    }}
                  >
                    <Play size={11} fill="currentColor" />
                    {running ? "回到游戏" : "启动"}
                  </button>
                  {!active && (
                    <button
                      type="button"
                      className="wall-version-action"
                      onClick={(event) => {
                        event.stopPropagation();
                        void selectVersion(version.id);
                      }}
                    >
                      设为当前
                    </button>
                  )}
                  <button
                    type="button"
                    className="wall-version-action is-icon"
                    title="实例管理"
                    onClick={(event) => {
                      event.stopPropagation();
                      openInstance(version.id);
                    }}
                  >
                    <Settings2 size={12} />
                  </button>
                  <button
                    type="button"
                    className="wall-version-action is-icon"
                    title="打开目录"
                    onClick={(event) => {
                      event.stopPropagation();
                      void openFolder(version.id);
                    }}
                  >
                    <FolderOpen size={12} />
                  </button>
                  <button
                    type="button"
                    className="wall-version-action is-icon is-danger"
                    title="删除版本"
                    onClick={(event) => {
                      event.stopPropagation();
                      void removeVersion(version.id);
                    }}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              </article>
            );
          })}

          <button type="button" className="wall-tile wall-add" onClick={() => navigate("downloads")}>
            <span className="wall-add-icon"><Plus size={18} /></span>
            <strong>安装版本</strong>
            <span>把新版本放上墙</span>
          </button>

          {[
            {
              key: "status",
              icon: ShieldCheck,
              label: "运行环境",
              value: boot.diagnostics?.hasMissingFiles
                ? "需要补全"
                : `${boot.diagnostics?.items.filter((item) => item.severity === "warn" || item.severity === "error").length ?? 0} 项提示`,
              onClick: () => navigate("settings"),
            },
            {
              key: "account",
              icon: UserRound,
              label: "账户",
              value: boot.config.accounts.find((item) => item.id === boot.config.activeAccountId)?.username ?? "未选择",
              onClick: () => setAccountDialogOpen(true),
            },
            {
              key: "backups",
              icon: Archive,
              label: "备份",
              value: `${boot.backups.length} 个快照`,
              onClick: () => navigate("backups"),
            },
            {
              key: "settings",
              icon: Settings2,
              label: "设置",
              value: "外观 · Java · 内存",
              onClick: () => navigate("settings"),
            },
          ]
            .slice(0, Math.max(0, 5 - filtered.length))
            .map((item) => {
              const Icon = item.icon;
              return (
                <button
                  type="button"
                  key={item.key}
                  className="wall-tile wall-version-info"
                  onClick={item.onClick}
                >
                  <span className="wall-version-info-icon"><Icon size={17} /></span>
                  <strong>{item.label}</strong>
                  <span>{item.value}</span>
                </button>
              );
            })}
        </div>
      )}

      <TileRail active="versions" />
      <InstanceDialog
        open={manageId !== null}
        versionId={manageId ?? ""}
        onClose={closeInstance}
        coverUrl={
          manageId
            ? tileWallpaperFor(
                appearance,
                Math.max(0, versions.findIndex((version) => version.id === manageId)),
              )
            : undefined
        }
      />
    </div>
  );
}
