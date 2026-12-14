import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  Activity,
  ArrowDownToLine,
  ArrowLeftRight,
  Archive,
  Boxes,
  FolderOpen,
  Home,
  Layers3,
  LogIn,
  Moon,
  Palette,
  Play,
  RefreshCw,
  ScanSearch,
  Settings,
  Square,
  Sun,
  Wrench,
} from "lucide-react";

import { api } from "../../lib/bridge";
import { errorMessage, instanceLabel } from "../../lib/format";
import { useAppStore } from "../../store";
import { Kbd } from "../../ui";
import styles from "./CommandPalette.module.css";

interface Command {
  id: string;
  group: string;
  label: string;
  hint?: string;
  icon: ReactNode;
  keywords?: string;
  run: () => void | Promise<void>;
}

export function CommandPalette() {
  const open = useAppStore((state) => state.paletteOpen);
  const setOpen = useAppStore((state) => state.setPaletteOpen);
  const boot = useAppStore((state) => state.boot);
  const game = useAppStore((state) => state.game);
  const navigate = useAppStore((state) => state.navigate);
  const launch = useAppStore((state) => state.launch);
  const confirmStopGame = useAppStore((state) => state.confirmStopGame);
  const refresh = useAppStore((state) => state.refresh);
  const toast = useAppStore((state) => state.toast);
  const setAccountDialogOpen = useAppStore((state) => state.setAccountDialogOpen);
  const setDiagnosticsOpen = useAppStore((state) => state.setDiagnosticsOpen);
  const setTheme = useAppStore((state) => state.setTheme);
  const theme = useAppStore((state) => state.theme);
  const selectVersion = useAppStore((state) => state.selectVersion);

  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const commands = useMemo<Command[]>(() => {
    const pages: Command[] = [
      { id: "go-home", group: "页面", label: "主页", icon: <Home size={16} />, keywords: "home zhuye", run: () => navigate("home") },
      { id: "go-instances", group: "页面", label: "实例", icon: <Layers3 size={16} />, keywords: "instances shili", run: () => navigate("instances") },
      { id: "go-downloads", group: "页面", label: "资源中心", icon: <ArrowDownToLine size={16} />, keywords: "downloads xiazai ziyuan", run: () => navigate("downloads") },
      { id: "go-mods", group: "页面", label: "模组", icon: <Boxes size={16} />, keywords: "mods mozu", run: () => navigate("mods") },
      { id: "go-backups", group: "页面", label: "备份", icon: <Archive size={16} />, keywords: "backups beifen", run: () => navigate("backups") },
      { id: "go-skin", group: "页面", label: "皮肤", icon: <Palette size={16} />, keywords: "skin pifu", run: () => navigate("skin") },
      { id: "go-settings", group: "页面", label: "设置", icon: <Settings size={16} />, keywords: "settings shezhi", run: () => navigate("settings") },
    ];
    const selected = boot?.versions.find((version) => version.id === boot?.config.selectedVersion);
    const actions: Command[] = [
      {
        id: "launch",
        group: "操作",
        label: selected ? `启动 ${instanceLabel(selected.id, selected.inheritsFrom, selected.loader)}` : "启动当前实例",
        hint: "Ctrl Enter",
        icon: <Play size={16} />,
        keywords: "launch start qidong",
        run: () => void launch(),
      },
      ...(game.running
        ? [{
            id: "stop",
            group: "操作",
            label: "停止游戏",
            icon: <Square size={16} />,
            keywords: "stop tingzhi",
            run: () => void confirmStopGame(),
          }]
        : []),
      {
        id: "open-game-dir",
        group: "操作",
        label: "打开游戏目录",
        icon: <FolderOpen size={16} />,
        keywords: "folder directory mulu",
        run: async () => {
          try {
            await api.openPath("game");
          } catch (error) {
            toast("error", "无法打开目录", errorMessage(error));
          }
        },
      },
      {
        id: "refresh",
        group: "操作",
        label: "刷新实例与状态",
        icon: <RefreshCw size={16} />,
        keywords: "refresh shuaxin",
        run: () => void refresh(true),
      },
      {
        id: "scan-java",
        group: "操作",
        label: "重新扫描 Java",
        icon: <ScanSearch size={16} />,
        keywords: "java scan saomiao",
        run: async () => {
          try {
            const result = await api.scanJava();
            void result;
            await refresh(true);
            toast("success", "Java 扫描完成", `找到 ${result.javas.length} 个 Java 运行时`);
          } catch (error) {
            toast("error", "扫描失败", errorMessage(error));
          }
        },
      },
      {
        id: "account",
        group: "操作",
        label: "切换或创建账户",
        icon: <LogIn size={16} />,
        keywords: "account zhanghao denglu",
        run: () => setAccountDialogOpen(true),
      },
      {
        id: "theme",
        group: "操作",
        label:
          (theme.mode === "dark" ||
            (theme.mode === "system" &&
              typeof document !== "undefined" &&
              document.documentElement.dataset.theme === "dark"))
            ? "切换到晨光浅色主题"
            : "切换到深林深色主题",
        icon:
          (theme.mode === "dark" ||
            (theme.mode === "system" &&
              typeof document !== "undefined" &&
              document.documentElement.dataset.theme === "dark"))
            ? <Sun size={16} />
            : <Moon size={16} />,
        keywords: "theme dark light zhuti",
        run: () => {
          const isDark =
            theme.mode === "dark" ||
            (theme.mode === "system" &&
              typeof document !== "undefined" &&
              document.documentElement.dataset.theme === "dark");
          setTheme({ mode: isDark ? "light" : "dark" });
        },
      },
    ];
    const instances: Command[] = (boot?.versions ?? []).map((version) => ({
      id: `instance-${version.id}`,
      group: "实例",
      label: instanceLabel(version.id, version.inheritsFrom, version.loader),
      hint: version.id === boot?.config.selectedVersion ? "当前" : "启动",
      icon: <ArrowLeftRight size={16} />,
      keywords: version.id,
      run: async () => {
        if (version.id !== boot?.config.selectedVersion) {
          await selectVersion(version.id);
        }
        void launch(version.id);
      },
    }));
    const tools: Command[] = [
      {
        id: "diagnostics",
        group: "工具",
        label: "运行检查",
        icon: <Activity size={16} />,
        keywords: "diagnostics diagnose jiancha zhenduan",
        run: () => setDiagnosticsOpen(true),
      },
      {
        id: "repair",
        group: "工具",
        label: "修复当前实例文件",
        icon: <Wrench size={16} />,
        keywords: "repair xiufu",
        run: () => void useAppStore.getState().repair(),
      },
    ];
    return [...actions, ...instances, ...pages, ...tools];
  }, [boot, game.running, launch, navigate, refresh, selectVersion, setAccountDialogOpen, setDiagnosticsOpen, setTheme, confirmStopGame, theme.mode, toast]);

  const filtered = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    if (!keyword) return commands;
    return commands.filter((command) =>
      `${command.label} ${command.hint ?? ""} ${command.keywords ?? ""}`
        .toLowerCase()
        .includes(keyword),
    );
  }, [commands, query]);

  useEffect(() => {
    setActive(0);
  }, [query, open]);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    const frame = window.requestAnimationFrame(() => inputRef.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
        return;
      }
      if (event.key !== "Tab") return;
      const nodes = Array.from(
        panelRef.current?.querySelectorAll<HTMLElement>("input, button") ?? [],
      ).filter((node) => node.offsetParent !== null);
      if (nodes.length === 0) return;
      const index = nodes.indexOf(document.activeElement as HTMLElement);
      if (event.shiftKey) {
        if (index <= 0) {
          event.preventDefault();
          nodes[nodes.length - 1].focus();
        }
      } else if (index === nodes.length - 1 || index === -1) {
        event.preventDefault();
        nodes[0].focus();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [open, setOpen]);

  useEffect(() => {
    if (!open) return;
    const item = listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`);
    item?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  if (!open) return null;

  const run = (command: Command | undefined) => {
    if (!command) return;
    setOpen(false);
    void command.run();
  };

  const grouped: Array<{ group: string; items: Command[] }> = [];
  for (const command of filtered) {
    const last = grouped[grouped.length - 1];
    if (last && last.group === command.group) last.items.push(command);
    else grouped.push({ group: command.group, items: [command] });
  }

  return (
    <div
      className={styles.backdrop}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) setOpen(false);
      }}
    >
      <div ref={panelRef} className={styles.panel} role="dialog" aria-modal="true" aria-label="搜索或跳转">
        <div className={styles.inputRow}>
          <input
            ref={inputRef}
            className={styles.input}
            value={query}
            placeholder="搜索页面、实例或操作…"
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault();
                setOpen(false);
              } else if (event.key === "ArrowDown") {
                event.preventDefault();
                setActive((current) => (filtered.length === 0 ? 0 : (current + 1) % filtered.length));
              } else if (event.key === "ArrowUp") {
                event.preventDefault();
                setActive((current) =>
                  filtered.length === 0 ? 0 : (current - 1 + filtered.length) % filtered.length,
                );
              } else if (event.key === "Enter") {
                event.preventDefault();
                run(filtered[active]);
              }
            }}
          />
          <span className={styles.hint}>
            <Kbd>Esc</Kbd> 关闭
          </span>
        </div>
        <div className={styles.list} ref={listRef}>
          {filtered.length === 0 ? (
            <p className={styles.empty}>没有匹配的结果</p>
          ) : (
            grouped.map((section) => (
              <div key={section.group}>
                <p className={styles.group}>{section.group}</p>
                {section.items.map((command) => {
                  const index = filtered.indexOf(command);
                  return (
                    <button
                      key={command.id}
                      type="button"
                      data-index={index}
                      data-active={index === active}
                      className={styles.item}
                      onMouseEnter={() => setActive(index)}
                      onClick={() => run(command)}
                    >
                      <span className={styles.itemIcon}>{command.icon}</span>
                      <span className={styles.itemLabel}>{command.label}</span>
                      {command.hint && <span className={styles.itemHint}>{command.hint}</span>}
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>
        <div className={styles.footer}>
          <span>↑↓ 选择</span>
          <span>Enter 执行</span>
          <span>Ctrl K 随时打开</span>
        </div>
      </div>
    </div>
  );
}