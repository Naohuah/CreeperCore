import { useEffect, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  Check,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  Package,
  X,
} from "lucide-react";
import { api } from "../lib/bridge";
import { cx, errorMessage, formatBytes, formatRelative } from "../lib/format";
import { useAppStore } from "../store";
import type {
  ModrinthHit,
  ModrinthProjectSummary,
  ModrinthVersionInfo,
} from "../lib/types";
import { Modal } from "./Modal";
import { CCBadge, CCButton } from "../ui/primitives";

interface ModDetailDialogProps {
  open: boolean;
  onClose: () => void;
  targetVersionId: string;
  targetLabel: string;
  hit: ModrinthHit | null;
  translatedDescription?: string;
}

const TYPE_LABEL: Record<string, string> = {
  release: "正式版",
  beta: "测试版",
  alpha: "预览版",
};

export function ModDetailDialog({
  open,
  onClose,
  targetVersionId,
  targetLabel,
  hit,
  translatedDescription,
}: ModDetailDialogProps) {
  const toast = useAppStore((s) => s.toast);
  const setContentTask = useAppStore((s) => s.setContentTask);
  const [versions, setVersions] = useState<ModrinthVersionInfo[]>([]);
  const [selectedVersionId, setSelectedVersionId] = useState<string | null>(null);
  const [prerequisites, setPrerequisites] = useState<
    Record<string, ModrinthProjectSummary>
  >({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [installing, setInstalling] = useState<string | null>(null);
  const [installedFiles, setInstalledFiles] = useState<Set<string>>(new Set());
  const [installedVersions, setInstalledVersions] = useState<Set<string>>(new Set());
  const [installedVersionIds, setInstalledVersionIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!open || !hit) return;
    let active = true;
    setLoading(true);
    setError(null);
    setVersions([]);
    setSelectedVersionId(null);
    setPrerequisites({});
    void api
      .listModrinthVersions(targetVersionId, hit.projectId)
      .then((result) => {
        if (!active) return;
        setVersions(result);
        setSelectedVersionId(result[0]?.id ?? null);
      })
      .catch((err) => {
        if (active) setError(errorMessage(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, hit, targetVersionId]);

  const normalizeFile = (name?: string | null) =>
    (name ?? "").replace(/\.disabled$/i, "").toLowerCase();
  const isInstalled = (version: ModrinthVersionInfo) =>
    installedVersionIds.has(version.id) ||
    (version.fileName ? installedFiles.has(normalizeFile(version.fileName)) : false) ||
    (version.versionNumber
      ? installedVersions.has(version.versionNumber.trim().toLowerCase())
      : false);

  useEffect(() => {
    if (!open) return;
    const installed = versions.find((version) => isInstalled(version));
    if (!installed) return;
    setSelectedVersionId((current) => (current === installed.id ? current : installed.id));
    const frame = window.requestAnimationFrame(() => {
      const row = document.querySelector(`[data-version-id="${installed.id}"]`);
      const list = row?.parentElement;
      if (!(row instanceof HTMLElement) || !(list instanceof HTMLElement)) return;
      const index = Array.prototype.indexOf.call(list.children, row);
      list.scrollTop = index > 2 ? list.scrollHeight : 0;
    });
    return () => window.cancelAnimationFrame(frame);
  }, [open, versions, installedFiles, installedVersions, installedVersionIds]); // eslint-disable-line react-hooks/exhaustive-deps

  const selectedVersion =
    versions.find((version) => version.id === selectedVersionId) ??
    versions[0] ??
    null;
  const dependencyIds = selectedVersion?.dependencyProjectIds ?? [];
  const dependencyKey = dependencyIds.join(",");

  useEffect(() => {
    if (!open) return;
    let active = true;
    void api
      .listMods(targetVersionId)
      .then((mods) => {
        if (!active) return;
        setInstalledFiles(new Set(mods.map((mod) => normalizeFile(mod.fileName))));
        setInstalledVersions(
          new Set(
            mods
              .map((mod) => mod.version?.trim().toLowerCase())
              .filter((version): version is string => Boolean(version)),
          ),
        );
      })
      .catch(() => {
        // Keep the dialog usable when the local mod scan fails.
      });
    return () => {
      active = false;
    };
  }, [open, targetVersionId]);

  useEffect(() => {
    if (!open || !dependencyKey) return;
    let active = true;
    const missing = dependencyIds.filter((id) => !prerequisites[id]);
    if (missing.length === 0) return;
    void api
      .listModrinthProjects(missing)
      .then((projects) => {
        if (!active) return;
        setPrerequisites((current) => {
          const next = { ...current };
          for (const project of projects) next[project.projectId] = project;
          return next;
        });
      })
      .catch(() => {
        // The project ids still provide a useful fallback in the panel.
      });
    return () => {
      active = false;
    };
  }, [open, dependencyKey]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!hit) return null;

  const openModrinth = () => {
    const slug = hit.slug || hit.projectId;
    void api
      .openExternal(`https://modrinth.com/mod/${encodeURIComponent(slug)}`)
      .catch((err) => toast("error", "无法打开 Modrinth", errorMessage(err)));
  };

  const openMcmod = () => {
    void api
      .openExternal(
        `https://search.mcmod.cn/s?key=${encodeURIComponent(hit.title)}`,
      )
      .catch((err) => toast("error", "无法打开 MC 百科", errorMessage(err)));
  };

  const copyName = async () => {
    try {
      await navigator.clipboard.writeText(hit.title);
      toast("success", "名称已复制", hit.title);
    } catch {
      toast("warning", "复制失败", "当前环境不允许访问剪贴板");
    }
  };

  const install = async (version: ModrinthVersionInfo) => {
    if (installing) return;
    setInstalling(version.id);
    setContentTask({
      title: `安装 ${hit.title}`,
      detail: `${version.versionNumber || version.name} · 正在下载`,
    });
    try {
      const report = await api.installModrinthVersion(targetVersionId, version.id);
      if (report.installed.length > 0) {
        toast(
          "success",
          "模组已安装",
          `${hit.title} ${version.versionNumber} · ${report.installed.length} 个文件`,
        );
      } else if (report.skipped.length > 0) {
        toast("info", "模组已经存在", `${hit.title} ${version.versionNumber}`);
      } else {
        toast("warning", "没有安装文件", hit.title);
      }
      if (report.warnings.length > 0) {
        toast("warning", "安装提示", report.warnings.slice(0, 2).join("；"));
      }
      if (report.installed.length > 0 || report.skipped.length > 0) {
        const installedNames = [...report.installed, ...report.skipped];
        setInstalledVersionIds((current) => new Set(current).add(version.id));
        setInstalledFiles((current) => {
          const next = new Set(current);
          next.add(normalizeFile(version.fileName));
          for (const name of installedNames) next.add(normalizeFile(name));
          return next;
        });
        setInstalledVersions((current) => {
          const next = new Set(current);
          if (version.versionNumber) next.add(version.versionNumber.trim().toLowerCase());
          return next;
        });
      }
    } catch (err) {
      const message = errorMessage(err);
      if (message.includes("取消")) {
        toast("info", "已取消下载", hit.title);
      } else {
        toast("error", "安装失败", message);
      }
    } finally {
      setInstalling(null);
      setContentTask(null);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={hit.title}
      description={`by ${hit.author || "未知作者"}`}
      size="lg"
      className="cc-mod-detail-modal"
    >
      <div className="cc-mod-detail-head">
        <span className="cc-mod-detail-icon">
          <span>{hit.title.trim()[0]?.toUpperCase() ?? "?"}</span>
          {hit.iconUrl && (
            <img
              src={hit.iconUrl}
              alt=""
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={(event) => {
                event.currentTarget.style.display = "none";
              }}
            />
          )}
        </span>
        <div className="cc-mod-detail-copy">
          <p>{translatedDescription ?? hit.description}</p>
          <div className="cc-mod-detail-meta">
            <span>{hit.downloads.toLocaleString("zh-CN")} 次下载</span>
            {hit.dateModified && <span>更新于 {formatRelative(hit.dateModified)}</span>}
            <span>Modrinth</span>
          </div>
          <div className="cc-mod-detail-links">
            <CCButton size="sm" variant="secondary" icon={<ExternalLink size={13} />} onClick={openModrinth}>
              转到 Modrinth
            </CCButton>
            <CCButton size="sm" variant="secondary" icon={<BookOpen size={13} />} onClick={openMcmod}>
              转到 MC 百科
            </CCButton>
            <CCButton size="sm" variant="ghost" icon={<Copy size={13} />} onClick={() => void copyName()}>
              复制名称
            </CCButton>
          </div>
        </div>
      </div>

      {selectedVersion && selectedVersion.requiredDependencies > 0 && (
        <div className="cc-mod-prereq">
          <div className="cc-mod-prereq-head">
            <strong>前置资源</strong>
            <span>安装时自动补齐</span>
          </div>
          {dependencyIds.length > 0 ? (
            <div className="cc-mod-prereq-list">
              {dependencyIds.map((id) => {
                const project = prerequisites[id];
                return (
                  <div className="cc-mod-prereq-item" key={id}>
                    <span className="cc-mod-prereq-icon">
                      {project?.iconUrl ? (
                        <img
                          src={project.iconUrl}
                          alt=""
                          loading="lazy"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <Package size={16} />
                      )}
                    </span>
                    <div>
                      <strong>{project?.title ?? "读取前置信息…"}</strong>
                      <span>{project?.slug || id}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p>该版本需要 {selectedVersion.requiredDependencies} 个前置资源。</p>
          )}
        </div>
      )}

      <div className="cc-mod-versions-head">
        <strong>选择版本</strong>
        <span>仅显示可安装到 {targetLabel} 的版本</span>
      </div>

      {loading ? (
        <div className="cc-instance-empty">
          <Loader2 size={18} className="spin" />
          正在读取版本…
        </div>
      ) : error ? (
        <div className="cc-notice cc-notice-warn">
          <AlertTriangle size={16} />
          <div>
            <strong>无法读取版本</strong>
            <span>{error}</span>
          </div>
        </div>
      ) : versions.length === 0 ? (
        <div className="cc-instance-empty">没有找到与当前版本兼容的文件。</div>
      ) : (
        <div className="cc-mod-version-list">
          {versions.map((version) => (
            <div
              className={cx(
                "cc-mod-version-row",
                version.id === selectedVersion?.id && "is-selected",
                isInstalled(version) && "is-installed",
              )}
              key={version.id}
              data-version-id={version.id}
              role="button"
              tabIndex={0}
              onClick={() => setSelectedVersionId(version.id)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  setSelectedVersionId(version.id);
                }
              }}
            >
              <div className="cc-mod-version-main">
                <div className="cc-mod-version-title">
                  <strong>{version.versionNumber || version.name}</strong>
                  <CCBadge tone={version.versionType === "release" ? "neutral" : "warn"}>
                    {TYPE_LABEL[version.versionType] ?? version.versionType}
                  </CCBadge>
                </div>
                <div className="cc-mod-version-meta">
                  <span>
                    {version.gameVersions.slice(-3).join(" / ")} · {version.loaders.join(" / ")}
                  </span>
                  {version.datePublished && <span>{formatRelative(version.datePublished)}</span>}
                  {version.fileSize > 0 && <span>{formatBytes(version.fileSize)}</span>}
                  {version.requiredDependencies > 0 && (
                    <span>{version.requiredDependencies} 个必需依赖</span>
                  )}
                  {version.fileName && <span className="cc-mod-version-file">{version.fileName}</span>}
                </div>
              </div>
              {isInstalled(version) && installing !== version.id ? (
                <CCBadge tone="accent">
                  <Check size={11} />
                  已安装
                </CCBadge>
              ) : (
                <CCButton
                  size="sm"
                  variant={installing === version.id ? "danger" : "secondary"}
                  icon={installing === version.id ? <X size={12} /> : <Download size={12} />}
                  disabled={installing !== null && installing !== version.id}
                  onClick={() => {
                    if (installing === version.id) {
                      void api.cancelModrinthInstall().catch(() => {});
                    } else {
                      void install(version);
                    }
                  }}
                >
                  {installing === version.id ? "取消下载" : "安装"}
                </CCButton>
              )}
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}
