import { memo } from "react";

import { cx } from "../lib/format";
import styles from "../features/shell/Shell.module.css";

interface StudioBackdropProps {
  hasCustomWallpaper: boolean;
  isSubpage: boolean;
}

/**
 * Pure solid-color canvas by default; renders the user's custom uploaded wallpaper
 * with smooth depth-of-field blur on subpages and theme-native blending when set.
 */
export const StudioBackdrop = memo(function StudioBackdrop({
  hasCustomWallpaper,
  isSubpage,
}: StudioBackdropProps) {
  if (!hasCustomWallpaper) return null;

  return (
    <>
      <div
        className={cx(styles.backdropLayer, isSubpage && styles.backdropSubpage)}
        aria-hidden="true"
      >
        <div className={styles.customWallpaper} />
      </div>
      <div className={styles.wallpaperDim} aria-hidden="true" />
      <div
        className={cx(styles.atmosphere, isSubpage ? styles.atmosphereSub : styles.atmosphereHome)}
        aria-hidden="true"
      />
    </>
  );
});
