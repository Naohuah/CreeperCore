import {
  Archive,
  Download,
  GripVertical,
  Layers3,
  Package,
  Play,
  Settings2,
  UserRound,
} from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { useAppStore } from "../store";
import { cx } from "../lib/format";
import type { PageId } from "../lib/types";

const RAIL_POSITION_KEY = "creeper-core-minimal-rail-position";
const DEFAULT_POSITION = { x: 10, y: 50 };
type RailOrientation = "vertical" | "horizontal";
type RailEdge = "left" | "right" | "top" | "bottom";

interface MinimalNavItem {
  id: PageId;
  label: string;
  icon: typeof Play;
}

const NAV: MinimalNavItem[] = [
  { id: "launch", label: "启动", icon: Play },
  { id: "versions", label: "版本", icon: Layers3 },
  { id: "downloads", label: "下载", icon: Download },
  { id: "mods", label: "模组", icon: Package },
  { id: "backups", label: "备份", icon: Archive },
  { id: "settings", label: "设置", icon: Settings2 },
];

export function MinimalRail() {
  const route = useAppStore((s) => s.route);
  const navigate = useAppStore((s) => s.navigate);
  const game = useAppStore((s) => s.game);
  const setAccountDialogOpen = useAppStore((s) => s.setAccountDialogOpen);
  const railRef = useRef<HTMLElement>(null);
  const dragRef = useRef<{
    pointerId: number;
    dx: number;
    dy: number;
    startCx: number;
    startCy: number;
  } | null>(null);
  const reorientRef = useRef<{ cx: number; cy: number; edge: RailEdge } | null>(
    null,
  );
  const [position, setPosition] = useState(DEFAULT_POSITION);
  const [orientation, setOrientation] =
    useState<RailOrientation>("vertical");
  const [dragging, setDragging] = useState(false);

  const clampPosition = (x: number, y: number) => {
    const rail = railRef.current;
    const width = rail?.offsetWidth ?? 46;
    const height = rail?.offsetHeight ?? 275;
    return {
      x: Math.max(8, Math.min(x, window.innerWidth - width - 8)),
      y: Math.max(42, Math.min(y, window.innerHeight - height - 8)),
    };
  };

  const savePosition = (
    next: { x: number; y: number },
    nextOrientation: RailOrientation = orientation,
  ) => {
    try {
      localStorage.setItem(
        RAIL_POSITION_KEY,
        JSON.stringify({ ...next, orientation: nextOrientation }),
      );
    } catch {
      /* storage is optional */
    }
  };

  useEffect(() => {
    try {
      const saved = localStorage.getItem(RAIL_POSITION_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as {
          x?: number;
          y?: number;
          orientation?: RailOrientation;
        };
        if (typeof parsed.x === "number" && typeof parsed.y === "number") {
          setOrientation(
            parsed.orientation === "horizontal" ? "horizontal" : "vertical",
          );
          setPosition(clampPosition(parsed.x, parsed.y));
        }
      }
    } catch {
      /* ignore invalid position */
    }
    const onResize = () =>
      setPosition((current) => clampPosition(current.x, current.y));
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
    // The measurement is stable; only restore/clamp once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const dockPosition = (
    edge: RailEdge,
    cx: number,
    cy: number,
    width: number,
    height: number,
  ) => {
    if (edge === "left" || edge === "right") {
      return {
        x: edge === "left" ? 8 : window.innerWidth - width - 8,
        y: Math.max(42, Math.min(cy - height / 2, window.innerHeight - height - 8)),
      };
    }
    return {
      x: Math.max(8, Math.min(cx - width / 2, window.innerWidth - width - 8)),
      y: edge === "top" ? 42 : window.innerHeight - height - 8,
    };
  };

  useEffect(() => {
    const rail = railRef.current;
    if (!rail) return;
    const width = rail.offsetWidth;
    const height = rail.offsetHeight;
    const target = reorientRef.current;
    if (!target) {
      setPosition((current) => clampPosition(current.x, current.y));
      return;
    }
    const next = dockPosition(
      target.edge,
      target.cx,
      target.cy,
      width,
      height,
    );
    setPosition(next);
    savePosition(next, orientation);
    reorientRef.current = null;
    // Re-measure after the orientation changes; dock on the requested edge.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orientation]);

  const onDragStart = (event: ReactPointerEvent<HTMLButtonElement>) => {
    event.preventDefault();
    const rail = railRef.current;
    if (!rail) return;
    const rect = rail.getBoundingClientRect();
    dragRef.current = {
      pointerId: event.pointerId,
      dx: event.clientX - rect.left,
      dy: event.clientY - rect.top,
      startCx: rect.left + rect.width / 2,
      startCy: rect.top + rect.height / 2,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
  };

  const onDragMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    setPosition(
      clampPosition(event.clientX - drag.dx, event.clientY - drag.dy),
    );
  };

  const onDragEnd = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    dragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setDragging(false);

    const rail = railRef.current;
    if (!rail) return;
    const rect = rail.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    // Lower half docks horizontally on the bottom edge; sides dock vertically.
    const shouldBeHorizontal =
      cy < window.innerHeight * 0.3 || cy > window.innerHeight * 0.55;
    const edge: RailEdge = shouldBeHorizontal
      ? cy < window.innerHeight / 2
        ? "top"
        : "bottom"
      : cx < window.innerWidth / 2
        ? "left"
        : "right";
    const nextOrientation: RailOrientation = shouldBeHorizontal
      ? "horizontal"
      : "vertical";

    if (nextOrientation !== orientation) {
      reorientRef.current = { cx, cy, edge };
      setOrientation(nextOrientation);
    } else {
      const next = dockPosition(
        edge,
        cx,
        cy,
        rail.offsetWidth,
        rail.offsetHeight,
      );
      setPosition(next);
      savePosition(next, orientation);
    }
  };

  const resetPosition = () => {
    setPosition(DEFAULT_POSITION);
    setOrientation("vertical");
    savePosition(DEFAULT_POSITION, "vertical");
  };

  return (
    <nav
      ref={railRef}
      className={cx(
        "minimal-rail",
        orientation === "horizontal" && "is-horizontal",
        dragging && "is-dragging",
      )}
      style={{ left: position.x, top: position.y }}
      aria-label="极简导航"
    >
      <button
        type="button"
        className="minimal-rail-grip"
        title="拖动导航 · 双击复位"
        aria-label="拖动极简导航，双击恢复默认位置"
        onPointerDown={onDragStart}
        onPointerMove={onDragMove}
        onPointerUp={onDragEnd}
        onPointerCancel={onDragEnd}
        onDoubleClick={resetPosition}
      >
        <GripVertical size={13} strokeWidth={2} />
      </button>
      {NAV.map((item) => {
        const Icon = item.icon;
        const active = route === item.id;
        return (
          <button
            key={item.id}
            type="button"
            className={cx("minimal-rail-button", active && "is-active")}
            onClick={() => navigate(item.id)}
            title={item.label}
            aria-label={item.label}
            aria-current={active ? "page" : undefined}
          >
            <Icon size={15} strokeWidth={1.8} />
            {item.id === "launch" && game.running && <i className="minimal-live-dot" />}
          </button>
        );
      })}
      <span className="minimal-rail-divider" />
      <button
        type="button"
        className="minimal-rail-button"
        onClick={() => setAccountDialogOpen(true)}
        title="账户"
        aria-label="账户"
      >
        <UserRound size={15} strokeWidth={1.8} />
      </button>
    </nav>
  );
}
