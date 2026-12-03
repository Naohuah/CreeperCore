import { useEffect } from "react";

import { pageFromHash, useAppStore } from "../store";

/** Keeps the store route in sync with the URL hash. */
export function useHashRouter(): void {
  useEffect(() => {
    const sync = () => {
      const route = pageFromHash();
      if (useAppStore.getState().route !== route) {
        useAppStore.setState({ route });
      }
    };
    if (!window.location.hash) {
      window.history.replaceState(null, "", "#/home");
    }
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
}
