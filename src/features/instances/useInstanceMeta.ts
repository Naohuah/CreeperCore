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
    void Promise.all(
      ids.map(async (versionId): Promise<[string, InstanceMeta]> => {
        try {
          const [mods, entries] = await Promise.all([
            api.listMods(versionId),
            api.listInstanceEntries(versionId, "saves"),
          ]);
          return [
            versionId,
            {
              mods: mods.length,
              saves: entries.filter((entry) => entry.isDir).length,
              loading: false,
              error: null,
            },
          ];
        } catch (error) {
          return [
            versionId,
            { mods: null, saves: null, loading: false, error: errorMessage(error) },
          ];
        }
      }),
    ).then((pairs) => {
      if (active) setMeta(Object.fromEntries(pairs));
    });
    return () => {
      active = false;
    };
  }, [key]);

  return meta;
}
