import { Suspense, useEffect, useRef, useState } from "react";
import { MotionConfig, motion } from "framer-motion";

import { ErrorBoundary } from "./app/ErrorBoundary";
import { useHashRouter } from "./app/router";
import { LazyPages, preloadAllPages } from "./app/lazyPages";
import { useGlobalShortcuts } from "./app/shortcuts";
import { cx } from "./lib/format";
import { useAppStore } from "./store";
import type { PageId } from "./lib/types";
import { ConfirmDialog, Toasts } from "./ui";
import { CreeperLoader, CreeperMark } from "./components/CreeperMark";
import { EASE_FLUID } from "./components/MotionKit";
import { StudioBackdrop } from "./components/StudioBackdrop";
import { FloatingDock } from "./features/shell/FloatingDock";
import { CompactNav } from "./features/shell/CompactNav";
import { ShellHeader } from "./features/shell/ShellHeader";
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
  backups: "快照",
  skin: "皮肤",
  settings: "设置",
};

function PageFallback() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setVisible(true), 220);
    return () => window.clearTimeout(timer);
  }, []);

  if (!visible) return <div className={styles.pageFallback} aria-hidden="true" />;
  return (
    <div className={styles.pageFallback} role="status" aria-live="polite">
      <CreeperLoader size={20} label="正在加载页面" />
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
  const theme = useAppStore((state) => state.theme);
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
    document.documentElement.dataset.route = route === "home" ? "home" : "subpage";
    mainRef.current?.scrollTo({ top: 0 });
  }, [route]);

  return (
    <MotionConfig reducedMotion={theme.motion === "reduce" ? "always" : "user"}>
      <div className={styles.viewport}>
        <div className={styles.app}>
          <StudioBackdrop
            hasCustomWallpaper={Boolean(theme.background)}
            isSubpage={route !== "home"}
          />
          <div className={styles.noise} aria-hidden="true" />

          {theme.aesthetic === "liquid" && <FloatingDock />}

          <div className={styles.workspace}>
            <ShellHeader />
            <main className={styles.main} ref={mainRef}>
              <motion.div
                key={`${theme.aesthetic}-${route}`}
                className={cx(styles.stage, route === "home" && styles.stageHome)}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.22, ease: EASE_FLUID }}
              >
                <ErrorBoundary key={route}>
                  <Suspense fallback={<PageFallback />}>{renderPage(route)}</Suspense>
                </ErrorBoundary>
              </motion.div>
            </main>
            {theme.aesthetic === "compact" && <CompactNav />}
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
              <CreeperMark size={52} />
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
      </div>
    </MotionConfig>
  );
}
