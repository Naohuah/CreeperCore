import { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";

import { api } from "../../lib/bridge";
import { cx, errorMessage } from "../../lib/format";
import { useAppStore, type SettingsSectionId } from "../../store";
import { Button, Card, PageHeader, Section, Skeleton } from "../../ui";
import { SPRING_SNAPPY } from "../../components/MotionKit";
import { AboutSection } from "./sections/AboutSection";
import { AccountSection } from "./sections/AccountSection";
import { AppearanceSection } from "./sections/AppearanceSection";
import { DataSection } from "./sections/DataSection";
import { GameSection } from "./sections/GameSection";
import { JavaSection } from "./sections/JavaSection";
import { NetworkSection } from "./sections/NetworkSection";
import {
  draftEquals,
  draftFromConfig,
  hasErrors,
  toSettingsUpdate,
  validateDraft,
  type SettingsDraft,
  type SettingsErrors,
  type SettingsField,
} from "./settingsDraft";
import styles from "./Settings.module.css";

const SECTIONS: Array<{
  id: SettingsSectionId;
  label: string;
}> = [
  { id: "appearance", label: "外观" },
  { id: "game", label: "游戏与启动" },
  { id: "java", label: "Java" },
  { id: "network", label: "下载与网络" },
  { id: "data", label: "数据与存储" },
  { id: "about", label: "账户与关于" },
];

const FIELD_SECTION: Partial<Record<SettingsField, SettingsSectionId>> = {
  gameDir: "game",
  javaPath: "java",
  memoryMb: "game",
  width: "game",
  height: "game",
  downloadConcurrency: "network",
};

const SECTION_FIELDS: Record<SettingsSectionId, SettingsField[]> = {
  appearance: [],
  java: ["javaPath"],
  game: [
    "gameDir",
    "isolateVersions",
    "width",
    "height",
    "fullscreen",
    "minimizeOnLaunch",
    "closeAfterLaunch",
    "autoBackupBeforeLaunch",
    "showLogOnCrash",
    "memoryMb",
    "jvmArgs",
  ],
  network: ["downloadSource", "communitySource", "downloadConcurrency"],
  data: [],
  about: [],
};

export function SettingsPage() {
  const config = useAppStore((state) => state.boot?.config);
  const applyConfig = useAppStore((state) => state.applyConfig);
  const refresh = useAppStore((state) => state.refresh);
  const toast = useAppStore((state) => state.toast);
  const activeSection = useAppStore((state) => state.settingsSection);
  const setActiveSection = useAppStore((state) => state.setSettingsSection);

  const [form, setForm] = useState<SettingsDraft | null>(null);
  const [baseline, setBaseline] = useState<SettingsDraft | null>(null);
  const [errors, setErrors] = useState<SettingsErrors>({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const dirty = form !== null && baseline !== null && !draftEquals(form, baseline);

  useEffect(() => {
    if (!config) return;
    const next = draftFromConfig(config);
    if (!baseline) {
      setForm(next);
      setBaseline(next);
      return;
    }
    if (!dirty && !draftEquals(next, baseline)) {
      setForm(next);
      setBaseline(next);
    }
  }, [config, baseline, dirty]);

  function update<K extends keyof SettingsDraft>(key: K, value: SettingsDraft[K]) {
    setForm((current) => (current ? { ...current, [key]: value } : current));
    setErrors((current) => {
      if (!(key in current)) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
    setSaveError(null);
  }

  const discard = () => {
    if (!baseline) return;
    setForm({ ...baseline });
    setErrors({});
    setSaveError(null);
    toast("info", "已放弃未保存的修改");
  };

  const save = useCallback(async () => {
    if (!form || saving) return;
    const nextErrors = validateDraft(form);
    setErrors(nextErrors);
    if (hasErrors(nextErrors)) {
      setSaveError("有字段需要修正，请检查标记的说明");
      toast("warning", "无法保存设置", "请先修正标红的字段");
      const firstField = (Object.keys(nextErrors) as SettingsField[]).find(
        (field) => FIELD_SECTION[field] !== undefined,
      );
      const target = firstField ? FIELD_SECTION[firstField] : undefined;
      if (target) setActiveSection(target);
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      const previous = config;
      const nextConfig = await api.saveSettings(toSettingsUpdate(form));
      const nextDraft = draftFromConfig(nextConfig);
      setForm(nextDraft);
      setBaseline(nextDraft);
      setErrors({});
      applyConfig(nextConfig);
      toast(
        "success",
        "设置已保存",
        "下载与网络设置即时生效；游戏目录、Java 与启动参数在下次启动时使用",
      );
      if (previous && nextConfig.gameDir !== previous.gameDir) {
        await refresh(true);
        toast("info", "正在重新扫描实例", "游戏目录已更改，实例列表会随之更新");
      }
    } catch (err) {
      const message = errorMessage(err);
      setSaveError(message);
      toast("error", "保存设置失败", message);
    } finally {
      setSaving(false);
    }
  }, [form, saving, config, applyConfig, toast, refresh, setActiveSection]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "s") return;
      if (useAppStore.getState().accountDialogOpen) return;
      event.preventDefault();
      if (!dirty) {
        toast("info", "设置没有改动");
        return;
      }
      void save();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [dirty, save, toast]);

  const isSectionDirty = (id: SettingsSectionId) => {
    if (!form || !baseline) return false;
    return SECTION_FIELDS[id].some((field) => form[field] !== baseline[field]);
  };

  if (!form) {
    return (
      <div className={styles.page}>
        <PageHeader title="设置" description="正在读取本机配置…" />
        <div className={styles.loadingRows}>
          <Skeleton height={36} radius={10} />
          <Card padded={false} className={styles.card}>
            <div className={styles.row}>
              <div className={styles.rowCopy}>
                <Skeleton width={128} height={13} />
                <Skeleton width={300} height={10} />
              </div>
              <Skeleton width={200} height={30} radius={8} />
            </div>
          </Card>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <PageHeader title="设置" description="外观主题、Java 运行时、启动参数与存储管理。" />

      <div className={styles.tabBar} role="tablist" aria-label="设置分类">
        {SECTIONS.map((section) => {
          const active = activeSection === section.id;
          const sectionDirty = isSectionDirty(section.id);
          return (
            <button
              key={section.id}
              type="button"
              role="tab"
              aria-selected={active}
              className={cx(styles.tabBtn, active && styles.tabBtnActive)}
              onClick={() => setActiveSection(section.id)}
            >
              {active && (
                <motion.span
                  layoutId="settings-tab-active"
                  className={styles.tabIndicator}
                  transition={SPRING_SNAPPY}
                />
              )}
              <span className={styles.tabText}>{section.label}</span>
              {sectionDirty && (
                <span className={styles.tabDirty} role="img" aria-label="有未保存的修改" />
              )}
            </button>
          );
        })}
      </div>

      <div className={styles.panelWrap} key={activeSection}>
        {activeSection === "about" ? (
          <div className={styles.aboutStack}>
            <Section title="当前账户">
              <Card padded={false} className={styles.card}>
                <AccountSection />
              </Card>
            </Section>
            <Section title="关于">
              <Card padded={false} className={styles.card}>
                <AboutSection />
              </Card>
            </Section>
          </div>
        ) : (
          <Card padded={false} className={styles.card}>
            {activeSection === "appearance" && <AppearanceSection />}
            {activeSection === "game" && (
              <GameSection draft={form} update={update} errors={errors} />
            )}
            {activeSection === "java" && (
              <JavaSection draft={form} update={update} errors={errors} />
            )}
            {activeSection === "network" && (
              <NetworkSection draft={form} update={update} errors={errors} />
            )}
            {activeSection === "data" && <DataSection />}
          </Card>
        )}

        {(dirty || saving || saveError) && (
          <div
            className={cx(styles.saveBar, saveError && styles.saveBarError)}
            role="status"
            aria-live="polite"
          >
            <span className={styles.saveBarDot} aria-hidden="true" />
            <div className={styles.saveBarCopy}>
              <span className={styles.saveBarTitle}>
                {saveError ? "无法保存设置" : "有未保存的配置修改"}
              </span>
              <span className={styles.saveBarDetail}>
                {saveError ?? "按 Ctrl+S 或点击保存写入本机配置"}
              </span>
            </div>
            <div className={styles.saveBarActions}>
              <Button size="sm" variant="ghost" disabled={saving} onClick={discard}>
                放弃
              </Button>
              <Button
                size="sm"
                variant="primary"
                loading={saving}
                onClick={() => void save()}
              >
                保存更改
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
