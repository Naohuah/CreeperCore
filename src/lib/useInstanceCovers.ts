import { useEffect, useState } from "react";

import { api } from "./bridge";

const cache = new Map<string, string>();

/** Latest in-game screenshot (or world icon) per instance, as a data URL. */
export function useInstanceCovers(versionIds: string[]): Record<string, string> {
  const key = versionIds.join("|");
  const [covers, setCovers] = useState<Record<string, string>>(() =>
    Object.fromEntries(cache.entries()),
  );

  useEffect(() => {
    let active = true;
    if (versionIds.length === 0) return;
    void api
      .instanceCovers()
      .then((list) => {
        if (!active) return;
        for (const cover of list) {
          if (cover.dataUrl) cache.set(cover.versionId, cover.dataUrl);
        }
        setCovers(Object.fromEntries(cache.entries()));
      })
      .catch(() => {
        // The mock backend does not implement covers; procedural art is fine.
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return covers;
}
