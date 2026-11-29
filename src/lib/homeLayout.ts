export type HomeWidgetId = "identity" | "launch" | "status" | "instance";

export interface HomeBox {
  x: number;
  y: number;
  w: number;
}

export type HomeLayout = Record<HomeWidgetId, HomeBox>;

export const DEFAULT_HOME_LAYOUT: HomeLayout = {
  identity: { x: 36, y: 9, w: 28 },
  launch: { x: 34, y: 37, w: 32 },
  status: { x: 38, y: 52, w: 24 },
  instance: { x: 27, y: 63, w: 46 },
};

export function clampHomeBox(box: HomeBox): HomeBox {
  return {
    x: Math.max(2, Math.min(98 - box.w, box.x)),
    y: Math.max(2, Math.min(95, box.y)),
    w: Math.max(18, Math.min(70, box.w)),
  };
}

export function readHomeLayout(value: unknown): HomeLayout {
  const source =
    value && typeof value === "object" ? (value as Partial<Record<HomeWidgetId, HomeBox>>) : {};
  const result = { ...DEFAULT_HOME_LAYOUT };
  (Object.keys(DEFAULT_HOME_LAYOUT) as HomeWidgetId[]).forEach((id) => {
    const box = source[id];
    if (
      box &&
      Number.isFinite(box.x) &&
      Number.isFinite(box.y) &&
      Number.isFinite(box.w)
    ) {
      result[id] = clampHomeBox(box);
    }
  });
  return result;
}
