export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

export function formatBytes(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value >= 100 || unit === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[unit]}`;
}

export function formatMemory(mb: number | null | undefined): string {
  if (!mb) return "—";
  if (mb >= 1024) {
    const gb = mb / 1024;
    return `${Number.isInteger(gb) ? gb.toFixed(0) : gb.toFixed(1)} GB`;
  }
  return `${mb} MB`;
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "未知";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "未知";
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "未知";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "未知";
  return new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function formatRelative(iso: string | null | undefined): string {
  if (!iso) return "从未";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "未知";
  return relativeFrom(date.getTime());
}

export function relativeFrom(timestamp: number | null | undefined): string {
  if (!timestamp) return "从未";
  const delta = Date.now() - timestamp;
  if (delta < 45_000) return "刚刚";
  const minutes = Math.floor(delta / 60_000);
  if (minutes < 60) return `${minutes} 分钟前`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} 小时前`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} 天前`;
  if (days < 30) return `${Math.floor(days / 7)} 周前`;
  if (days < 365) return `${Math.floor(days / 30)} 个月前`;
  return `${Math.floor(days / 365)} 年前`;
}

export function formatDuration(seconds: number | null | undefined): string {
  if (!seconds || seconds < 0) return "00:00";
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  if (h > 0) {
    return `${h}:${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
  }
  return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
}

export function formatElapsed(startIso: string | null, nowMs = Date.now()): string {
  if (!startIso) return "00:00";
  const started = new Date(startIso).getTime();
  if (Number.isNaN(started)) return "00:00";
  return formatDuration(Math.max(0, (nowMs - started) / 1000));
}

/** 1 小时 24 分 / 12 分钟 / 不到 1 分钟 */
export function formatPlaytime(seconds: number | null | undefined): string {
  if (!seconds || seconds <= 0) return "还没有记录";
  if (seconds < 60) return "不到 1 分钟";
  const totalMinutes = Math.round(seconds / 60);
  if (totalMinutes < 60) return `${totalMinutes} 分钟`;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours < 24) {
    return minutes > 0 ? `${hours} 小时 ${minutes} 分` : `${hours} 小时`;
  }
  const days = Math.floor(hours / 24);
  const rest = hours % 24;
  return rest > 0 ? `${days} 天 ${rest} 小时` : `${days} 天`;
}

/** 3h 12m — compact for charts and chips. */
export function shortPath(path: string | null | undefined, max = 54): string {
  if (!path) return "未设置";
  if (path.length <= max) return path;
  const parts = path.split(/[\\/]/);
  let result = parts[parts.length - 1] ?? path;
  for (let i = parts.length - 2; i >= 0; i -= 1) {
    const next = `${parts[i]}\\${result}`;
    if (next.length > max - 2) break;
    result = next;
  }
  return `…\\${result}`;
}

export function accountKindLabel(
  kind: string | null | undefined,
  serverName?: string | null,
): string {
  if (kind === "msa") return "Microsoft 账户";
  if (kind === "authlib") return serverName ? `外置登录 · ${serverName}` : "外置登录";
  return "离线账户";
}

export function loaderLabel(loader: string | null | undefined): string {
  switch (loader) {
    case "fabric":
      return "Fabric";
    case "quilt":
      return "Quilt";
    case "forge":
      return "Forge";
    case "neoforge":
      return "NeoForge";
    case "vanilla":
      return "原版";
    case "unknown":
      return "未知";
    default:
      return loader ?? "原版";
  }
}

export function loaderAccent(loader: string | null | undefined): string {
  switch (loader) {
    case "fabric":
      return "var(--loader-fabric)";
    case "quilt":
      return "var(--loader-quilt)";
    case "forge":
      return "var(--loader-forge)";
    case "neoforge":
      return "var(--loader-neoforge)";
    default:
      return "var(--loader-vanilla)";
  }
}

export function loaderClass(loader: string | null | undefined): string {
  switch (loader) {
    case "fabric":
      return "loader-fabric";
    case "quilt":
      return "loader-quilt";
    case "forge":
    case "neoforge":
      return "loader-forge";
    case "unknown":
      return "loader-unknown";
    default:
      return "loader-vanilla";
  }
}

export function versionTitle(
  versionId: string,
  inheritsFrom?: string | null,
  loader?: string,
): string {
  if (loader && loader !== "vanilla" && loader !== "unknown" && inheritsFrom) {
    return `${inheritsFrom} · ${loaderLabel(loader)}`;
  }
  return versionId;
}

/** 把实例/版本的真实标识压缩成可读的短标题。 */
export function instanceLabel(
  versionId: string,
  inheritsFrom?: string | null,
  loader?: string,
): string {
  const title = versionTitle(versionId, inheritsFrom, loader);
  if (title.length <= 42) return title;
  return `${title.slice(0, 39)}…`;
}

const CATEGORY_ZH: Record<string, string> = {
  optimization: "优化",
  shaders: "光影",
  library: "前置",
  utility: "工具",
  decoration: "装饰",
  worldgen: "世界生成",
  adventure: "冒险",
  magic: "魔法",
  technology: "科技",
  storage: "存储",
  equipment: "装备",
  mobs: "生物",
  management: "管理",
  "game-mechanics": "机制",
  transportation: "交通",
  food: "食物",
  gameplay: "玩法",
  api: "API",
};

export function categoryLabel(category: string): string {
  return CATEGORY_ZH[category] ?? category;
}

export function modInitial(name: string): string {
  const text = name.replace(/[^A-Za-z0-9\u4e00-\u9fa5]/g, "");
  return (text[0] ?? "?").toUpperCase();
}

export function modColor(name: string): string {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) % 360;
  return `hsl(${hash} 52% 48%)`;
}

export function compactNumber(value: number): string {
  return new Intl.NumberFormat("zh-CN", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value);
}

export function errorMessage(error: unknown): string {
  if (typeof error === "string") return error;
  if (error instanceof Error) return error.message;
  if (error && typeof error === "object" && "message" in error) {
    return String((error as { message?: unknown }).message ?? error);
  }
  return String(error);
}

export function typeLabel(type: string): string {
  switch (type) {
    case "release":
      return "正式版";
    case "snapshot":
      return "快照";
    case "old_beta":
      return "Beta";
    case "old_alpha":
      return "Alpha";
    default:
      return type;
  }
}

export function plural(count: number, unit: string): string {
  return `${count} ${unit}`;
}