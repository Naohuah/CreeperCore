import {
  Archive,
  Download,
  Layers,
  Package,
  Play,
  Settings2,
  UserRound,
} from "lucide-react";
import { useAppStore } from "../store";
import { cx } from "../lib/format";

type TileRailPage =
  | "launch"
  | "versions"
  | "mods"
  | "downloads"
  | "backups"
  | "settings";

interface TileRailProps {
  active: TileRailPage;
}

export function TileRail({ active }: TileRailProps) {
  const navigate = useAppStore((s) => s.navigate);
  const setAccountDialogOpen = useAppStore((s) => s.setAccountDialogOpen);

  const items: Array<{
    id: TileRailPage;
    label: string;
    icon: typeof Play;
    onClick: () => void;
  }> = [
    { id: "launch", label: "启动", icon: Play, onClick: () => navigate("launch") },
    { id: "versions", label: "版本", icon: Layers, onClick: () => navigate("versions") },
    { id: "mods", label: "模组", icon: Package, onClick: () => navigate("mods") },
    { id: "downloads", label: "下载", icon: Download, onClick: () => navigate("downloads") },
    { id: "backups", label: "备份", icon: Archive, onClick: () => navigate("backups") },
    { id: "settings", label: "设置", icon: Settings2, onClick: () => navigate("settings") },
  ];

  return (
    <nav className="wall-rail" aria-label="磁贴导航">
      {items.slice(0, 2).map((item) => {
        const Icon = item.icon;
        return (
          <button
            key={item.id}
            type="button"
            className={cx("wall-rail-button", active === item.id && "is-active")}
            onClick={item.onClick}
            title={item.label}
          >
            <Icon size={14} fill={item.id === "launch" ? "currentColor" : undefined} />
            <span>{item.label}</span>
          </button>
        );
      })}
      <button
        type="button"
        className="wall-rail-button"
        onClick={() => setAccountDialogOpen(true)}
        title="账户"
      >
        <UserRound size={14} />
        <span>账户</span>
      </button>
      {items.slice(2, 4).map((item) => {
        const Icon = item.icon;
        return (
          <button
            key={item.id}
            type="button"
            className={cx("wall-rail-button", active === item.id && "is-active")}
            onClick={item.onClick}
            title={item.label}
          >
            <Icon size={14} />
            <span>{item.label}</span>
          </button>
        );
      })}
      {items.slice(4).map((item) => {
        const Icon = item.icon;
        return (
          <button
            key={item.id}
            type="button"
            className={cx("wall-rail-button", active === item.id && "is-active")}
            onClick={item.onClick}
            title={item.label}
          >
            <Icon size={14} />
            <span>{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
