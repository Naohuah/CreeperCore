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

function initial(loader: string | null | undefined, versionId: string): string {
  switch (loader) {
    case "fabric":
      return "F";
    case "quilt":
      return "Q";
    case "forge":
      return "F";
    case "neoforge":
      return "N";
    default:
      return versionId.replace(/^.*?(\d+(?:\.\d+)*)$/, "$1").slice(0, 2) || "M";
  }
}

function loaderHue(loader: string | null | undefined): number {
  switch (loader) {
    case "fabric":
      return 42;
    case "quilt":
      return 272;
    case "forge":
      return 232;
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
  const hue = loaderHue(loader) + ((seed % 17) - 8);
  const art = useMemo(() => {
    const random = pseudos(seed);
    const stars = Array.from({ length: 14 }, () => ({
      x: Math.floor(random() * 16),
      y: Math.floor(random() * 5),
      opacity: 0.05 + random() * 0.12,
      size: random() > 0.78 ? 1.4 : 0.7,
    }));
    const terrain: Array<{ x: number; y: number; opacity: number; tall: boolean }> = [];
    let height = 6;
    for (let x = 0; x < 16; x += 1) {
      if (random() > 0.55) height = Math.min(8, Math.max(4, height + (random() > 0.5 ? 1 : -1)));
      for (let y = height; y < 9; y += 1) {
        terrain.push({ x, y, opacity: 0.04 + random() * 0.08, tall: y === height });
      }
    }
    return { stars, terrain };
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
          background: `linear-gradient(142deg, hsl(${hue} 34% 22%) 0%, hsl(${(hue + 42) % 360} 32% 12%) 58%, hsl(${(hue + 18) % 360} 36% 8%) 100%)`,
        }}
      />
      <div className={styles.glow} />
      {coverUrl ? (
        <img className={styles.coverImage} src={coverUrl} alt="" />
      ) : (
        <>
          <div className={styles.dotGrid} />
          <svg className={styles.pattern} viewBox="0 0 16 9" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
            {art.stars.map((star, index) => (
              <rect key={`s-${index}`} x={star.x} y={star.y} width={star.size} height={star.size} fill="#ffffff" opacity={star.opacity} />
            ))}
            {art.terrain.map((tile, index) => (
              <rect
                key={`t-${index}`}
                x={tile.x}
                y={tile.y}
                width="1"
                height="1"
                fill={index % 17 === 0 ? accent : "#ffffff"}
                opacity={index % 17 === 0 ? 0.12 : tile.tall ? tile.opacity * 1.9 : tile.opacity}
              />
            ))}
            <circle cx="12.2" cy="2.4" r="1.25" fill={accent} opacity="0.5" />
            <rect x="10.2" y="1.1" width="1.6" height="1.6" fill={accent} opacity="0.42" />
            <rect x="12.4" y="3.1" width="1" height="1" fill={accent} opacity="0.26" />
            <rect x="2.1" y="2.4" width="1" height="1" fill="#ffffff" opacity="0.09" />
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
  return (
    <span
      className={cx(styles.icon, className)}
      style={{ width: size, height: size, borderRadius: Math.max(7, Math.round(size * 0.18)) }}
    >
      <InstanceCover versionId={versionId} loader={loader} coverUrl={coverUrl} style={{ position: "absolute", inset: 0 }}>
        <span className={styles.iconLabel} style={{ fontSize: Math.max(11, Math.round(size * 0.3)) }}>
          {initial(loader, versionId)}
        </span>
      </InstanceCover>
    </span>
  );
}