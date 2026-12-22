import {
  ArrowDownToLine,
  Archive,
  Boxes,
  Home,
  Layers3,
  Palette,
  PanelLeft,
  Settings,
  type LucideIcon,
} from "lucide-react";

import { preloadPage } from "../../app/lazyPages";
import { cx } from "../../lib/format";
import { useAppStore, type DownloadSection } from "../../store";
import type { PageId } from "../../lib/types";
import { CreeperMark } from "../../components/CreeperMark";
import { IconButton } from "../../ui";
import { AccountCard } from "./AccountCard";
import styles from "./NavRail.module.css";

interface NavItem {
  id: PageId;
  label: string;
  icon: LucideIcon;
  shortcut: string;
}

const NAV: NavItem[] = [
  { id: "home", label: "主页", icon: Home, shortcut: "1" },
  { id: "instances", label: "实例", icon: Layers3, shortcut: "2" },
  { id: "downloads", label: "资源中心", icon: ArrowDownToLine, shortcut: "3" },
  { id: "mods", label: "模组", icon: Boxes, shortcut: "4" },
  { id: "backups", label: "备份", icon: Archive, shortcut: "5" },
  { id: "skin", label: "皮肤", icon: Palette, shortcut: "6" },
];

export function NavRail() {
  const route = useAppStore((state) => state.route);
  const navigate = useAppStore((state) => state.navigate);
  const collapsed = useAppStore((state) => state.sidebarCollapsed);
  const setSidebarCollapsed = useAppStore((state) => state.setSidebarCollapsed);
  const versions = useAppStore((state) => state.boot?.versions.length ?? 0);
  const hasAccount = useAppStore((state) =>
    Boolean(
      state.boot?.config.accounts.some(
        (item) => item.id === state.boot?.config.activeAccountId,
      ),
    ),
  );
  const taskRunning = useAppStore(
    (state) => Boolean(state.install?.running) || Boolean(state.contentTask),
  );
  const setDownloadSection = useAppStore((state) => state.setDownloadSection);
  const downloadSection = useAppStore((state) => state.downloadSection);

  const goDownload = () => {
    const section: DownloadSection = downloadSection === "game" ? "game" : downloadSection;
    setDownloadSection(section);
    navigate("downloads");
  };

  return (
    <nav className={cx(styles.rail, collapsed && styles.collapsed)} aria-label="主导航">
      <div className={styles.railHead}>
        <div className={styles.brand} data-tauri-drag-region data-drag-region>
          <CreeperMark size={19} />
          <span className={styles.brandName}>苦力怕启动器</span>
        </div>
        <IconButton
          size="sm"
          className={styles.collapseToggle}
          label={collapsed ? "展开导航 (Ctrl+B)" : "收起导航 (Ctrl+B)"}
          icon={<PanelLeft size={15} />}
          onClick={() => setSidebarCollapsed(!collapsed)}
        />
      </div>

      <div className={styles.group}>
        {NAV.map((item) => {
          const Icon = item.icon;
          const active = route === item.id;
          const onClick = item.id === "downloads" ? goDownload : () => navigate(item.id);
          return (
            <button
              key={item.id}
              type="button"
              className={cx(styles.item, active && styles.active)}
              onClick={onClick}
              onMouseEnter={() => preloadPage(item.id)}
              onFocus={() => preloadPage(item.id)}
              title={`${item.label}  (Ctrl+${item.shortcut})`}
              aria-current={active ? "page" : undefined}
            >
              <span className={styles.icon}>
                <Icon size={17} />
              </span>
              <span className={styles.text}>{item.label}</span>
              {item.id === "instances" && versions > 0 && (
                <span className={styles.count}>{versions}</span>
              )}
              {item.id === "downloads" && taskRunning && <span className={styles.taskDot} />}
            </button>
          );
        })}
      </div>

      <div className={styles.divider} />

      <button
        type="button"
        className={cx(styles.item, route === "settings" && styles.active)}
        onClick={() => navigate("settings")}
        onMouseEnter={() => preloadPage("settings")}
        onFocus={() => preloadPage("settings")}
        title="设置  (Ctrl+7)"
        aria-current={route === "settings" ? "page" : undefined}
      >
        <span className={styles.icon}>
          <Settings size={17} />
        </span>
        <span className={styles.text}>设置</span>
      </button>

      {!(route === "home" && hasAccount) && (
        <div className={styles.bottom}>
          <AccountCard collapsed={collapsed} />
        </div>
      )}
    </nav>
  );
}
