import type { BootstrapData } from "./types";

const CACHE_KEY = "creeper-core-boot-cache-v1";

export function readCachedBootstrap(): BootstrapData | null {
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<BootstrapData>;
    if (
      !value ||
      !value.config ||
      !Array.isArray(value.versions) ||
      !value.system
    ) {
      return null;
    }
    return { ...value, logs: [] } as BootstrapData;
  } catch {
    return null;
  }
}

export function writeCachedBootstrap(boot: BootstrapData): void {
  try {
    const compactBoot: BootstrapData = {
      ...boot,
      logs: [],
      mods: Array.isArray(boot.mods)
        ? boot.mods.map((mod) => (mod.icon ? { ...mod, icon: null } : mod))
        : boot.mods,
    };
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(compactBoot));
  } catch {
    // A full localStorage only costs the next cold-start speed-up.
  }
}
