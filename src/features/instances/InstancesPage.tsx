import { useMemo, useState } from "react";
import {
  CircleAlert,
  LayoutGrid,
  List,
  Play,
  Plus,
  RefreshCw,
  Search,
  Square,
  Wrench,
} from "lucide-react";

import {
  cx,
  formatElapsed,
  instanceLabel,
} from "../../lib/format";
import { useLocalData } from "../../lib/history";
import { useNow } from "../../lib/useNow";
import { useInstanceCovers } from "../../lib/useInstanceCovers";
import { useAppStore } from "../../store";
import type { VersionSummary } from "../../lib/types";
import {
  Button,
  EmptyState,
  PageHeader,
  SearchInput,
  Segmented,
  Select,
  Skeleton,
} from "../../ui";
import { CreeperMark } from "../../components/CreeperMark";
import { InstanceItem } from "./InstanceCard";
import { useInstanceActions } from "./useInstanceActions";
import { useInstanceMeta } from "./useInstanceMeta";
import styles from "./InstancesPage.module.css";

type ViewMode = "grid" | "list";
type FilterId = "all" | "vanilla" | "fabric" | "forge" | "neoforge" | "snapshot";
type SortId = "recent" | "name" | "version";

const FILTERS: Array<{ value: FilterId; label: string }> = [
  { value: "all", label: "全部" },
  { value: "vanilla", label: "原版" },
  { value: "fabric", label: "Fabric" },
  { value: "forge", label: "Forge" },
  { value: "neoforge", label: "NeoForge" },
  { value: "snapshot", label: "快照" },
];

const SORTS = [
  { value: "recent", label: "最近启动" },
  { value: "name", label: "名称" },
  { value: "version", label: "版本号" },
];

function sortInstances(
  list: VersionSummary[],
  sort: SortId,
  playedAt: (versionId: string) => number,
): VersionSummary[] {
  return [...list].sort((left, right) => {
    if (sort === "name") {
      return instanceLabel(left.id, left.inheritsFrom, left.loader).localeCompare(
        instanceLabel(right.id, right.inheritsFrom, right.loader),
        "zh-CN",
      );
    }
    if (sort === "version") {
      const byRelease = (right.releaseTime ?? "").localeCompare(left.releaseTime ?? "");
      return byRelease !== 0 ? byRelease : right.lastModified - left.lastModified;
    }
    const byPlayed = playedAt(right.id) - playedAt(left.id);
    return byPlayed !== 0 ? byPlayed : right.lastModified - left.lastModified;
  });
}

export function InstancesPage() {
  const boot = useAppStore((state) => state.boot);
  const refreshing = useAppStore((state) => state.refreshing);
  const refresh = useAppStore((state) => state.refresh);
  const navigate = useAppStore((state) => state.navigate);
  const openDownloads = useAppStore((state) => state.openDownloads);
  const openInstanceDrawer = useAppStore((state) => state.openInstanceDrawer);
  const game = useAppStore((state) => state.game);
  const showOverlay = useAppStore((state) => state.showOverlay);
  const confirmStopGame = useAppStore((state) => state.confirmStopGame);
  const { history } = useLocalData();
  const now = useNow(1000, game.running);

  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<FilterId>("all");
  const [sort, setSort] = useState<SortId>("recent");
  const [view, setView] = useState<ViewMode>("grid");

  const versions = useMemo(() => boot?.versions ?? [], [boot]);
  const versionIds = useMemo(() => versions.map((version) => version.id), [versions]);
  const covers = useInstanceCovers(versionIds);
  const pageActions = useInstanceActions();

  const currentId = boot?.config.selectedVersion ?? null;
  const currentVersion = versions.find((version) => version.id === currentId) ?? null;
  // 模组 / 存档统计只对当前实例有意义：其它实例共用或未加载的数据不能冒充。
  const meta = useInstanceMeta(currentId ? [currentId] : []);
  const runningVersion =
    game.running && game.versionId
      ? (versions.find((version) => version.id === game.versionId) ?? null)
      : null;
  const playedAt = (versionId: string) => history[versionId]?.lastPlayedAt ?? 0;

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const list = versions.filter((version) => {
      if (filter === "snapshot" && version.versionType !== "snapshot") return false;
      if (filter === "vanilla" && version.loader !== "vanilla") return false;
      if (filter === "fabric" && version.loader !== "fabric") return false;
      if (filter === "forge" && version.loader !== "forge") return false;
      if (filter === "neoforge" && version.loader !== "neoforge") return false;
      if (!needle) return true;
      const haystack = [
        version.id,
        version.displayName,
        version.loader,
        version.loaderVersion ?? "",
        version.inheritsFrom ?? "",
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(needle);
    });
    return sortInstances(list, sort, playedAt);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [versions, query, filter, sort, history]);

  const clearFilters = () => {
    setQuery("");
    setFilter("all");
  };

  if (!boot) {
    return (
      <div className={styles.page}>
        <div className={styles.skeletonHead}>
          <Skeleton width={120} height={30} />
          <Skeleton width={340} height={13} />
        </div>
        <div className={styles.grid}>
          {Array.from({ length: 6 }, (_, index) => (
            <div key={index} className={styles.skeletonCard}>
              <span className={cx(styles.skeletonCover, "sl-shimmer")} />
              <div className={styles.skeletonBody}>
                <Skeleton width="58%" height={15} />
                <Skeleton width="86%" height={11} />
                <Skeleton width="44%" height={11} />
                <Skeleton width="100%" height={34} />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  const total = versions.length;
  const unreadable = versions.filter((version) => version.readError);
  const unfiltered = query.trim().length > 0 || filter !== "all";
  const description =
    total === 0
      ? "还没有安装任何版本，先到资源中心安装一个游戏或整合包。"
      : `${total} 个已安装实例${currentVersion ? ` · 当前 ${instanceLabel(currentVersion.id, currentVersion.inheritsFrom, currentVersion.loader)}` : " · 还没有选择当前实例"}`;
  const locked = (versionId: string) =>
    (game.running || game.launching) && game.versionId !== versionId;

  return (
    <div className={styles.page}>
      <PageHeader
        title="实例"
        description={description}
        actions={
          <>
            <Button
              variant="secondary"
              icon={<RefreshCw size={14} className={refreshing ? "sl-spin" : undefined} />}
              disabled={refreshing}
              onClick={() => void refresh(true)}
            >
              {refreshing ? "刷新中" : "刷新"}
            </Button>
            <Button
              variant="primary"
              icon={<Plus size={15} />}
              onClick={() => openDownloads("game")}
            >
              新建实例
            </Button>
          </>
        }
      />

      {runningVersion && (
        <div className={styles.runningBanner} role="status">
          <span className={styles.runningDot} aria-hidden="true" />
          <div className={styles.runningCopy}>
            <p className={styles.runningTitle}>游戏正在运行</p>
            <p className={styles.runningText}>
              {instanceLabel(
                runningVersion.id,
                runningVersion.inheritsFrom,
                runningVersion.loader,
              )}
              {" · 已运行 "}
              <span className="sl-mono">{formatElapsed(game.startedAt, now)}</span>
              {game.ready ? " · 窗口已就绪" : " · 正在等待窗口"}
            </p>
          </div>
          <Button
            size="sm"
            variant="secondary"
            icon={<Play size={13} fill="currentColor" />}
            onClick={showOverlay}
          >
            回到游戏
          </Button>
          <Button size="sm" variant="ghost" icon={<Square size={13} />} onClick={() => void confirmStopGame()}>
            停止
          </Button>
        </div>
      )}

      {total > 0 && (
        <div className={styles.toolbar}>
          <div className={styles.toolbarRow}>
            <SearchInput
              className={styles.search}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onClear={() => setQuery("")}
              placeholder="搜索实例、版本或加载器"
              aria-label="搜索实例"
            />
            <div className={styles.toolbarRight}>
              <Select
                ariaLabel="排序方式"
                value={sort}
                onChange={(value) => setSort(value as SortId)}
                options={SORTS}
                minWidth={128}
              />
              <div className={styles.viewToggle} role="group" aria-label="视图切换">
                <button
                  type="button"
                  className={styles.viewButton}
                  aria-pressed={view === "grid"}
                  aria-label="网格视图"
                  title="网格视图"
                  onClick={() => setView("grid")}
                >
                  <LayoutGrid size={15} />
                </button>
                <button
                  type="button"
                  className={styles.viewButton}
                  aria-pressed={view === "list"}
                  aria-label="列表视图"
                  title="列表视图"
                  onClick={() => setView("list")}
                >
                  <List size={15} />
                </button>
              </div>
            </div>
          </div>
          <div className={styles.toolbarRow}>
            <Segmented<FilterId>
              ariaLabel="实例筛选"
              value={filter}
              onChange={(value) => setFilter(value)}
              options={FILTERS}
            />
            <div className={styles.resultMeta}>
              <span className="sl-tabular">
                {filtered.length === total
                  ? `共 ${total} 个实例`
                  : `筛选出 ${filtered.length} / ${total} 个实例`}
              </span>
              {unfiltered && (
                <button type="button" className={styles.clearFilters} onClick={clearFilters}>
                  清除筛选
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {unreadable.length > 0 && (
        <div className={styles.banner} role="status">
          <CircleAlert size={16} className={styles.bannerIcon} />
          <div className={styles.bannerCopy}>
            <p className={styles.bannerTitle}>{unreadable.length} 个实例无法读取</p>
            <p className={styles.bannerText}>
              {unreadable.map((version) => version.id).join("、")} 的版本文件可能已损坏，修复后再启动；也可以在实例菜单里逐个处理。
            </p>
          </div>
          <Button
            size="sm"
            variant="secondary"
            icon={<Wrench size={14} />}
            loading={pageActions.busy?.kind === "repair"}
            onClick={() => void pageActions.repairFiles(unreadable[0])}
          >
            校验并修复
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => openInstanceDrawer(unreadable[0].id)}
          >
            查看
          </Button>
        </div>
      )}

      {total === 0 ? (
        <div className={styles.emptyCard}>
          <EmptyState
            art={<CreeperMark size={44} />}
            title="从第一块方块开始"
            description="Creeper Core 只负责启动与管理本地游戏文件。安装一个游戏版本，或者把游戏目录指向已有的 .minecraft。"
            action={
              <>
                <Button variant="primary" onClick={() => openDownloads("game")}>
                  安装游戏版本
                </Button>
                <Button variant="secondary" onClick={() => navigate("settings")}>
                  使用已有游戏目录
                </Button>
              </>
            }
          />
        </div>
      ) : filtered.length === 0 ? (
        <div className={styles.emptyCard}>
          <EmptyState
            compact
            art={<Search size={20} />}
            title="没有匹配的实例"
            description={`当前搜索与筛选（${FILTERS.find((item) => item.value === filter)?.label ?? "全部"}）下没有实例，换个关键词试试。`}
            action={
              <>
                <Button variant="secondary" size="sm" onClick={clearFilters}>
                  清除筛选
                </Button>
                <Button variant="ghost" size="sm" onClick={() => openDownloads("game")}>
                  新建实例
                </Button>
              </>
            }
          />
        </div>
      ) : view === "grid" ? (
        <div className={styles.grid}>
          {filtered.map((version) => (
            <InstanceItem
              key={version.id}
              view="grid"
              version={version}
              coverUrl={covers[version.id]}
              current={version.id === currentId}
              running={Boolean(runningVersion && runningVersion.id === version.id)}
              launching={game.launching && game.versionId === version.id}
              locked={locked(version.id)}
              lastPlayedAt={history[version.id]?.lastPlayedAt ?? null}
              meta={version.id === currentId ? meta[version.id] : undefined}
              onOpenSettings={() => openInstanceDrawer(version.id)}
            />
          ))}
        </div>
      ) : (
        <div className={styles.list}>
          {filtered.map((version) => (
            <InstanceItem
              key={version.id}
              view="list"
              version={version}
              coverUrl={covers[version.id]}
              current={version.id === currentId}
              running={Boolean(runningVersion && runningVersion.id === version.id)}
              launching={game.launching && game.versionId === version.id}
              locked={locked(version.id)}
              lastPlayedAt={history[version.id]?.lastPlayedAt ?? null}
              meta={version.id === currentId ? meta[version.id] : undefined}
              onOpenSettings={() => openInstanceDrawer(version.id)}
            />
          ))}
        </div>
      )}
    </div>
  );
}