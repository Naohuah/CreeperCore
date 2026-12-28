import { api, isTauri } from "./bridge";

export type ThemeMode = "dark" | "light" | "system";
export type AccentKey = "green" | "cyan" | "blue" | "purple" | "amber" | "pink";
export type MotionMode = "system" | "reduce";
export type DockLayout = "corner" | "center";

export interface ThemePrefs {
  mode: ThemeMode;
  accent: AccentKey;
  background: string | null;
  dim: number;
  motion: MotionMode;
  dockLayout: DockLayout;
}

export interface AccentPreset {
  key: AccentKey;
  label: string;
  color: string;
  soft: string;
}

export const ACCENTS: AccentPreset[] = [
  { key: "green", label: "苦力怕绿", color: "#3ecf62", soft: "rgba(62,207,98,.14)" },
  { key: "cyan", label: "深海青", color: "#38c4be", soft: "rgba(56,196,190,.14)" },
  { key: "blue", label: "冰霜蓝", color: "#58a4ff", soft: "rgba(88,164,255,.14)" },
  { key: "purple", label: "紫水晶", color: "#ac87ff", soft: "rgba(172,135,255,.14)" },
  { key: "amber", label: "熔岩琥珀", color: "#eeae46", soft: "rgba(238,174,70,.14)" },
  { key: "pink", label: "樱花粉", color: "#ef70a6", soft: "rgba(239,112,166,.14)" },
];

export const THEME_LABELS: Record<ThemeMode, string> = {
  dark: "曜石深色",
  light: "纸素浅色",
  system: "跟随系统",
};

const STORAGE_KEY = "creeper-theme-v1";
const LEGACY_KEY = "creeper-core-appearance";

const DEFAULT_THEME: ThemePrefs = {
  mode: "light",
  accent: "green",
  background: null,
  dim: 0.18,
  motion: "system",
  dockLayout: "corner",
};

function readStored(): Partial<ThemePrefs> | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw) as Partial<ThemePrefs>;
    const legacy = window.localStorage.getItem(LEGACY_KEY);
    if (!legacy) return null;
    const value = JSON.parse(legacy) as { accent?: string; background?: unknown; dim?: unknown };
    const accentMap: Record<string, AccentKey> = {
      green: "green",
      blue: "blue",
      pink: "pink",
      orange: "amber",
      purple: "purple",
    };
    return {
      mode: "light",
      accent: accentMap[value.accent ?? ""] ?? "green",
      background:
        typeof value.background === "string" && value.background.startsWith("data:image/")
          ? value.background
          : null,
      dim: 0.18,
      motion: "system",
      dockLayout: "corner",
    };
  } catch {
    return null;
  }
}

export function readTheme(): ThemePrefs {
  const stored = readStored();
  if (!stored) return { ...DEFAULT_THEME };
  const mode: ThemeMode =
    stored.mode === "light" || stored.mode === "dark" || stored.mode === "system"
      ? stored.mode
      : DEFAULT_THEME.mode;
  const accent = ACCENTS.some((preset) => preset.key === stored.accent)
    ? (stored.accent as AccentKey)
    : DEFAULT_THEME.accent;
  const dockLayout: DockLayout =
    stored.dockLayout === "center" ? "center" : "corner";
  return {
    mode,
    accent,
    background:
      typeof stored.background === "string" && stored.background.startsWith("data:image/")
        ? stored.background
        : null,
    dim:
      typeof stored.dim === "number" && Number.isFinite(stored.dim)
        ? Math.max(0, Math.min(0.75, stored.dim))
        : DEFAULT_THEME.dim,
    motion: stored.motion === "reduce" ? "reduce" : "system",
    dockLayout,
  };
}

let current: ThemePrefs = DEFAULT_THEME;
let mediaBound = false;

function resolvedTheme(mode: ThemeMode): "dark" | "light" {
  if (mode !== "system") return mode;
  return typeof window !== "undefined" &&
    window.matchMedia("(prefers-color-scheme: light)").matches
    ? "light"
    : "dark";
}

export function applyTheme(prefs: ThemePrefs): void {
  if (typeof document === "undefined") return;
  current = prefs;
  const root = document.documentElement;
  root.dataset.theme = resolvedTheme(prefs.mode);
  root.dataset.accent = prefs.accent;
  root.dataset.motion = prefs.motion === "reduce" ? "reduced" : "system";
  root.classList.toggle("has-wallpaper", Boolean(prefs.background));
  root.style.setProperty("--wallpaper-dim", String(prefs.dim));
  root.style.setProperty(
    "--wallpaper-image",
    prefs.background ? `url("${prefs.background}")` : "none",
  );
  if (!mediaBound && typeof window !== "undefined") {
    mediaBound = true;
    const query = window.matchMedia("(prefers-color-scheme: light)");
    query.addEventListener("change", () => {
      if (current.mode === "system") applyTheme(current);
    });
  }
}

export function saveTheme(prefs: ThemePrefs): void {
  applyTheme(prefs);
  try {
    // When running in Tauri desktop mode, persist the large wallpaper binary on disk
    // instead of bloating WebView localStorage with multi-megabyte Base64 strings.
    const serialized: ThemePrefs = isTauri() ? { ...prefs, background: null } : prefs;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(serialized));
  } catch {
    // Quota exhaustion only affects next cold-start preference restore.
  }
  if (isTauri()) {
    if (prefs.background) {
      void api.saveWallpaper(prefs.background).catch(() => undefined);
    } else {
      void api.clearWallpaper().catch(() => undefined);
    }
  }
}

/**
 * Hydrate disk-backed wallpaper on desktop startup and transparently migrate
 * any legacy Base64 wallpaper out of localStorage onto disk.
 */
export async function hydrateDiskWallpaper(
  currentPrefs: ThemePrefs,
  onLoaded: (background: string) => void,
): Promise<void> {
  if (!isTauri()) return;
  if (currentPrefs.background) {
    // Legacy localStorage wallpaper detected — migrate to disk and scrub localStorage.
    try {
      await api.saveWallpaper(currentPrefs.background);
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ ...currentPrefs, background: null }),
      );
    } catch {
      // keep working smoothly
    }
    return;
  }
  try {
    const diskUrl = await api.getWallpaper();
    if (diskUrl) {
      onLoaded(diskUrl);
    }
  } catch {
    // ignore disk read failure
  }
}

export async function prepareBackground(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new Error("请选择图片文件");
  }
  if (file.size > 12 * 1024 * 1024) {
    throw new Error("背景图片不能超过 12 MB");
  }
  const raw = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error("无法读取图片"));
    reader.readAsDataURL(file);
  });
  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const element = new Image();
    element.onload = () => resolve(element);
    element.onerror = () => reject(new Error("图片无法解析"));
    element.src = raw;
  });
  const scale = Math.min(1, 1920 / image.width, 1080 / image.height);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("无法处理图片");
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  const dataUrl = canvas.toDataURL("image/jpeg", 0.86);
  if (dataUrl.length > 5_000_000) {
    throw new Error("压缩后的背景仍然过大，请换一张图片");
  }
  return dataUrl;
}
