import { api, isTauri, setWindowMode } from "./bridge";

export type ThemeMode = "dark" | "light" | "system";
export type AccentKey = "grass" | "ink" | "blue" | "indigo" | "slate" | "terracotta" | "rose";
export type MotionMode = "system" | "reduce";
export type AestheticStyle = "liquid" | "obsidian" | "editorial" | "compact";

export interface ThemePrefs {
  aesthetic: AestheticStyle;
  mode: ThemeMode;
  accent: AccentKey;
  background: string | null;
  dim: number;
  motion: MotionMode;
}

export interface AestheticPreset {
  key: AestheticStyle;
  name: string;
  tagline: string;
  defaultMode: ThemeMode;
}

export const AESTHETICS: AestheticPreset[] = [
  {
    key: "liquid",
    name: "主题 1",
    tagline: "左侧悬浮导航 · 居中毛玻璃布局",
    defaultMode: "light",
  },
  {
    key: "obsidian",
    name: "主题 2",
    tagline: "顶部居中导航 · 深色宽屏布局",
    defaultMode: "dark",
  },
  {
    key: "editorial",
    name: "主题 3",
    tagline: "顶部极简导航 · 柔和留白布局",
    defaultMode: "light",
  },
  {
    key: "compact",
    name: "主题 4",
    tagline: "小窗精简布局 · 底部轻导航",
    defaultMode: "light",
  },
];

export interface AccentPreset {
  key: AccentKey;
  label: string;
  color: string;
  soft: string;
}

export const ACCENTS: AccentPreset[] = [
  { key: "grass", label: "草绿", color: "#5f9e36", soft: "rgba(95,158,54,.12)" },
  { key: "ink", label: "极简墨黑", color: "#18181b", soft: "rgba(24,24,27,.08)" },
  { key: "blue", label: "晴蓝", color: "#0071e3", soft: "rgba(0,113,227,.10)" },
  { key: "indigo", label: "靛紫", color: "#5e6ad2", soft: "rgba(94,106,210,.12)" },
  { key: "slate", label: "雾蓝灰", color: "#3b6790", soft: "rgba(59,103,144,.12)" },
  { key: "terracotta", label: "陶土橘", color: "#c25536", soft: "rgba(194,85,54,.12)" },
  { key: "rose", label: "烟粉", color: "#be3f65", soft: "rgba(190,63,101,.12)" },
];

export const THEME_LABELS: Record<ThemeMode, string> = {
  dark: "深色模式",
  light: "浅色模式",
  system: "跟随系统",
};

const STORAGE_KEY = "creeper-theme-v3";
const V2_STORAGE_KEY = "creeper-theme-v2";
const PREV_STORAGE_KEY = "creeper-theme-v1";
const LEGACY_KEY = "creeper-core-appearance";

const DEFAULT_THEME: ThemePrefs = {
  aesthetic: "liquid",
  mode: "light",
  accent: "grass",
  background: null,
  dim: 0.16,
  motion: "system",
};

const ACCENT_MIGRATION: Record<string, AccentKey> = {
  grass: "grass",
  green: "grass",
  ink: "ink",
  cyan: "slate",
  blue: "blue",
  purple: "indigo",
  amber: "terracotta",
  orange: "terracotta",
  pink: "rose",
  slate: "slate",
  indigo: "indigo",
  terracotta: "terracotta",
  rose: "rose",
};

function readStored(): Partial<ThemePrefs> | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw) as Partial<ThemePrefs>;

    const v2 = window.localStorage.getItem(V2_STORAGE_KEY);
    if (v2) {
      const parsed = JSON.parse(v2) as Partial<ThemePrefs>;
      const migratedAccent =
        parsed.accent === "ink" || !parsed.accent ? "grass" : parsed.accent;
      return { ...DEFAULT_THEME, ...parsed, accent: migratedAccent };
    }

    const prev = window.localStorage.getItem(PREV_STORAGE_KEY);
    if (prev) {
      const parsed = JSON.parse(prev) as Partial<ThemePrefs>;
      return { ...DEFAULT_THEME, ...parsed, aesthetic: "liquid", accent: "grass" };
    }

    const legacy = window.localStorage.getItem(LEGACY_KEY);
    if (!legacy) return null;
    const value = JSON.parse(legacy) as { accent?: string; background?: unknown };
    return {
      ...DEFAULT_THEME,
      accent: ACCENT_MIGRATION[value.accent ?? ""] ?? DEFAULT_THEME.accent,
      background:
        typeof value.background === "string" && value.background.startsWith("data:image/")
          ? value.background
          : null,
    };
  } catch {
    return null;
  }
}

export function readTheme(): ThemePrefs {
  const stored = readStored();
  if (!stored) return { ...DEFAULT_THEME };
  const aesthetic: AestheticStyle =
    stored.aesthetic === "liquid" ||
    stored.aesthetic === "obsidian" ||
    stored.aesthetic === "editorial" ||
    stored.aesthetic === "compact"
      ? stored.aesthetic
      : DEFAULT_THEME.aesthetic;
  const mode: ThemeMode =
    stored.mode === "light" || stored.mode === "dark" || stored.mode === "system"
      ? stored.mode
      : DEFAULT_THEME.mode;
  const accent: AccentKey =
    (typeof stored.accent === "string" && ACCENT_MIGRATION[stored.accent]) ||
    DEFAULT_THEME.accent;
  return {
    aesthetic,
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
  };
}

let current: ThemePrefs = DEFAULT_THEME;
let mediaBound = false;
let lastWindowCompact: boolean | null = null;

export function resolvedThemeMode(prefs: Pick<ThemePrefs, "aesthetic" | "mode">): "dark" | "light" {
  if (prefs.aesthetic === "obsidian") return "dark";
  if (prefs.mode !== "system") return prefs.mode;
  return typeof window !== "undefined" &&
    window.matchMedia("(prefers-color-scheme: light)").matches
    ? "light"
    : "dark";
}

export function applyTheme(prefs: ThemePrefs): void {
  if (typeof document === "undefined") return;
  current = prefs;
  const root = document.documentElement;
  const effectiveTheme = resolvedThemeMode(prefs);
  const compact = prefs.aesthetic === "compact";

  root.dataset.aesthetic = prefs.aesthetic;
  root.dataset.theme = effectiveTheme;
  root.dataset.homeTone = effectiveTheme;
  root.dataset.accent = prefs.accent;
  root.dataset.motion = prefs.motion === "reduce" ? "reduced" : "system";
  root.dataset.desktop = isTauri() ? "tauri" : "web";
  root.classList.toggle("has-wallpaper", Boolean(prefs.background));
  root.style.setProperty("--wallpaper-dim", String(prefs.dim));
  root.style.setProperty(
    "--wallpaper-image",
    prefs.background ? `url("${prefs.background}")` : "none",
  );

  if (lastWindowCompact !== compact) {
    lastWindowCompact = compact;
    void setWindowMode(compact);
  }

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

export async function hydrateDiskWallpaper(
  currentPrefs: ThemePrefs,
  onLoaded: (background: string) => void,
): Promise<void> {
  if (!isTauri()) return;
  if (currentPrefs.background) {
    try {
      await api.saveWallpaper(currentPrefs.background);
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ ...currentPrefs, background: null }),
      );
    } catch {
      // ignore migration failure
    }
    return;
  }
  try {
    const diskUrl = await api.getWallpaper();
    if (diskUrl) onLoaded(diskUrl);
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
