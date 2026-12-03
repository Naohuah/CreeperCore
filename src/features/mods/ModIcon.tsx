import { useState } from "react";

import { cx, modColor, modInitial } from "../../lib/format";
import type { ModInfo } from "../../lib/types";
import styles from "./ModIcon.module.css";

/** 模组图标：有 jar 内嵌图标时显示图片，否则用名称生成稳定色块。 */
export function ModIcon({
  mod,
  size = 40,
  className,
}: {
  mod: Pick<ModInfo, "name" | "icon">;
  size?: number;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const showImage = Boolean(mod.icon) && !failed;
  return (
    <span
      className={cx(styles.icon, className)}
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        borderRadius: Math.max(8, Math.round(size * 0.26)),
        fontSize: Math.round(size * 0.42),
        background: showImage
          ? undefined
          : "linear-gradient(140deg, " +
            modColor(mod.name) +
            " 0%, " +
            modColor(mod.name + "·") +
            " 100%)",
      }}
    >
      {showImage ? (
        <img
          src={mod.icon ?? ""}
          alt=""
          loading="lazy"
          draggable={false}
          onError={() => setFailed(true)}
        />
      ) : (
        modInitial(mod.name)
      )}
    </span>
  );
}
