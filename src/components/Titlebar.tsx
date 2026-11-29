import { useAppStore } from "../store";
import { PanelLeftClose, PanelLeftOpen, RotateCcw } from "lucide-react";
import { closeWindow, minimizeWindow, toggleMaximizeWindow } from "../lib/bridge";
import { CreeperMark } from "./CreeperMark";

export function Titlebar() {
  const running = useAppStore((s) => s.game.running);
  const installRunning = useAppStore((s) => s.install?.running ?? false);
  const askConfirm = useAppStore((s) => s.askConfirm);
  const restartGame = useAppStore((s) => s.restartGame);
  const stopping = useAppStore((s) => s.game.stopping);
  const launcherVersion = useAppStore((s) => s.boot?.system.launcherVersion);
  const sidebarCollapsed = useAppStore((s) => s.appearance.layout.sidebarCollapsed);
  const setAppearance = useAppStore((s) => s.setAppearance);

  const handleClose = async () => {
    if (installRunning) {
      const accepted = await askConfirm({
        title: "任务仍在进行",
        description: "关闭启动器会中断当前安装或修复任务。已经校验完成的文件会保留。",
        confirmLabel: "中断并退出",
        danger: true,
      });
      if (!accepted) return;
    }
    await closeWindow();
  };

  return (
    <header className="cc-titlebar" data-tauri-drag-region>
      <div className="cc-brand" data-tauri-drag-region>
        <CreeperMark size={21} />
        <span className="cc-brand-name">苦力怕启动器</span>
        <span className="cc-brand-version">v{launcherVersion ?? "0.2.0"}</span>
        <button
          type="button"
          className="cc-sidebar-toggle"
          title={sidebarCollapsed ? "展开侧栏" : "收起侧栏"}
          aria-label={sidebarCollapsed ? "展开侧栏" : "收起侧栏"}
          onClick={() =>
            setAppearance({ layout: { sidebarCollapsed: !sidebarCollapsed } })
          }
        >
          {sidebarCollapsed ? <PanelLeftOpen size={14} /> : <PanelLeftClose size={14} />}
        </button>
      </div>
      <div className="cc-titlebar-actions">
        {running && (
          <>
            <span className="cc-running">游戏运行中</span>
            <button
              type="button"
              className="cc-restart"
              title="重启游戏（模组、光影和资源包变更后生效）"
              aria-label="重启游戏"
              disabled={stopping}
              onClick={() => void restartGame()}
            >
              <RotateCcw size={12} />
            </button>
          </>
        )}
        <div className="cc-window-controls">
          <button
            type="button"
            className="cc-window-button"
            aria-label="最小化"
            onClick={() => void minimizeWindow()}
          >
            <svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true">
              <path d="M2 5h6" stroke="currentColor" strokeWidth="1.2" />
            </svg>
          </button>
          <button
            type="button"
            className="cc-window-button"
            aria-label="最大化"
            onClick={() => void toggleMaximizeWindow()}
          >
            <svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true">
              <rect
                x="2"
                y="2"
                width="6"
                height="6"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.1"
              />
            </svg>
          </button>
          <button
            type="button"
            className="cc-window-button cc-window-close"
            aria-label="关闭"
            onClick={() => void handleClose()}
          >
            <svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true">
              <path
                d="M2.2 2.2l5.6 5.6M7.8 2.2L2.2 7.8"
                stroke="currentColor"
                strokeWidth="1.2"
              />
            </svg>
          </button>
        </div>
      </div>
    </header>
  );
}
