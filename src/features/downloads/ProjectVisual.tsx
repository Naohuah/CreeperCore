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
      style={{ width: size, height: size, borderRadius: Math.max(9, Math.round(size * 0.22)) }}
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

/** 程序化项目封面：有画廊图用画廊图，否则生成稳定渐变 + 像素方块。 */
export function ProjectArt({ hit, className }: { hit: ModrinthHit; className?: string }) {
  const [failed, setFailed] = useState(false);
  const gallery = hit.galleryUrl && !failed ? hit.galleryUrl : null;
  return (
    <InstanceCover
      versionId={`modrinth-${hit.projectId}`}
      coverUrl={gallery}
      className={cx(styles.art, className)}
    >
      {!gallery && (
        <div className={styles.artCenter}>
          <ProjectIcon
            title={hit.title}
            projectId={hit.projectId}
            iconUrl={hit.iconUrl}
            size={76}
            className={styles.artIcon}
          />
          <span className={styles.artName}>{hit.title}</span>
        </div>
      )}
      {gallery && (
        <img
          className={styles.galleryProbe}
          src={gallery}
          alt=""
          aria-hidden="true"
          onError={() => setFailed(true)}
        />
      )}
    </InstanceCover>
  );
}
