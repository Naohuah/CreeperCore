import type { Appearance } from "./appearance";

// Project-shipped cover art. Drop 16:9 images into src/assets/wallpapers with
// the scene-* naming convention; see the README in that folder.
const modules = import.meta.glob<string>(
  [
    "../assets/wallpapers/scene-*.jpg",
    "../assets/wallpapers/scene-*.jpeg",
    "../assets/wallpapers/scene-*.png",
    "../assets/wallpapers/scene-*.webp",
  ],
  {
    eager: true,
    query: "?url",
    import: "default",
  },
);

export const PROJECT_TILE_WALLPAPERS = Object.keys(modules)
  .sort()
  .map((key) => modules[key]);

// One seed per app launch: the project covers are shuffled every time the
// launcher opens, while a single render pass stays stable.
const SESSION_SEED = Math.floor(Math.random() * 10_000);

export function tileWallpaperFor(
  appearance: Appearance,
  index: number,
): string | undefined {
  if (appearance.tileWallpaperMode === "custom") {
    return appearance.tileWallpaperCustom ?? undefined;
  }
  if (PROJECT_TILE_WALLPAPERS.length === 0) return undefined;
  if (appearance.tileWallpaperRandom) {
    const offset = (SESSION_SEED + index * 7) % PROJECT_TILE_WALLPAPERS.length;
    return PROJECT_TILE_WALLPAPERS[offset];
  }
  return PROJECT_TILE_WALLPAPERS[index % PROJECT_TILE_WALLPAPERS.length];
}
