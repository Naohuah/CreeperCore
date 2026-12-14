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
      return 20;
    default:
      return 140;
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

function LoaderBadgeGlyph({ loader }: { loader?: string | null }) {
  switch (loader) {
    case "fabric":
      return <span>F</span>;
    case "quilt":
      return <span>Q</span>;
    case "forge":
      return <span>Fg</span>;
    case "neoforge":
      return <span>NF</span>;
    default:
      return (
        <svg viewBox="0 0 16 16" width="52%" height="52%" aria-hidden="true">
          <path
            d="M8 1.5L14 4.8v6.4L8 14.5 2 11.2V4.8L8 1.5z"
            fill="currentColor"
            fillOpacity="0.22"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <path
            d="M2.3 5l5.7 3.2L13.7 5M8 8.2v6.1"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.25"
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
  const hue = loaderHue(loader) + ((seed % 19) - 9);
  const art = useMemo(() => {
    const random = pseudos(seed);
    const stars = Array.from({ length: 12 }, () => ({
      x: Math.floor(random() * 24),
      y: Math.floor(random() * 6),
      opacity: 0.08 + random() * 0.16,
      size: random() > 0.76 ? 1 : 0.65,
    }));
    const backHills: Array<{ x: number; y: number; h: number; opacity: number }> = [];
    const frontHills: Array<{ x: number; y: number; h: number; opacity: number }> = [];
    let backY = 7;
    let frontY = 9;
    for (let x = 0; x < 24; x += 1) {
      if (random() > 0.5) backY = Math.min(10, Math.max(5, backY + (random() > 0.5 ? 1 : -1)));
      if (random() > 0.52) frontY = Math.min(12, Math.max(7, frontY + (random() > 0.5 ? 1 : -1)));
      backHills.push({ x, y: backY, h: 14 - backY, opacity: 0.1 + random() * 0.06 });
      frontHills.push({ x, y: frontY, h: 14 - frontY, opacity: 0.18 + random() * 0.09 });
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
          background: `linear-gradient(148deg, hsl(${hue} 38% 27%) 0%, hsl(${(hue + 28) % 360} 34% 17%) 56%, hsl(${(hue + 14) % 360} 32% 11%) 100%)`,
        }}
      />
      <div className={styles.glow} />
      {coverUrl ? (
        <img className={styles.coverImage} src={coverUrl} alt="" />
      ) : (
        <>
          <div className={styles.dotGrid} />
          <svg className={styles.pattern} viewBox="0 0 24 14" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
            {art.stars.map((star, index) => (
              <rect
                key={`s-${index}`}
                x={star.x}
                y={star.y}
                width={star.size}
                height={star.size}
                fill="#ffffff"
                opacity={star.opacity}
              />
            ))}
            <circle cx="18.5" cy="3.5" r="2.2" fill={accent} opacity="0.28" />
            <circle cx="18.5" cy="3.5" r="1.2" fill="#ffffff" opacity="0.24" />
            {art.backHills.map((col, index) => (
              <rect
                key={`bh-${index}`}
                x={col.x}
                y={col.y}
                width="1.05"
                height={col.h}
                fill="#ffffff"
                opacity={col.opacity}
              />
            ))}
            {art.frontHills.map((col, index) => (
              <g key={`fh-${index}`}>
                <rect
                  x={col.x}
                  y={col.y}
                  width="1.05"
                  height={col.h}
                  fill="#07100a"
                  opacity={col.opacity + 0.16}
                />
                <rect
                  x={col.x}
                  y={col.y}
                  width="1.05"
                  height="0.65"
                  fill={accent}
                  opacity="0.34"
                />
              </g>
            ))}
          </svg>
          <div className={styles.vignette} />
        </>
      )}
      <div className={styles.shade} />
      {children && <div className={styles.layer}>{children}</div>}
    </div>
  );
}

export function InstanceIcon({
  versionId,
  loader,
  coverUrl,
  size = 44,
  className,
}: {
  versionId: string;
  loader?: string | null;
  coverUrl?: string | null;
  size?: number;
  className?: string;
}) {
  void versionId;
  const accent = loaderColor(loader);
  const fontSize =
    loader === "forge" || loader === "neoforge"
      ? Math.max(11, Math.round(size * 0.32))
      : Math.max(12, Math.round(size * 0.38));

  return (
    <span
      className={cx(styles.icon, className)}
      style={
        {
          width: size,
          height: size,
          borderRadius: Math.max(7, Math.round(size * 0.22)),
          "--icon-accent": accent,
        } as CSSProperties
      }
    >
      {coverUrl ? (
        <img className={styles.coverImage} src={coverUrl} alt="" />
      ) : (
        <span className={styles.iconLabel} style={{ fontSize }}>
          <LoaderBadgeGlyph loader={loader} />
        </span>
      )}
    </span>
  );
}
