import { useEffect, useState } from "react";
import { api } from "./bridge";

let coverPromise: Promise<Record<string, string>> | null = null;

export function useInstanceCovers(): Record<string, string> {
  const [covers, setCovers] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!coverPromise) {
      coverPromise = api
        .instanceCovers()
        .then((items) =>
          Object.fromEntries(items.map((item) => [item.versionId, item.dataUrl])),
        )
        .catch(() => ({}));
    }
    let active = true;
    void coverPromise.then((result) => {
      if (active) setCovers(result);
    });
    return () => {
      active = false;
    };
  }, []);

  return covers;
}
