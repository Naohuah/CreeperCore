import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Boxes,
  Download,
  Info,
  Layers3,
  Package,
  RefreshCw,
  Search,
} from "lucide-react";

import { api } from "../../lib/bridge";
import { cx, errorMessage, instanceLabel, loaderLabel } from "../../lib/format";
import type { ModrinthHit, ModrinthSearchPage } from "../../lib/types";
import { useAppStore } from "../../store";
import {
  Button,
  Card,
  EmptyState,
  IconButton,
  SearchInput,
  Segmented,
  Select,
  Skeleton,
  SkeletonLines,
} from "../../ui";
import { ProjectCard } from "./ProjectCard";
import { ProjectDrawer } from "./ProjectDrawer";
import {
  eligibleTargets,
  metaFor,
  preferredTargetId,
  type ContentKind,
  type ResourceMode,
  type SortMode,
} from "./resourceMeta";
import styles from "./ResourcePanel.module.css";

const SORT_OPTIONS: Array<{ value: SortMode; label: string }> = [
  { value: "relevance", label: "相关度" },
  { value: "downloads", label: "下载量" },
  { value: "updated", label: "最近更新" },
];

export function ResourcePanel({
  mode,
  kind,
  onOpenGameTab,
}: {
  mode: ResourceMode;
  kind?: ContentKind;
  onOpenGameTab: () => void;
}) {
  const boot = useAppStore((state) => state.boot);
  const game = useAppStore((state) => state.game);
  const downloadQuery = useAppStore((state) => state.downloadQuery);
  const setDownloadQuery = useAppStore((state) => state.setDownloadQuery);
  const selectedVersionId = boot?.config.selectedVersion ?? null;
  const communitySource = boot?.config.communitySource ?? "official";
  const versions = useMemo(() => boot?.versions ?? [], [boot?.versions]);
  const meta = metaFor(mode, kind);

  const eligible = useMemo(() => eligibleTargets(mode, versions), [mode, versions]);
  const [targetId, setTargetId] = useState(() =>
    preferredTargetId(eligible, selectedVersionId),
  );
  const [query, setQuery] = useState(() => downloadQuery);
  const [debouncedQuery, setDebouncedQuery] = useState(() => downloadQuery.trim());
  const [sort, setSort] = useState<SortMode>("relevance");
  const [refreshKey, setRefreshKey] = useState(0);
  const [hits, setHits] = useState<ModrinthHit[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [translations, setTranslations] = useState<Record<string, string>>({});
  const [installing, setInstalling] = useState<string | null>(null);
  const [installedProjects, setInstalledProjects] = useState<Set<string>>(new Set());
  const [installedNames, setInstalledNames] = useState<Set<string>>(new Set());
  const [detailHit, setDetailHit] = useState<ModrinthHit | null>(null);
  const requestRef = useRef(0);

  const setContentTask = useAppStore((state) => state.setContentTask);
  const toast = useAppStore((state) => state.toast);
  const refreshBoot = useAppStore((state) => state.refresh);
  const navigate = useAppStore((state) => state.navigate);

  useEffect(() => {
    if (!downloadQuery) return;
    setQuery(downloadQuery);
    setDebouncedQuery(downloadQuery.trim());
    setDownloadQuery("");
  }, [downloadQuery, setDownloadQuery]);

  useEffect(() => {
    const preferred = preferredTargetId(eligible, selectedVersionId);
    setTargetId((current) =>
      eligible.some((version) => version.id === current) ? current : preferred,
    );
  }, [eligible, selectedVersionId]);

  useEffect(() => {
    setInstalledProjects(new Set());
    if (!targetId || mode === "modpacks") {
      setInstalledNames(new Set());
      return;
    }
    let active = true;
    const norm = (value: string) =>
      value.toLowerCase().replace(/[^a-z0-9]+/g, "");
    if (mode === "mods") {
      void api
        .listMods(targetId)
        .then((list) => {
          if (!active) return;
          const keys = new Set<string>();
          for (const mod of list) {
            if (mod.name) keys.add(norm(mod.name));
            if (mod.modId) keys.add(norm(mod.modId));
          }
          setInstalledNames(keys);
        })
        .catch(() => {
          if (active) setInstalledNames(new Set());
        });
    } else {
      const folder =
        kind === "shader"
          ? "shaderpacks"
          : kind === "datapack"
            ? "datapacks"
            : "resourcepacks";
      void api
        .listInstanceEntries(targetId, folder)
        .then((entries) => {
          if (!active) return;
          const keys = new Set<string>();
          for (const entry of entries) {
            const stem = entry.name.replace(/\.(zip|jar)$/i, "");
            if (stem) keys.add(norm(stem));
          }
          setInstalledNames(keys);
        })
        .catch(() => {
          if (active) setInstalledNames(new Set());
        });
    }
    return () => {
      active = false;
    };
  }, [targetId, mode, kind]);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query.trim()), 280);
    return () => window.clearTimeout(timer);
  }, [query]);

  const fetchPage = useCallback(
    (target: string, keyword: string, offset: number): Promise<ModrinthSearchPage> => {
      if (mode === "mods") return api.searchModrinth(target, keyword, offset, 20);
      if (mode === "modpacks") return api.searchModrinthModpacks(target, keyword, offset, 20);
      return api.searchModrinthContent(
        target,
        kind ?? "resourcepack",
        keyword,
        offset,
        20,
      );
    },
    [mode, kind],
  );

  useEffect(() => {
    if (!targetId) {
      setHits([]);
      setTotal(0);
      setLoading(false);
      return;
    }
    const seq = ++requestRef.current;
    let active = true;
    setLoading(true);
    setError(null);
    void (async () => {
      try {
        const page = await fetchPage(targetId, debouncedQuery, 0);
        if (!active || requestRef.current !== seq) return;
        setHits(page.hits);
        setTotal(page.totalHits);
        const ids = page.hits.map((hit) => hit.projectId);
        if (ids.length > 0) {
          void api
            .translateModrinthSummaries(ids)
            .then((map) => {
              if (active && requestRef.current === seq) {
                setTranslations((current) => ({ ...current, ...map }));
              }
            })
            .catch(() => undefined);
        }
      } catch (reason) {
        if (!active || requestRef.current !== seq) return;
        setError(errorMessage(reason));
        setHits([]);
        setTotal(0);
      } finally {
        if (active && requestRef.current === seq) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [targetId, debouncedQuery, refreshKey, fetchPage]);

  const sortedHits = useMemo(() => {
    if (sort === "relevance") return hits;
    const copy = [...hits];
    if (sort === "downloads") copy.sort((left, right) => right.downloads - left.downloads);
    else {
      copy.sort((left, right) =>
        (right.dateModified ?? "").localeCompare(left.dateModified ?? ""),
      );
    }
    return copy;
  }, [hits, sort]);

  const targetOptions = useMemo(
    () =>
      eligible.map((version) => ({
        value: version.id,
        label: instanceLabel(version.id, version.inheritsFrom, version.loader),
        hint:
          version.id === selectedVersionId ? "当前实例" : loaderLabel(version.loader),
      })),
    [eligible, selectedVersionId],
  );

  const loadMore = async () => {
    if (!targetId || loadingMore || loading || hits.length >= total) return;
    setLoadingMore(true);
    try {
      const page = await fetchPage(targetId, debouncedQuery, hits.length);
      setHits((current) => [...current, ...page.hits]);
      setTotal(page.totalHits);
      const ids = page.hits.map((hit) => hit.projectId);
      if (ids.length > 0) {
        void api
          .translateModrinthSummaries(ids)
          .then((map) => setTranslations((current) => ({ ...current, ...map })))
          .catch(() => undefined);
      }
    } catch (reason) {
      toast("error", "加载更多失败", errorMessage(reason));
    } finally {
      setLoadingMore(false);
    }
  };

  const markInstalled = (projectId: string) => {
    setInstalledProjects((current) => {
      const next = new Set(current);
      next.add(projectId);
      return next;
    });
  };

  const applyReport = (hit: ModrinthHit, report: { installed: string[]; skipped: string[]; warnings: string[] }) => {
    if (report.installed.length > 0) {
      markInstalled(hit.projectId);
      toast(
        "success",
        `已安装 ${hit.title}`,
        report.installed.slice(0, 2).join("、") || `已写入 ${meta.folder}`,
      );
    } else if (report.skipped.length > 0) {
      markInstalled(hit.projectId);
      toast("info", "文件已经存在", hit.title);
    } else {
      toast("warning", "没有可安装的文件", `${hit.title} 在当前实例下没有兼容文件`);
    }
    if (report.warnings.length > 0) {
      toast("warning", "安装提示", report.warnings.slice(0, 2).join("；"));
    }
  };

  const cancelInstall = async () => {
    try {
      await api.cancelModrinthInstall();
    } catch (reason) {
      toast("error", "取消失败", errorMessage(reason));
    }
  };

  const installProject = async (hit: ModrinthHit) => {
    if (!targetId || installing) return;
    setInstalling(hit.projectId);
    setContentTask({
      title: mode === "modpacks" ? `创建实例：${hit.title}` : `安装 ${hit.title}`,
      detail:
        mode === "modpacks"
          ? "正在下载并解压整合包"
          : `正在下载到 ${meta.folder}`,
    });
    try {
      if (mode === "modpacks") {
        const report = await api.installModrinthModpack(targetId, hit.projectId);
        if (report.filesInstalled === 0) {
          toast("warning", "整合包没有安装文件", "请检查网络或 Modrinth 服务状态后重试");
          return;
        }
        markInstalled(hit.projectId);
        toast(
          "success",
          "整合包已创建",
          `${report.packName} · ${report.filesInstalled} 个文件 · ${report.overrides} 个覆盖文件`,
        );
        if (report.warnings.length > 0) {
          toast("warning", "整合包安装提示", report.warnings.slice(0, 2).join("；"));
        }
        setDetailHit(null);
        await refreshBoot(true);
        navigate("instances");
        return;
      }
      const report =
        mode === "mods"
          ? await api.installModrinth(targetId, hit.projectId)
          : await api.installModrinthContent(targetId, hit.projectId, kind ?? "resourcepack");
      applyReport(hit, report);
    } catch (reason) {
      const message = errorMessage(reason);
      if (message.includes("取消")) {
        toast("info", "已取消下载", hit.title);
      } else {
        toast("error", mode === "modpacks" ? "整合包安装失败" : "安装失败", message);
      }
    } finally {
      setInstalling(null);
      setContentTask(null);
    }
  };

  if (versions.length === 0) {
    return (
      <EmptyState
        className={styles.fullEmpty}
        art={<Layers3 size={26} />}
        title="还没有安装任何实例"
        description="Mod、整合包、资源包、光影与数据包都需要一个已安装的实例作为安装目标。先到「游戏」标签安装一个游戏版本。"
        action={
          <Button
            variant="primary"
            icon={<Download size={14} />}
            onClick={onOpenGameTab}
          >
            去安装游戏版本
          </Button>
        }
      />
    );
  }

  if (eligible.length === 0) {
    const isMods = mode === "mods";
    return (
      <EmptyState
        className={styles.fullEmpty}
        art={isMods ? <Boxes size={26} /> : <Package size={26} />}
        title={isMods ? "还没有带加载器的实例" : "还没有 Fabric 实例"}
        description={
          isMods
            ? "Modrinth 的 Mod 需要 Fabric、Forge、NeoForge 或 Quilt 实例。先安装一个带加载器的版本，原版实例无法安装 Mod。"
            : "整合包只能基于 Fabric 基础版本创建新的独立实例。先安装一个 Fabric 版本，再回来下载整合包。"
        }
        action={
          <Button variant="primary" onClick={onOpenGameTab}>
            {isMods ? "去安装加载器版本" : "去安装 Fabric 版本"}
          </Button>
        }
      />
    );
  }

  const showSkeleton = loading && hits.length === 0;

  return (
    <div className={styles.panel}>
      <div className={styles.toolbar}>
        <div className={styles.target}>
          <span className={styles.toolLabel}>安装到</span>
          <Select
            value={targetId}
            onChange={setTargetId}
            options={targetOptions}
            ariaLabel="选择目标实例"
            minWidth={200}
          />
        </div>
        <SearchInput
          size="md"
          className={styles.search}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onClear={() => setQuery("")}
          placeholder={meta.searchPlaceholder}
          aria-label={meta.searchPlaceholder}
        />
        <div className={styles.sort}>
          <span className={styles.toolLabel}>排序</span>
          <Segmented
            value={sort}
            onChange={setSort}
            options={SORT_OPTIONS}
            ariaLabel="排序方式"
          />
        </div>
        <IconButton
          label="刷新搜索结果"
          icon={<RefreshCw size={16} className={cx(loading && "sl-spin")} />}
          disabled={loading}
          onClick={() => setRefreshKey((value) => value + 1)}
        />
      </div>

      {game.running && (
        <div className={styles.notice}>
          <Info size={14} />
          <span>游戏正在运行，新安装的内容会在重启游戏后生效。</span>
        </div>
      )}

      <p className="sl-sr-only" role="status">
        {error
          ? "搜索失败"
          : loading
            ? "正在搜索 Modrinth"
            : `找到 ${total} 个结果`}
      </p>

      {error ? (
        <Card className={styles.errorCard}>
          <span className={styles.errorIcon}>
            <AlertTriangle size={18} />
          </span>
          <div className={styles.errorCopy}>
            <p className={styles.errorTitle}>无法搜索 Modrinth</p>
            <p className={styles.errorText}>{error}。请检查网络或设置中的社区来源，然后重试。</p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            icon={<RefreshCw size={13} />}
            onClick={() => setRefreshKey((value) => value + 1)}
          >
            重试
          </Button>
        </Card>
      ) : showSkeleton ? (
        <div className={styles.grid} aria-busy="true">
          {Array.from({ length: 6 }, (_, index) => (
            <Card className={styles.skeletonCard} key={index}>
              <div className={styles.skeletonHead}>
                <Skeleton width={64} height={64} radius={14} />
                <div className={styles.skeletonCopy}>
                  <Skeleton width="58%" height={16} />
                  <Skeleton width="34%" height={12} />
                  <Skeleton width="72%" height={11} />
                </div>
              </div>
              <SkeletonLines lines={2} />
              <div className={styles.skeletonFoot}>
                <Skeleton width={116} height={22} radius={6} />
                <Skeleton width={66} height={28} radius={8} />
              </div>
            </Card>
          ))}
        </div>
      ) : sortedHits.length === 0 ? (
        <EmptyState
          art={<Search size={26} />}
          title={meta.emptyTitle}
          description={meta.emptyHint}
          action={
            query.trim().length > 0 ? (
              <Button variant="ghost" onClick={() => setQuery("")}>
                清除搜索
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          <div className={styles.grid} aria-busy={loading || undefined} data-loading={loading || undefined}>
            {sortedHits.map((hit) => {
              const norm = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, "");
              const isInstalled =
                installedProjects.has(hit.projectId) ||
                installedNames.has(norm(hit.slug)) ||
                installedNames.has(norm(hit.title));
              return (
                <ProjectCard
                  key={hit.projectId}
                  hit={hit}
                  translated={translations[hit.projectId]}
                  installed={isInstalled}
                  installing={installing === hit.projectId}
                  disabled={Boolean(installing)}
                  onOpen={() => setDetailHit(hit)}
                  onInstall={() => void installProject(hit)}
                  onCancel={() => void cancelInstall()}
                />
              );
            })}
          </div>
          {hits.length < total && (
            <div className={styles.more}>
              <Button variant="secondary" loading={loadingMore} onClick={() => void loadMore()}>
                加载更多
              </Button>
              <span className={styles.moreHint}>
                已显示 {hits.length} / {total}
              </span>
            </div>
          )}
        </>
      )}

      <ProjectDrawer
        hit={detailHit}
        mode={mode}
        kind={kind}
        targets={eligible}
        targetId={targetId}
        currentInstanceId={selectedVersionId}
        translated={detailHit ? translations[detailHit.projectId] : undefined}
        onClose={() => setDetailHit(null)}
        onTargetChange={setTargetId}
        onInstalled={markInstalled}
        source={communitySource}
      />
    </div>
  );
}
