import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from "react";

export type PopoverAlign = "start" | "end";

export interface AnchoredPopover<T extends HTMLElement = HTMLElement> {
  triggerRef: RefObject<T | null>;
  panelRef: RefObject<HTMLDivElement | null>;
  style: CSSProperties;
}

/**
 * Positions a fixed-position popover panel against a trigger. Renders upward
 * when the viewport below is too tight, and clamps horizontally inside the
 * window. Dismisses on outside mousedown and Escape.
 */
export function useAnchoredPopover<T extends HTMLElement = HTMLElement>(
  open: boolean,
  setOpen: (open: boolean) => void,
  align: PopoverAlign = "start",
  desiredHeight = 320,
): AnchoredPopover<T> {
  const triggerRef = useRef<T | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [style, setStyle] = useState<CSSProperties>({});

  useLayoutEffect(() => {
    if (!open) return;
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 12;
    const spaceBelow = vh - rect.bottom - margin;
    const spaceAbove = rect.top - margin;
    const openUp = spaceBelow < Math.min(desiredHeight, 220) && spaceAbove > spaceBelow;
    const maxHeight = Math.max(140, Math.min(desiredHeight, openUp ? spaceAbove : spaceBelow));

    let left = align === "end" ? rect.right - rect.width : rect.left;
    if (align === "end") {
      left = rect.right - Math.max(rect.width, 200);
    }
    if (left + 240 > vw - margin) left = vw - margin - 240;
    if (left < margin) left = margin;

    setStyle({
      position: "fixed",
      left,
      top: openUp ? undefined : rect.bottom + 6,
      bottom: openUp ? vh - rect.top + 6 : undefined,
      minWidth: Math.max(rect.width, 160),
      maxHeight,
      zIndex: 70,
    });
  }, [open, align, desiredHeight]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (panelRef.current?.contains(target)) return;
      if (triggerRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [open, setOpen]);

  return { triggerRef, panelRef, style };
}
