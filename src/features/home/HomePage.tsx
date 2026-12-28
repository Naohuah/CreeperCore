import { useEffect, useRef, useState } from "react";

import { api } from "../../lib/bridge";
import {
  errorMessage,
  formatElapsed,
  instanceLabel,
  loaderLabel,
  relativeFrom,
} from "../../lib/format";
import { useLocalData } from "../../lib/history";
import type { InstanceEntry, LaunchStageKey } from "../../lib/types";
import { useAccountSkin } from "../../lib/useAccountSkin";
import { useNow } from "../../lib/useNow";
import { useAppStore } from "../../store";
import { HomeLaunchRibbon } from "./HomeLaunchRibbon";
import { HomeOnboarding } from "./HomeOnboarding";
import {
  HomeCompact,
  HomeEditorial,
  HomeLiquid,
  HomeObsidian,
  type HomeViewProps,
} from "./HomeViews";

function inlineStageRank(stage: LaunchStageKey | null, running: boolean, ready: boolean): number {
  if (ready) return 4;
  if (running || stage === "window") return 3;
  if (stage === "spawn") return 2;
  if (stage === "java" || stage === "prepare") return 1;
  return 0;
}

export function HomePage() {
  const boot = useAppStore((state) => state.boot);
  const game = useAppStore((state) => state.game);
  const aesthetic = useAppStore((state) => state.theme.aesthetic);
  const launch = useAppStore((state) => state.launch);
  const cancelLaunch = useAppStore((state) => state.cancelLaunch);
  const showOverlay = useAppStore((state) => state.showOverlay);
  const setAccountDialogOpen = useAppStore((state) => state.setAccountDialogOpen);
  const openInstanceDrawer = useAppStore((state) => state.openInstanceDrawer);
  const openDownloads = useAppStore((state) => state.openDownloads);
  const navigate = useAppStore((state) => state.navigate);
  const confirmStopGame = useAppStore((state) => state.confirmStopGame);
  const toast = useAppStore((state) => state.toast);

  const { history } = useLocalData();
  const [pickerOpen, setPickerOpen] = useState(false);
  const pickerAnchorRef = useRef<HTMLButtonElement>(null);
  const [latestWorld, setLatestWorld] = useState<InstanceEntry | null>(null);
  const now = useNow(1000, game.running || game.launching);

  const versions = boot?.versions ?? [];
  const account = boot?.config.accounts.find(
    (item) => item.id === boot?.config.activeAccountId,
  );
  const selected =
    versions.find((version) => version.id === boot?.config.selectedVersion) ??
    versions[0] ??
    null;
  const skin = useAccountSkin(account);
  const selectedId = selected?.id ?? null;

  useEffect(() => {
    if (!selectedId) {
      setLatestWorld(null);
      return;
    }
    let active = true;
    void api
      .listInstanceEntries(selectedId, "saves")
      .then((entries) => {
        if (!active) return;
        const dirs = entries
          .filter((entry) => entry.isDir)
          .sort((a, b) => (b.modified ?? "").localeCompare(a.modified ?? ""));
        setLatestWorld(dirs[0] ?? null);
      })
      .catch(() => {
        if (active) setLatestWorld(null);
      });
    return () => {
      active = false;
    };
  }, [selectedId]);

  if (!boot) return null;

  if (!account || !selected) {
    return (
      <HomeOnboarding
        account={account}
        selected={selected}
        onAddAccount={() => setAccountDialogOpen(true)}
        onOpenDownloads={openDownloads}
        onNavigate={navigate}
      />
    );
  }

  const label = instanceLabel(selected.id, selected.inheritsFrom, selected.loader);
  const baseVersion = selected.inheritsFrom ?? selected.id;
  const isModded = selected.loader !== "vanilla" && selected.loader !== "unknown";
  const versionSettings = boot.config.versionSettings?.[selected.id];
  const effectiveMemory = versionSettings?.memoryMb ?? boot.config.memoryMb;
  const effectiveJava = selected.javaMajor ?? boot.selectedJava?.major ?? null;
  const lastPlayed = history[selected.id]?.lastPlayedAt ?? null;
  const lastPlayedLabel = lastPlayed ? relativeFrom(lastPlayed) : "准备就绪";
  const modsCount = boot.config.selectedVersion === selected.id ? boot.mods.length : null;
  const enabledMods =
    boot.config.selectedVersion === selected.id
      ? boot.mods.filter((item) => item.enabled).length
      : null;
  const modsSummary =
    modsCount !== null ? `${enabledMods}/${modsCount}` : isModded ? "已配置" : "0/0";

  const activeLaunch = game.launching || game.running;
  const stageIndex = inlineStageRank(game.launchStage, game.running, game.ready);
  const inlineProgress = game.ready
    ? 100
    : stageIndex === 3
      ? 86
      : stageIndex === 2
        ? 64
        : stageIndex === 1
          ? 36
          : 18;
  const liveStageText = game.stopping
    ? "正在停止游戏…"
    : game.cancellingLaunch
      ? "正在取消启动…"
      : game.ready
        ? "游戏运行中"
        : game.running
          ? "正在唤醒游戏窗口…"
          : game.launchStageLabel ?? "准备运行时环境…";
  const liveDetailText = game.ready
    ? `窗口已就绪 · ${game.startedAt ? formatElapsed(game.startedAt, now) : "00:00"}${game.pid ? ` · PID ${game.pid}` : ""}`
    : game.launchStageDetail ?? `${loaderLabel(selected.loader)} · ${baseVersion}`;

  const viewProps: HomeViewProps = {
    account,
    skin,
    selected,
    versionsCount: versions.length,
    label,
    baseVersion,
    isModded,
    effectiveMemory,
    effectiveJava,
    lastPlayedLabel,
    modsSummary,
    latestWorld,
    activeLaunch,
    pickerOpen,
    pickerAnchorRef,
    onTogglePicker: () => setPickerOpen((prev) => !prev),
    onClosePicker: () => setPickerOpen(false),
    onOpenAccount: () => setAccountDialogOpen(true),
    onLaunch: () => {
      if (activeLaunch) {
        showOverlay();
        return;
      }
      void launch(selected.id);
    },
    onQuickPlay: (worldName) => void launch(selected.id, worldName),
    onNavigate: navigate,
    onOpenInstanceDrawer: () => openInstanceDrawer(selected.id),
    onOpenGameDir: () => {
      void api
        .openPath("game", selected.id)
        .catch((error) => toast("error", "无法打开游戏目录", errorMessage(error)));
    },
    renderRibbon: (compact = false) => (
      <HomeLaunchRibbon
        compact={compact}
        ready={game.ready}
        launching={game.launching}
        cancellingLaunch={game.cancellingLaunch}
        stopping={game.stopping}
        stageIndex={stageIndex}
        inlineProgress={inlineProgress}
        liveStageText={liveStageText}
        liveDetailText={liveDetailText}
        onShowOverlay={showOverlay}
        onCancelLaunch={() => void cancelLaunch()}
        onStopGame={() => void confirmStopGame()}
      />
    ),
  };

  if (aesthetic === "obsidian") return <HomeObsidian {...viewProps} />;
  if (aesthetic === "editorial") return <HomeEditorial {...viewProps} />;
  if (aesthetic === "compact") return <HomeCompact {...viewProps} />;
  return <HomeLiquid {...viewProps} />;
}
