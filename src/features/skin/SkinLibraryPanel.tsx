import { Check, ImagePlus, Images, Trash2 } from "lucide-react";

import { cx } from "../../lib/format";
import type { LibrarySkin } from "../../lib/skinLibrary";
import { Badge, Button, EmptyState, IconButton, SkinBody } from "../../ui";
import type { SkinStudio } from "./useSkinStudio";
import styles from "./SkinPage.module.css";

export function SkinLibraryPanel({
  studio,
  onPickFile,
}: {
  studio: SkinStudio;
  onPickFile: () => void;
}) {
  const { library, selectedId, currentSkin, busy } = studio;
  const hasBusy = busy !== null;

  return (
    <div className={styles.panel}>
      <header className={styles.panelHead}>
        <div className={styles.panelHeadCopy}>
          <h2 className={styles.panelTitle}>皮肤库</h2>
          <p className={styles.panelDesc}>
            保存在这台电脑，离线与 Microsoft 账户都能复用。已保存 {library.length} / 24 张。
          </p>
        </div>
        <Button
          size="sm"
          variant="secondary"
          icon={<ImagePlus size={14} />}
          onClick={onPickFile}
          loading={busy === "import-library"}
          disabled={hasBusy && busy !== "import-library"}
        >
          导入到皮肤库
        </Button>
      </header>

      {library.length === 0 ? (
        <div className={styles.panelEmpty}>
          <EmptyState
            compact
            art={<Images size={20} />}
            title="皮肤库还是空的"
            description="导入 64×64、64×32 或 128×128 的 PNG 皮肤，保存后会一直留在这台电脑上。"
            action={
              <Button size="sm" variant="soft" icon={<ImagePlus size={14} />} onClick={onPickFile}>
                导入第一张皮肤
              </Button>
            }
          />
        </div>
      ) : (
        <div className={styles.libraryGrid}>
          {library.map((item) => {
            const selected = item.id === selectedId;
            const applied = item.dataUrl === currentSkin;
            return (
              <SkinLibraryCard
                key={item.id}
                item={item}
                selected={selected}
                applied={applied}
                busy={busy}
                hasBusy={hasBusy}
                onSelect={() => studio.selectSkin(selected ? null : item.id)}
                onApply={() => void studio.applyLibrarySkin(item)}
                onRemove={() => void studio.removeLibrarySkin(item)}
              />
            );
          })}
        </div>
      )}

      <p className={styles.panelNote}>
        点卡片可在左侧 3D 预览中查看；点「应用」写入当前账户的皮肤。
        皮肤库最多保存 24 张，已满时请先删除不再使用的皮肤。
      </p>
    </div>
  );
}

function SkinLibraryCard({
  item,
  selected,
  applied,
  busy,
  hasBusy,
  onSelect,
  onApply,
  onRemove,
}: {
  item: LibrarySkin;
  selected: boolean;
  applied: boolean;
  busy: string | null;
  hasBusy: boolean;
  onSelect: () => void;
  onApply: () => void;
  onRemove: () => void;
}) {
  return (
    <div className={cx(styles.skinCard, selected && styles.skinCardSelected)}>
      <button
        type="button"
        className={styles.skinCardPreview}
        onClick={onSelect}
        aria-pressed={selected}
        aria-label={`预览皮肤 ${item.name}`}
        title="点击在 3D 预览中查看"
      >
        <span className={styles.skinCardGlow} aria-hidden="true" />
        <span className={styles.skinCardBody}>
          <SkinBody
            skin={item.dataUrl}
            label={item.name}
            slim={item.variant === "slim"}
            size={62}
          />
        </span>
        {applied && (
          <Badge tone="accent" className={styles.skinCardBadge}>
            当前
          </Badge>
        )}
        {selected && (
          <span className={styles.skinCardCheck} aria-hidden="true">
            <Check size={11} />
          </span>
        )}
      </button>
      <div className={styles.skinCardFoot}>
        <span className={styles.skinCardName} title={item.name}>
          {item.name}
        </span>
        <span className={styles.skinCardVariant}>
          {item.variant === "slim" ? "细臂" : "宽臂"}
        </span>
        <div className={styles.skinCardActions}>
          <Button
            size="sm"
            variant={selected ? "soft" : "secondary"}
            onClick={onApply}
            loading={busy === `apply:${item.id}`}
            disabled={hasBusy && busy !== `apply:${item.id}`}
            title="应用为当前账户皮肤"
          >
            应用
          </Button>
          <IconButton
            size="sm"
            variant="danger"
            label={`从皮肤库删除 ${item.name}`}
            icon={<Trash2 size={13} />}
            onClick={onRemove}
            disabled={hasBusy}
          />
        </div>
      </div>
    </div>
  );
}
