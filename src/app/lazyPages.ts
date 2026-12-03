import { lazy, type ComponentType } from "react";

import type { PageId } from "../lib/types";

type PageModule = { default: ComponentType };
type PageLoader = () => Promise<PageModule>;

const loaders = {
  instances: () =>
    import("../features/instances/InstancesPage").then((m) => ({ default: m.InstancesPage })),
  downloads: () =>
    import("../features/downloads/DownloadsPage").then((m) => ({ default: m.DownloadsPage })),
  mods: () => import("../features/mods/ModsPage").then((m) => ({ default: m.ModsPage })),
  backups: () =>
    import("../features/backups/BackupsPage").then((m) => ({ default: m.BackupsPage })),
  skin: () => import("../features/skin/SkinPage").then((m) => ({ default: m.SkinPage })),
  settings: () =>
    import("../features/settings/SettingsPage").then((m) => ({ default: m.SettingsPage })),
} satisfies Record<Exclude<PageId, "home">, PageLoader>;

export const LazyPages = {
  instances: lazy(loaders.instances),
  downloads: lazy(loaders.downloads),
  mods: lazy(loaders.mods),
  backups: lazy(loaders.backups),
  skin: lazy(loaders.skin),
  settings: lazy(loaders.settings),
};

/** Warm one page chunk (called on nav hover/focus). */
export function preloadPage(page: PageId): void {
  if (page === "home") return;
  void loaders[page]();
}

/** Warm every page chunk once the launcher is idle. */
export function preloadAllPages(): void {
  for (const load of Object.values(loaders)) void load();
}
