import { useRef, useState } from "react";
import { Check, Image as ImageIcon, Images, Trash2 } from "lucide-react";

import { cx, errorMessage } from "../../../lib/format";
import {
  ACCENTS,
  AESTHETICS,
  THEME_LABELS,
  prepareBackground,
  type AestheticStyle,
  type ThemeMode,
} from "../../../lib/theme";
import { useAppStore } from "../../../store";
import { Button, FieldHint, Slider, Switch } from "../../../ui";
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

  const chooseAesthetic = (aesthetic: AestheticStyle) => {
    const preset = AESTHETICS.find((item) => item.key === aesthetic) ?? AESTHETICS[0];
    setTheme({
      aesthetic,
      mode: preset.defaultMode,
    });
  };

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
        label="界面主题"
        description="选择启动器的导航方式与整体界面风格，切换后立即生效。"
        control={
          <div className={styles.aestheticGrid} role="radiogroup" aria-label="界面主题">
            {AESTHETICS.map((preset) => {
              const active = theme.aesthetic === preset.key;
              return (
                <button
                  key={preset.key}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  className={cx(styles.aestheticCard, active && styles.aestheticCardActive)}
                  onClick={() => chooseAesthetic(preset.key)}
                >
                  <span
                    className={styles.aestheticPreview}
                    data-style={preset.key}
                    aria-hidden="true"
                  >
                    {preset.key === "liquid" && (
                      <>
                        <span className={styles.miniDock} />
                        <span className={styles.miniCapsule} />
                      </>
                    )}
                    {preset.key === "obsidian" && (
                      <>
                        <span className={styles.miniTopPill} />
                        <span className={styles.miniHeroLeft} />
                        <span className={styles.miniHeroTiles} />
                      </>
                    )}
                    {preset.key === "editorial" && (
                      <>
                        <span className={styles.miniTopLine} />
                        <span className={styles.miniEditorialBar} />
                      </>
                    )}
                    {preset.key === "compact" && (
                      <span className={styles.miniCompactFrame}>
                        <span className={styles.miniCompactBtn} />
                        <span className={styles.miniCompactBar} />
                      </span>
                    )}
                  </span>
                  <span className={styles.aestheticHead}>
                    <span className={styles.aestheticName}>{preset.name}</span>
                    {active && <Check size={14} className={styles.themeCheck} strokeWidth={2.6} />}
                  </span>
                  <span className={styles.aestheticDesc}>{preset.tagline}</span>
                </button>
              );
            })}
          </div>
        }
      />

      {theme.aesthetic !== "obsidian" && (
        <SettingsRow
          stacked
          label="明暗模式"
          description="主题 1、3、4 支持浅色、深色或跟随系统；主题 2 固定为深色风格。"
          control={
            <div
              className={styles.themeGroup}
              role="radiogroup"
              aria-label="明暗模式"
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
                    className={
                      active ? `${styles.themeTile} ${styles.themeTileActive}` : styles.themeTile
                    }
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
      )}

      <SettingsRow
        label="强调色"
        description="主按钮、选中状态与焦点环会同步切换，中性表面保持不变。"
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
                  data-swatch={preset.key}
                  className={
                    active ? `${styles.accentSwatch} ${styles.accentSwatchActive}` : styles.accentSwatch
                  }
                  style={preset.key === "ink" ? undefined : { background: preset.color }}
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
        stacked
        label="自定义壁纸"
        description="上传自己的图片作为启动器背景，图片会保存在本地，不会上传。"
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
                  {busy ? "正在处理…" : theme.background ? "更换壁纸" : "上传本地壁纸"}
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
                    清除壁纸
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
        label="壁纸微调压暗"
        description="仅在启用自定义本地壁纸时生效，可微调明暗平衡让文字更清晰。"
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
              label="壁纸压暗程度"
              format={(value) => `${Math.round(value * 100)}%`}
              disabled={!theme.background}
            />
          </span>
        }
      />

      <SettingsRow
        label="减少动效"
        description="默认跟随系统设置；开启后会关闭页面切换和导航的位移动画。"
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
          外观设置会立即生效并保存在本机，不影响 Minecraft 游戏目录或存档文件。
        </SettingsNote>
      </div>
    </>
  );
}
