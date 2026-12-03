import { categoryLabel } from "../../lib/format";
import type { ModrinthHit, VersionSummary } from "../../lib/types";
import type { DownloadSection } from "../../store";
import type { BadgeTone } from "../../ui";

export type ResourceMode = "mods" | "content" | "modpacks";
export type ContentKind = "resourcepack" | "shader" | "datapack";
export type SortMode = "relevance" | "downloads" | "updated";

/** Instances that can host Modrinth mods (mirrors the Rust loader_category gate). */
const MODDED_LOADERS = new Set(["fabric", "quilt", "forge", "neoforge"]);

const LOADER_CATEGORIES = new Set(["fabric", "quilt", "forge", "neoforge", "liteloader", "rift"]);

export interface ResourceMeta {
  /** 内容类型中文名，例如「光影」。 */
  label: string;
  searchPlaceholder: string;
  emptyTitle: string;
  emptyHint: string;
  /** Modrinth 项目路径段，用于打开外链。 */
  modrinthPath: string;
  /** 安装落点目录（相对游戏目录），Mod 为 mods。 */
  folder: string;
}

const MODS_META: ResourceMeta = {
  label: "Mod",
  searchPlaceholder: "搜索 Modrinth 模组",
  emptyTitle: "没有找到模组",
  emptyHint: "换一个关键词，或检查目标实例的加载器与游戏版本。",
  modrinthPath: "mod",
  folder: "mods",
};

const MODPACKS_META: ResourceMeta = {
  label: "整合包",
  searchPlaceholder: "搜索 Modrinth 整合包",
  emptyTitle: "没有找到整合包",
  emptyHint: "换一个关键词，或检查基础实例的游戏版本。",
  modrinthPath: "modpack",
  folder: "",
};

const CONTENT_META: Record<ContentKind, ResourceMeta> = {
  resourcepack: {
    label: "资源包",
    searchPlaceholder: "搜索资源包",
    emptyTitle: "没有找到资源包",
    emptyHint: "换一个关键词，或检查目标实例的游戏版本。",
    modrinthPath: "resourcepack",
    folder: "resourcepacks",
  },
  shader: {
    label: "光影",
    searchPlaceholder: "搜索光影",
    emptyTitle: "没有找到光影",
    emptyHint: "换一个关键词，或检查目标实例的游戏版本。",
    modrinthPath: "shader",
    folder: "shaderpacks",
  },
  datapack: {
    label: "数据包",
    searchPlaceholder: "搜索数据包",
    emptyTitle: "没有找到数据包",
    emptyHint: "换一个关键词，或检查目标实例的游戏版本。",
    modrinthPath: "datapack",
    folder: "datapacks",
  },
};

export function metaFor(mode: ResourceMode, kind?: ContentKind): ResourceMeta {
  if (mode === "mods") return MODS_META;
  if (mode === "modpacks") return MODPACKS_META;
  return CONTENT_META[kind ?? "resourcepack"];
}

export function modeForSection(
  section: DownloadSection,
): { mode: ResourceMode; kind?: ContentKind } | null {
  if (section === "mods") return { mode: "mods" };
  if (section === "packs") return { mode: "modpacks" };
  if (section === "resourcepack" || section === "shader" || section === "datapack") {
    return { mode: "content", kind: section };
  }
  return null;
}

function isModdedVersion(version: VersionSummary): boolean {
  return MODDED_LOADERS.has(version.loader);
}

export function eligibleTargets(
  mode: ResourceMode,
  versions: VersionSummary[],
): VersionSummary[] {
  if (mode === "mods") return versions.filter(isModdedVersion);
  if (mode === "modpacks") return versions.filter((version) => version.loader === "fabric");
  return versions;
}

export function preferredTargetId(
  eligible: VersionSummary[],
  selectedVersion: string | null | undefined,
): string {
  const selected = eligible.find((version) => version.id === selectedVersion);
  return (selected ?? eligible[0])?.id ?? "";
}

export function projectUrl(hit: ModrinthHit, path: string): string {
  return `https://modrinth.com/${path}/${encodeURIComponent(hit.slug || hit.projectId)}`;
}

export function projectChips(hit: ModrinthHit, limit = 3): string[] {
  const categories = hit.categories
    .filter((category) => !LOADER_CATEGORIES.has(category))
    .map(categoryLabel);
  const pool = categories.length > 0 ? categories : hit.categories.map(categoryLabel);
  return pool.slice(0, limit);
}

export function initialOf(title: string): string {
  const cleaned = title.trim();
  return (cleaned[0] ?? "?").toUpperCase();
}

export function projectHue(seed: string): number {
  let hash = 0;
  for (const char of seed) hash = (hash * 31 + char.charCodeAt(0)) % 360;
  return hash;
}

export function modVersionTypeLabel(type: string): string {
  switch (type) {
    case "release":
      return "正式版";
    case "beta":
      return "测试版";
    case "alpha":
      return "预览版";
    default:
      return type;
  }
}

export function modVersionTypeTone(type: string): BadgeTone {
  switch (type) {
    case "release":
      return "neutral";
    case "beta":
      return "warning";
    case "alpha":
      return "info";
    default:
      return "neutral";
  }
}

