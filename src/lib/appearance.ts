import { DEFAULT_HOME_LAYOUT, readHomeLayout, type HomeLayout } from "./homeLayout";

export type AccentKey = "green" | "blue" | "pink" | "orange" | "purple";
export type SidebarSide = "left" | "right";
export type SidebarWidth = "compact" | "standard" | "wide";
export type LayoutDensity = "comfortable" | "compact";
export type ContentWidth = "full" | "contained";
export type LaunchLayout = "centered" | "split";

export interface LayoutConfig {
  sidebar: SidebarSide;
  sidebarWidth: SidebarWidth;
  density: LayoutDensity;
  contentWidth: ContentWidth;
  launch: LaunchLayout;
  sidebarCollapsed: boolean;
}

export interface Appearance {
  background: string | null;
  accent: AccentKey;
  dim: number;
  layout: LayoutConfig;
  home: HomeLayout;
}

export type AppearancePatch = Omit<Partial<Appearance>, "layout" | "home"> & {
  layout?: Partial<LayoutConfig>;
  home?: Partial<HomeLayout>;
};

export interface AccentPreset {
  key: AccentKey;
  label: string;
  color: string;
  dark: string;
  soft: string;
}

export const ACCENTS: AccentPreset[] = [
  { key: "green", label: "苦力怕绿", color: "#3f8f43", dark: "#2f6b2f", soft: "#edf6ea" },
  { key: "blue", label: "深海蓝", color: "#2f7fd1", dark: "#235f9d", soft: "#eaf3fc" },
  { key: "pink", label: "樱花粉", color: "#d65f9a", dark: "#a84376", soft: "#fbeaf3" },
  { key: "orange", label: "熔岩橙", color: "#d9822b", dark: "#a85f17", soft: "#fdf2e5" },
  { key: "purple", label: "紫水晶", color: "#8a63c7", dark: "#6847a0", soft: "#f2edfb" },
];

const STORAGE_KEY = "creeper-core-appearance";

export const DEFAULT_LAYOUT: LayoutConfig = {
  sidebar: "left",
  sidebarWidth: "standard",
  density: "comfortable",
  contentWidth: "contained",
  launch: "centered",
  sidebarCollapsed: false,
};

export const DEFAULT_APPEARANCE: Appearance = {
  background: null,
  accent: "green",
  dim: 0,
  layout: DEFAULT_LAYOUT,
  home: DEFAULT_HOME_LAYOUT,
};

export function accentPreset(key: AccentKey): AccentPreset {
  return ACCENTS.find((preset) => preset.key === key) ?? ACCENTS[0];
}

function readLayout(value: unknown): LayoutConfig {
  const source = value && typeof value === "object" ? (value as Partial<LayoutConfig>) : {};
  return {
    sidebar: source.sidebar === "right" ? "right" : "left",
    sidebarWidth:
      source.sidebarWidth === "compact"
        ? "compact"
        : source.sidebarWidth === "wide"
          ? "wide"
          : "standard",
    density: source.density === "compact" ? "compact" : "comfortable",
    contentWidth: source.contentWidth === "full" ? "full" : "contained",
    launch: source.launch === "split" ? "split" : "centered",
    sidebarCollapsed: source.sidebarCollapsed === true,
  };
}

export function readAppearance(): Appearance {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_APPEARANCE;
    const value = JSON.parse(raw) as Partial<Appearance> & { theme?: string };
    const noDimKey = "creeper-core-no-dim-v1";
    if (!window.localStorage.getItem(noDimKey)) {
      value.dim = 0;
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...value, dim: 0 }));
      window.localStorage.setItem(noDimKey, "1");
    }
    const accent = ACCENTS.some((preset) => preset.key === value.accent)
      ? (value.accent as AccentKey)
      : "green";
    return {
      background:
        typeof value.background === "string" && value.background.startsWith("data:image/")
          ? value.background
          : null,
      accent,
      dim:
        typeof value.dim === "number" && Number.isFinite(value.dim)
          ? Math.max(0, Math.min(0.8, value.dim))
          : DEFAULT_APPEARANCE.dim,
      // The old minimal/tiles flags are intentionally dropped here.
      layout: readLayout(value.layout),
      home: readHomeLayout(value.home),
    };
  } catch {
    return DEFAULT_APPEARANCE;
  }
}

const SIDEBAR_PX: Record<SidebarWidth, string> = {
  compact: "144px",
  standard: "160px",
  wide: "184px",
};

export function applyAppearance(appearance: Appearance): void {
  if (typeof document === "undefined") return;
  const preset = accentPreset(appearance.accent);
  const root = document.documentElement;
  root.dataset.sidebar = appearance.layout.sidebar;
  root.dataset.sidebarWidth = appearance.layout.sidebarWidth;
  root.dataset.density = appearance.layout.density;
  root.dataset.contentWidth = appearance.layout.contentWidth;
  root.dataset.launchLayout = appearance.layout.launch;
  root.dataset.sidebarCollapsed = String(appearance.layout.sidebarCollapsed);
  root.style.setProperty("--sidebar-width", SIDEBAR_PX[appearance.layout.sidebarWidth]);
  root.style.setProperty("--green", preset.color);
  root.style.setProperty("--green-dark", preset.dark);
  root.style.setProperty("--green-soft", preset.soft);
  root.style.setProperty(
    "--green-line",
    `color-mix(in srgb, ${preset.color} 30%, #ffffff)`,
  );
  root.style.setProperty("--accent", preset.color);
  root.style.setProperty("--accent-soft", preset.soft);
  root.style.setProperty("--bg", `color-mix(in srgb, ${preset.color} 10%, #f3f5f1)`);
  root.style.setProperty(
    "--surface",
    `color-mix(in srgb, ${preset.color} 4%, #ffffff)`,
  );
  root.style.setProperty(
    "--surface-soft",
    `color-mix(in srgb, ${preset.color} 9%, #f8faf7)`,
  );
  root.style.setProperty(
    "--surface-muted",
    `color-mix(in srgb, ${preset.color} 14%, #eef2ec)`,
  );
  root.style.setProperty(
    "--border",
    `color-mix(in srgb, ${preset.color} 20%, #dfe5dc)`,
  );
  root.style.setProperty(
    "--border-strong",
    `color-mix(in srgb, ${preset.color} 30%, #cbd5c8)`,
  );
}

export function saveAppearance(appearance: Appearance): void {
  applyAppearance(appearance);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(appearance));
  } catch {
    // The theme still applies for this session when storage is full.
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
  const dataUrl = canvas.toDataURL("image/jpeg", 0.82);
  if (dataUrl.length > 3_500_000) {
    throw new Error("压缩后的背景仍然过大，请换一张图片");
  }
  return dataUrl;
}
