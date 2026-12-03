import { useCallback, useEffect, useRef, useState } from "react";
import {
  Coffee,
  Database,
  Gamepad2,
  Info,
  Palette,
  Save,
  UserRound,
  Wifi,
  type LucideIcon,
} from "lucide-react";

import { api } from "../../lib/bridge";
import { cx, errorMessage } from "../../lib/format";
import { useAppStore } from "../../store";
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

type SectionId = "account" | "appearance" | "java" | "game" | "network" | "data" | "about";

const SECTIONS: Array<{ id: SectionId; label: string; icon: LucideIcon }> = [
  { id: "account", label: "账户", icon: UserRound },
  { id: "appearance", label: "外观", icon: Palette },
  { id: "java", label: "Java", icon: Coffee },
  { id: "game", label: "游戏与启动", icon: Gamepad2 },
  { id: "network", label: "下载与网络", icon: Wifi },
  { id: "data", label: "数据与存储", icon: Database },
  { id: "about", label: "关于", icon: Info },
];

const FIELD_SECTION: Partial<Record<SettingsField, SectionId>> = {
  gameDir: "game",
  javaPath: "java",
  memoryMb: "game",
  width: "game",
  height: "game",
  downloadConcurrency: "network",
};

const SECTION_FIELDS: Record<SectionId, SettingsField[]> = {
  account: [],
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

function findScrollParent(element: HTMLElement | null): HTMLElement | null {
  let node = element?.parentElement ?? null;
  while (node) {
    const style = window.getComputedStyle(node);
    if (/(auto|scroll)/.test(style.overflowY)) return node;
    node = node.parentElement;
  }
  return null;
}

export function SettingsPage() {
  const config = useAppStore((state) => state.boot?.config);
  const applyConfig = useAppStore((state) => state.applyConfig);
  const refresh = useAppStore((state) => state.refresh);
  const toast = useAppStore((state) => state.toast);

  const [form, setForm] = useState<SettingsDraft | null>(null);
  const [baseline, setBaseline] = useState<SettingsDraft | null>(null);
  const [errors, setErrors] = useState<SettingsErrors>({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [activeSection, setActiveSection] = useState<SectionId>("account");

  const contentRef = useRef<HTMLDivElement>(null);
  const sectionRefs = useRef<Partial<Record<SectionId, HTMLDivElement | null>>>({});
  const dirty = form !== null && baseline !== null && !draftEquals(form, baseline);

  // 配置变化时同步草稿：只有在没有未保存修改时才覆盖，避免后台刷新吃掉编辑。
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

  useEffect(() => {
    if (!form) return;
    const scrollParent = findScrollParent(contentRef.current);
    if (!scrollParent) return;
    const updateActive = () => {
      const parentTop = scrollParent.getBoundingClientRect().top;
      const atBottom =
        scrollParent.scrollTop + scrollParent.clientHeight >= scrollParent.scrollHeight - 8;
      if (atBottom) {
        setActiveSection(SECTIONS[SECTIONS.length - 1].id);
        return;
      }
      let current: SectionId = SECTIONS[0].id;
      for (const section of SECTIONS) {
        const node = sectionRefs.current[section.id];
        if (!node) continue;
        if (node.getBoundingClientRect().top - parentTop <= 96) current = section.id;
      }
      setActiveSection(current);
    };
    updateActive();
    scrollParent.addEventListener("scroll", updateActive, { passive: true });
    window.addEventListener("resize", updateActive);
    return () => {
      scrollParent.removeEventListener("scroll", updateActive);
      window.removeEventListener("resize", updateActive);
    };
  }, [form]);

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
      if (target) sectionRefs.current[target]?.scrollIntoView({ behavior: "smooth", block: "start" });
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
        "账户与下载设置即时生效；游戏目录、Java 与启动参数在下次启动时使用",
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
  }, [form, saving, config, applyConfig, toast, refresh]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "s") return;
      if (useAppStore.getState().accountDialogOpen) return;
      event.preventDefault();
      void save();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [save]);

  const goTo = (id: SectionId) => {
    setActiveSection(id);
    sectionRefs.current[id]?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const isSectionDirty = (id: SectionId) => {
    if (!form || !baseline) return false;
    return SECTION_FIELDS[id].some((field) => form[field] !== baseline[field]);
  };

  if (!form) {
    return (
      <div className={styles.page}>
        <PageHeader title="设置" description="正在读取本机配置与 Java 运行时…" />
        <div className={styles.loadingGrid}>
          <div className={styles.loadingNav}>
            {SECTIONS.map((section) => (
              <Skeleton key={section.id} height={30} radius={8} />
            ))}
          </div>
          <div className={styles.loadingRows}>
            {[0, 1, 2].map((index) => (
              <Card key={index} padded={false} className={styles.card}>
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
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <PageHeader
        title="设置"
        description="配置账户、运行环境与启动方式。修改会先留在草稿里，确认后一次写入本机配置。"
        actions={
          <>
            <span className={styles.headerMeta}>
              保存快捷键
              <span className={styles.headerMetaKbd}>
                <Kbd>Ctrl</Kbd>
                <Kbd>S</Kbd>
              </span>
            </span>
          </>
        }
      />

      <div className={styles.layout}>
        <nav className={styles.nav} aria-label="设置分区">
          <span className={styles.navTitle}>分区</span>
          {SECTIONS.map((section) => {
            const Icon = section.icon;
            const active = activeSection === section.id;
            return (
              <button
                key={section.id}
                type="button"
                className={cx(styles.navItem, active && styles.navItemActive)}
                aria-current={active ? "true" : undefined}
                onClick={() => goTo(section.id)}
              >
                <Icon size={15} className={styles.navIcon} aria-hidden="true" />
                <span>{section.label}</span>
                {isSectionDirty(section.id) && (
                  <span className={styles.navDirty} role="img" aria-label="有未保存的修改" />
                )}
              </button>
            );
          })}
        </nav>

        <div ref={contentRef} className={styles.content}>
          <div
            ref={(node) => {
              sectionRefs.current.account = node;
            }}
            className={styles.section}
          >
            <Section
              id="settings-account"
              title="账户"
              description="当前使用的 Minecraft 身份。"
            >
              <Card padded={false} className={styles.card}>
                <AccountSection />
              </Card>
            </Section>
          </div>

          <div
            ref={(node) => {
              sectionRefs.current.appearance = node;
            }}
            className={styles.section}
          >
            <Section
              id="settings-appearance"
              title="外观"
              description="主题、强调色、背景与动效；立即生效，不写入游戏配置。"
            >
              <Card padded={false} className={styles.card}>
                <AppearanceSection />
              </Card>
            </Section>
          </div>

          <div
            ref={(node) => {
              sectionRefs.current.java = node;
            }}
            className={styles.section}
          >
            <Section
              id="settings-java"
              title="Java 运行时"
              description="选择游戏使用的 Java；没有匹配版本时游戏无法启动。"
            >
              <Card padded={false} className={styles.card}>
                <JavaSection draft={form} update={update} errors={errors} />
              </Card>
            </Section>
          </div>

          <div
            ref={(node) => {
              sectionRefs.current.game = node;
            }}
            className={styles.section}
          >
            <Section
              id="settings-game"
              title="游戏与启动"
              description="游戏目录、窗口尺寸与全局启动参数。"
            >
              <Card padded={false} className={styles.card}>
                <GameSection draft={form} update={update} errors={errors} />
              </Card>
            </Section>
          </div>

          <div
            ref={(node) => {
              sectionRefs.current.network = node;
            }}
            className={styles.section}
          >
            <Section
              id="settings-network"
              title="下载与网络"
              description="镜像源与并发数量会影响安装与资源下载速度。"
            >
              <Card padded={false} className={styles.card}>
                <NetworkSection draft={form} update={update} errors={errors} />
              </Card>
            </Section>
          </div>

          <div
            ref={(node) => {
              sectionRefs.current.data = node;
            }}
            className={styles.section}
          >
            <Section
              id="settings-data"
              title="数据与存储"
              description="打开本机数据位置，了解配置、存档与日志分别保存在哪里。"
            >
              <Card padded={false} className={styles.card}>
                <DataSection />
              </Card>
            </Section>
          </div>

          <div
            ref={(node) => {
              sectionRefs.current.about = node;
            }}
            className={styles.section}
          >
            <Section
              id="settings-about"
              title="关于"
              description="版本与开源许可。"
            >
              <Card padded={false} className={styles.card}>
                <AboutSection />
              </Card>
            </Section>
          </div>

          {(dirty || saving || saveError) && (
            <div
              className={cx(styles.saveBar, saveError && styles.saveBarError)}
              role="status"
              aria-live="polite"
            >
              <span className={styles.saveBarDot} aria-hidden="true" />
              <div className={styles.saveBarCopy}>
                <span className={styles.saveBarTitle}>
                  {saveError ? "无法保存设置" : "有未保存的修改"}
                </span>
                <span className={styles.saveBarDetail}>
                  {saveError ?? "按 Ctrl+S 保存；账号与外观即时生效，其余设置下次启动生效"}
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
    </div>
  );
}