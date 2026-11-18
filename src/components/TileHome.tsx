import {
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type MouseEvent,
  type PointerEvent,
} from "react";
import { flushSync } from "react-dom";
import {
  Archive,
  ArrowUpRight,
  Download,
  GripVertical,
  Layers,
  Package,
  Play,
  Plus,
  RefreshCw,
  Settings2,
  UserRound,
} from "lucide-react";
import { useAppStore } from "../store";
import {
  accountKindLabel,
  cx,
  formatRelative,
  versionTitle,
} from "../lib/format";
import { CreeperMark } from "../components/CreeperMark";
import { SkinHead } from "../components/SkinHead";
import { useAccountSkin } from "../lib/useAccountSkin";
import { accentPreset } from "../lib/appearance";
import { tileWallpaperFor } from "../lib/tileWallpapers";
import { TileRail } from "./TileRail";
import type { PageId } from "../lib/types";

const TILE_ORDER_KEY = "creeper-core-tile-order";

const COVER_FLIGHT_ROUTES: Record<string, PageId> = {
  instance: "versions",
  mods: "mods",
  downloads: "downloads",
  versions: "versions",
  backups: "backups",
  settings: "settings",
  update: "settings",
  install: "downloads",
};

interface FlightCopy {
  label: string;
  title: string;
  meta: string;
}

interface PendingCoverReturn {
  image: string;
  tileId: string;
  copy: FlightCopy;
}

let pendingCoverReturn: PendingCoverReturn | null = null;

function readFlightCopy(tile: HTMLElement): FlightCopy {
  const title =
    tile
      .querySelector(".wall-feature-copy > strong, .wall-instance-copy > strong")
      ?.textContent?.trim() ?? "";
  const meta =
    tile
      .querySelector(".wall-feature-copy > em, .wall-instance-copy > span")
      ?.textContent?.trim() ?? "";
  const label =
    tile.querySelector(".wall-kicker")?.textContent?.trim() ?? "";
  return {
    label,
    title: title || label,
    meta,
  };
}

function appendFlightCopy(cover: HTMLElement, copy: FlightCopy) {
  const box = document.createElement("div");
  box.className = "cover-flight-copy";
  const label = document.createElement("span");
  label.textContent = copy.label;
  const title = document.createElement("strong");
  title.textContent = copy.title;
  const meta = document.createElement("em");
  meta.textContent = copy.meta;
  box.append(label, title, meta);
  cover.appendChild(box);
}
const DEFAULT_TILE_ORDER = [
  "launch",
  "world",
  "instance",
  "mods",
  "downloads",
  "versions",
  "backups",
  "account",
  "settings",
  "update",
  "install",
];

function readTileOrder(): string[] {
  try {
    const raw = window.localStorage.getItem(TILE_ORDER_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : null;
    if (!Array.isArray(parsed)) return DEFAULT_TILE_ORDER;
    const known = parsed.filter(
      (item): item is string =>
        typeof item === "string" && DEFAULT_TILE_ORDER.includes(item),
    );
    return [...known, ...DEFAULT_TILE_ORDER.filter((item) => !known.includes(item))];
  } catch {
    return DEFAULT_TILE_ORDER;
  }
}

function toneFor(loader: string | null | undefined): string {
  return ["vanilla", "fabric", "forge", "neoforge"].includes(loader ?? "")
    ? (loader as string)
    : "unknown";
}

function bigVersion(id: string): string {
  const match = id.match(/\d+(?:\.\d+)+|\d{2}w\d{2}[a-z]/i);
  return match?.[0] ?? id.slice(0, 8);
}

export function TileHome() {
  const boot = useAppStore((s) => s.boot);
  const game = useAppStore((s) => s.game);
  const appearance = useAppStore((s) => s.appearance);
  const navigate = useAppStore((s) => s.navigate);
  const launch = useAppStore((s) => s.launch);
  const showOverlay = useAppStore((s) => s.showOverlay);
  const setAccountDialogOpen = useAppStore((s) => s.setAccountDialogOpen);

  const [order, setOrder] = useState<string[]>(readTileOrder);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const [showDragHint, setShowDragHint] = useState(true);
  const [now, setNow] = useState(() => Date.now());
  const wallRef = useRef<HTMLDivElement>(null);
  const returnFlightRef = useRef(false);

  useEffect(() => {
    if (!game.running) return;
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, [game.running]);

  useEffect(() => {
    if (!boot || returnFlightRef.current) return;
    const pending = pendingCoverReturn;
    if (!pending) return;
    returnFlightRef.current = true;
    pendingCoverReturn = null;
    const timer = window.setTimeout(() => {
      const tile = wallRef.current?.querySelector<HTMLElement>(
        `[data-tile-id="${pending.tileId}"]`,
      );
      if (!tile) return;
      const rect = tile.getBoundingClientRect();
      const cover = document.createElement("div");
      cover.className = "cover-flight is-expanded";
      cover.setAttribute("aria-hidden", "true");
      appendFlightCopy(cover, pending.copy);
      Object.assign(cover.style, {
        position: "fixed",
        zIndex: "80",
        left: "0",
        top: "0",
        width: "100vw",
        height: "100vh",
        borderRadius: "0",
        backgroundImage: `url("${pending.image}")`,
        backgroundSize: "cover",
        backgroundPosition: "center",
        boxShadow: "0 30px 80px rgba(0, 0, 0, 0.45)",
        pointerEvents: "none",
        transition:
          "left 480ms cubic-bezier(.22,1,.36,1), top 480ms cubic-bezier(.22,1,.36,1), width 480ms cubic-bezier(.22,1,.36,1), height 480ms cubic-bezier(.22,1,.36,1), border-radius 480ms cubic-bezier(.22,1,.36,1), opacity 180ms ease",
      });
      document.body.appendChild(cover);
      requestAnimationFrame(() => {
        cover.classList.remove("is-expanded");
        cover.style.left = `${rect.left}px`;
        cover.style.top = `${rect.top}px`;
        cover.style.width = `${rect.width}px`;
        cover.style.height = `${rect.height}px`;
        cover.style.borderRadius = "2px";
      });
      window.setTimeout(() => {
        cover.style.opacity = "0";
      }, 490);
      window.setTimeout(() => cover.remove(), 680);
    }, 90);
    return () => window.clearTimeout(timer);
  }, [boot]);

  useEffect(() => {
    try {
      window.localStorage.setItem(TILE_ORDER_KEY, JSON.stringify(order));
    } catch {
      // A private/incognito WebView may not expose localStorage.
    }
  }, [order]);

  useEffect(() => {
    const tiles = wallRef.current?.querySelectorAll<HTMLElement>(".wall-tile");
    tiles?.forEach((tile) => {
      tile.draggable = true;
    });
  }, [boot, order]);

  useEffect(() => {
    const tiles = wallRef.current?.querySelectorAll<HTMLElement>(".wall-tile");
    tiles?.forEach((tile) => {
      const id = tile.dataset.tileId;
      tile.classList.toggle("is-dragging", id === draggingId);
      tile.classList.toggle(
        "is-drop-target",
        id === overId && id !== draggingId,
      );
    });
  }, [draggingId, overId]);

  const moveTile = (fromId: string, toId: string) => {
    const from = order.indexOf(fromId);
    const to = order.indexOf(toId);
    if (from < 0 || to < 0 || from === to) return;
    const next = [...order];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    const nodes = Array.from(
      wallRef.current?.querySelectorAll<HTMLElement>(".wall-tile") ?? [],
    );
    const before = new Map(
      nodes.map((node) => [node.dataset.tileId ?? "", node.getBoundingClientRect()]),
    );
    flushSync(() => setOrder(next));
    nodes.forEach((node) => {
      const id = node.dataset.tileId ?? "";
      const oldRect = before.get(id);
      const newRect = node.getBoundingClientRect();
      if (!oldRect) return;
      const dx = oldRect.left - newRect.left;
      const dy = oldRect.top - newRect.top;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
      node.animate(
        [
          { transform: `translate(${dx}px, ${dy}px)` },
          { transform: "translate(0, 0)" },
        ],
        {
          duration: 420,
          easing: "cubic-bezier(0.22, 1, 0.36, 1)",
        },
      );
    });
  };

  const onDragStart = (event: DragEvent<HTMLDivElement>) => {
    const tile = (event.target as HTMLElement).closest<HTMLElement>(".wall-tile");
    const id = tile?.dataset.tileId;
    if (!id) {
      event.preventDefault();
      return;
    }
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", id);
    setShowDragHint(false);
    setDraggingId(id);
  };

  const onDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    const tile = (event.target as HTMLElement).closest<HTMLElement>(".wall-tile");
    const id = tile?.dataset.tileId;
    if (id && id !== draggingId) setOverId(id);
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    const tile = (event.target as HTMLElement).closest<HTMLElement>(".wall-tile");
    const targetId = tile?.dataset.tileId ?? overId;
    if (draggingId && targetId) moveTile(draggingId, targetId);
    setDraggingId(null);
    setOverId(null);
  };

  const onDragEnd = () => {
    setDraggingId(null);
    setOverId(null);
  };

  const onWallClickCapture = (event: MouseEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    const tile = target.closest<HTMLElement>(".wall-tile");
    const route = tile?.dataset.tileId
      ? COVER_FLIGHT_ROUTES[tile.dataset.tileId]
      : undefined;
    if (!route) return;

    event.preventDefault();
    event.stopPropagation();

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      navigate(route);
      return;
    }

    const image = tile?.querySelector<HTMLImageElement>(
      ".wall-tile-wallpaper, .wall-cover-image",
    );
    if (!tile || !image?.src) {
      pendingCoverReturn = null;
      navigate(route);
      return;
    }

    const copy = readFlightCopy(tile);
    pendingCoverReturn = {
      image: image.src,
      tileId: tile.dataset.tileId ?? "",
      copy,
    };
    const rect = tile.getBoundingClientRect();
    const cover = document.createElement("div");
    cover.className = "cover-flight";
    cover.setAttribute("aria-hidden", "true");
    appendFlightCopy(cover, copy);
    Object.assign(cover.style, {
      position: "fixed",
      zIndex: "80",
      left: `${rect.left}px`,
      top: `${rect.top}px`,
      width: `${rect.width}px`,
      height: `${rect.height}px`,
      borderRadius: "2px",
      backgroundImage: `url("${image.src}")`,
      backgroundSize: "cover",
      backgroundPosition: "center",
      boxShadow: "0 30px 80px rgba(0, 0, 0, 0.45)",
      pointerEvents: "none",
      transition:
        "left 460ms cubic-bezier(.22,1,.36,1), top 460ms cubic-bezier(.22,1,.36,1), width 460ms cubic-bezier(.22,1,.36,1), height 460ms cubic-bezier(.22,1,.36,1), border-radius 460ms cubic-bezier(.22,1,.36,1), opacity 180ms ease",
    });
    document.body.appendChild(cover);
    requestAnimationFrame(() => {
      cover.classList.add("is-expanded");
      cover.style.left = "0";
      cover.style.top = "0";
      cover.style.width = "100vw";
      cover.style.height = "100vh";
      cover.style.borderRadius = "0";
    });
    window.setTimeout(() => navigate(route), 140);
    window.setTimeout(() => {
      cover.style.opacity = "0";
    }, 410);
    window.setTimeout(() => cover.remove(), 620);
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (draggingId) return;
    const tile = (event.target as HTMLElement).closest<HTMLElement>(".wall-tile");
    if (!tile) return;
    const rect = tile.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width - 0.5;
    const y = (event.clientY - rect.top) / rect.height - 0.5;
    tile.style.setProperty("--ry", `${(x * 3.2).toFixed(2)}deg`);
    tile.style.setProperty("--rx", `${(-y * 2.6).toFixed(2)}deg`);
    tile.style.setProperty("--tx", `${(x * 7).toFixed(1)}px`);
    tile.style.setProperty("--ty", `${(y * 7).toFixed(1)}px`);
  };

  const onPointerLeave = (event: PointerEvent<HTMLDivElement>) => {
    const tile = (event.target as HTMLElement).closest<HTMLElement>(".wall-tile");
    if (!tile || tile.contains(event.relatedTarget as Node | null)) return;
    tile.style.removeProperty("--rx");
    tile.style.removeProperty("--ry");
    tile.style.removeProperty("--tx");
    tile.style.removeProperty("--ty");
  };

  const tileAttrs = (id: string) => ({
    "data-tile-id": id,
    style: { order: order.indexOf(id) },
  });

  const account = boot?.config.accounts.find(
    (item) => item.id === boot.config.activeAccountId,
  );
  const skin = useAccountSkin(account);
  if (!boot) return null;

  const selected = boot.versions.find(
    (item) => item.id === boot.config.selectedVersion,
  );
  const running = game.running && game.versionId === selected?.id;
  const wallpaper = (index: number) => tileWallpaperFor(appearance, index);
  const accent = accentPreset(appearance.accent);
  const issueCount =
    boot.diagnostics?.items.filter(
      (item) => item.severity === "warn" || item.severity === "error",
    ).length ?? 0;
  const status = boot.diagnostics?.hasMissingFiles
    ? "文件需要补全"
    : issueCount > 0
      ? `${issueCount} 项运行提示`
      : "运行环境正常";
  const startedAt = game.startedAt ? Date.parse(game.startedAt) : Number.NaN;
  const runMinutes =
    game.running && Number.isFinite(startedAt)
      ? Math.max(0, Math.floor((now - startedAt) / 60_000))
      : 0;
  const heroState = game.running
    ? runMinutes > 0
      ? `游戏运行中 · ${runMinutes} 分钟`
      : "游戏运行中"
    : game.launching
      ? "正在启动"
      : "准备启动";

  const startGame = () => {
    if (!selected) {
      navigate("downloads");
      return;
    }
    if (game.running) {
      showOverlay();
      return;
    }
    if (!account) {
      setAccountDialogOpen(true);
      return;
    }
    void launch(selected.id);
  };

  const title = selected
    ? versionTitle(selected.id, selected.inheritsFrom, selected.loader)
    : "还没有安装版本";

  return (
    <div className="tile-wall-page">
      <TileRail active="launch" />

      {showDragHint && (
        <div className="tile-drag-hint">
          <GripVertical size={12} />
          拖动磁贴，整理你的桌面
        </div>
      )}

      <div
        ref={wallRef}
        className="tile-wall"
        aria-label="启动器磁贴墙"
        onDragStart={onDragStart}
        onDragOver={onDragOver}
        onDrop={onDrop}
        onDragEnd={onDragEnd}
        onPointerMove={onPointerMove}
        onPointerLeave={onPointerLeave}
        onClickCapture={onWallClickCapture}
      >
        <article
          className={cx(
            "wall-tile",
            "wall-launch",
            selected ? `tone-${toneFor(selected.loader)}` : "tone-unknown",
            running && "is-running",
          )}
          {...tileAttrs("launch")}
        >
          <div className="wall-tile-art" aria-hidden="true">
            <img className="wall-tile-wallpaper" src={wallpaper(0)} alt="" />
            <span className="wall-grid" />
            <CreeperMark size={196} muted className="wall-mark" />
            <span className="wall-version-watermark">
              {selected
                ? bigVersion(selected.inheritsFrom || selected.displayName || selected.id)
                : "—"}
            </span>
          </div>
          <div className="wall-top">
            <span className="wall-kicker">启动游戏</span>
            <div className="wall-badges">
              {running ? (
                <span className="wall-live"><span />运行中</span>
              ) : (
                <span className="wall-badge is-soft">{status}</span>
              )}
            </div>
          </div>

          <div className="wall-hero-info">
            <span className={cx("wall-hero-state", game.running && "is-live")}>
              <i />
              {heroState}
            </span>
            <strong>{account?.username ?? "Minecraft"}</strong>
            <em>
              {account
                ? accountKindLabel(account.kind)
                : "选择账户，然后出发"}
            </em>
          </div>

          <div className="wall-launch-bottom">
            <div className="wall-version-copy">
              <span className="wall-kicker">当前版本</span>
              <strong>{title}</strong>
            </div>
            <button type="button" className="wall-launch-button" onClick={startGame} disabled={game.launching}>
              <Play size={16} fill="currentColor" />
              {!account ? "创建账户" : running ? "回到游戏" : game.launching ? "正在启动…" : "启动游戏"}
            </button>
          </div>
        </article>

        <button
          type="button"
          className={cx("wall-tile wall-instance", selected ? `tone-${toneFor(selected.loader)}` : "tone-unknown")}
          onClick={() => navigate("versions")}
          {...tileAttrs("instance")}
        >
          <div className="wall-tile-art" aria-hidden="true">
            <img className="wall-tile-wallpaper" src={wallpaper(1)} alt="" />
            <CreeperMark size={132} muted className="wall-mark" />
            <span className="wall-version-watermark">
              {selected ? bigVersion(selected.inheritsFrom || selected.displayName || selected.id) : "—"}
            </span>
          </div>
          <div className="wall-top">
            <span className="wall-kicker">当前实例</span>
            <ArrowUpRight size={14} />
          </div>
          <div className="wall-instance-copy">
            <strong>{title}</strong>
            <span>{selected ? `${selected.loader.toUpperCase()} · Java ${selected.javaMajor ?? "自动"}` : "选择或安装一个版本"}</span>
          </div>
        </button>

        <button
          type="button"
          className="wall-tile wall-world tone-world"
          onClick={startGame}
          {...tileAttrs("world")}
        >
          <div className="wall-tile-art" aria-hidden="true">
            <img className="wall-tile-wallpaper" src={wallpaper(2)} alt="" />
            <span className="wall-grid" />
            <CreeperMark size={150} muted className="wall-mark" />
          </div>
          <div className="wall-top">
            <span className="wall-kicker">世界</span>
            <ArrowUpRight size={14} />
          </div>
          <div className="wall-world-copy">
            <strong>进入世界</strong>
            <span>{title}</span>
            <small>{running ? "游戏正在运行" : "点击直接启动当前实例"}</small>
          </div>
        </button>

        <button
          type="button"
          className="wall-tile wall-feature tone-mods"
          onClick={() => navigate("mods")}
          {...tileAttrs("mods")}
        >
          <img className="wall-tile-wallpaper" src={wallpaper(3)} alt="" />
          <div className="wall-top">
            <span className="wall-kicker">内容</span>
            <ArrowUpRight size={14} />
          </div>
          <div className="wall-feature-copy">
            <span className="wall-feature-icon"><Package size={18} /></span>
            <strong>模组</strong>
            <em className={cx(boot.mods.length === 0 && "is-zero")}>{boot.mods.length}</em>
            <span>个内容 · 依赖检查</span>
          </div>
        </button>

        <button
          type="button"
          className="wall-tile wall-feature tone-downloads"
          onClick={() => navigate("downloads")}
          {...tileAttrs("downloads")}
        >
          <img className="wall-tile-wallpaper" src={wallpaper(4)} alt="" />
          <div className="wall-top">
            <span className="wall-kicker">获取</span>
            <ArrowUpRight size={14} />
          </div>
          <div className="wall-feature-copy">
            <span className="wall-feature-icon"><Download size={18} /></span>
            <strong>下载</strong>
            <em className={cx(!boot.activeInstall && "is-zero")}>{boot.activeInstall ? "1" : "0"}</em>
            <span>{boot.activeInstall?.label ?? "版本与整合包"}</span>
          </div>
        </button>

        <button
          type="button"
          className="wall-tile wall-feature tone-versions"
          onClick={() => navigate("versions")}
          {...tileAttrs("versions")}
        >
          <img className="wall-tile-wallpaper" src={wallpaper(5)} alt="" />
          <div className="wall-top">
            <span className="wall-kicker">实例</span>
            <ArrowUpRight size={14} />
          </div>
          <div className="wall-feature-copy">
            <span className="wall-feature-icon"><Layers size={18} /></span>
            <strong>版本</strong>
            <em>{boot.versions.length}</em>
            <span>个已安装 · {selected?.loader ?? "—"}</span>
          </div>
        </button>

        <button
          type="button"
          className="wall-tile wall-feature tone-backups"
          onClick={() => navigate("backups")}
          {...tileAttrs("backups")}
        >
          <img className="wall-tile-wallpaper" src={wallpaper(6)} alt="" />
          <div className="wall-top">
            <span className="wall-kicker">安全</span>
            <ArrowUpRight size={14} />
          </div>
          <div className="wall-feature-copy">
            <span className="wall-feature-icon"><Archive size={18} /></span>
            <strong>备份</strong>
            <em className={cx(boot.backups.length === 0 && "is-zero")}>{boot.backups.length}</em>
            <span>{boot.backups[0] ? `最近 ${formatRelative(boot.backups[0].createdAt)}` : "还没有快照"}</span>
          </div>
        </button>

        <button
          type="button"
          className="wall-tile wall-feature tone-account"
          onClick={() => setAccountDialogOpen(true)}
          {...tileAttrs("account")}
        >
          <img className="wall-tile-wallpaper" src={wallpaper(7)} alt="" />
          <div className="wall-top">
            <span className="wall-kicker">身份</span>
            <ArrowUpRight size={14} />
          </div>
          <div className="wall-feature-copy">
            {skin ? <SkinHead skin={skin} size={38} label={account?.username ?? "玩家"} /> : <span className="wall-feature-icon"><UserRound size={18} /></span>}
            <strong>账户</strong>
            <em className={cx("is-text", !account && "is-empty")}>
              {account?.username ?? "未选择"}
            </em>
            <span>{account ? accountKindLabel(account.kind) : "添加账户"}</span>
          </div>
        </button>

        <button
          type="button"
          className="wall-tile wall-feature tone-settings"
          onClick={() => navigate("settings")}
          {...tileAttrs("settings")}
        >
          <img className="wall-tile-wallpaper" src={wallpaper(8)} alt="" />
          <div className="wall-top">
            <span className="wall-kicker">调校</span>
            <ArrowUpRight size={14} />
          </div>
          <div className="wall-feature-copy">
            <span className="wall-feature-icon"><Settings2 size={18} /></span>
            <strong>设置</strong>
            <em className="is-text">{accent.label}</em>
            <span>外观 · Java · 内存</span>
          </div>
        </button>

        <button
          type="button"
          className="wall-tile wall-update tone-update"
          onClick={() => navigate("settings")}
          {...tileAttrs("update")}
        >
          <img className="wall-tile-wallpaper" src={wallpaper(9)} alt="" />
          <div className="wall-top">
            <span className="wall-kicker">启动器</span>
            <ArrowUpRight size={14} />
          </div>
          <div className="wall-feature-copy">
            <span className="wall-feature-icon"><RefreshCw size={18} /></span>
            <strong>更新与设置</strong>
            <em className="is-text">v0.1.1</em>
            <span>当前版本 · 外观 / Java / 内存</span>
          </div>
        </button>

        <button
          type="button"
          className="wall-tile wall-add"
          onClick={() => navigate("downloads")}
          {...tileAttrs("install")}
        >
          <span className="wall-add-icon"><Plus size={18} /></span>
          <strong>安装版本</strong>
          <span>把新世界放上墙</span>
        </button>
      </div>
    </div>
  );
}
