import { create } from "zustand";

import { createBootSlice } from "./bootSlice";
import { createGameSlice } from "./gameSlice";
import { createTaskSlice } from "./taskSlice";
import type { AppStore } from "./types";
import { createUiSlice } from "./uiSlice";

export * from "./types";

export const useAppStore = create<AppStore>()((...args) => ({
  ...createUiSlice(...args),
  ...createBootSlice(...args),
  ...createTaskSlice(...args),
  ...createGameSlice(...args),
}));
