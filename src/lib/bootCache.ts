import type { AccountProfile, BootstrapData } from "./types";

const CACHE_KEY = "creeper-core-boot-cache-v1";

function sanitizeAccounts(accounts: unknown): {
  accounts: AccountProfile[];
  strippedSecrets: boolean;
} {
  if (!Array.isArray(accounts)) {
    return { accounts: [], strippedSecrets: false };
  }
  let strippedSecrets = false;
  const clean = accounts.map((raw) => {
    const record = raw as Record<string, unknown>;
    if ("accessToken" in record || "refreshToken" in record) {
      strippedSecrets = true;
    }
    return {
      id: String(record.id ?? ""),
      username: String(record.username ?? ""),
      uuid: String(record.uuid ?? ""),
      kind: String(record.kind ?? "offline"),
      createdAt: String(record.createdAt ?? ""),
      lastUsed: typeof record.lastUsed === "string" ? record.lastUsed : null,
    } as AccountProfile;
  });
  return { accounts: clean, strippedSecrets };
}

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
    const { accounts, strippedSecrets } = sanitizeAccounts(value.config.accounts);
    const cleaned = {
      ...value,
      config: { ...value.config, accounts },
      logs: [],
    } as BootstrapData;
    if (strippedSecrets) {
      // Immediately scrub any legacy tokens written by earlier builds.
      writeCachedBootstrap(cleaned);
    }
    return cleaned;
  } catch {
    return null;
  }
}

export function writeCachedBootstrap(boot: BootstrapData): void {
  try {
    const { accounts } = sanitizeAccounts(boot.config?.accounts);
    const compactBoot: BootstrapData = {
      ...boot,
      config: {
        ...boot.config,
        accounts,
      },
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
