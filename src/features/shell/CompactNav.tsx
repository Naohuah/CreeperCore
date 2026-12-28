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

interface CompactNavItem {
  id: PageId;
  label: string;
  icon: LucideIcon;
}

const COMPACT_ITEMS: CompactNavItem[] = [
  { id: "home", label: "主页", icon: Home },
  { id: "instances", label: "实例", icon: LayoutGrid },
  { id: "downloads", label: "资源", icon: Compass },
  { id: "mods", label: "模组", icon: Boxes },
  { id: "backups", label: "备份", icon: Archive },
  { id: "skin", label: "皮肤", icon: Palette },
  { id: "settings", label: "设置", icon: Settings },
];

export function CompactNav() {
  const route = useAppStore((state) => state.route);
  const navigate = useAppStore((state) => state.navigate);
  const taskRunning = useAppStore(
    (state) => Boolean(state.install?.running) || Boolean(state.contentTask),
  );

  return (
    <nav className={styles.compactBar} aria-label="主导航">
      {COMPACT_ITEMS.map((item) => {
        const Icon = item.icon;
        const active = route === item.id;
        return (
          <button
            key={item.id}
            type="button"
            className={cx(styles.compactBtn, active && styles.compactBtnActive)}
            onClick={() => navigate(item.id)}
            onMouseEnter={() => preloadPage(item.id)}
            onFocus={() => preloadPage(item.id)}
            aria-label={item.label}
            title={item.label}
            aria-current={active ? "page" : undefined}
          >
            {active && (
              <motion.span
                layoutId="compact-nav-pill"
                className={styles.compactActivePill}
                transition={SPRING_SNAPPY}
              />
            )}
            <span className={styles.compactIcon}>
              <Icon size={17} strokeWidth={active ? 2.1 : 1.75} />
            </span>
            {item.id === "downloads" && taskRunning && (
              <span className={styles.compactDot} aria-hidden="true" />
            )}
          </button>
        );
      })}
    </nav>
  );
}
