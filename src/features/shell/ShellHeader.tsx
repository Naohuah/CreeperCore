import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Activity, Moon, Sun, User } from "lucide-react";

import { preloadPage } from "../../app/lazyPages";
import {
  closeWindow,
  isTauri,
  minimizeWindow,
  toggleMaximizeWindow,
} from "../../lib/bridge";
import { cx } from "../../lib/format";
import { resolvedThemeMode } from "../../lib/theme";
import type { PageId } from "../../lib/types";
import { useAccountSkin } from "../../lib/useAccountSkin";
import { useAppStore } from "../../store";
import { CreeperMark } from "../../components/CreeperMark";
import { SPRING_SNAPPY } from "../../components/MotionKit";
import { SkinHead } from "../../components/SkinCanvas";
import styles from "./ShellChrome.module.css";

interface TopNavItem {
  id: PageId;
  label: string;
}

const TOP_NAV: TopNavItem[] = [
  { id: "home", label: "主页" },
  { id: "instances", label: "实例" },
  { id: "downloads", label: "资源" },
  { id: "mods", label: "模组" },
  { id: "backups", label: "备份" },
  { id: "skin", label: "皮肤" },
  { id: "settings", label: "设置" },
];

export function ShellHeader() {
  const route = useAppStore((state) => state.route);
  const navigate = useAppStore((state) => state.navigate);
  const boot = useAppStore((state) => state.boot);
  const game = useAppStore((state) => state.game);
  const showOverlay = useAppStore((state) => state.showOverlay);
  const setDiagnosticsOpen = useAppStore((state) => state.setDiagnosticsOpen);
  const setAccountDialogOpen = useAppStore((state) => state.setAccountDialogOpen);
  const theme = useAppStore((state) => state.theme);
  const setTheme = useAppStore((state) => state.setTheme);
  const taskRunning = useAppStore(
    (state) => Boolean(state.install?.running) || Boolean(state.contentTask),
  );
  const [maximized, setMaximized] = useState(false);

  const account = boot?.config.accounts.find(
    (item) => item.id === boot?.config.activeAccountId,
  );
  const skin = useAccountSkin(account);

  useEffect(() => {
    if (!isTauri()) return;
    let active = true;
    let unlisten: (() => void) | undefined;
    void (async () => {
      try {
        const { getCurrentWindow } = await import("@tauri-apps/api/window");
        const win = getCurrentWindow();
        if (active) setMaximized(await win.isMaximized());
        unlisten = await win.onResized(async () => {
          if (active) setMaximized(await win.isMaximized());
        });
      } catch {
        // outside desktop window
      }
    })();
    return () => {
      active = false;
      unlisten?.();
    };
  }, []);

  const isDark = resolvedThemeMode(theme) === "dark";
  const diagnostics = boot?.diagnostics;
  const issuesCount =
    diagnostics?.items.filter((item) => item.severity === "error" || item.severity === "warn")
      .length ?? 0;
  const activeLaunch = game.launching || game.running;
  const liveLabel = game.ready
    ? "游戏运行中"
    : game.running
      ? "等待窗口"
      : game.launchStageLabel ?? "正在启动";

  const windowControls = (
    <div className={styles.winControls}>
      <button
        type="button"
        className={styles.winBtn}
        aria-label="最小化"
        onClick={() => void minimizeWindow()}
      >
        <svg width="11" height="11" viewBox="0 0 12 12" aria-hidden="true">
          <line x1="2" y1="6" x2="10" y2="6" stroke="currentColor" strokeWidth="1.4" />
        </svg>
      </button>
      <button
        type="button"
        className={styles.winBtn}
        aria-label={maximized ? "向下还原" : "最大化"}
        onClick={() => void toggleMaximizeWindow()}
      >
        <svg width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden="true">
          <rect x="2.4" y="2.4" width="7.2" height="7.2" rx="1.4" stroke="currentColor" strokeWidth="1.3" />
        </svg>
      </button>
      <button
        type="button"
        className={cx(styles.winBtn, styles.winBtnClose)}
        aria-label="关闭"
        onClick={() => void closeWindow()}
      >
        <svg width="11" height="11" viewBox="0 0 12 12" aria-hidden="true">
          <line x1="2.6" y1="2.6" x2="9.4" y2="9.4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
          <line x1="9.4" y1="2.6" x2="2.6" y2="9.4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      </button>
    </div>
  );

  // =========================================================================
  // AESTHETIC D · COMPACT MINI-WINDOW HEADER (Minimal 44px drag strip)
  // =========================================================================
  if (theme.aesthetic === "compact") {
    return (
      <header className={cx(styles.header, styles.headerCompact)} data-tauri-drag-region>
        <button
          type="button"
          className={styles.brand}
          onClick={() => navigate("home")}
          aria-label="苦力怕启动器 · 返回主页"
          title="返回主页"
        >
          <span className={styles.brandMarkEditorial}>
            <CreeperMark size={20} />
          </span>
        </button>

        <div className={styles.dragFill} data-tauri-drag-region />

        <div className={styles.rightZone}>
          {activeLaunch && route !== "home" ? (
            <button
              type="button"
              className={cx(styles.statusChip, styles.statusChipLive, styles.statusChipCompact)}
              onClick={showOverlay}
              title="查看实时启动日志"
            >
              <span className={cx(styles.statusDot, styles.statusDotLive)} aria-hidden="true" />
              <span>{game.ready ? "运行中" : "启动中"}</span>
            </button>
          ) : (
            <button
              type="button"
              className={styles.toolBtn}
              aria-label={issuesCount > 0 ? `环境检查：${issuesCount} 项需关注` : "环境检查"}
              title={issuesCount > 0 ? `${issuesCount} 项需关注` : "运行环境检查"}
              onClick={() => setDiagnosticsOpen(true)}
            >
              <span
                className={cx(
                  styles.statusDot,
                  diagnostics?.level === "danger"
                    ? styles.statusDotDanger
                    : issuesCount > 0 && styles.statusDotWarn,
                )}
                aria-hidden="true"
              />
            </button>
          )}

          <button
            type="button"
            className={styles.toolBtn}
            aria-label={isDark ? "切换到浅色模式" : "切换到深色模式"}
            title={isDark ? "切换到浅色模式" : "切换到深色模式"}
            onClick={() => setTheme({ mode: isDark ? "light" : "dark" })}
          >
            {isDark ? <Sun size={14} /> : <Moon size={14} />}
          </button>

          <div className={styles.winControls}>
            <button
              type="button"
              className={styles.winBtn}
              aria-label="最小化"
              onClick={() => void minimizeWindow()}
            >
              <svg width="11" height="11" viewBox="0 0 12 12" aria-hidden="true">
                <line x1="2" y1="6" x2="10" y2="6" stroke="currentColor" strokeWidth="1.4" />
              </svg>
            </button>
            <button
              type="button"
              className={cx(styles.winBtn, styles.winBtnClose)}
              aria-label="关闭"
              onClick={() => void closeWindow()}
            >
              <svg width="11" height="11" viewBox="0 0 12 12" aria-hidden="true">
                <line x1="2.6" y1="2.6" x2="9.4" y2="9.4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                <line x1="9.4" y1="2.6" x2="2.6" y2="9.4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
              </svg>
            </button>
          </div>
        </div>
      </header>
    );
  }

  // =========================================================================
  // AESTHETIC A · LIQUID GLASS TOP STRIP (Floating transparent chrome)
  // =========================================================================
  if (theme.aesthetic === "liquid") {
    return (
      <header className={styles.header} data-tauri-drag-region>
        <button
          type="button"
          className={styles.brand}
          onClick={() => navigate("home")}
          aria-label="苦力怕启动器 · 返回主页"
          title="返回主页"
        >
          <span className={styles.brandBadge}>
            <CreeperMark size={20} />
          </span>
        </button>

        <div className={styles.dragFill} data-tauri-drag-region />

        <div className={styles.rightZone}>
          {activeLaunch && route !== "home" ? (
            <button
              type="button"
              className={cx(styles.statusChip, styles.statusChipLive)}
              onClick={showOverlay}
              title="查看实时启动日志"
            >
              <span className={cx(styles.statusDot, styles.statusDotLive)} aria-hidden="true" />
              <span>{liveLabel}</span>
            </button>
          ) : (
            <button
              type="button"
              className={styles.statusChip}
              onClick={() => setDiagnosticsOpen(true)}
              title="运行环境与依赖检查 (Creeper Sense)"
            >
              <span
                className={cx(
                  styles.statusDot,
                  diagnostics?.level === "danger"
                    ? styles.statusDotDanger
                    : issuesCount > 0 && styles.statusDotWarn,
                )}
                aria-hidden="true"
              />
              <span>
                {issuesCount > 0
                  ? `${issuesCount} 项需关注`
                  : boot?.selectedJava?.major
                    ? `Java ${boot.selectedJava.major} 就绪`
                    : "环境就绪"}
              </span>
            </button>
          )}

          <button
            type="button"
            className={styles.toolBtn}
            aria-label={isDark ? "切换到浅色模式" : "切换到深色模式"}
            title={isDark ? "切换到浅色模式" : "切换到深色模式"}
            onClick={() => setTheme({ mode: isDark ? "light" : "dark" })}
          >
            {isDark ? <Sun size={15} /> : <Moon size={15} />}
          </button>

          {windowControls}
        </div>
      </header>
    );
  }

  // =========================================================================
  // AESTHETIC B · SPATIAL OBSIDIAN PRO TOP CENTERED FLOATING PILL NAV
  // =========================================================================
  if (theme.aesthetic === "obsidian") {
    return (
      <header className={styles.header} data-tauri-drag-region>
        <button
          type="button"
          className={styles.brand}
          onClick={() => navigate("home")}
          aria-label="苦力怕启动器 · 返回主页"
          title="返回主页"
        >
          <span className={styles.brandMarkObsidian}>
            <CreeperMark size={24} />
          </span>
        </button>

        <nav className={styles.obsidianNav} aria-label="主导航">
          {TOP_NAV.map((item) => {
            const active = route === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className={cx(styles.obsidianTab, active && styles.obsidianTabActive)}
                onClick={() => navigate(item.id)}
                onMouseEnter={() => preloadPage(item.id)}
                onFocus={() => preloadPage(item.id)}
                aria-current={active ? "page" : undefined}
              >
                {active && (
                  <motion.span
                    layoutId="obsidian-nav-pill"
                    className={styles.obsidianPill}
                    transition={SPRING_SNAPPY}
                  />
                )}
                <span className={styles.tabLabel}>{item.label}</span>
                {item.id === "downloads" && taskRunning && (
                  <span className={styles.tabTaskDot} aria-hidden="true" />
                )}
              </button>
            );
          })}
        </nav>

        <div className={styles.dragFill} data-tauri-drag-region />

        <div className={styles.rightZone}>
          {activeLaunch && route !== "home" && (
            <button
              type="button"
              className={cx(styles.statusChip, styles.statusChipLive)}
              onClick={showOverlay}
              title="查看实时日志"
            >
              <span className={cx(styles.statusDot, styles.statusDotLive)} aria-hidden="true" />
              <span>{liveLabel}</span>
            </button>
          )}

          <button
            type="button"
            className={styles.toolBtn}
            aria-label={issuesCount > 0 ? `环境检查：${issuesCount} 项需关注` : "环境检查"}
            title="运行环境与依赖检查"
            onClick={() => setDiagnosticsOpen(true)}
          >
            <Activity size={15} />
          </button>

          <button
            type="button"
            className={styles.playerPill}
            onClick={() => setAccountDialogOpen(true)}
            title="切换或管理玩家账户"
          >
            <span className={styles.playerAvatar}>
              {account ? (
                <SkinHead skin={skin} size={24} label={account.username} />
              ) : (
                <User size={14} />
              )}
            </span>
            <span>{account?.username ?? "添加账户"}</span>
          </button>

          {windowControls}
        </div>
      </header>
    );
  }

  // =========================================================================
  // AESTHETIC C · SOFT EDITORIAL BORDERLESS MAGAZINE HEADER
  // =========================================================================
  return (
    <header className={cx(styles.header, styles.headerEditorial)} data-tauri-drag-region>
      <div className={styles.leftZone}>
        <button
          type="button"
          className={styles.brand}
          onClick={() => navigate("home")}
          aria-label="苦力怕启动器 · 返回主页"
          title="返回主页"
        >
          <span className={styles.brandMarkEditorial}>
            <CreeperMark size={22} />
          </span>
        </button>

        <nav className={styles.editorialNav} aria-label="主导航">
          {TOP_NAV.map((item) => {
            const active = route === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className={cx(styles.editorialTab, active && styles.editorialTabActive)}
                onClick={() => navigate(item.id)}
                onMouseEnter={() => preloadPage(item.id)}
                onFocus={() => preloadPage(item.id)}
                aria-current={active ? "page" : undefined}
              >
                <span>{item.label}</span>
                {item.id === "downloads" && taskRunning && (
                  <span className={styles.tabTaskDot} aria-hidden="true" />
                )}
                {active && (
                  <motion.span
                    layoutId="editorial-nav-line"
                    className={styles.editorialLine}
                    transition={SPRING_SNAPPY}
                  />
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <div className={styles.dragFill} data-tauri-drag-region />

      <div className={styles.rightZone}>
        {activeLaunch && route !== "home" && (
          <button
            type="button"
            className={cx(styles.statusChip, styles.statusChipLive)}
            onClick={showOverlay}
            title="查看实时日志"
          >
            <span className={cx(styles.statusDot, styles.statusDotLive)} aria-hidden="true" />
            <span>{liveLabel}</span>
          </button>
        )}

        <button
          type="button"
          className={styles.editorialPlayer}
          onClick={() => setAccountDialogOpen(true)}
          title="切换或管理玩家账户"
        >
          <span className={styles.statusDot} aria-hidden="true" />
          <span>{account?.username ?? "未登录"}</span>
        </button>

        <button
          type="button"
          className={styles.toolBtn}
          aria-label={isDark ? "切换到浅色模式" : "切换到深色模式"}
          title={isDark ? "切换到浅色模式" : "切换到深色模式"}
          onClick={() => setTheme({ mode: isDark ? "light" : "dark" })}
        >
          {isDark ? <Sun size={15} /> : <Moon size={15} />}
        </button>

        <button
          type="button"
          className={styles.toolBtn}
          aria-label="运行环境检查"
          title="运行环境检查"
          onClick={() => setDiagnosticsOpen(true)}
        >
          <Activity size={15} />
        </button>

        {windowControls}
      </div>
    </header>
  );
}
