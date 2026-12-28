import { useRef, useState } from "react";
import { Check, Image as ImageIcon, Images, Trash2 } from "lucide-react";

import { errorMessage } from "../../../lib/format";
import {
  ACCENTS,
  THEME_LABELS,
  prepareBackground,
  type ThemeMode,
} from "../../../lib/theme";
import { useAppStore } from "../../../store";
import { Button, FieldHint, Segmented, Slider, Switch } from "../../../ui";
import { SettingsNote, SettingsRow } from "../SettingsRow";
import styles from "../Settings.module.css";

const THEME_ORDER: ThemeMode[] = ["light", "dark", "system"];

function PreviewMockup() {
  return (
    <>
      <span className={styles.themePreviewBar} />
      <span className={styles.themePreviewBody}>
        <span className={styles.themePreviewLine} />
        <span className={styles.themePreviewLine} />
        <span className={styles.themePreviewLine} />
        <span className={styles.themePreviewAccent} />
      </span>
    </>
  );
}

export function AppearanceSection() {
  const theme = useAppStore((state) => state.theme);
  const setTheme = useAppStore((state) => state.setTheme);
  const toast = useAppStore((state) => state.toast);
  const fileRef = useRef<HTMLInputElement>(null);
  const tilesRef = useRef<Partial<Record<ThemeMode, HTMLButtonElement | null>>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const chooseTheme = (mode: ThemeMode) => {
    setTheme({ mode });
  };

  const onThemeKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const index = THEME_ORDER.indexOf(theme.mode);
    let next = -1;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") next = (index + 1) % THEME_ORDER.length;
    else if (event.key === "ArrowLeft" || event.key === "ArrowUp") next = (index + THEME_ORDER.length - 1) % THEME_ORDER.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = THEME_ORDER.length - 1;
    if (next < 0) return;
    event.preventDefault();
    const mode = THEME_ORDER[next];
    chooseTheme(mode);
    tilesRef.current[mode]?.focus();
  };

  const importBackground = async (file: File | undefined) => {
    if (!file || busy) return;
    setBusy(true);
    setError(null);
    try {
      const dataUrl = await prepareBackground(file);
      setTheme({ background: dataUrl });
      toast("success", "背景已更新", "图片已在本机压缩保存，不会上传");
    } catch (err) {
      const message = errorMessage(err);
      setError(message);
      toast("error", "无法使用这张背景", message);
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  return (
    <>
      <SettingsRow
        stacked
        label="主题"
        description="纸素为纯净浅色画廊主题；曜石为中性深色主题；跟随系统会随 Windows 明暗设置切换。"
        control={
          <div
            className={styles.themeGroup}
            role="radiogroup"
            aria-label="主题模式"
            onKeyDown={onThemeKeyDown}
          >
            {THEME_ORDER.map((mode) => {
              const active = theme.mode === mode;
              return (
                <button
                  key={mode}
                  ref={(node) => {
                    tilesRef.current[mode] = node;
                  }}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  tabIndex={active ? 0 : -1}
                  className={active ? `${styles.themeTile} ${styles.themeTileActive}` : styles.themeTile}
                  onClick={() => chooseTheme(mode)}
                >
                  <span className={styles.themePreview} data-preview={mode} aria-hidden="true">
                    {mode === "system" ? (
                      <>
                        <span className={styles.themePreviewHalf} data-side="light">
                          <PreviewMockup />
                        </span>
                        <span className={styles.themePreviewHalf} data-side="dark">
                          <PreviewMockup />
                        </span>
                      </>
                    ) : (
                      <PreviewMockup />
                    )}
                  </span>
                  <span className={styles.themeLabel}>
                    {THEME_LABELS[mode]}
                    {active && <Check size={14} className={styles.themeCheck} strokeWidth={2.6} />}
                  </span>
                </button>
              );
            })}
          </div>
        }
      />

      <SettingsRow
        label="强调色"
        description="主操作、选中态与焦点环会一起变色，中性表面不受影响。"
        control={
          <div className={styles.accentRow} role="radiogroup" aria-label="强调色">
            {ACCENTS.map((preset) => {
              const active = theme.accent === preset.key;
              return (
                <button
                  key={preset.key}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  aria-label={preset.label}
                  title={preset.label}
                  className={active ? `${styles.accentSwatch} ${styles.accentSwatchActive}` : styles.accentSwatch}
                  style={{ background: preset.color }}
                  onClick={() => setTheme({ accent: preset.key })}
                >
                  {active && <Check size={14} strokeWidth={3} aria-hidden="true" />}
                </button>
              );
            })}
          </div>
        }
      />

      <SettingsRow
        label="主页布局"
        description="左下画廊停靠会让出画面上方主视觉区域，完美展示自定义壁纸；也可切回传统居中布局。"
        control={
          <Segmented
            ariaLabel="主页控制台布局"
            value={theme.dockLayout}
            onChange={(dockLayout) => setTheme({ dockLayout })}
            options={[
              { value: "corner", label: "画廊停靠" },
              { value: "center", label: "居中极简" },
            ]}
          />
        }
      />

      <SettingsRow
        stacked
        label="背景图片"
        description="桌面版会自动持久化到本地磁盘文件，不占用浏览器缓存。启用后控件自动切换高通透毛玻璃。"
        control={
          <div className={styles.backgroundRow}>
            <span className={styles.backgroundThumb}>
              {theme.background ? (
                <img src={theme.background} alt="当前背景预览" />
              ) : busy ? (
                <Images size={20} className="sl-spin" aria-label="正在处理图片" />
              ) : (
                <ImageIcon size={20} aria-hidden="true" />
              )}
            </span>
            <div className={styles.backgroundActions}>
              <div className={styles.backgroundButtons}>
                <Button
                  size="sm"
                  variant="secondary"
                  icon={<ImageIcon size={14} />}
                  loading={busy}
                  disabled={busy}
                  onClick={() => fileRef.current?.click()}
                >
                  {busy ? "正在处理…" : theme.background ? "更换图片" : "选择图片"}
                </Button>
                {theme.background && (
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={<Trash2 size={14} />}
                    disabled={busy}
                    onClick={() => {
                      setTheme({ background: null });
                      setError(null);
                      toast("info", "已恢复默认背景");
                    }}
                  >
                    清除
                  </Button>
                )}
              </div>
              <FieldHint>
                JPG / PNG / WebP，最大 12 MB；图片只保存在本机，不会上传。
              </FieldHint>
              {error && <FieldHint error>{error}</FieldHint>}
            </div>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              hidden
              onChange={(event) => void importBackground(event.target.files?.[0])}
            />
          </div>
        }
      />

      <SettingsRow
        label="背景变暗"
        description="数值越高文字越清晰；0% 会让浅色文字压在亮图上，不建议。"
        control={
          <span
            className={
              theme.background
                ? styles.controlSlider
                : `${styles.controlSlider} ${styles.controlDisabled}`
            }
          >
            <Slider
              min={0}
              max={0.75}
              step={0.05}
              value={theme.dim}
              onChange={(value) => setTheme({ dim: value })}
              label="背景变暗程度"
              format={(value) => `${Math.round(value * 100)}%`}
              disabled={!theme.background}
            />
          </span>
        }
      />

      <SettingsRow
        label="减少动效"
        description="默认跟随系统设置；开启后页面淡入、抽屉与悬浮层不再使用位移动画。"
        control={
          <Switch
            checked={theme.motion === "reduce"}
            onChange={(checked) => setTheme({ motion: checked ? "reduce" : "system" })}
            label="减少动效"
          />
        }
      />

      <div className={styles.noteBlock}>
        <SettingsNote>
          外观设置会立即生效并保存在本机，不需要点保存；它只影响启动器界面，不写入游戏配置。
        </SettingsNote>
      </div>
    </>
  );
}