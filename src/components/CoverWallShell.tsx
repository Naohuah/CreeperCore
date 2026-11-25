import {
  useEffect,
  useMemo,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";
import {
  Archive,
  ArrowLeft,
  Check,
  ChevronRight,
  Download,
  FolderOpen,
  Gamepad2,
  HardDrive,
  Image as ImageIcon,
  LayoutGrid,
  Loader2,
  Package,
  Palette,
  Play,
  Plus,
  Search,
  Settings2,
  Trash2,
  UserRound,
  X,
} from "lucide-react";
import { useAppStore } from "../store";
import { api, pickDirectory } from "../lib/bridge";
import {
  cx,
  errorMessage,
  formatBytes,
  formatDateTime,
  formatMemory,
  formatRelative,
  loaderLabel,
  versionTitle,
} from "../lib/format";
import { ACCENTS, accentPreset, prepareBackground } from "../lib/appearance";
import {
  prepareCoverWallCover,
  readCoverWallCovers,
  writeCoverWallCovers,
  type CoverWallCovers,
} from "../lib/coverWallCovers";
import { tileWallpaperFor } from "../lib/tileWallpapers";
import type {
  BackupInfo,
  InstanceEntry,
  RemoteVersion,
  SettingsUpdate,
  VersionManifest,
  VersionSummary,
} from "../lib/types";
import { CreeperMark } from "./CreeperMark";
import { ModrinthBrowser } from "./ModrinthBrowser";
import { ModpackBrowser } from "./ModpackBrowser";
import { ContentBrowser, type ContentKind } from "./ContentBrowser";

type Surface = "wall" | "focus";
type SheetId = "settings" | "backups" | "mods" | "content" | null;
type ContentTab = "versions" | "mods" | "packs" | "resourcepack" | "shader" | "datapack";

const CONTENT_TABS: Array<{ id: ContentTab; label: string }> = [
  { id: "versions", label: "版本" },
  { id: "mods", label: "Mod" },
  { id: "packs", label: "整合包" },
  { id: "resourcepack", label: "资源包" },
  { id: "shader", label: "光影" },
  { id: "datapack", label: "数据包" },
];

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

function versionMeta(version: VersionSummary): string {
  return [
    version.loader ? String(version.loader).toUpperCase() : "VANILLA",
    version.javaMajor ? `Java ${version.javaMajor}` : "自动 Java",
  ].join(" · ");
}

function RailButton({
  active,
  icon,
  label,
  onClick,
}: {
  active?: boolean;
  icon: ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={cx("cover-wall-rail-button", active && "is-active")}
      onClick={onClick}
      title={label}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}

export function CoverWallShell() {
  const boot = useAppStore((s) => s.boot);
  const game = useAppStore((s) => s.game);
  const appearance = useAppStore((s) => s.appearance);
  const setAppearance = useAppStore((s) => s.setAppearance);
  const selectVersion = useAppStore((s) => s.selectVersion);
  const launch = useAppStore((s) => s.launch);
  const startInstall = useAppStore((s) => s.startInstall);
  const showOverlay = useAppStore((s) => s.showOverlay);
  const setAccountDialogOpen = useAppStore((s) => s.setAccountDialogOpen);
  const refresh = useAppStore((s) => s.refresh);
  const toast = useAppStore((s) => s.toast);
  const askConfirm = useAppStore((s) => s.askConfirm);
  const navigate = useAppStore((s) => s.navigate);

  const [surface, setSurface] = useState<Surface>("wall");
  const [sheet, setSheet] = useState<SheetId>(null);
  const [contentTab, setContentTab] = useState<ContentTab>("mods");
  const [backups, setBackups] = useState<BackupInfo[]>(boot?.backups ?? []);
  const [backupBusy, setBackupBusy] = useState<string | null>(null);
  const [modsBusy, setModsBusy] = useState<string | null>(null);
  const [manifest, setManifest] = useState<VersionManifest | null>(null);
  const [manifestLoading, setManifestLoading] = useState(false);
  const [versionFilter, setVersionFilter] = useState<"release" | "snapshot" | "all">("release");
  const [versionQuery, setVersionQuery] = useState("");
  const [memory, setMemory] = useState(boot?.config.memoryMb ?? 4096);
  const [javaPath, setJavaPath] = useState(boot?.config.javaPath ?? "");
  const [savingSettings, setSavingSettings] = useState(false);
  const [wallpaperBusy, setWallpaperBusy] = useState(false);
  const [covers, setCovers] = useState<CoverWallCovers>(() => readCoverWallCovers());
  const [coverBusy, setCoverBusy] = useState<string | null>(null);
  const [saves, setSaves] = useState<InstanceEntry[]>([]);

  const selectedId = boot?.config.selectedVersion ?? boot?.versions[0]?.id ?? null;
  const selected = boot?.versions.find((version) => version.id === selectedId) ?? null;
  const account = boot?.config.accounts.find((item) => item.id === boot?.config.activeAccountId) ?? null;
  const accent = accentPreset(appearance.accent);
  const running = Boolean(game.running && game.versionId === selected?.id);
  const status = game.launching
    ? "正在启动"
    : running
      ? "游戏运行中"
      : selected
        ? "准备启动"
        : "还没有实例";

  useEffect(() => {
    if (!boot) return;
    setBackups(boot.backups);
    setMemory(boot.config.memoryMb);
    setJavaPath(boot.config.javaPath ?? "");
  }, [boot]);

  useEffect(() => {
    if (!selectedId) {
      setSaves([]);
      return;
    }
    let active = true;
    void api
      .listInstanceEntries(selectedId, "saves")
      .then((items) => {
        if (active) setSaves(items.filter((item) => item.isDir));
      })
      .catch(() => {
        if (active) setSaves([]);
      });
    return () => {
      active = false;
    };
  }, [selectedId]);

  useEffect(() => {
    if (sheet !== "backups" || !selectedId) return;
    let active = true;
    void api
      .listBackups(selectedId)
      .then((items) => {
        if (active) setBackups(items);
      })
      .catch((error) => {
        if (active) toast("error", "无法读取备份", errorMessage(error));
      });
    return () => {
      active = false;
    };
  }, [sheet, selectedId, toast]);

  useEffect(() => {
    if (sheet !== "content" || contentTab !== "versions" || manifest) return;
    let active = true;
    setManifestLoading(true);
    void api
      .fetchRemoteVersions()
      .then((value) => {
        if (active) setManifest(value);
      })
      .catch((error) => {
        if (active) toast("error", "无法读取版本列表", errorMessage(error));
      })
      .finally(() => {
        if (active) setManifestLoading(false);
      });
    return () => {
      active = false;
    };
  }, [sheet, contentTab, manifest, toast]);

  useEffect(() => {
    if (!sheet) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSheet(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sheet]);

  const posterAppearance =
    appearance.tileWallpaperMode === "custom"
      ? { ...appearance, tileWallpaperMode: "default" as const }
      : appearance;
  const wallpaper = (offset: number) => tileWallpaperFor(posterAppearance, offset) ?? "";
  // Without random mode, use the first project default (the hand-drawn valley)
  // as the wall backdrop. Random mode still rotates the whole project set.
  const wallBackdrop =
    tileWallpaperFor(appearance, appearance.tileWallpaperRandom ? 97 : 0) ?? "";
  const otherVersions = boot?.versions.filter((version) => version.id !== selectedId) ?? [];
  const versionCount = boot?.versions.length ?? 0;
  const modCount = boot?.mods.length ?? 0;
  const backupCount = backups.length;

  if (!boot) return null;

  const openFocus = (versionId = selectedId) => {
    if (!versionId) {
      setSheet("content");
      setContentTab("versions");
      return;
    }
    if (versionId !== selectedId) {
      void selectVersion(versionId);
    }
    if (versionId === selectedId) {
      withViewTransition(() => setSurface("focus"));
    } else {
      setSurface("focus");
    }
  };

  const latestWorld = [...saves]
    .sort((a, b) => (b.modified ?? "").localeCompare(a.modified ?? ""))[0];

  const startGame = (quickPlayWorld?: string) => {
    if (!selected) {
      setSheet("content");
      setContentTab("versions");
      return;
    }
    if (running) {
      showOverlay();
      return;
    }
    if (!account) {
      setAccountDialogOpen(true);
      return;
    }
    void launch(selected.id, quickPlayWorld);
  };

  const openContent = (tab: ContentTab = "mods") => {
    setContentTab(tab);
    setSheet("content");
  };

  const createBackup = async (full: boolean) => {
    if (!selectedId || backupBusy) return;
    setBackupBusy("create");
    try {
      const created = await api.createBackup(
        selectedId,
        full ? "手动完整备份" : "手动存档备份",
        "",
        full,
      );
      setBackups((items) => [created, ...items]);
      toast("success", "备份已创建", `${created.fileCount} 个文件 · ${formatBytes(created.sizeBytes)}`);
      await refresh(true);
    } catch (error) {
      toast("error", "创建备份失败", errorMessage(error));
    } finally {
      setBackupBusy(null);
    }
  };

  const restoreBackup = async (backup: BackupInfo) => {
    if (!selectedId) return;
    const accepted = await askConfirm({
      title: `恢复「${backup.name}」？`,
      description: "当前存档会被覆盖，恢复前会自动创建一份安全备份。",
      confirmLabel: "开始恢复",
      danger: true,
    });
    if (!accepted) return;
    setBackupBusy(backup.id);
    try {
      const report = await api.restoreBackup(selectedId, backup.id);
      toast("success", "恢复完成", report.message);
      await refresh(true);
    } catch (error) {
      toast("error", "恢复失败", errorMessage(error));
    } finally {
      setBackupBusy(null);
    }
  };

  const deleteBackup = async (backup: BackupInfo) => {
    if (!selectedId) return;
    const accepted = await askConfirm({
      title: `删除「${backup.name}」？`,
      description: "备份文件会永久删除。",
      confirmLabel: "永久删除",
      danger: true,
    });
    if (!accepted) return;
    setBackupBusy(backup.id);
    try {
      await api.deleteBackup(selectedId, backup.id);
      setBackups((items) => items.filter((item) => item.id !== backup.id));
      toast("success", "备份已删除");
    } catch (error) {
      toast("error", "删除失败", errorMessage(error));
    } finally {
      setBackupBusy(null);
    }
  };

  const toggleMod = async (fileName: string, enabled: boolean) => {
    if (!selectedId) return;
    setModsBusy(fileName);
    try {
      await api.toggleMod(selectedId, fileName, enabled);
      await refresh(true);
    } catch (error) {
      toast("error", "切换模组失败", errorMessage(error));
    } finally {
      setModsBusy(null);
    }
  };

  const deleteMod = async (fileName: string) => {
    if (!selectedId) return;
    const accepted = await askConfirm({
      title: "删除这个模组？",
      description: fileName,
      confirmLabel: "删除",
      danger: true,
    });
    if (!accepted) return;
    setModsBusy(fileName);
    try {
      await api.deleteMod(selectedId, fileName);
      await refresh(true);
      toast("success", "模组已删除");
    } catch (error) {
      toast("error", "删除失败", errorMessage(error));
    } finally {
      setModsBusy(null);
    }
  };

  const saveSettings = async (patch: Partial<SettingsUpdate>) => {
    if (!boot || savingSettings) return;
    setSavingSettings(true);
    try {
      await api.saveSettings({
        ...boot.config,
        javaPath: javaPath.trim() ? javaPath.trim() : null,
        memoryMb: memory,
        ...patch,
      });
      await refresh(true);
      toast("success", "设置已保存");
    } catch (error) {
      toast("error", "保存失败", errorMessage(error));
    } finally {
      setSavingSettings(false);
    }
  };

  const changeGameDir = async () => {
    const selectedDir = await pickDirectory("选择游戏目录", boot.config.gameDir);
    if (!selectedDir) return;
    await saveSettings({ gameDir: selectedDir });
  };

  const scanJava = async () => {
    try {
      const result = await api.scanJava();
      await refresh(true);
      toast("success", "扫描完成", `发现 ${result.javas.length} 个 Java`);
    } catch (error) {
      toast("error", "Java 扫描失败", errorMessage(error));
    }
  };

  const switchTheme = (theme: "clean" | "minimal" | "tiles") => {
    setAppearance({ theme });
    if (theme !== "tiles") {
      navigate("launch");
    }
  };

  const filteredVersions = useMemo(() => {
    if (!manifest) return [];
    const query = versionQuery.trim().toLowerCase();
    return manifest.versions
      .filter((version) => {
        if (versionFilter !== "all" && version.type !== versionFilter) return false;
        return !query || version.id.toLowerCase().includes(query);
      })
      .slice(0, 40);
  }, [manifest, versionQuery, versionFilter]);

  const applyWallpaper = async (file: File | null) => {
    if (!file || wallpaperBusy) return;
    setWallpaperBusy(true);
    try {
      const dataUrl = await prepareBackground(file);
      setAppearance({ tileWallpaperMode: "custom", tileWallpaperCustom: dataUrl });
      toast("success", "壁纸已更新");
    } catch (error) {
      toast("error", "无法使用这张壁纸", errorMessage(error));
    } finally {
      setWallpaperBusy(false);
    }
  };

  const changeCover = async (versionId: string, file: File | null) => {
    if (!file || coverBusy) return;
    setCoverBusy(versionId);
    try {
      const dataUrl = await prepareCoverWallCover(file);
      const next = { ...covers, [versionId]: dataUrl };
      writeCoverWallCovers(next);
      setCovers(next);
      toast("success", "封面已更新");
    } catch (error) {
      toast("error", "无法使用这张封面", errorMessage(error));
    } finally {
      setCoverBusy(null);
    }
  };

  const resetCover = (versionId: string) => {
    const next = { ...covers };
    delete next[versionId];
    try {
      writeCoverWallCovers(next);
      setCovers(next);
      toast("success", "已恢复默认封面");
    } catch (error) {
      toast("error", "无法恢复封面", errorMessage(error));
    }
  };

  return (
    <div
      className="cover-wall-root"
      style={
        {
          "--cover-wall-accent": accent.color,
          "--cover-wall-accent-dark": accent.dark,
        } as CSSProperties
      }
    >
      {surface === "wall" ? (
        <section className="cover-wall-board">
          <div
            className="cover-wall-board-backdrop"
            style={wallBackdrop ? { backgroundImage: `url("${wallBackdrop}")` } : undefined}
            aria-hidden="true"
          />
          <div className="cover-wall-board-head">
            <span className="cover-wall-kicker">实例</span>
            <strong>{versionCount ? `${versionCount} 个世界` : "还没有世界"}</strong>
          </div>

          {selected ? (
            <article className="cover-wall-poster cover-wall-poster-hero has-cover">
              <button
                type="button"
                className="cover-wall-poster-open"
                onClick={() => openFocus(selected.id)}
              >
                <img
                  className="cover-wall-poster-art"
                  src={covers[selected.id] ?? wallpaper(0)}
                  alt=""
                  style={{ viewTransitionName: "active-instance" } as CSSProperties}
                />
                <span className="cover-wall-poster-scrim" />
                <span className="cover-wall-poster-top">
                  <span>当前实例</span>
                  <span>{loaderLabel(selected.loader)}</span>
                </span>
                <span className="cover-wall-poster-copy">
                  <span className="cover-wall-kicker">进入世界</span>
                  <strong>{versionTitle(selected.id, selected.inheritsFrom, selected.loader)}</strong>
                  <em>{versionMeta(selected)}</em>
                </span>
                <span className={cx("cover-wall-poster-live", running && "is-live")}>
                  <i />
                  {running ? "游戏运行中" : "点击进入实例"}
                </span>
              </button>
              <label className="cover-wall-cover-edit" title="更换这张磁贴的封面">
                {coverBusy === selected.id ? <Loader2 size={12} className="spin" /> : <ImageIcon size={12} />}
                <span>封面</span>
                <input
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={(event) => {
                    void changeCover(selected.id, event.target.files?.[0] ?? null);
                    event.target.value = "";
                  }}
                />
              </label>
            </article>
          ) : (
            <button
              type="button"
              className="cover-wall-poster cover-wall-poster-hero cover-wall-poster-empty"
              onClick={() => openContent("versions")}
            >
              <CreeperMark size={88} muted />
              <strong>创建第一个世界</strong>
              <span>安装一个 Minecraft 版本开始</span>
            </button>
          )}

          {otherVersions.map((version, index) => (
            <article key={version.id} className="cover-wall-poster has-cover">
              <button
                type="button"
                className="cover-wall-poster-open"
                onClick={() => openFocus(version.id)}
              >
                <img
                  className="cover-wall-poster-art"
                  src={covers[version.id] ?? wallpaper(index + 3)}
                  alt=""
                  loading="lazy"
                />
                <span className="cover-wall-poster-scrim" />
                <span className="cover-wall-poster-top">
                  <span>{loaderLabel(version.loader)}</span>
                  <ChevronRight size={12} />
                </span>
                <span className="cover-wall-poster-copy">
                  <strong>{versionTitle(version.id, version.inheritsFrom, version.loader)}</strong>
                  <em>{versionMeta(version)}</em>
                </span>
              </button>
              <label className="cover-wall-cover-edit" title="更换这张磁贴的封面">
                {coverBusy === version.id ? (
                  <Loader2 size={12} className="spin" />
                ) : (
                  <ImageIcon size={12} />
                )}
                <span>封面</span>
                <input
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={(event) => {
                    void changeCover(version.id, event.target.files?.[0] ?? null);
                    event.target.value = "";
                  }}
                />
              </label>
            </article>
          ))}

          <button
            type="button"
            className="cover-wall-poster cover-wall-poster-add"
            onClick={() => openContent("versions")}
          >
            <Plus size={19} />
            <strong>安装版本</strong>
            <span>添加新的世界</span>
          </button>
        </section>
      ) : selected ? (
        <section className="cover-wall-focus">
          <img
            className="cover-wall-focus-art"
            src={covers[selected.id] ?? wallpaper(0)}
            alt=""
            style={{ viewTransitionName: "active-instance" } as CSSProperties}
          />
          <span className="cover-wall-focus-scrim" />

          <button type="button" className="cover-wall-back" onClick={() => setSurface("wall")}>
            <ArrowLeft size={13} />
            实例墙
          </button>

          <div className="cover-wall-focus-copy">
            <span className={cx("cover-wall-status", running && "is-live")}>
              <i />
              {status}
            </span>
            <h1>{versionTitle(selected.id, selected.inheritsFrom, selected.loader)}</h1>
            <p>
              {loaderLabel(selected.loader)} · Java {selected.javaMajor ?? "自动"} ·{" "}
              {modCount} 个模组
            </p>
            <div className="cover-wall-focus-actions">
              <button
                type="button"
                className="cover-wall-play"
                onClick={() => startGame()}
                disabled={game.launching}
              >
                <Play size={16} fill="currentColor" />
                {!account ? "创建账户" : running ? "回到游戏" : game.launching ? "正在启动…" : "启动游戏"}
              </button>
              {latestWorld && account && !running && !game.launching && (
                <button
                  type="button"
                  className="cover-wall-resume"
                  onClick={() => startGame(latestWorld.name)}
                >
                  <Play size={11} fill="currentColor" />
                  继续最近世界
                </button>
              )}
              <button
                type="button"
                className="cover-wall-account"
                onClick={() => setAccountDialogOpen(true)}
              >
                <UserRound size={14} />
                {account?.username ?? "选择账户"}
              </button>
            </div>
          </div>

          <aside className="cover-wall-focus-aside">
            <div className="cover-wall-aside-head">
              <span className="cover-wall-kicker">实例侧写</span>
              <span>{selected.versionType}</span>
            </div>
            <div className="cover-wall-aside-facts">
              <div>
                <span>加载器</span>
                <strong>{loaderLabel(selected.loader)}</strong>
              </div>
              <div>
                <span>Java</span>
                <strong>{selected.javaMajor ?? "自动"}</strong>
              </div>
              <div>
                <span>模组</span>
                <strong>{modCount}</strong>
              </div>
              <div>
                <span>快照</span>
                <strong>{backupCount}</strong>
              </div>
            </div>
            <div className="cover-wall-aside-worlds-head">
              <span>最近世界</span>
              <button
                type="button"
                onClick={() => void api.openPath("saves", selected.id)}
                title="打开存档目录"
              >
                <FolderOpen size={12} />
              </button>
            </div>
            {saves.length > 0 ? (
              <div className="cover-wall-world-list">
                {saves.slice(0, 3).map((save) => (
                  <button
                    type="button"
                    key={save.path}
                    className="cover-wall-world-row"
                    onClick={() => void api.openPath("saves", selected.id)}
                  >
                    <span>
                      <strong>{save.name}</strong>
                      <em>
                        {save.modified ? formatRelative(save.modified) : "本地世界"} ·{" "}
                        {formatBytes(save.size)}
                      </em>
                    </span>
                    <ChevronRight size={12} />
                  </button>
                ))}
              </div>
            ) : (
              <span className="cover-wall-aside-empty">
                还没有本地存档。启动游戏后，世界会出现在这里。
              </span>
            )}
            <div className="cover-wall-aside-cover-actions">
              <label className="cover-wall-aside-cover">
                {coverBusy === selected.id ? (
                  <Loader2 size={11} className="spin" />
                ) : (
                  <ImageIcon size={11} />
                )}
                {coverBusy === selected.id ? "处理中…" : "更换封面"}
                <input
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={(event) => {
                    void changeCover(selected.id, event.target.files?.[0] ?? null);
                    event.target.value = "";
                  }}
                />
              </label>
              {covers[selected.id] && (
                <button type="button" onClick={() => resetCover(selected.id)}>
                  恢复默认
                </button>
              )}
            </div>
          </aside>

          <div className="cover-wall-focus-dock">
            <button type="button" onClick={() => setSheet("mods")}>
              <Package size={15} />
              <span>模组</span>
              <strong>{modCount}</strong>
            </button>
            <button type="button" onClick={() => setSheet("backups")}>
              <Archive size={15} />
              <span>备份</span>
              <strong>{backupCount}</strong>
            </button>
            <button type="button" onClick={() => setSheet("settings")}>
              <Settings2 size={15} />
              <span>设置</span>
            </button>
            <button type="button" onClick={() => openContent("mods")}>
              <Download size={15} />
              <span>获取内容</span>
            </button>
          </div>
        </section>
      ) : (
        <section className="cover-wall-focus cover-wall-focus-empty">
          <button type="button" className="cover-wall-back" onClick={() => setSurface("wall")}>
            <ArrowLeft size={13} />
            实例墙
          </button>
          <CreeperMark size={96} muted />
          <h1>还没有实例</h1>
          <p>先安装一个版本，再把它放进你的世界墙。</p>
          <button type="button" className="cover-wall-play" onClick={() => openContent("versions")}>
            <Plus size={16} />
            安装版本
          </button>
        </section>
      )}

      <nav className="cover-wall-rail" aria-label="封面墙导航">
        <RailButton
          active={surface === "wall" && !sheet}
          icon={<LayoutGrid size={16} />}
          label="桌面"
          onClick={() => {
            setSheet(null);
            setSurface("wall");
          }}
        />
        <RailButton
          active={surface === "focus" && !sheet}
          icon={<Gamepad2 size={16} />}
          label="实例"
          onClick={() => {
            setSheet(null);
            setSurface("focus");
          }}
        />
        <RailButton
          active={sheet === "content"}
          icon={<Download size={16} />}
          label="获取"
          onClick={() => openContent("mods")}
        />
        <RailButton
          active={sheet === "settings"}
          icon={<Palette size={16} />}
          label="外观"
          onClick={() => setSheet("settings")}
        />
        <RailButton
          active={false}
          icon={<UserRound size={16} />}
          label="账户"
          onClick={() => setAccountDialogOpen(true)}
        />
      </nav>

      {sheet && (
        <Sheet
          title={
            sheet === "settings"
              ? "设置"
              : sheet === "backups"
                ? "备份"
                : sheet === "mods"
                  ? "模组"
                  : "获取内容"
          }
          description={
            sheet === "settings"
              ? "账户、Java、游戏目录与外观"
              : sheet === "backups"
                ? `${selected ? versionTitle(selected.id, selected.inheritsFrom, selected.loader) : "当前实例"} · ${backupCount} 个快照`
                : sheet === "mods"
                  ? selected
                    ? `${versionTitle(selected.id, selected.inheritsFrom, selected.loader)} · ${modCount} 个模组`
                    : "当前实例"
                  : "安装版本、Mod、整合包与资源"
          }
          wide={sheet === "content"}
          onClose={() => setSheet(null)}
        >
          {sheet === "settings" && (
            <div className="cover-wall-sheet-settings">
              <section className="cover-wall-sheet-section">
                <div className="cover-wall-sheet-section-head">
                  <span>外观</span>
                  <small>主题、强调色与壁纸</small>
                </div>
                <div className="cover-wall-theme-row">
                  <button
                    type="button"
                    className={cx(appearance.theme === "clean" && "is-active")}
                    onClick={() => switchTheme("clean")}
                  >
                    清爽
                  </button>
                  <button
                    type="button"
                    className={cx(appearance.theme === "minimal" && "is-active")}
                    onClick={() => switchTheme("minimal")}
                  >
                    极简
                  </button>
                  <button
                    type="button"
                    className={cx(appearance.theme === "tiles" && "is-active")}
                    onClick={() => switchTheme("tiles")}
                  >
                    封面墙
                  </button>
                </div>

                <div className="cover-wall-sheet-subhead">
                  <span>主题色</span>
                  <small>按钮、状态和选中项</small>
                </div>
                <div className="cover-wall-accent-row">
                  {ACCENTS.map((preset) => (
                    <button
                      type="button"
                      key={preset.key}
                      className={cx("cover-wall-accent", appearance.accent === preset.key && "is-active")}
                      style={{ background: preset.color }}
                      title={preset.label}
                      onClick={() => setAppearance({ accent: preset.key })}
                    >
                      {appearance.accent === preset.key && <Check size={10} />}
                    </button>
                  ))}
                </div>

                <div className="cover-wall-sheet-subhead">
                  <span>墙背景</span>
                  <small>磁贴后面的那层图</small>
                </div>
                <div className="cover-wall-theme-row cover-wall-wallpaper-row">
                  <button
                    type="button"
                    className={cx(appearance.tileWallpaperMode === "default" && "is-active")}
                    onClick={() => setAppearance({ tileWallpaperMode: "default" })}
                  >
                    项目默认
                  </button>
                  <button
                    type="button"
                    className={cx(appearance.tileWallpaperMode === "custom" && "is-active")}
                    onClick={() => setAppearance({ tileWallpaperMode: "custom" })}
                  >
                    自定义背景
                  </button>
                  <label className="cover-wall-upload">
                    {wallpaperBusy ? "处理中…" : "选择图片"}
                    <input
                      type="file"
                      accept="image/*"
                      hidden
                      onChange={(event) => {
                        void applyWallpaper(event.target.files?.[0] ?? null);
                        event.target.value = "";
                      }}
                    />
                  </label>
                </div>
                {appearance.tileWallpaperMode === "custom" && (
                  <div className="cover-wall-wallpaper-preview">
                    {appearance.tileWallpaperCustom ? (
                      <img src={appearance.tileWallpaperCustom} alt="自定义壁纸预览" />
                    ) : (
                      <span>还没有选择自定义图片</span>
                    )}
                  </div>
                )}
                <label className={cx("cover-wall-check", appearance.tileWallpaperMode === "custom" && "is-disabled")}>
                  <input
                    type="checkbox"
                    checked={appearance.tileWallpaperRandom}
                    disabled={appearance.tileWallpaperMode === "custom"}
                    onChange={(event) =>
                      setAppearance({ tileWallpaperRandom: event.target.checked })
                    }
                  />
                  <span>每次打开随机分配项目默认背景</span>
                </label>
              </section>

              <section className="cover-wall-sheet-section">
                <div className="cover-wall-sheet-section-head">
                  <span>Java 与内存</span>
                  <button type="button" className="cover-wall-text-action" onClick={() => void scanJava()}>
                    重新扫描
                  </button>
                </div>
                <select
                  className="cover-wall-select"
                  value={javaPath}
                  onChange={(event) => setJavaPath(event.target.value)}
                >
                  <option value="">自动选择 Java</option>
                  {boot.javas.map((java) => (
                    <option key={java.path} value={java.path}>
                      Java {java.major} · {java.vendor}
                    </option>
                  ))}
                </select>
                <div className="cover-wall-range-row">
                  <span>内存</span>
                  <strong>{formatMemory(memory)}</strong>
                </div>
                <input
                  className="cover-wall-range"
                  type="range"
                  min={1024}
                  max={16384}
                  step={512}
                  value={memory}
                  onChange={(event) => setMemory(Number(event.target.value))}
                />
                <button
                  type="button"
                  className="cover-wall-save"
                  disabled={savingSettings}
                  onClick={() => void saveSettings({ javaPath: javaPath || null, memoryMb: memory })}
                >
                  {savingSettings ? "保存中…" : "保存 Java 与内存"}
                </button>
              </section>

              <section className="cover-wall-sheet-section">
                <div className="cover-wall-sheet-section-head">
                  <span>游戏目录</span>
                  <button type="button" className="cover-wall-text-action" onClick={() => void changeGameDir()}>
                    更改
                  </button>
                </div>
                <code className="cover-wall-path">{boot.config.gameDir}</code>
                <div className="cover-wall-row-note">
                  <HardDrive size={12} />
                  存档、模组与版本都在这个目录
                </div>
              </section>

              <section className="cover-wall-sheet-section">
                <div className="cover-wall-sheet-section-head">
                  <span>账户</span>
                  <button
                    type="button"
                    className="cover-wall-text-action"
                    onClick={() => setAccountDialogOpen(true)}
                  >
                    管理
                  </button>
                </div>
                <div className="cover-wall-account-row">
                  <UserRound size={16} />
                  <div>
                    <strong>{account?.username ?? "未选择账户"}</strong>
                    <small>{account ? "离线账户" : "选择账户后才能启动游戏"}</small>
                  </div>
                </div>
              </section>
            </div>
          )}

          {sheet === "backups" && (
            <div className="cover-wall-sheet-backups">
              <div className="cover-wall-sheet-toolbar">
                <button type="button" className="cover-wall-save" onClick={() => void createBackup(false)} disabled={!!backupBusy}>
                  <Plus size={13} />
                  存档备份
                </button>
                <button type="button" className="cover-wall-ghost" onClick={() => void createBackup(true)} disabled={!!backupBusy}>
                  完整备份
                </button>
                <button
                  type="button"
                  className="cover-wall-ghost"
                  onClick={() => void api.openPath("backups", selectedId)}
                >
                  <FolderOpen size={13} />
                  目录
                </button>
                <span>{backupCount} 个快照</span>
              </div>

              {backups.length === 0 ? (
                <div className="cover-wall-sheet-empty">
                  <Archive size={26} />
                  <strong>还没有备份</strong>
                  <span>创建一个快照，之后可以随时回到这里。</span>
                </div>
              ) : (
                <div className="cover-wall-backup-list">
                  {backups.map((backup) => (
                    <article key={backup.id} className="cover-wall-backup-row">
                      <span className={cx("cover-wall-backup-kind", backup.kind === "full" && "is-full")}>
                        {backup.kind === "full" ? "FULL" : "SAVE"}
                      </span>
                      <div>
                        <strong>{backup.name}</strong>
                        <span>
                          {formatDateTime(backup.createdAt)} · {backup.fileCount} 个文件 ·{" "}
                          {formatBytes(backup.sizeBytes)}
                        </span>
                      </div>
                      <button
                        type="button"
                        className="cover-wall-ghost"
                        disabled={!!backupBusy}
                        onClick={() => void restoreBackup(backup)}
                      >
                        恢复
                      </button>
                      <button
                        type="button"
                        className="cover-wall-icon-danger"
                        disabled={!!backupBusy}
                        onClick={() => void deleteBackup(backup)}
                        title="删除备份"
                      >
                        <Trash2 size={13} />
                      </button>
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}

          {sheet === "mods" && (
            <div className="cover-wall-sheet-mods">
              <div className="cover-wall-sheet-toolbar">
                <button type="button" className="cover-wall-save" onClick={() => openContent("mods")}>
                  <Download size={13} />
                  获取模组
                </button>
                <button
                  type="button"
                  className="cover-wall-ghost"
                  onClick={() => void api.openPath("mods", selectedId)}
                >
                  <FolderOpen size={13} />
                  打开目录
                </button>
                <span>{modCount} 个</span>
              </div>
              {boot.mods.length === 0 ? (
                <div className="cover-wall-sheet-empty">
                  <Package size={26} />
                  <strong>这个实例还没有模组</strong>
                  <span>从 Modrinth 找一些内容，或者把 jar 拖进来。</span>
                </div>
              ) : (
                <div className="cover-wall-mod-list">
                  {boot.mods.map((mod) => (
                    <article key={mod.fileName} className={cx("cover-wall-mod-row", !mod.enabled && "is-off")}>
                      <button
                        type="button"
                        className={cx("cover-wall-switch", mod.enabled && "is-on")}
                        onClick={() => void toggleMod(mod.fileName, !mod.enabled)}
                        disabled={modsBusy === mod.fileName}
                        aria-label={mod.enabled ? "禁用模组" : "启用模组"}
                      >
                        <span />
                      </button>
                      <div>
                        <strong>{mod.name}</strong>
                        <span>
                          {mod.version ? `${mod.version} · ` : ""}
                          {mod.loader} · {formatBytes(mod.size)}
                        </span>
                      </div>
                      <button
                        type="button"
                        className="cover-wall-icon-danger"
                        onClick={() => void deleteMod(mod.fileName)}
                        disabled={modsBusy === mod.fileName}
                        title="删除模组"
                      >
                        <Trash2 size={13} />
                      </button>
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}

          {sheet === "content" && (
            <div className="cover-wall-content">
              <div className="cover-wall-content-tabs">
                {CONTENT_TABS.map((tab) => (
                  <button
                    type="button"
                    key={tab.id}
                    className={cx(contentTab === tab.id && "is-active")}
                    onClick={() => setContentTab(tab.id)}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {game.running && (
                <div className="cover-wall-running-note">
                  <span>游戏正在运行</span>
                  Mod、光影和资源包会写入磁盘，重启游戏后生效；整合包会创建独立实例。
                </div>
              )}

              {contentTab === "versions" ? (
                <div className="cover-wall-version-browser">
                  <div className="cover-wall-version-filters">
                    <label>
                      <Search size={13} />
                      <input
                        value={versionQuery}
                        onChange={(event) => setVersionQuery(event.target.value)}
                        placeholder="搜索版本"
                      />
                    </label>
                    {(["release", "snapshot", "all"] as const).map((filter) => (
                      <button
                        type="button"
                        key={filter}
                        className={cx(versionFilter === filter && "is-active")}
                        onClick={() => setVersionFilter(filter)}
                      >
                        {filter === "release" ? "正式版" : filter === "snapshot" ? "快照" : "全部"}
                      </button>
                    ))}
                  </div>
                  {manifestLoading ? (
                    <div className="cover-wall-sheet-empty">
                      <Loader2 size={22} className="spin" />
                      <strong>正在读取版本列表…</strong>
                    </div>
                  ) : (
                    <div className="cover-wall-version-list">
                      {filteredVersions.map((versionItem: RemoteVersion) => {
                        const installed = boot.versions.some((item) => item.id === versionItem.id);
                        return (
                          <article key={versionItem.id} className="cover-wall-version-row">
                            <span className={cx("cover-wall-version-type", versionItem.type)}>
                              {versionItem.type === "release" ? "正式版" : "快照"}
                            </span>
                            <strong>{versionItem.id}</strong>
                            <span>{formatRelative(versionItem.releaseTime)}</span>
                            {installed ? (
                              <span className="cover-wall-installed"><Check size={12} />已安装</span>
                            ) : (
                              <button
                                type="button"
                                className="cover-wall-ghost"
                                onClick={() => void startInstall(versionItem.id, "vanilla")}
                              >
                                安装
                              </button>
                            )}
                          </article>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : contentTab === "mods" ? (
                <div className="tile-download-browser cover-wall-content-browser">
                  <ModrinthBrowser
                    versions={boot.versions}
                    currentId={selectedId}
                    onNeedGameVersions={() => setContentTab("versions")}
                    showCovers
                  />
                </div>
              ) : contentTab === "packs" ? (
                <div className="tile-download-browser cover-wall-content-browser">
                  <ModpackBrowser
                    versions={boot.versions}
                    currentId={selectedId}
                    onNeedGameVersions={() => setContentTab("versions")}
                  />
                </div>
              ) : (
                <div className="tile-download-browser cover-wall-content-browser">
                  <ContentBrowser
                    kind={contentTab as ContentKind}
                    versions={boot.versions}
                    currentId={selectedId}
                    onNeedGameVersions={() => setContentTab("versions")}
                  />
                </div>
              )}
            </div>
          )}
        </Sheet>
      )}
    </div>
  );
}

function Sheet({
  title,
  description,
  wide,
  onClose,
  children,
}: {
  title: string;
  description: string;
  wide?: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <div className="cover-wall-sheet-layer">
      <button
        type="button"
        className="cover-wall-sheet-backdrop"
        onClick={onClose}
        aria-label="关闭"
      />
      <section className={cx("cover-wall-sheet", wide && "is-wide")}>
        <header className="cover-wall-sheet-head">
          <div>
            <span className="cover-wall-kicker">Creeper Core</span>
            <h2>{title}</h2>
            <p>{description}</p>
          </div>
          <button type="button" className="cover-wall-sheet-close" onClick={onClose} aria-label="关闭">
            <X size={16} />
          </button>
        </header>
        <div className="cover-wall-sheet-body">{children}</div>
      </section>
    </div>
  );
}
