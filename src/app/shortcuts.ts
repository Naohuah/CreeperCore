import { useEffect } from "react";

import { PAGES, useAppStore } from "../store";

/** Global keyboard shortcuts. Inputs keep their own typing behavior. */
export function useGlobalShortcuts(): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const state = useAppStore.getState();
      const element = event.target instanceof HTMLElement ? event.target : null;
      const typing =
        element !== null &&
        (element.tagName === "INPUT" ||
          element.tagName === "TEXTAREA" ||
          element.tagName === "SELECT" ||
          element.isContentEditable);
      const mod = event.ctrlKey || event.metaKey;

      if (mod && event.key.toLowerCase() === "k") {
        event.preventDefault();
        state.setPaletteOpen(!state.paletteOpen);
        return;
      }
      if (mod && event.key === "Enter") {
        event.preventDefault();
        if (!state.boot) return;
        if (state.game.running) state.showOverlay();
        else void state.launch();
        return;
      }
      if (mod && event.key.toLowerCase() === "b") {
        if (typing) return;
        event.preventDefault();
        state.setSidebarCollapsed(!state.sidebarCollapsed);
        return;
      }
      if (mod && /^[1-7]$/.test(event.key)) {
        if (typing) return;
        event.preventDefault();
        state.navigate(PAGES[Number(event.key) - 1]);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}