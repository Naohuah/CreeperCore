import { useCallback, useEffect, useState } from "react";
import {
  Coffee,
  Database,
  Gamepad2,
  Info,
  Palette,
  Save,
  Wifi,
  type LucideIcon,
} from "lucide-react";

import { api } from "../../lib/bridge";
import { cx, errorMessage } from "../../lib/format";
import { useAppStore, type SettingsSectionId } from "../../store";
import { Button, Card, Kbd, PageHeader, Section, Skeleton } from "../../ui";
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
  title: string;
  description: string;
  icon: LucideIcon;
}> = [
  {
    id: "appearance",
    label: "外观",
    title: "外观与个性化",
    description: "主题、强调色、背景壁纸与动效偏好，修改后立即生效。",
    icon: Palette,
  },
  {
    id: "game",
    label: "游戏与启动",
    title: "游戏与启动",
    description: "全局游戏目录、版本隔离、窗口尺寸、内存分配与默认 JVM 参数。",
    icon: Gamepad2,
  },
  {
    id: "java",
    label: "Java",
    title: "Java 运行时",
    description: "自动匹配或手动指定各版本游戏所使用的 Java 环境。",
    icon: Coffee,
  },
  {
    id: "network",
    label: "下载与网络",
    title: "下载与网络",
    description: "切换游戏下载镜像源、社区资源来源与并行下载线程数。",
    icon: Wifi,
  },
  {
    id: "data",
    label: "数据与存储",
    title: "数据与存储",
    description: "打开启动器目录、游戏目录与运行日志，查看便携数据位置。",
    icon: Database,
  },
  {
    id: "about",
    label: "账户与关于",
    title: "账户与关于",
    description: "当前玩家账户概览、版本信息与开源许可声明。",
    icon: Info,
  },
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
        <PageHeader title="设置" description="正在读取本机配置与 Java 运行时…" />
        <div className={styles.loadingRows}>
          <Skeleton height={38} radius={10} />
          <Card padded={false} className={styles.card}>
            <div className={styles.row}>
              <div className={styles.rowCopy}>
                <Skeleton width={128} height={13} />
                <Skeleton width={300} height={10} />
              </div>
              <Skeleton width={200} height={30} radius={8} />
            </div>
            <div className={styles.row}>
              <div className={styles.rowCopy}>
                <Skeleton width={96} height={13} />
                <Skeleton width={240} height={10} />
              </div>
              <Skeleton width={226} height={22} radius={999} />
            </div>
          </Card>
        </div>
      </div>
    );
  }

  const currentMeta =
    SECTIONS.find((item) => item.id === activeSection) ?? SECTIONS[0];

  return (
    <div className={styles.page}>
      <PageHeader
        title="设置"
        description="个性化外观、Java 运行时、启动行为与存储管理。"
        actions={
          <span className={styles.headerMeta}>
            保存快捷键
            <span className={styles.headerMetaKbd}>
              <Kbd>Ctrl</Kbd>
              <Kbd>S</Kbd>
            </span>
          </span>
        }
      />

      <div className={styles.tabBar} role="tablist" aria-label="设置分类">
        {SECTIONS.map((section) => {
          const Icon = section.icon;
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
              <Icon size={14} className={styles.tabIcon} aria-hidden="true" />
              <span>{section.label}</span>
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
            <Section title="当前账户" description="正版与离线身份切换">
              <Card padded={false} className={styles.card}>
                <AccountSection />
              </Card>
            </Section>
            <Section title="关于苦力怕启动器" description="版本信息与开源许可">
              <Card padded={false} className={styles.card}>
                <AboutSection />
              </Card>
            </Section>
          </div>
        ) : (
          <Section title={currentMeta.title} description={currentMeta.description}>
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
          </Section>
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
                {saveError ?? "按 Ctrl+S 或点击右侧按钮写入本机配置"}
              </span>
            </div>
            <div className={styles.saveBarActions}>
              <Button size="sm" variant="ghost" disabled={saving} onClick={discard}>
                放弃
              </Button>
              <Button
                size="sm"
                variant="primary"
                icon={<Save size={14} />}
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
