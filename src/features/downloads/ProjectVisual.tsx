import { useState } from "react";

import { cx } from "../../lib/format";
import type { ModrinthHit } from "../../lib/types";
import { InstanceCover } from "../../ui";
import { initialOf, projectHue } from "./resourceMeta";
import styles from "./ProjectVisual.module.css";

export function ProjectIcon({
  title,
  projectId,
  iconUrl,
  size = 64,
  className,
}: {
  title: string;
  projectId: string;
  iconUrl?: string | null;
  size?: number;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const hue = projectHue(projectId || title);
  const showImage = Boolean(iconUrl) && !failed;
  return (
    <span
      className={cx(styles.icon, className)}
      style={{ width: size, height: size, borderRadius: Math.max(8, Math.round(size * 0.2)) }}
    >
      {showImage ? (
        <img
          src={iconUrl ?? ""}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
        />
      ) : (
        <span
          className={styles.fallback}
          style={{
            background: `linear-gradient(145deg, hsl(${hue} 42% 40%) 0%, hsl(${(hue + 46) % 360} 44% 21%) 100%)`,
            fontSize: Math.max(15, Math.round(size * 0.4)),
          }}
          aria-hidden="true"
        >
          {initialOf(title)}
        </span>
      )}
    </span>
  );
}

/** 仅当项目有真实画廊截图且加载成功时展示封面，避免无图时出现冗余大黑框。 */
export function ProjectArt({ hit, className }: { hit: ModrinthHit; className?: string }) {
  const [failed, setFailed] = useState(false);
  const gallery = hit.galleryUrl && !failed ? hit.galleryUrl : null;
  if (!gallery) return null;

  return (
    <InstanceCover
      versionId={`modrinth-${hit.projectId}`}
      coverUrl={gallery}
      className={cx(styles.art, className)}
    >
      <img
        className={styles.galleryProbe}
        src={gallery}
        alt=""
        aria-hidden="true"
        onError={() => setFailed(true)}
      />
    </InstanceCover>
  );
}
