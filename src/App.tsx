import { Suspense, useEffect, useRef } from "react";

import { ErrorBoundary } from "./app/ErrorBoundary";
import { useHashRouter } from "./app/router";
import { LazyPages, preloadAllPages } from "./app/lazyPages";
import { useGlobalShortcuts } from "./app/shortcuts";
import { cx } from "./lib/format";
import { useAppStore } from "./store";
import type { PageId } from "./lib/types";
import { ConfirmDialog, Toasts } from "./ui";
import { CreeperLoader } from "./components/CreeperMark";
import { Titlebar } from "./features/shell/Titlebar";
import { NavRail } from "./features/shell/NavRail";
import { CommandPalette } from "./features/shell/CommandPalette";
import { DiagnosticsDialog } from "./features/shell/DiagnosticsDialog";
import { LaunchOverlay } from "./features/launch/LaunchOverlay";
import { GamePill } from "./features/launch/GamePill";
import { InstallDock } from "./features/launch/InstallDock";
import { HomePage } from "./features/home/HomePage";
import { InstanceDrawer } from "./features/instances/InstanceDrawer";
import { AccountDialog } from "./features/accounts/AccountDialog";
import styles from "./features/shell/Shell.module.css";

const PAGE_TITLES: Record<PageId, string> = {
  home: "主页",
  instances: "实例",
  downloads: "资源中心",
  mods: "模组",
  backups: "备份",
  skin: "皮肤",
  settings: "设置",
};

function PageFallback() {
  return (
    <div className={styles.pageFallback} role="status" aria-live="polite">
      <CreeperLoader size={30} label="正在加载页面" />
    </div>
  );
}

function renderPage(route: PageId) {
  if (route === "home") return <HomePage />;
  const Page = LazyPages[route];
  return <Page />;
}

export default function App() {
  const route = useAppStore((state) => state.route);
  const boot = useAppStore((state) => state.boot);
  const bootError = useAppStore((state) => state.bootError);
  const initialize = useAppStore((state) => state.initialize);
  const syncGameStatus = useAppStore((state) => state.syncGameStatus);
  const gameRunning = useAppStore((state) => state.game.running);
  const diagnosticsOpen = useAppStore((state) => state.diagnosticsOpen);
  const setDiagnosticsOpen = useAppStore((state) => state.setDiagnosticsOpen);
  const hasWallpaper = useAppStore((state) => Boolean(state.theme.background));
  const mainRef = useRef<HTMLElement>(null);

  useHashRouter();
  useGlobalShortcuts();

  useEffect(() => {
    void initialize();
  }, [initialize]);

  useEffect(() => {
    if (!gameRunning) return;
    const sync = () => void syncGameStatus();
    window.addEventListener("focus", sync);
    const timer = window.setInterval(sync, 4000);
    return () => {
      window.removeEventListener("focus", sync);
      window.clearInterval(timer);
    };
  }, [gameRunning, syncGameStatus]);

  useEffect(() => {
    if (typeof window.requestIdleCallback === "function") {
      const handle = window.requestIdleCallback(() => preloadAllPages(), { timeout: 2500 });
      return () => window.cancelIdleCallback(handle);
    }
    const timer = window.setTimeout(preloadAllPages, 1600);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    document.title = `${PAGE_TITLES[route]} · 苦力怕启动器`;
    mainRef.current?.scrollTo({ top: 0 });
  }, [route]);

  return (
    <div className={styles.app}>
      {hasWallpaper && <div className={styles.wallpaper} aria-hidden="true" />}
      <div className={styles.ambient} aria-hidden="true" />
      <div className={styles.noise} aria-hidden="true" />
      <NavRail />
      <div className={styles.workspace}>
        <Titlebar />
        <main className={styles.main} ref={mainRef}>
          <div className={cx(styles.stage, route === "home" && styles.stageHome)} key={route}>
            <ErrorBoundary key={route}>
              <Suspense fallback={<PageFallback />}>{renderPage(route)}</Suspense>
            </ErrorBoundary>
          </div>
        </main>
      </div>
      <Toasts />
      <ConfirmDialog />
      <CommandPalette />
      <DiagnosticsDialog open={diagnosticsOpen} onClose={() => setDiagnosticsOpen(false)} />
      <AccountDialog />
      <InstanceDrawer />
      <LaunchOverlay />
      <GamePill />
      <InstallDock />
      {!boot && (
        <div className={styles.splash}>
          <CreeperLoader size={64} label="正在启动启动器" />
          <p>{bootError ? "启动失败" : "正在读取本地数据…"}</p>
          {bootError && (
            <div className={styles.splashError}>
              <p>{bootError}</p>
              <button
                type="button"
                className={styles.splashRetry}
                onClick={() => {
                  useAppStore.setState({ bootError: null });
                  void initialize();
                }}
              >
                重试
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}