export type HomeWidgetId = "identity" | "launch" | "status" | "instance";
export type HomeWidgetSize = "compact" | "wide";

export interface HomeLayout {
  order: HomeWidgetId[];
  sizes: Record<HomeWidgetId, HomeWidgetSize>;
  hidden: HomeWidgetId[];
}

export const HOME_WIDGET_IDS: HomeWidgetId[] = [
  "identity",
  "launch",
  "status",
  "instance",
];

export const DEFAULT_HOME_LAYOUT: HomeLayout = {
  order: ["identity", "launch", "status", "instance"],
  sizes: {
    identity: "compact",
    launch: "compact",
    status: "compact",
    instance: "wide",
  },
  hidden: [],
};

export function readHomeLayout(value: unknown): HomeLayout {
  if (!value || typeof value !== "object") return DEFAULT_HOME_LAYOUT;
  const source = value as {
    order?: unknown;
    sizes?: unknown;
    hidden?: unknown;
  };

  const order = Array.isArray(source.order)
    ? source.order.filter((id): id is HomeWidgetId =>
        HOME_WIDGET_IDS.includes(id as HomeWidgetId),
      )
    : [];
  for (const id of HOME_WIDGET_IDS) {
    if (!order.includes(id)) order.push(id);
  }

  const sizes = { ...DEFAULT_HOME_LAYOUT.sizes };
  if (source.sizes && typeof source.sizes === "object") {
    for (const id of HOME_WIDGET_IDS) {
      const size = (source.sizes as Record<string, unknown>)[id];
      if (size === "wide" || size === "compact") sizes[id] = size;
    }
  }

  const hidden = Array.isArray(source.hidden)
    ? source.hidden.filter((id): id is HomeWidgetId =>
        HOME_WIDGET_IDS.includes(id as HomeWidgetId),
      )
    : [];

  return { order, sizes, hidden };
}
