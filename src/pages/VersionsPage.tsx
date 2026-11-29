import { useMemo, useState } from "react";
import {
  FolderOpen,
  Play,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  Trash2,
} from "lucide-react";
import { useAppStore } from "../store";
import { api } from "../lib/bridge";
import {
  cx,
  errorMessage,
  loaderLabel,
  shortPath,
  versionTitle,
} from "../lib/format";
import { CreeperMark } from "../components/CreeperMark";
import { InstanceDialog } from "../components/InstanceDialog";
import {
  CCBadge,
  CCButton,
  CCPageHeader,
  CCSegmented,
} from "../ui/primitives";

type Filter = "all" | "vanilla" | "modded" | "snapshot";

export function VersionsPage() {
  const boot = useAppStore((s) => s.boot);
  const game = useAppStore((s) => s.game);
  const navigate = useAppStore((s) => s.navigate);
  const launch = useAppStore((s) => s.launch);
  const selectVersion = useAppStore((s) => s.selectVersion);
  const refresh = useAppStore((s) => s.refresh);
  const askConfirm = useAppStore((s) => s.askConfirm);
  const toast = useAppStore((s) => s.toast);
  const showOverlay = useAppStore((s) => s.showOverlay);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [manageId, setManageId] = useState<string | null>(null);

  const versions = boot?.versions ?? [];
  const selectedId = boot?.config.selectedVersion;

  const filtered = useMemo(() => {
    return versions.filter((version) => {
      if (query.trim() && !version.id.toLowerCase().includes(query.trim().toLowerCase())) {
        return false;
      }
      if (filter === "vanilla") return version.loader === "vanilla";
      if (filter === "modded")
        return version.loader !== "vanilla" && version.loader !== "unknown";
      if (filter === "snapshot") return version.versionType === "snapshot";
      return true;
    });
  }, [versions, query, filter]);

  const openFolder = async (versionId: string) => {
    try {
      await api.openPath("version", versionId);
    } catch (error) {
      toast("error", "无法打开版本目录", errorMessage(error));
    }
  };

  const removeVersion = async (versionId: string) => {
    const accepted = await askConfirm({
      title: `删除版本 ${versionId}？`,
      description:
        "版本目录会被永久删除，无法恢复。共享的 assets 与 libraries 不受影响。",
      confirmLabel: "永久删除",
      danger: true,
    });
    if (!accepted) return;
    try {
      await api.deleteVersion(versionId);
      await refresh(true);
      toast("success", "版本已删除");
    } catch (error) {
      toast("error", "无法删除版本", errorMessage(error));
    }
  };

  if (!boot) return null;

  return (
    <div className="cc-page cc-versions">
      <CCPageHeader
        eyebrow="INSTALLED VERSIONS"
        title="版本管理"
        description="管理已安装的版本、选择当前版本，或安装新的版本。"
        actions={
          <>
            <CCButton
              variant="secondary"
              size="sm"
              icon={<RefreshCw size={14} />}
              onClick={() => void refresh(true)}
            >
              刷新
            </CCButton>
            <CCButton
              variant="primary"
              size="sm"
              icon={<Plus size={15} />}
              onClick={() => navigate("downloads")}
            >
              安装版本
            </CCButton>
          </>
        }
      />

      <div className="cc-context">
        <div className="cc-context-main">
          <span className="cc-context-icon"><FolderOpen size={16} /></span>
          <span className="cc-context-label">游戏目录</span>
          <code>{shortPath(boot.config.gameDir, 64)}</code>
        </div>
        <div className="cc-context-actions">
          <CCButton
            variant="ghost"
            size="sm"
            onClick={() =>
              void api.openPath("root", null).catch((error) =>
                toast("error", "无法打开目录", errorMessage(error)),
              )
            }
          >
            打开
          </CCButton>
          <CCButton variant="ghost" size="sm" onClick={() => navigate("settings")}>
            更改
          </CCButton>
        </div>
      </div>

      <div className="cc-toolbar">
        <label className="cc-search">
          <Search size={15} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索版本"
            aria-label="搜索版本"
          />
        </label>
        <CCSegmented
          value={filter}
          onChange={setFilter}
          label="版本筛选"
          options={[
            { value: "all", label: "全部" },
            { value: "vanilla", label: "原版" },
            { value: "modded", label: "模组" },
            { value: "snapshot", label: "快照" },
          ]}
        />
        <span className="cc-result-count">{filtered.length} 个版本</span>
      </div>

      {versions.length === 0 ? (
        <div className="cc-empty">
          <CreeperMark size={48} />
          <strong>还没有安装任何版本</strong>
          <p>下载一个官方版本，或者把游戏目录指向已有的 .minecraft。</p>
          <CCButton variant="primary" onClick={() => navigate("downloads")}>
            下载版本
          </CCButton>
        </div>
      ) : filtered.length === 0 ? (
        <div className="cc-empty">
          <Search size={34} />
          <strong>没有匹配的版本</strong>
          <p>换一个搜索词，或者切换筛选条件。</p>
          <CCButton
            variant="ghost"
            onClick={() => {
              setQuery("");
              setFilter("all");
            }}
          >
            清除筛选
          </CCButton>
        </div>
      ) : (
        <div className="cc-version-list">
          {filtered.map((version) => {
            const active = version.id === selectedId;
            const runningThis = game.running && game.versionId === version.id;
            return (
              <article className={cx("cc-version-card", active && "is-current")} key={version.id}>
                <div className="cc-version-main">
                  <span className={cx("cc-version-mark", `is-${version.loader}`)}>
                    {loaderLabel(version.loader).slice(0, 1)}
                  </span>
                  <div className="cc-version-copy">
                    <strong>{versionTitle(version.id, version.inheritsFrom, version.loader)}</strong>
                    <div className="cc-version-meta">
                      <CCBadge tone={active || runningThis ? "accent" : "neutral"}>
                        {runningThis ? "运行中" : active ? "当前版本" : "已安装"}
                      </CCBadge>
                      <span>{loaderLabel(version.loader)}</span>
                      <span>Java {version.javaMajor ?? "自动"}</span>
                      {version.versionType === "snapshot" && <span>快照</span>}
                      {!version.hasClient && <CCBadge tone="warn">文件不全</CCBadge>}
                    </div>
                  </div>
                </div>
                <div className="cc-version-actions">
                  <CCButton
                    size="sm"
                    variant={active ? "primary" : "secondary"}
                    icon={<Play size={12} fill="currentColor" />}
                    onClick={() => (runningThis ? showOverlay() : void launch(version.id))}
                  >
                    {runningThis ? "回到游戏" : "启动"}
                  </CCButton>
                  {!active && (
                    <CCButton
                      size="sm"
                      variant="ghost"
                      onClick={() => void selectVersion(version.id)}
                    >
                      设为当前
                    </CCButton>
                  )}
                  {active && <CCBadge tone="accent">当前</CCBadge>}
                  <button
                    type="button"
                    className="cc-icon-button"
                    title="实例管理"
                    aria-label="实例管理"
                    onClick={() => setManageId(version.id)}
                  >
                    <Settings2 size={14} />
                  </button>
                  <button
                    type="button"
                    className="cc-icon-button"
                    title="打开版本目录"
                    aria-label="打开版本目录"
                    onClick={() => void openFolder(version.id)}
                  >
                    <FolderOpen size={14} />
                  </button>
                  <button
                    type="button"
                    className="cc-icon-button cc-danger"
                    title="移除版本"
                    aria-label="移除版本"
                    onClick={() => void removeVersion(version.id)}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <InstanceDialog
        open={manageId !== null}
        versionId={manageId ?? ""}
        onClose={() => setManageId(null)}
      />
    </div>
  );
}
