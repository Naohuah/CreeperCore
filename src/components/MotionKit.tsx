import type { Transition } from "framer-motion";

/** Shared spring physics curves for desktop transitions and tab indicators. */
export const SPRING_SNAPPY: Transition = {
  type: "spring",
  stiffness: 460,
  damping: 34,
  mass: 0.82,
};

export const SPRING_FLUID: Transition = {
  type: "spring",
  stiffness: 320,
  damping: 30,
  mass: 0.9,
};

export const EASE_FLUID = [0.16, 1, 0.3, 1] as const;
