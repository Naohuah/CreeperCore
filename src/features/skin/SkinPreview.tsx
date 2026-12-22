import { useRef, useState } from "react";
import {
  BookmarkPlus,
  ImagePlus,
  Info,
  RotateCcw,
  Shirt,
  Undo2,
  UploadCloud,
  X,
} from "lucide-react";

import { cx } from "../../lib/format";
import type { AccountProfile } from "../../lib/types";
import { Badge, Button, Card, Switch } from "../../ui";
import { SkinViewer3D, type SkinViewerHandle } from "./SkinViewer3D";
import type { SkinStudio } from "./useSkinStudio";
import styles from "./SkinPreview.module.css";

/**
 * 左栏：3D 预览卡。画布背景与地面光晕由 CSS 提供，
 * skinview3d 只负责角色本体；无皮肤或 WebGL 不可用时保留完整的占位层。
 */
export function SkinPreview({
  account,
  studio,
  reducedMotion,
  onPickLocalSkin,
  onOpenLibrary,
}: {
  account: AccountProfile;
  studio: SkinStudio;
  reducedMotion: boolean;
  onPickLocalSkin: () => void;
  onOpenLibrary: () => void;
}) {
  const [autoRotate, setAutoRotate] = useState(false);
  const viewerHandle = useRef<SkinViewerHandle | null>(null);
  const {
    previewSkin,
    previewLabel,
    previewSource,
    previewing,
    currentSkin,
    hasLocalOverride,
    canSaveToLibrary,
    isMsa,
    busy,
  } = studio;

  const hasBusy = busy !== null;

  return (
    <Card className={styles.previewCard} padded={false}>
      <div className={styles.stage}>
        <span className={styles.stageLabel}>角色预览</span>
        {previewing && <span className={styles.stageBadge}>预览中</span>}
        <div className={cx(styles.viewport, previewSkin && styles.viewportLive)}>
          <div className={styles.standRing} aria-hidden="true" />
          {previewSkin ? (
            <SkinViewer3D
              key={account.id}
              skin={previewSkin}
              cape={studio.cape}
              autoRotate={autoRotate}
              reducedMotion={reducedMotion}
              handleRef={viewerHandle}
            />
          ) : (
            <div className={styles.stageEmpty}>
              <span className={styles.stageEmptyArt}>
                <span className={styles.stageEmptyHalo} aria-hidden="true" />
                <span className={styles.stageEmptyBadge}>
                  <Shirt size={32} strokeWidth={1.7} />
                </span>
              </span>
              <p className={styles.stageEmptyTitle}>还没有皮肤</p>
              <p className={styles.stageEmptyText}>
                导入一张 PNG，或到皮肤库挑一张。3D 预览会自动识别宽臂与细臂模型，并在离线启动时写入资源包。
              </p>
              <span className={styles.stageEmptyTags}>
                <span>64×64</span>
                <span>64×32</span>
                <span>128×128</span>
              </span>
              <div className={styles.stageEmptyActions}>
                <button
                  type="button"
                  className={styles.stageLinkButton}
                  onClick={onPickLocalSkin}
                  disabled={hasBusy}
                >
                  选择本地 PNG
                </button>
                <span className={styles.stageEmptyDot} aria-hidden="true">·</span>
                <button
                  type="button"
                  className={styles.stageLinkButton}
                  onClick={onOpenLibrary}
                  disabled={hasBusy}
                >
                  打开皮肤库
                </button>
              </div>
            </div>
          )}
          <div className={styles.stageFloor} aria-hidden="true" />
        </div>
        <div className={styles.stageBar}>
          <div className={styles.rotateControl}>
            <Switch
              checked={autoRotate}
              onChange={setAutoRotate}
              label="自动旋转预览"
              disabled={!previewSkin}
            />
            <span className={styles.rotateLabel}>自动旋转</span>
          </div>
          <div className={styles.stageBarRight}>
            <span className={styles.stageHint}>
              {previewSkin ? "拖拽旋转 · 滚轮缩放" : "导入皮肤后可自由旋转"}
            </span>
            {previewSkin && (
              <button
                type="button"
                className={styles.resetButton}
                aria-label="重置 3D 视角"
                title="重置 3D 视角"
                onClick={() => viewerHandle.current?.resetCamera()}
              >
                <RotateCcw size={14} />
              </button>
            )}
          </div>
        </div>
      </div>

      <div className={styles.previewFooter}>
        <div className={styles.previewMeta}>
          <div className={styles.previewMetaRow}>
            <span className={styles.previewName} title={previewLabel}>
              {previewLabel}
            </span>
            {previewing ? (
              <Badge tone="accent">皮肤库预览</Badge>
            ) : (
              <Badge tone={currentSkin ? "success" : "neutral"} dot>
                {currentSkin ? "当前使用" : "未设置"}
              </Badge>
            )}
            {previewing && (
              <button
                type="button"
                className={styles.previewExit}
                onClick={() => studio.selectSkin(null)}
              >
                <X size={12} />
                退出预览
              </button>
            )}
          </div>
          <p className={styles.previewSource}>{previewSource}</p>
        </div>

        {previewSkin && (
          <div className={styles.previewActions}>
            <Button
              size="sm"
              variant="secondary"
              icon={<ImagePlus size={14} />}
              onClick={onPickLocalSkin}
              loading={busy === "import-skin"}
              disabled={hasBusy && busy !== "import-skin"}
            >
              导入本地皮肤
            </Button>
            <Button
              size="sm"
              variant="ghost"
              icon={<BookmarkPlus size={14} />}
              onClick={studio.saveToLibrary}
              disabled={!canSaveToLibrary || hasBusy}
              title={!canSaveToLibrary ? "这张皮肤已经在皮肤库中" : undefined}
            >
              保存到皮肤库
            </Button>
          </div>
        )}

        {(hasLocalOverride || isMsa) && (
          <div className={styles.previewActionsSecondary}>
            {hasLocalOverride && (
              <Button
                size="sm"
                variant="ghost"
                icon={<Undo2 size={14} />}
                onClick={() => void studio.restoreOnlineSkin()}
                loading={busy === "restore-online"}
                disabled={hasBusy && busy !== "restore-online"}
              >
                恢复在线皮肤
              </Button>
            )}
            {isMsa && (
              <Button
                size="sm"
                variant="soft"
                icon={<UploadCloud size={14} />}
                onClick={studio.openUpload}
                disabled={!previewSkin || hasBusy}
              >
                上传到 Microsoft
              </Button>
            )}
          </div>
        )}

        <p className={styles.previewHint}>
          <Info size={12} />
          离线启动时会生成资源包，修改后需要重启游戏才会生效。
        </p>
      </div>
    </Card>
  );
}