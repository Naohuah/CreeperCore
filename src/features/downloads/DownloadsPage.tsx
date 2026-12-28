import { useCallback, useEffect, useRef, useState } from "react";

import { api } from "../../lib/bridge";
import { errorMessage } from "../../lib/format";
import type { VersionManifest } from "../../lib/types";
import { useAppStore, type DownloadSection } from "../../store";
import { Button, PageHeader, Tabs, type TabOption } from "../../ui";
import { GameVersionsPanel } from "./GameVersionsPanel";
import { ResourcePanel } from "./ResourcePanel";
import { modeForSection } from "./resourceMeta";
import styles from "./DownloadsPage.module.css";

const TAB_OPTIONS: Array<TabOption<DownloadSection>> = [
  { value: "game", label: "游戏版本" },
  { value: "mods", label: "模组" },
  { value: "packs", label: "整合包" },
  { value: "resourcepack", label: "资源包" },
  { value: "shader", label: "光影" },
  { value: "datapack", label: "数据包" },
];

const SECTION_DESCRIPTION: Record<DownloadSection, string> = {
  game: "安装原版或带 Fabric、Quilt、Forge、NeoForge 加载器的游戏版本。",
  mods: "从 Modrinth 搜索并安装模组到当前实例。",
  packs: "下载整合包并自动创建独立实例。",
  resourcepack: "安装资源包到当前实例目录。",
  shader: "安装光影包，配合 Iris 或 OptiFine 使用。",
  datapack: "安装数据包到当前实例的 datapacks 目录。",
};

export function DownloadsPage() {
  const boot = useAppStore((state) => state.boot);
  const section = useAppStore((state) => state.downloadSection);
  const setSection = useAppStore((state) => state.setDownloadSection);
  const toast = useAppStore((state) => state.toast);

  const [manifest, setManifest] = useState<VersionManifest | null>(null);
  const [manifestLoading, setManifestLoading] = useState(false);
  const [manifestError, setManifestError] = useState<string | null>(null);
  const attemptedRef = useRef(false);

  const loadManifest = useCallback(async () => {
    setManifestLoading(true);
    setManifestError(null);
    try {
      setManifest(await api.fetchRemoteVersions());
    } catch (error) {
      const message = errorMessage(error);
      setManifestError(message);
      if (attemptedRef.current && manifest !== null) {
        toast("error", "刷新版本清单失败", message);
      }
    } finally {
      setManifestLoading(false);
    }
  }, [manifest, toast]);

  useEffect(() => {
    if (section !== "game" || attemptedRef.current) return;
    attemptedRef.current = true;
    void loadManifest();
  }, [section, loadManifest]);

  useEffect(() => {
    document.querySelector("main")?.scrollTo({ top: 0, behavior: "auto" });
  }, [section]);

  if (!boot) return null;

  const communitySource = boot.config.communitySource;
  const sourceLabel = communitySource === "mcim" ? "MCIM 镜像" : "Modrinth 官方";
  const mapped = modeForSection(section);

  return (
    <div className={styles.page}>
      <PageHeader
        title="资源中心"
        description={SECTION_DESCRIPTION[section]}
        actions={
          section === "game" ? (
            <Button
              variant="secondary"
              loading={manifestLoading}
              onClick={() => void loadManifest()}
            >
              刷新清单
            </Button>
          ) : (
            <span className={styles.source}>{sourceLabel}</span>
          )
        }
      />

      <Tabs
        variant="pill"
        className={styles.tabs}
        value={section}
        onChange={setSection}
        options={TAB_OPTIONS}
        ariaLabel="资源中心分类"
      />

      <div className={styles.content} key={section}>
        {section === "game" ? (
          <GameVersionsPanel
            manifest={manifest}
            loading={manifestLoading}
            error={manifestError}
            onReload={() => void loadManifest()}
          />
        ) : mapped ? (
          <ResourcePanel
            mode={mapped.mode}
            kind={mapped.kind}
            onOpenGameTab={() => setSection("game")}
          />
        ) : null}
      </div>
    </div>
  );
}
