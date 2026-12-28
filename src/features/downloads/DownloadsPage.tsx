import { useCallback, useEffect, useRef, useState } from "react";
import {
  Box,
  Boxes,
  Gamepad2,
  Globe,
  Package,
  RefreshCw,
  ScrollText,
  Sparkles,
} from "lucide-react";

import { api } from "../../lib/bridge";
import { errorMessage } from "../../lib/format";
import type { VersionManifest } from "../../lib/types";
import { useAppStore, type DownloadSection } from "../../store";
import { Badge, Button, PageHeader, Tabs, type TabOption } from "../../ui";
import { GameVersionsPanel } from "./GameVersionsPanel";
import { ResourcePanel } from "./ResourcePanel";
import { modeForSection } from "./resourceMeta";
import styles from "./DownloadsPage.module.css";

const TAB_OPTIONS: Array<TabOption<DownloadSection>> = [
  { value: "game", label: "游戏", icon: <Gamepad2 size={15} /> },
  { value: "mods", label: "Mod", icon: <Box size={15} /> },
  { value: "packs", label: "整合包", icon: <Boxes size={15} /> },
  { value: "resourcepack", label: "资源包", icon: <Package size={15} /> },
  { value: "shader", label: "光影", icon: <Sparkles size={15} /> },
  { value: "datapack", label: "数据包", icon: <ScrollText size={15} /> },
];

const SECTION_DESCRIPTION: Record<DownloadSection, string> = {
  game: "安装 Minecraft 游戏版本，或为已安装的版本补齐 Fabric / Quilt / Forge / NeoForge。支持断点续传与双源自动切换。",
  mods: "从 Modrinth 浏览模组并安装到带加载器的实例，重启游戏后生效。",
  packs: "下载 Modrinth 整合包并创建独立隔离实例，支持 Fabric、Quilt、Forge 与 NeoForge 整合包。",
  resourcepack: "为实例安装资源包，安装后可在游戏内的「资源包」界面启用。",
  shader: "为实例安装光影包，配合 Iris 或 OptiFine 使用。",
  datapack: "为实例安装数据包，文件会写入 datapacks 目录。",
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
              icon={<RefreshCw size={14} className={manifestLoading ? "sl-spin" : undefined} />}
              disabled={manifestLoading}
              onClick={() => void loadManifest()}
            >
              刷新清单
            </Button>
          ) : (
            <span
              className={styles.source}
              title={
                communitySource === "mcim"
                  ? "社区来源：MCIM 镜像。可在设置 → 下载与网络切换。"
                  : "社区来源：Modrinth 官方。可在设置 → 下载与网络切换。"
              }
            >
              <Badge tone="neutral" icon={<Globe size={12} />}>
                {sourceLabel}
              </Badge>
            </span>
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
