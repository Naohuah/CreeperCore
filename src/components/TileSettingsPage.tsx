import { useEffect, useState } from "react";
import {
  Check,
  Download,
  FolderOpen,
  HardDrive,
  Image as ImageIcon,
  Info,
  LayoutGrid,
  MemoryStick,
  RefreshCw,
  Save,
  Settings2,
  Shuffle,
  Sun,
  Upload,
  UserRound,
} from "lucide-react";
import { useAppStore } from "../store";
import { api, pickDirectory, pickJavaFile } from "../lib/bridge";
import {
  cx,
  errorMessage,
  formatMemory,
  shortPath,
} from "../lib/format";
import { ACCENTS, prepareBackground } from "../lib/appearance";
import { tileWallpaperFor } from "../lib/tileWallpapers";
import type { JavaInfo, SettingsUpdate } from "../lib/types";
import { CreeperMark } from "./CreeperMark";
import { TileRail } from "./TileRail";

interface SettingsForm {
  gameDir: string;
  javaPath: string;
  memoryMb: number;
  jvmArgs: string;
  width: number;
  height: number;
  fullscreen: boolean;
  downloadSource: string;
  communitySource: string;
  downloadConcurrency: number;
  isolateVersions: boolean;
  backgroundAnimation: boolean;
  minimizeOnLaunch: boolean;
  closeAfterLaunch: boolean;
  autoBackupBeforeLaunch: boolean;
  showLogOnCrash: boolean;
}

function settingClass(active: boolean) {
  return cx("tile-setting-choice", active && "is-active");
}

export function TileSettingsPage() {
  const boot = useAppStore((s) => s.boot);
  const appearance = useAppStore((s) => s.appearance);
  const setAppearance = useAppStore((s) => s.setAppearance);
  const setAccountDialogOpen = useAppStore((s) => s.setAccountDialogOpen);
  const refresh = useAppStore((s) => s.refresh);
  const toast = useAppStore((s) => s.toast);
  const [form, setForm] = useState<SettingsForm | null>(null);
  const [javas, setJavas] = useState<JavaInfo[]>(boot?.javas ?? []);
  const [scanning, setScanning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [wallpaperBusy, setWallpaperBusy] = useState(false);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (!boot) return;
    setJavas(boot.javas);
    setForm({
      gameDir: boot.config.gameDir,
      javaPath: boot.config.javaPath ?? "",
      memoryMb: boot.config.memoryMb,
      jvmArgs: boot.config.jvmArgs,
      width: boot.config.width,
      height: boot.config.height,
      fullscreen: boot.config.fullscreen,
      downloadSource: boot.config.downloadSource,
      communitySource: boot.config.communitySource,
      downloadConcurrency: boot.config.downloadConcurrency,
      isolateVersions: boot.config.isolateVersions,
      backgroundAnimation: boot.config.backgroundAnimation,
      minimizeOnLaunch: boot.config.minimizeOnLaunch,
      closeAfterLaunch: boot.config.closeAfterLaunch,
      autoBackupBeforeLaunch: boot.config.autoBackupBeforeLaunch,
      showLogOnCrash: boot.config.showLogOnCrash,
    });
  }, [boot]);

  if (!boot) return null;

  const update = <K extends keyof SettingsForm>(key: K, value: SettingsForm[K]) => {
    setForm((current) => (current ? { ...current, [key]: value } : current));
    setDirty(true);
  };

  const save = async () => {
    if (!form || saving) return;
    setSaving(true);
    const payload: SettingsUpdate = {
      ...form,
      javaPath: form.javaPath.trim() ? form.javaPath.trim() : null,
    };
    try {
      await api.saveSettings(payload);
      await refresh(true);
      setDirty(false);
      toast("success", "设置已保存");
    } catch (error) {
      toast("error", "保存失败", errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const scanJava = async () => {
    setScanning(true);
    try {
      const result = await api.scanJava();
      setJavas(result.javas);
      toast("success", "扫描完成", `发现 ${result.javas.length} 个 Java`);
    } catch (error) {
      toast("error", "Java 扫描失败", errorMessage(error));
    } finally {
      setScanning(false);
    }
  };

  const browseJava = async () => {
    const selected = await pickJavaFile(form?.javaPath);
    if (selected) update("javaPath", selected);
  };

  const browseGameDir = async () => {
    const selected = await pickDirectory("选择游戏目录", form?.gameDir);
    if (selected) update("gameDir", selected);
  };

  const importWallpaper = async (file: File | undefined) => {
    if (!file || wallpaperBusy) return;
    setWallpaperBusy(true);
    try {
      const dataUrl = await prepareBackground(file);
      setAppearance({ tileWallpaperCustom: dataUrl, tileWallpaperMode: "custom" });
      toast("success", "磁贴壁纸已更新");
    } catch (error) {
      toast("error", "无法使用这张壁纸", errorMessage(error));
    } finally {
      setWallpaperBusy(false);
    }
  };

  const selectedJava = javas.find((java) => java.path === form?.javaPath);
  const account = boot.config.accounts.find((item) => item.id === boot.config.activeAccountId);
  const ambient = tileWallpaperFor(appearance, 12);

  return (
    <div className="tile-versions-page tile-settings-page">
      {ambient && (
        <div
          className="tile-page-ambient"
          style={{ backgroundImage: `url("${ambient}")` }}
          aria-hidden="true"
        />
      )}
      <header className="tile-versions-bar">
        <div className="tile-versions-title">
          <span>调校</span>
          <strong>设置</strong>
        </div>
        <span className="tile-settings-hint">
          {dirty ? "有未保存的修改" : "所有设置自动保存在本机"}
        </span>
        <div className="tile-page-actions">
          <button
            type="button"
            className="tile-page-action is-primary"
            onClick={() => void save()}
            disabled={!dirty || saving}
          >
            <Save size={13} />
            {saving ? "保存中…" : "保存设置"}
          </button>
        </div>
      </header>

      {!form ? null : (
        <div className="settings-wall">
          <section className="wall-setting span-2">
            <div className="wall-setting-head">
              <span className="wall-setting-icon"><FolderOpen size={16} /></span>
              <div>
                <strong>游戏目录</strong>
                <span>存档、版本与账户数据所在位置</span>
              </div>
              <button type="button" className="tile-setting-small" onClick={() => void browseGameDir()}>
                更改
              </button>
            </div>
            <div className="tile-setting-path">{shortPath(form.gameDir, 76)}</div>
            <button
              type="button"
              className={cx("tile-setting-toggle-row", form.isolateVersions && "is-on")}
              onClick={() => update("isolateVersions", !form.isolateVersions)}
            >
              <span>
                <strong>版本隔离</strong>
                <small>每个版本独立 mods、存档和配置</small>
              </span>
              <span className="tile-setting-switch" />
            </button>
          </section>

          <section className="wall-setting span-2">
            <div className="wall-setting-head">
              <span className="wall-setting-icon"><MemoryStick size={16} /></span>
              <div>
                <strong>Java 与内存</strong>
                <span>{selectedJava ? `${selectedJava.version} · ${selectedJava.architecture}` : "自动匹配 Java"}</span>
              </div>
              <button type="button" className="tile-setting-small" onClick={() => void scanJava()} disabled={scanning}>
                <RefreshCw size={12} className={scanning ? "spin" : undefined} />
                扫描
              </button>
            </div>
            <div className="tile-setting-inline">
              <select
                className="tile-setting-select"
                value={form.javaPath}
                onChange={(event) => update("javaPath", event.target.value)}
              >
                <option value="">自动选择</option>
                {javas.map((java) => (
                  <option value={java.path} key={java.path}>
                    Java {java.major} · {java.vendor}
                  </option>
                ))}
              </select>
              <button type="button" className="tile-setting-small" onClick={() => void browseJava()}>
                浏览
              </button>
            </div>
            <div className="tile-setting-memory">
              <div>
                <span>内存</span>
                <strong>{formatMemory(form.memoryMb)}</strong>
              </div>
              <input
                type="range"
                min={1024}
                max={16384}
                step={512}
                value={form.memoryMb}
                onChange={(event) => update("memoryMb", Number(event.target.value))}
                aria-label="内存"
              />
            </div>
          </section>

          <section className="wall-setting span-2">
            <div className="wall-setting-head">
              <span className="wall-setting-icon"><PlayIcon /></span>
              <div>
                <strong>启动行为</strong>
                <span>启动后窗口、备份与日志</span>
              </div>
            </div>
            {[
              ["minimizeOnLaunch", "启动后最小化启动器"],
              ["closeAfterLaunch", "启动后关闭启动器"],
              ["autoBackupBeforeLaunch", "启动前自动备份"],
              ["showLogOnCrash", "崩溃时显示日志"],
            ].map(([key, label]) => (
              <button
                type="button"
                key={key}
                className={cx("tile-setting-toggle-row", Boolean(form[key as keyof SettingsForm]) && "is-on")}
                onClick={() => update(key as keyof SettingsForm, !form[key as keyof SettingsForm] as never)}
              >
                <span><strong>{label}</strong></span>
                <span className="tile-setting-switch" />
              </button>
            ))}
          </section>

          <section className="wall-setting span-2">
            <div className="wall-setting-head">
              <span className="wall-setting-icon"><Download size={16} /></span>
              <div>
                <strong>下载</strong>
                <span>下载源与并发连接</span>
              </div>
            </div>
            <div className="tile-setting-choice-row">
              {[
                ["official", "MOJANG"],
                ["bmclapi", "BMCLAPI"],
              ].map(([value, label]) => (
                <button
                  type="button"
                  key={value}
                  className={settingClass(form.downloadSource === value)}
                  onClick={() => update("downloadSource", value)}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="tile-setting-choice-row">
              {[
                ["official", "MODRINTH"],
                ["mcim", "MCIM"],
              ].map(([value, label]) => (
                <button
                  type="button"
                  key={value}
                  className={settingClass(form.communitySource === value)}
                  onClick={() => update("communitySource", value)}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="tile-setting-memory">
              <div><span>并发连接</span><strong>{form.downloadConcurrency}</strong></div>
              <input
                type="range"
                min={4}
                max={32}
                step={1}
                value={form.downloadConcurrency}
                onChange={(event) => update("downloadConcurrency", Number(event.target.value))}
                aria-label="并发连接"
              />
            </div>
          </section>

          <section className="wall-setting span-2">
            <div className="wall-setting-head">
              <span className="wall-setting-icon"><Sun size={16} /></span>
              <div>
                <strong>外观</strong>
                <span>主题与强调色</span>
              </div>
            </div>
            <div className="tile-setting-choice-row">
              <button
                type="button"
                className={settingClass(appearance.theme === "clean")}
                onClick={() => setAppearance({ theme: "clean" })}
              >
                <LayoutGrid size={12} />
                清爽
              </button>
              <button
                type="button"
                className={settingClass(appearance.theme === "tiles")}
                onClick={() => setAppearance({ theme: "tiles" })}
              >
                <LayoutGrid size={12} />
                磁贴
              </button>
            </div>
            <div className="tile-setting-accents">
              {ACCENTS.map((preset) => (
                <button
                  type="button"
                  key={preset.key}
                  className={cx("tile-setting-accent", appearance.accent === preset.key && "is-active")}
                  style={{ background: preset.color }}
                  title={preset.label}
                  aria-label={preset.label}
                  onClick={() => setAppearance({ accent: preset.key })}
                >
                  {appearance.accent === preset.key && <Check size={11} />}
                </button>
              ))}
            </div>

            <div className="tile-setting-subhead">
              <ImageIcon size={11} />
              磁贴背景
            </div>
            <div className="tile-setting-choice-row">
              <button
                type="button"
                className={settingClass(appearance.tileWallpaperMode === "default")}
                onClick={() => setAppearance({ tileWallpaperMode: "default" })}
              >
                项目默认
              </button>
              <button
                type="button"
                className={settingClass(appearance.tileWallpaperMode === "custom")}
                onClick={() => setAppearance({ tileWallpaperMode: "custom" })}
              >
                自定义
              </button>
              {appearance.tileWallpaperMode === "custom" && (
                <label className="tile-setting-small tile-setting-upload">
                  <Upload size={11} />
                  {wallpaperBusy ? "处理中…" : "选择图片"}
                  <input
                    type="file"
                    accept="image/*"
                    hidden
                    onChange={(event) => {
                      void importWallpaper(event.target.files?.[0]);
                      event.currentTarget.value = "";
                    }}
                  />
                </label>
              )}
            </div>
            <button
              type="button"
              className={cx(
                "tile-setting-toggle-row",
                appearance.tileWallpaperRandom && "is-on",
              )}
              onClick={() =>
                setAppearance({ tileWallpaperRandom: !appearance.tileWallpaperRandom })
              }
            >
              <span>
                <strong><Shuffle size={10} /> 每次打开随机</strong>
                <small>
                  {appearance.tileWallpaperMode === "default"
                    ? "从项目默认背景中随机分配"
                    : "自定义图片固定使用"}
                </small>
              </span>
              <span className="tile-setting-switch" />
            </button>
          </section>

          <section className="wall-setting span-2">
            <div className="wall-setting-head">
              <span className="wall-setting-icon"><Info size={16} /></span>
              <div>
                <strong>当前账户</strong>
                <span>{account?.username ?? "未选择账户"}</span>
              </div>
              <button type="button" className="tile-setting-small" onClick={() => setAccountDialogOpen(true)}>
                <UserRound size={12} />
                管理
              </button>
            </div>
            <div className="tile-setting-about">
              <span>Creeper Core</span>
              <strong>v0.1.2</strong>
              <span>Windows 10 / 11 · 本地优先</span>
            </div>
            <div className="tile-setting-choice-row">
              <span className="tile-setting-note">
                <HardDrive size={12} />
                数据保存在本机
              </span>
              <span className="tile-setting-note">
                <Settings2 size={12} />
                修改后需保存
              </span>
            </div>
          </section>
        </div>
      )}

      <TileRail active="settings" />
    </div>
  );
}

function PlayIcon() {
  return <CreeperMark size={16} />;
}
