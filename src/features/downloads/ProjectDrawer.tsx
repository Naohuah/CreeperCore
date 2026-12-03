import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Download,
  ExternalLink,
  Info,
  Package,
  X,
} from "lucide-react";

import { api } from "../../lib/bridge";
import {
  compactNumber,
  cx,
  errorMessage,
  formatBytes,
  formatRelative,
  instanceLabel,
  loaderLabel,
} from "../../lib/format";
import type {
  ModrinthHit,
  ModrinthProjectSummary,
  ModrinthVersionInfo,
  VersionSummary,
} from "../../lib/types";
import { useAppStore } from "../../store";
import { Badge, Button, Chip, Drawer, InstanceIcon, Skeleton, Spinner } from "../../ui";
import { ProjectArt, ProjectIcon } from "./ProjectVisual";
import {
  metaFor,
  modVersionTypeLabel,
  modVersionTypeTone,
  projectChips,
  projectUrl,
  type ContentKind,
  type ResourceMode,
} from "./resourceMeta";
import styles from "./ProjectDrawer.module.css";

function normalizeFile(name?: string | null): string {
  return (name ?? "").replace(/\.disabled$/i, "").toLowerCase();
}

export function ProjectDrawer({
  hit,
  mode,
  kind,
  targets,
  targetId,
  currentInstanceId,
  translated,
  source,
  onClose,
  onTargetChange,
  onInstalled,
}: {
  hit: ModrinthHit | null;
  mode: ResourceMode;
  kind?: ContentKind;
  targets: VersionSummary[];
  targetId: string;
  currentInstanceId: string | null;
  translated?: string;
  source: string;
  onClose: () => void;
  onTargetChange: (versionId: string) => void;
  onInstalled: (projectId: string) => void;
}) {
  const open = Boolean(hit);
  const projectId = hit?.projectId ?? null;
  const meta = metaFor(mode, kind);
  const setContentTask = useAppStore((state) => state.setContentTask);
  const toast = useAppStore((state) => state.toast);
  const refreshBoot = useAppStore((state) => state.refresh);
  const navigate = useAppStore((state) => state.navigate);

  const [versions, setVersions] = useState<ModrinthVersionInfo[]>([]);
  const [versionsLoading, setVersionsLoading] = useState(false);
  const [versionsError, setVersionsError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [selectedVersion, setSelectedVersion] = useState<string | null>(null);
  const [prerequisites, setPrerequisites] = useState<Record<string, ModrinthProjectSummary>>({});
  const [installedFiles, setInstalledFiles] = useState<Set<string>>(new Set());
  const [installedVersions, setInstalledVersions] = useState<Set<string>>(new Set());
  const [installedVersionIds, setInstalledVersionIds] = useState<Set<string>>(new Set());
  const [installing, setInstalling] = useState(false);

  const targetVersion = targets.find((version) => version.id === targetId) ?? null;
  const targetLabel = targetVersion
    ? instanceLabel(targetVersion.id, targetVersion.inheritsFrom, targetVersion.loader)
    : targetId;
  const gameVersion = targetVersion
    ? targetVersion.inheritsFrom ?? targetVersion.id
    : targetId;

  useEffect(() => {
    if (!open) {
      setInstalling(false);
      setSelectedVersion(null);
      setVersions([]);
      setVersionsError(null);
    }
  }, [open]);

  useEffect(() => {
    if (!open || !projectId || mode !== "mods" || !targetId) return;
    let active = true;
    setVersionsLoading(true);
    setVersionsError(null);
    setVersions([]);
    setSelectedVersion(null);
    setInstalledVersionIds(new Set());
    void api
      .listModrinthVersions(targetId, projectId)
      .then((list) => {
        if (!active) return;
        setVersions(list);
        setSelectedVersion(list[0]?.id ?? null);
      })
      .catch((reason) => {
        if (active) setVersionsError(errorMessage(reason));
      })
      .finally(() => {
        if (active) setVersionsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, projectId, mode, targetId, reloadToken]);

  useEffect(() => {
    if (!open || mode !== "mods" || !targetId) return;
    let active = true;
    setInstalledFiles(new Set());
    setInstalledVersions(new Set());
    void api
      .listMods(targetId)
      .then((mods) => {
        if (!active) return;
        setInstalledFiles(new Set(mods.map((mod) => normalizeFile(mod.fileName))));
        setInstalledVersions(
          new Set(
            mods
              .map((mod) => mod.version?.trim().toLowerCase())
              .filter((value): value is string => Boolean(value)),
          ),
        );
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [open, mode, targetId]);

  const current = versions.find((version) => version.id === selectedVersion) ?? versions[0] ?? null;
  const dependencyIds = useMemo(() => current?.dependencyProjectIds ?? [], [current]);
  const dependencyKey = dependencyIds.join(",");

  useEffect(() => {
    if (!open || dependencyIds.length === 0) return;
    const missing = dependencyIds.filter((id) => !prerequisites[id]);
    if (missing.length === 0) return;
    let active = true;
    void api
      .listModrinthProjects(missing)
      .then((projects) => {
        if (!active) return;
        setPrerequisites((state) => {
          const next = { ...state };
          for (const project of projects) next[project.projectId] = project;
          return next;
        });
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [open, dependencyKey, dependencyIds, prerequisites]);

  const isVersionInstalled = (version: ModrinthVersionInfo): boolean =>
    installedVersionIds.has(version.id) ||
    (version.fileName ? installedFiles.has(normalizeFile(version.fileName)) : false) ||
    (version.versionNumber
      ? installedVersions.has(version.versionNumber.trim().toLowerCase())
      : false);

  const closeDrawer = () => onClose();

  const openModrinth = () => {
    if (!hit) return;
    void api
      .openExternal(projectUrl(hit, meta.modrinthPath))
      .catch((reason) => toast("error", "无法打开 Modrinth", errorMessage(reason)));
  };

  const cancelInstall = async () => {
    try {
      await api.cancelModrinthInstall();
    } catch (reason) {
      toast("error", "取消失败", errorMessage(reason));
    }
  };

  const applyReport = (report: { installed: string[]; skipped: string[]; warnings: string[] }) => {
    if (!hit) return;
    if (report.installed.length > 0) {
      onInstalled(hit.projectId);
      toast(
        "success",
        mode === "content" ? `${meta.label}已安装` : `已安装 ${hit.title}`,
        report.installed.slice(0, 2).join("、"),
      );
    } else if (report.skipped.length > 0) {
      onInstalled(hit.projectId);
      toast("info", "文件已经存在", hit.title);
    } else {
      toast("warning", "没有可安装的文件", hit.title);
    }
    if (report.warnings.length > 0) {
      toast("warning", "安装提示", report.warnings.slice(0, 2).join("；"));
    }
  };

  const install = async () => {
    if (!hit || !targetId || installing) return;
    if (mode === "mods" && !current) return;
    setInstalling(true);
    setContentTask({
      title: mode === "modpacks" ? `创建实例：${hit.title}` : `安装 ${hit.title}`,
      detail:
        mode === "modpacks"
          ? "正在下载并解压整合包"
          : mode === "mods" && current
            ? `${current.versionNumber || current.name} · 正在下载`
            : `正在下载到 ${meta.folder}`,
    });
    try {
      if (mode === "mods" && current) {
        const report = await api.installModrinthVersion(targetId, current.id);
        if (report.installed.length > 0 || report.skipped.length > 0) {
          setInstalledVersionIds((state) => new Set(state).add(current.id));
          onInstalled(hit.projectId);
        }
        applyReport(report);
      } else if (mode === "content") {
        const report = await api.installModrinthContent(
          targetId,
          hit.projectId,
          kind ?? "resourcepack",
        );
        applyReport(report);
      } else {
        const report = await api.installModrinthModpack(targetId, hit.projectId);
        if (report.filesInstalled === 0) {
          toast("warning", "整合包没有安装文件", "请检查网络或 Modrinth 服务状态后重试");
          return;
        }
        onInstalled(hit.projectId);
        toast(
          "success",
          "整合包已创建",
          `${report.packName} · ${report.filesInstalled} 个文件 · ${report.overrides} 个覆盖文件`,
        );
        if (report.warnings.length > 0) {
          toast("warning", "整合包安装提示", report.warnings.slice(0, 2).join("；"));
        }
        closeDrawer();
        await refreshBoot(true);
        navigate("instances");
      }
    } catch (reason) {
      const message = errorMessage(reason);
      if (message.includes("取消")) {
        toast("info", "已取消下载", hit.title);
      } else {
        toast("error", mode === "modpacks" ? "整合包安装失败" : "安装失败", message);
      }
    } finally {
      setInstalling(false);
      setContentTask(null);
    }
  };

  const targetOptions = targets;
  const installLabel =
    mode === "modpacks" ? "安装为新实例" : mode === "mods" && !current ? "选择版本" : "安装";
  const footerDisabled = installing || (mode === "mods" && (!current || versionsLoading));

  const title = hit ? (
    <span className={styles.headRow}>
      <ProjectIcon
        title={hit.title}
        projectId={hit.projectId}
        iconUrl={hit.iconUrl}
        size={54}
        className={styles.headIcon}
      />
      <span className={styles.headText}>
        <span className={styles.headName}>{hit.title}</span>
        <span className={styles.headMeta}>
          {hit.author || "未知作者"} · {compactNumber(hit.downloads)} 次下载
        </span>
      </span>
    </span>
  ) : undefined;

  const description = hit ? (
    <span className={styles.headTags}>
      <Chip accent>{meta.label}</Chip>
      {projectChips(hit, 2).map((chip) => (
        <Chip key={chip}>{chip}</Chip>
      ))}
      <Chip>{source === "mcim" ? "MCIM 镜像" : "Modrinth 官方"}</Chip>
    </span>
  ) : undefined;

  return (
    <Drawer
      open={open}
      onClose={closeDrawer}
      width={460}
      title={title}
      description={description}
      footer={
        hit ? (
          <div className={styles.footer}>
            <div className={styles.footerInfo}>
              <span className={styles.footerLabel}>
                {mode === "modpacks" ? "新实例基于" : "安装到"}
              </span>
              <InstanceIcon
                versionId={targetId}
                loader={targetVersion?.loader}
                size={22}
              />
              <span className={styles.footerName} title={targetLabel}>
                {targetLabel}
              </span>
            </div>
            {installing ? (
              <Button
                variant="secondary"
                icon={<X size={14} />}
                onClick={() => void cancelInstall()}
              >
                取消安装
              </Button>
            ) : (
              <Button
                variant="primary"
                icon={<Download size={14} />}
                disabled={footerDisabled}
                aria-label={`${installLabel} ${targetLabel}`}
                onClick={() => void install()}
              >
                {installLabel}
              </Button>
            )}
          </div>
        ) : undefined
      }
    >
      {hit && (
        <div className={styles.body}>
          <ProjectArt hit={hit} />

          <div className={styles.stats}>
            <div className={styles.stat}>
              <span className={styles.statLabel}>下载量</span>
              <span className={styles.statValue}>{hit.downloads.toLocaleString("zh-CN")}</span>
            </div>
            <div className={styles.stat}>
              <span className={styles.statLabel}>最近更新</span>
              <span className={styles.statValue}>
                {hit.dateModified ? formatRelative(hit.dateModified) : "未知"}
              </span>
            </div>
            <div className={styles.stat}>
              <span className={styles.statLabel}>支持游戏版本</span>
              <span className={`${styles.statValue} ${styles.statMono}`}>
                {hit.versions.length > 0 ? hit.versions.slice(0, 3).join(" / ") : "未知"}
              </span>
            </div>
            <div className={styles.stat}>
              <span className={styles.statLabel}>来源</span>
              <span className={styles.statValue}>
                {source === "mcim" ? "MCIM 镜像" : "Modrinth 官方"}
              </span>
            </div>
          </div>

          <section className={styles.section}>
            <h3 className={styles.sectionTitle}>简介</h3>
            <p className={styles.description}>{translated ?? hit.description ?? "暂无简介"}</p>
            <div className={styles.linkRow}>
              <Button
                size="sm"
                variant="ghost"
                icon={<ExternalLink size={13} />}
                onClick={openModrinth}
              >
                在 Modrinth 查看
              </Button>
            </div>
          </section>

          {mode === "mods" && current && current.requiredDependencies > 0 && (
            <section className={styles.section}>
              <div className={styles.sectionHead}>
                <h3 className={styles.sectionTitle}>必需依赖</h3>
                <span className={styles.sectionHint}>安装时自动补齐</span>
              </div>
              {dependencyIds.length === 0 ? (
                <p className={styles.muted}>
                  该版本声明了 {current.requiredDependencies} 个必需依赖。
                </p>
              ) : (
                <ul className={styles.deps}>
                  {dependencyIds.map((id) => {
                    const project = prerequisites[id];
                    return (
                      <li className={styles.dep} key={id}>
                        {project?.iconUrl ? (
                          <img
                            className={styles.depImage}
                            src={project.iconUrl}
                            alt=""
                            loading="lazy"
                            referrerPolicy="no-referrer"
                          />
                        ) : (
                          <span className={styles.depIcon}>
                            <Package size={14} />
                          </span>
                        )}
                        <span className={styles.depName}>
                          {project?.title ?? id}
                        </span>
                        {!project && <Spinner size={11} />}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          )}

          <section className={styles.section}>
            <div className={styles.sectionHead}>
              <h3 className={styles.sectionTitle}>安装目标</h3>
              <span className={styles.sectionHint}>
                {targetOptions.length} 个可用实例
              </span>
            </div>
            <div className={styles.targetList} role="radiogroup" aria-label="安装目标实例">
              {targetOptions.map((version) => {
                const active = version.id === targetId;
                return (
                  <button
                    key={version.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    className={cx(styles.targetRow, active && styles.targetRowActive)}
                    onClick={() => onTargetChange(version.id)}
                  >
                    <InstanceIcon versionId={version.id} loader={version.loader} size={30} />
                    <span className={styles.targetCopy}>
                      <span className={styles.targetName}>
                        {instanceLabel(version.id, version.inheritsFrom, version.loader)}
                      </span>
                      <span className={styles.targetMeta}>
                        {loaderLabel(version.loader)}
                        {version.id === currentInstanceId ? " · 当前实例" : ""}
                      </span>
                    </span>
                    <span className={styles.radio} data-on={active || undefined} aria-hidden="true" />
                  </button>
                );
              })}
            </div>
          </section>

          {mode === "mods" ? (
            <section className={styles.section}>
              <div className={styles.sectionHead}>
                <h3 className={styles.sectionTitle}>选择版本</h3>
                <span className={styles.sectionHint}>仅显示与目标实例兼容的文件</span>
              </div>
              {versionsLoading ? (
                <div className={styles.versionSkeleton} aria-busy="true">
                  {Array.from({ length: 3 }, (_, index) => (
                    <div className={styles.versionSkeletonRow} key={index}>
                      <Skeleton width={18} height={18} radius={999} />
                      <div className={styles.versionSkeletonCopy}>
                        <Skeleton width="62%" height={14} />
                        <Skeleton width="42%" height={11} />
                      </div>
                    </div>
                  ))}
                </div>
              ) : versionsError ? (
                <div className={styles.inlineError}>
                  <AlertTriangle size={15} />
                  <span>{versionsError}</span>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setReloadToken((value) => value + 1)}
                  >
                    重试
                  </Button>
                </div>
              ) : versions.length === 0 ? (
                <p className={styles.muted}>没有找到与当前实例兼容的版本。</p>
              ) : (
                <div className={styles.versionList} role="group" aria-label="项目版本列表">
                  {versions.map((version) => {
                    const active = version.id === current?.id;
                    const installed = isVersionInstalled(version);
                    return (
                      <button
                        key={version.id}
                        type="button"
                        aria-pressed={active}
                        className={cx(styles.versionRow, active && styles.versionRowActive)}
                        onClick={() => setSelectedVersion(version.id)}
                      >
                        <span className={styles.radio} data-on={active || undefined} aria-hidden="true" />
                        <span className={styles.versionMain}>
                          <span className={styles.versionTop}>
                            <span className={styles.versionName}>
                              {version.versionNumber || version.name}
                            </span>
                            <Badge tone={modVersionTypeTone(version.versionType)}>
                              {modVersionTypeLabel(version.versionType)}
                            </Badge>
                            {installed && (
                              <Badge tone="success" dot>
                                已安装
                              </Badge>
                            )}
                          </span>
                          <span className={styles.versionMeta}>
                            {version.gameVersions.length > 0 && (
                              <span>{version.gameVersions.slice(-2).join(" / ")}</span>
                            )}
                            {version.loaders.length > 0 && (
                              <span>{version.loaders.join(" / ")}</span>
                            )}
                            {version.datePublished && (
                              <span>{formatRelative(version.datePublished)}</span>
                            )}
                            {version.fileSize > 0 && <span>{formatBytes(version.fileSize)}</span>}
                            {version.requiredDependencies > 0 && (
                              <span>{version.requiredDependencies} 个依赖</span>
                            )}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          ) : (
            <div className={styles.note}>
              <Info size={15} />
              <div>
                <p className={styles.noteTitle}>
                  {mode === "modpacks" ? "将创建独立实例" : "自动选择兼容版本"}
                </p>
                <p className={styles.noteText}>
                  {mode === "modpacks"
                    ? "安装完成后会基于所选 Fabric 实例新建一个独立实例并切换到它，原有实例不会被修改。"
                    : `安装时会自动选择与游戏版本 ${gameVersion} 兼容的最新文件，下载到 ${meta.folder}。`}
                </p>
              </div>
            </div>
          )}
        </div>
      )}
    </Drawer>
  );
}
