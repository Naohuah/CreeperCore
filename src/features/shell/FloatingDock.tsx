import { motion } from "framer-motion";
import {
  Archive,
  Boxes,
  Compass,
  Home,
  LayoutGrid,
  Palette,
  Settings,
  type LucideIcon,
} from "lucide-react";

import { preloadPage } from "../../app/lazyPages";
import { cx } from "../../lib/format";
import type { PageId } from "../../lib/types";
import { useAppStore } from "../../store";
import { SPRING_SNAPPY } from "../../components/MotionKit";
import styles from "./ShellChrome.module.css";

interface DockNavItem {
  id: PageId;
  label: string;
  icon: LucideIcon;
  shortcut: string;
}

const DOCK_ITEMS: DockNavItem[] = [
  { id: "home", label: "主页", icon: Home, shortcut: "1" },
  { id: "instances", label: "实例库", icon: LayoutGrid, shortcut: "2" },
  { id: "downloads", label: "资源中心", icon: Compass, shortcut: "3" },
  { id: "mods", label: "模组", icon: Boxes, shortcut: "4" },
  { id: "backups", label: "备份", icon: Archive, shortcut: "5" },
  { id: "skin", label: "皮肤", icon: Palette, shortcut: "6" },
];

export function FloatingDock() {
  const route = useAppStore((state) => state.route);
  const navigate = useAppStore((state) => state.navigate);
  const taskRunning = useAppStore(
    (state) => Boolean(state.install?.running) || Boolean(state.contentTask),
  );

  return (
    <aside className={styles.dockWrap} aria-label="主导航">
      <nav className={styles.dockNav}>
        {DOCK_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = route === item.id;
          return (
            <button
              key={item.id}
              type="button"
              className={cx(styles.dockBtn, active && styles.dockBtnActive)}
              onClick={() => navigate(item.id)}
              onMouseEnter={() => preloadPage(item.id)}
              onFocus={() => preloadPage(item.id)}
              aria-label={item.label}
              aria-current={active ? "page" : undefined}
            >
              {active && (
                <motion.span
                  layoutId="liquid-dock-active"
                  className={styles.dockActivePill}
                  transition={SPRING_SNAPPY}
                />
              )}
              <span className={styles.dockIcon}>
                <Icon size={18} strokeWidth={1.85} />
              </span>
              {item.id === "downloads" && taskRunning && (
                <span className={styles.dockDot} aria-hidden="true" />
              )}
              <span className={styles.dockTip}>
                {item.label} · Ctrl+{item.shortcut}
              </span>
            </button>
          );
        })}
      </nav>

      <div className={styles.dockSettingsWrap}>
        <button
          type="button"
          className={cx(styles.dockBtn, route === "settings" && styles.dockBtnActive)}
          onClick={() => navigate("settings")}
          onMouseEnter={() => preloadPage("settings")}
          onFocus={() => preloadPage("settings")}
          aria-label="全局设置"
          aria-current={route === "settings" ? "page" : undefined}
        >
          {route === "settings" && (
            <motion.span
              layoutId="liquid-dock-active"
              className={styles.dockActivePill}
              transition={SPRING_SNAPPY}
            />
          )}
          <span className={styles.dockIcon}>
            <Settings size={18} strokeWidth={1.85} />
          </span>
          <span className={styles.dockTip}>设置 · Ctrl+7</span>
        </button>
      </div>
    </aside>
  );
}
