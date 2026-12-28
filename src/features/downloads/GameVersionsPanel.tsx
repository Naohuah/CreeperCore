import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Check,
  Download,
  Play,
  RefreshCw,
  Search,
} from "lucide-react";

import { formatDate, typeLabel } from "../../lib/format";
import type { VersionManifest, VersionSummary } from "../../lib/types";
import { useAppStore } from "../../store";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  SearchInput,
  Segmented,
  Skeleton,
  Spinner,
} from "../../ui";
import { cx } from "../../lib/format";
import styles from "./GameVersionsPanel.module.css";

type LoaderMode = "vanilla" | "fabric" | "quilt" | "forge" | "neoforge";
type Channel = "release" | "snapshot" | "all";

const LOADER_OPTIONS: Array<{ value: LoaderMode; label: string }> = [
  { value: "vanilla", label: "原版" },
  { value: "fabric", label: "Fabric" },
  { value: "quilt", label: "Quilt" },
  { value: "forge", label: "Forge" },
  { value: "neoforge", label: "NeoForge" },
];

const CHANNEL_OPTIONS: Array<{ value: Channel; label: string }> = [
  { value: "release", label: "正式版" },
  { value: "snapshot", label: "快照" },
  { value: "all", label: "全部" },
];

const PAGE_SIZE = 40;

function typeTone(type: string): "neutral" | "info" | "warning" {
  if (type === "snapshot") return "info";
  if (type === "release") return "neutral";
  return "warning";
}

function yearOf(releaseTime: string): string {
  const date = new Date(releaseTime);
  return Number.isNaN(date.getTime()) ? "未知年份" : `${date.getFullYear()} 年`;
}

export function GameVersionsPanel({
  manifest,
  loading,
  error,
  onReload,
}: {
  manifest: VersionManifest | null;
  loading: boolean;
  error: string | null;
  onReload: () => void;
}) {
  const boot = useAppStore((state) => state.boot);
  const install = useAppStore((state) => state.install);
  const startInstall = useAppStore((state) => state.startInstall);
  const selectVersion = useAppStore((state) => state.selectVersion);
  const navigate = useAppStore((state) => state.navigate);

  const [loader, setLoader] = useState<LoaderMode>("vanilla");
  const [channel, setChannel] = useState<Channel>("release");
  const [query, setQuery] = useState("");
  const [installedOnly, setInstalledOnly] = useState(false);
  const [visible, setVisible] = useState(PAGE_SIZE);

  const selectedVersionId = boot?.config.selectedVersion ?? null;

  /** remote version id -> 已安装实例（按加载器匹配基础版本） */
  const installedByRemote = useMemo(() => {
    const map = new Map<string, VersionSummary>();
    for (const version of boot?.versions ?? []) {
      if (version.loader !== loader) continue;
      const base = version.inheritsFrom ?? version.id;
      const existing = map.get(base);
      if (!existing || version.id === selectedVersionId || base === version.id) {
        map.set(base, version);
      }
    }
    return map;
  }, [boot?.versions, loader, selectedVersionId]);

  const filtered = useMemo(() => {
    const rows = manifest?.versions ?? [];
    const keyword = query.trim().toLowerCase();
    return rows.filter((remote) => {
      if (channel === "release" && remote.type !== "release") return false;
      if (channel === "snapshot" && remote.type !== "snapshot") return false;
      if (keyword && !remote.id.toLowerCase().includes(keyword)) return false;
      if (installedOnly && !installedByRemote.has(remote.id)) return false;
      return true;
    });
  }, [manifest, channel, query, installedOnly, installedByRemote]);

  const groups = useMemo(() => {
    const buckets: Array<{ year: string; rows: typeof filtered }> = [];
    for (const remote of filtered.slice(0, visible)) {
      const year = yearOf(remote.releaseTime);
      const last = buckets[buckets.length - 1];
      if (last && last.year === year) last.rows.push(remote);
      else buckets.push({ year, rows: [remote] });
    }
    return buckets;
  }, [filtered, visible]);

  const installedCount = useMemo(() => {
    let count = 0;
    for (const remote of manifest?.versions ?? []) {
      if (installedByRemote.has(remote.id)) count += 1;
    }
    return count;
  }, [manifest, installedByRemote]);

  const busy = Boolean(install?.running);
  const installingId =
    install?.running && install.loader !== "repair" ? install.versionId : null;
  const percent = install?.progress?.percent ?? 0;

  const resetVisible = () => setVisible(PAGE_SIZE);
  const hasFilter = query.trim().length > 0 || channel !== "release" || installedOnly;

  const clearFilters = () => {
    setQuery("");
    setChannel("release");
    setInstalledOnly(false);
    resetVisible();
  };

  const goLaunch = async (versionId: string) => {
    if (versionId !== selectedVersionId) {
      await selectVersion(versionId);
    }
    navigate("home");
  };

  return (
    <div className={styles.panel}>
      <div className={styles.toolbar}>
        <Segmented
          value={loader}
          onChange={(value) => {
            setLoader(value);
            resetVisible();
          }}
          options={LOADER_OPTIONS}
          ariaLabel="加载器"
        />
        <SearchInput
          size="md"
          className={styles.search}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            resetVisible();
          }}
          onClear={() => {
            setQuery("");
            resetVisible();
          }}
          placeholder="搜索版本号，例如 1.21.1"
          aria-label="搜索游戏版本"
        />
        <Segmented
          value={channel}
          onChange={(value) => {
            setChannel(value);
            resetVisible();
          }}
          options={CHANNEL_OPTIONS}
          ariaLabel="版本渠道"
        />
        <button
          type="button"
          className={cx(styles.installedToggle, installedOnly && styles.installedToggleOn)}
          aria-pressed={installedOnly}
          onClick={() => {
            setInstalledOnly((current) => !current);
            resetVisible();
          }}
        >
          <Check size={13} />
          仅显示已安装
          <span className={styles.toggleCount}>{installedCount}</span>
        </button>
      </div>

      <p className={styles.summary}>
        共 <span className={styles.summaryValue}>{filtered.length}</span> 个版本
        <span className={styles.summaryDivider}>·</span>
        已安装 <span className={styles.summaryValue}>{installedCount}</span> 个
      </p>

      {error && !manifest ? (
        <Card className={styles.errorCard}>
          <span className={styles.errorIcon}>
            <AlertTriangle size={18} />
          </span>
          <div className={styles.errorCopy}>
            <p className={styles.errorTitle}>无法获取版本清单</p>
            <p className={styles.errorText}>{error}。已安装的版本不受影响，请检查网络后重试。</p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            icon={<RefreshCw size={13} />}
            onClick={onReload}
          >
            重试
          </Button>
        </Card>
      ) : loading && !manifest ? (
        <Card className={styles.groupCard} padded={false} aria-busy="true">
          {Array.from({ length: 8 }, (_, index) => (
            <div className={styles.skeletonRow} key={index}>
              <Skeleton width={172} height={16} />
              <Skeleton width={52} height={18} radius={999} />
              <Skeleton width={74} height={12} />
              <span className={styles.skeletonSpacer} />
              <Skeleton width={68} height={28} radius={8} />
            </div>
          ))}
        </Card>
      ) : filtered.length === 0 ? (
        <EmptyState
          art={<Search size={26} />}
          title={installedOnly && query.trim().length === 0 ? "还没有安装这个加载器的版本" : "没有匹配的版本"}
          description={
            installedOnly && query.trim().length === 0
              ? `当前加载器下没有已安装的版本。切换到「原版」或关闭已安装过滤，就可以安装新版本。`
              : "换个版本号，或切换正式版 / 快照 / 全部渠道。"
          }
          action={
            hasFilter ? (
              <Button variant="ghost" onClick={clearFilters}>
                清除筛选
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          {error && (
            <div className={styles.inlineAlert} role="alert">
              <AlertTriangle size={15} />
              <span>刷新版本清单失败：{error}。下面显示的是上一次的清单。</span>
            </div>
          )}
          {groups.map((group) => (
            <section className={styles.group} key={group.year} aria-label={group.year}>
              <header className={styles.groupHead}>
                <h2 className={styles.groupTitle}>{group.year}</h2>
                <span className={styles.groupCount}>{group.rows.length} 个版本</span>
              </header>
              <Card className={styles.groupCard} padded={false}>
                {group.rows.map((remote) => {
                  const installedVersion = installedByRemote.get(remote.id);
                  const isCurrent = installedVersion?.id === selectedVersionId;
                  const isInstalling = installingId === remote.id;
                  return (
                    <div
                      className={styles.row}
                      key={remote.id}
                      data-current={isCurrent || undefined}
                      data-installing={isInstalling || undefined}
                    >
                      <span
                        className={styles.loaderSwatch}
                        style={{ background: `var(--loader-${loader})` }}
                        aria-hidden="true"
                      />
                      <div className={styles.rowMain}>
                        <span className={styles.versionId}>{remote.id}</span>
                        <Badge tone={typeTone(remote.type)}>{typeLabel(remote.type)}</Badge>
                        {remote.id === manifest?.latest.release && (
                          <Badge tone="accent">最新</Badge>
                        )}
                        <span className={styles.rowDate}>{formatDate(remote.releaseTime)}</span>
                      </div>
                      <div className={styles.rowEnd}>
                        {installedVersion && (
                          <Badge tone={isCurrent ? "accent" : "neutral"} dot>
                            {isCurrent ? "当前版本" : "已安装"}
                          </Badge>
                        )}
                        {isInstalling ? (
                          <span className={styles.progress}>
                            <Spinner size={13} />
                            <span className={styles.progressValue}>
                              {Math.round(percent)}%
                            </span>
                          </span>
                        ) : installedVersion ? (
                          <Button
                            size="sm"
                            variant="secondary"
                            icon={<Play size={12} fill="currentColor" />}
                            onClick={() => void goLaunch(installedVersion.id)}
                          >
                            进入游戏
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="soft"
                            icon={<Download size={12} />}
                            disabled={busy}
                            onClick={() => void startInstall(remote.id, loader)}
                          >
                            安装
                          </Button>
                        )}
                      </div>
                      {isInstalling && (
                        <span
                          className={styles.rowBar}
                          style={{ width: `${Math.max(3, Math.min(100, percent))}%` }}
                          aria-hidden="true"
                        />
                      )}
                    </div>
                  );
                })}
              </Card>
            </section>
          ))}
          {filtered.length > visible && (
            <div className={styles.more}>
              <Button variant="secondary" onClick={() => setVisible((value) => value + PAGE_SIZE)}>
                显示更多版本（还有 {filtered.length - visible} 个）
              </Button>
            </div>
          )}
          <p className={styles.footNote}>
            安装任务会在右下角显示进度；关闭其他页面不会中断下载。
          </p>
        </>
      )}
    </div>
  );
}