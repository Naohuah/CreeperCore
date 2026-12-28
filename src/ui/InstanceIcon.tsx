import { useMemo, type CSSProperties, type ReactNode } from "react";

import { cx } from "../lib/format";
import styles from "./InstanceIcon.module.css";

function hashString(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function pseudos(seed: number) {
  let state = seed || 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 4294967295;
  };
}

function loaderHue(loader: string | null | undefined): number {
  switch (loader) {
    case "fabric":
      return 38;
    case "quilt":
      return 274;
    case "forge":
      return 228;
    case "neoforge":
      return 22;
    default:
      return 142;
  }
}

function loaderColor(loader: string | null | undefined): string {
  switch (loader) {
    case "fabric":
      return "var(--loader-fabric)";
    case "quilt":
      return "var(--loader-quilt)";
    case "forge":
      return "var(--loader-forge)";
    case "neoforge":
      return "var(--loader-neoforge)";
    default:
      return "var(--loader-vanilla)";
  }
}

/**
 * Bespoke crisp vector emblems for every Minecraft loader.
 * Replaces plain text letters ("F", "Fg", "NF") with balanced geometric marks.
 */
function LoaderBadgeGlyph({ loader }: { loader?: string | null }) {
  switch (loader) {
    case "fabric":
      // Stylized woven parchment scroll
      return (
        <svg viewBox="0 0 20 20" width="58%" height="58%" aria-hidden="true">
          <path
            d="M5.2 4.2h8.6a2 2 0 0 1 2 2v1.6a1.4 1.4 0 0 1-1.4 1.4h-1.2v5.4a1.6 1.6 0 0 1-1.6 1.6H5.6a1.8 1.8 0 0 1-1.8-1.8V6a1.8 1.8 0 0 1 1.4-1.8Z"
            fill="currentColor"
            fillOpacity="0.18"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <path
            d="M6.8 8.2h4.2M6.8 11.4h3.2M13.2 9.2V6a1.8 1.8 0 0 0-1.8-1.8"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        </svg>
      );
    case "forge":
      // Classic blacksmith anvil mark
      return (
        <svg viewBox="0 0 20 20" width="58%" height="58%" aria-hidden="true">
          <path
            d="M2.8 6.4h14.4v1.8c0 1.7-1.4 3.1-3.2 3.1h-.8l1.6 3.5H5.2l1.6-3.5H6c-1.8 0-3.2-1.4-3.2-3.1V6.4Z"
            fill="currentColor"
            fillOpacity="0.2"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <path
            d="M4.2 15.2h11.6"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </svg>
      );
    case "neoforge":
      // Geometric fox crest & spark
      return (
        <svg viewBox="0 0 20 20" width="58%" height="58%" aria-hidden="true">
          <path
            d="M4 4.4l3.3 2.7h5.4L16 4.4l-.8 7.1L10 16.2l-5.2-4.7L4 4.4Z"
            fill="currentColor"
            fillOpacity="0.2"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <path
            d="M7.6 10.6l2.4 2.1 2.4-2.1"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.45"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case "quilt":
      // Interlocking 4-patch diamond mosaic
      return (
        <svg viewBox="0 0 20 20" width="58%" height="58%" aria-hidden="true">
          <rect
            x="4"
            y="4"
            width="5.2"
            height="5.2"
            rx="1.3"
            fill="currentColor"
            fillOpacity="0.24"
            stroke="currentColor"
            strokeWidth="1.4"
          />
          <rect
            x="10.8"
            y="4"
            width="5.2"
            height="5.2"
            rx="1.3"
            fill="currentColor"
            fillOpacity="0.12"
            stroke="currentColor"
            strokeWidth="1.4"
          />
          <rect
            x="4"
            y="10.8"
            width="5.2"
            height="5.2"
            rx="1.3"
            fill="currentColor"
            fillOpacity="0.12"
            stroke="currentColor"
            strokeWidth="1.4"
          />
          <rect
            x="10.8"
            y="10.8"
            width="5.2"
            height="5.2"
            rx="1.3"
            fill="currentColor"
            fillOpacity="0.28"
            stroke="currentColor"
            strokeWidth="1.4"
          />
        </svg>
      );
    default:
      // Vanilla isometric faceted cube
      return (
        <svg viewBox="0 0 20 20" width="58%" height="58%" aria-hidden="true">
          <path
            d="M10 2.6L16.4 6.2v7.6L10 17.4 3.6 13.8V6.2L10 2.6Z"
            fill="currentColor"
            fillOpacity="0.18"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <path
            d="M3.8 6.4L10 10l6.2-3.6M10 10v7.2"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
        </svg>
      );
  }
}

export function InstanceCover({
  versionId,
  loader,
  coverUrl,
  className,
  children,
  style,
}: {
  versionId: string;
  loader?: string | null;
  coverUrl?: string | null;
  className?: string;
  children?: ReactNode;
  style?: CSSProperties;
}) {
  const seed = useMemo(() => hashString(versionId), [versionId]);
  const hue = loaderHue(loader) + ((seed % 15) - 7);
  const art = useMemo(() => {
    const random = pseudos(seed);
    const stars = Array.from({ length: 10 }, () => ({
      x: Math.floor(random() * 24),
      y: Math.floor(random() * 6),
      opacity: 0.08 + random() * 0.14,
      size: random() > 0.76 ? 0.9 : 0.6,
    }));
    const backHills: Array<{ x: number; y: number; h: number; opacity: number }> = [];
    const frontHills: Array<{ x: number; y: number; h: number; opacity: number }> = [];
    let backY = 7;
    let frontY = 9;
    for (let x = 0; x < 24; x += 1) {
      if (random() > 0.5) backY = Math.min(10, Math.max(5, backY + (random() > 0.5 ? 1 : -1)));
      if (random() > 0.52) frontY = Math.min(12, Math.max(7, frontY + (random() > 0.5 ? 1 : -1)));
      backHills.push({ x, y: backY, h: 14 - backY, opacity: 0.09 + random() * 0.05 });
      frontHills.push({ x, y: frontY, h: 14 - frontY, opacity: 0.16 + random() * 0.08 });
    }
    return { stars, backHills, frontHills };
  }, [seed]);
  const accent = loaderColor(loader);

  return (
    <div
      className={cx(styles.cover, className)}
      style={{ ...style, "--cover-accent": accent } as CSSProperties}
    >
      <div
        className={styles.base}
        style={{
          background: `linear-gradient(148deg, hsl(${hue} 28% 24%) 0%, hsl(${(hue + 22) % 360} 24% 16%) 58%, hsl(${(hue + 10) % 360} 22% 11%) 100%)`,
        }}
      />
      <div className={styles.glow} />
      {coverUrl ? (
        <img className={styles.coverImage} src={coverUrl} alt="" />
      ) : (
        <svg
          className={styles.pattern}
          viewBox="0 0 24 14"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {art.stars.map((star, index) => (
            <rect
              key={`s-${index}`}
              x={star.x}
              y={star.y}
              width={star.size}
              height={star.size}
              fill="currentColor"
              opacity={star.opacity}
            />
          ))}
          {art.backHills.map((col, index) => (
            <rect
              key={`b-${index}`}
              x={col.x}
              y={col.y}
              width={1.04}
              height={col.h}
              fill="currentColor"
              opacity={col.opacity}
            />
          ))}
          {art.frontHills.map((col, index) => (
            <rect
              key={`f-${index}`}
              x={col.x}
              y={col.y}
              width={1.04}
              height={col.h}
              fill="currentColor"
              opacity={col.opacity}
            />
          ))}
        </svg>
      )}
      <div className={styles.dotGrid} />
      <div className={styles.shade} />
      <div className={styles.vignette} />
      {children ? <div className={styles.layer}>{children}</div> : null}
    </div>
  );
}

export function InstanceIcon({
  versionId,
  loader,
  coverUrl,
  size = 40,
  className,
}: {
  versionId: string;
  loader?: string | null;
  coverUrl?: string | null;
  size?: number;
  className?: string;
}) {
  const accent = loaderColor(loader);
  const style = {
    width: size,
    height: size,
    "--icon-accent": accent,
  } as CSSProperties;

  if (coverUrl) {
    return (
      <div className={cx(styles.icon, className)} style={style} aria-hidden="true" data-version={versionId}>
        <img className={styles.coverImage} src={coverUrl} alt="" />
      </div>
    );
  }

  return (
    <div className={cx(styles.icon, className)} style={style} aria-hidden="true" data-version={versionId}>
      <span className={styles.iconLabel}>
        <LoaderBadgeGlyph loader={loader} />
      </span>
    </div>
  );
}
