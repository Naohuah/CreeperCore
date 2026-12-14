import { useEffect, useState } from "react";

import { api } from "../../lib/bridge";
import { errorMessage } from "../../lib/format";

export interface InstanceMeta {
  mods: number | null;
  saves: number | null;
  loading: boolean;
  error: string | null;
}

export type InstanceMetaMap = Record<string, InstanceMeta>;

function loadingMap(versionIds: string[]): InstanceMetaMap {
  return Object.fromEntries(
    versionIds.map((id) => [id, { mods: null, saves: null, loading: true, error: null }]),
  );
}

/** Mods / saves counts per instance. Failures degrade to “统计不可用”, never block the page. */
export function useInstanceMeta(versionIds: string[]): InstanceMetaMap {
  const key = versionIds.join("|");
  const [meta, setMeta] = useState<InstanceMetaMap>(() => loadingMap(versionIds));

  useEffect(() => {
    let active = true;
    const ids = key ? key.split("|") : [];
    if (ids.length === 0) {
      setMeta({});
      return;
    }
    setMeta(loadingMap(ids));
    void api
      .getInstancesMeta(ids)
      .then((counts) => {
        if (!active) return;
        const next: InstanceMetaMap = {};
        for (const id of ids) {
          const entry = counts[id];
          next[id] = {
            mods: entry?.mods ?? 0,
            saves: entry?.saves ?? 0,
            loading: false,
            error: null,
          };
        }
        setMeta(next);
      })
      .catch((error) => {
        if (!active) return;
        const message = errorMessage(error);
        setMeta(
          Object.fromEntries(
            ids.map((id) => [
              id,
              { mods: null, saves: null, loading: false, error: message },
            ]),
          ),
        );
      });
    return () => {
      active = false;
    };
  }, [key]);

  return meta;
}
