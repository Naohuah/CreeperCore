import { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  Grip,
  Layers,
  Play,
  RotateCcw,
  Settings2,
  UserPlus,
} from "lucide-react";
import { useAppStore } from "../store";
import { api } from "../lib/bridge";
import { accountKindLabel, cx, loaderLabel, versionTitle } from "../lib/format";
import { clampHomeBox, DEFAULT_HOME_LAYOUT, type HomeWidgetId } from "../lib/homeLayout";
import { CreeperMark } from "../components/CreeperMark";
import { SkinHead } from "../components/SkinHead";
import { useAccountSkin } from "../lib/useAccountSkin";
import { DiagnosticsDialog } from "../components/DiagnosticsDialog";
import { VersionSelectDialog } from "../components/VersionSelectDialog";
import { InstanceDialog } from "../components/InstanceDialog";

export function FreeformLaunch() {
  const boot = useAppStore((s) => s.boot);
  const game = useAppStore((s) => s.game);
  const navigate = useAppStore((s) => s.navigate);
  const launch = useAppStore((s) => s.launch);
  const showOverlay = useAppStore((s) => s.showOverlay);
  const setAccountDialogOpen = useAppStore((s) => s.setAccountDialogOpen);
  const appearance = useAppStore((s) => s.appearance);
  const setAppearance = useAppStore((s) => s.setAppearance);
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [latestWorld, setLatestWorld] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(appearance.home);
  const canvasRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{
    id: HomeWidgetId;
    startX: number;
    startY: number;
    box: { x: number; y: number; w: number };
  } | null>(null);

  const account = boot?.config.accounts.find(
    (item) => item.id === boot.config.activeAccountId,
  );
  const selected = boot?.versions.find(
    (item) => item.id === boot?.config.selectedVersion,
  );
  const skin = useAccountSkin(account);
  const home = editing ? draft : appearance.home;

  useEffect(() => {
    setDraft(appearance.home);
  }, [appearance.home]);

  useEffect(() => {
    if (!selected?.id) {
      setLatestWorld(null);
      return;
    }
    let active = true;
    void api
      .listInstanceEntries(selected.id, "saves")
      .then((entries) => {
        if (!active) return;
        const latest = entries
          .filter((entry) => entry.isDir)
          .sort((a, b) => (b.modified ?? "").localeCompare(a.modified ?? ""))[0];
        setLatestWorld(latest?.name ?? null);
      })
      .catch(() => {
        if (active) setLatestWorld(null);
      });
    return () => {
      active = false;
    };
  }, [selected?.id]);

  if (!boot) return null;

  const diagnostics = boot.diagnostics;
  const issueCount =
    diagnostics?.items.filter(
      (item) => item.severity === "warn" || item.severity === "error",
    ).length ?? 0;
  const statusTone = diagnostics?.hasMissingFiles
    ? "error"
    : issueCount > 0
      ? "warn"
      : "ok";
  const statusText = diagnostics?.hasMissingFiles
    ? "需要补全核心文件"
    : issueCount > 0
      ? `${issueCount} 项运行提示`
      : "运行环境正常";

  const startGame = (quickPlayWorld?: string) => {
    if (!selected) {
      navigate("downloads");
      return;
    }
    if (game.running) {
      showOverlay();
      return;
    }
    if (!account) {
      setAccountDialogOpen(true);
      return;
    }
    void launch(selected.id, quickPlayWorld);
  };

  const startDrag = (id: HomeWidgetId, event: React.PointerEvent) => {
    if (!editing) return;
    const box = home[id];
    dragRef.current = {
      id,
      startX: event.clientX,
      startY: event.clientY,
      box: { ...box },
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const moveDrag = (event: React.PointerEvent) => {
    const drag = dragRef.current;
    const canvas = canvasRef.current;
    if (!drag || !canvas) return;
    const rect = canvas.getBoundingClientRect();
    const dx = ((event.clientX - drag.startX) / rect.width) * 100;
    const dy = ((event.clientY - drag.startY) / rect.height) * 100;
    setDraft((current) => ({
      ...current,
      [drag.id]: clampHomeBox({
        ...drag.box,
        x: drag.box.x + dx,
        y: drag.box.y + dy,
      }),
    }));
  };

  const endDrag = (event: React.PointerEvent) => {
    if (!dragRef.current) return;
    event.currentTarget.releasePointerCapture(event.pointerId);
    dragRef.current = null;
  };

  const finishEditing = () => {
    setAppearance({ home: draft });
    setEditing(false);
  };

  const resetLayout = () => {
    setDraft({ ...DEFAULT_HOME_LAYOUT });
    setAppearance({ home: DEFAULT_HOME_LAYOUT });
  };

  const widget = (id: HomeWidgetId, className: string, content: React.ReactNode) => {
    const box = home[id];
    return (
      <div
        className={cx("freeform-widget", className, editing && "is-editable")}
        style={{
          left: `${box.x}%`,
          top: `${box.y}%`,
          width: `${box.w}%`,
        }}
        onPointerDown={(event) => startDrag(id, event)}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onClickCapture={(event) => {
          if (editing) {
            event.preventDefault();
            event.stopPropagation();
          }
        }}
      >
        {editing && (
          <span className="freeform-grip" aria-hidden="true">
            <Grip size={12} />
          </span>
        )}
        {content}
      </div>
    );
  };

  if (!selected) {
    return (
      <div className="page launch-page freeform-launch">
        <section className="launch-empty">
          <CreeperMark size={52} />
          <h2>还没有可启动的版本</h2>
          <p>先安装一个 Minecraft 版本，或者把游戏目录指向已有的 .minecraft。</p>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => navigate("downloads")}
          >
            安装版本
          </button>
        </section>
      </div>
    );
  }

  return (
    <div className={cx("page launch-page freeform-launch", editing && "is-editing")}>
      <div className="freeform-toolbar">
        {editing ? (
          <>
            <span>拖动组件调整位置</span>
            <button type="button" className="btn btn-ghost btn-sm" onClick={resetLayout}>
              <RotateCcw size={13} />
              恢复默认
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={finishEditing}>
              完成
            </button>
          </>
        ) : (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => {
              setDraft(appearance.home);
              setEditing(true);
            }}
          >
            <Grip size={13} />
            编辑首页布局
          </button>
        )}
      </div>

      <div className={cx("freeform-canvas", editing && "is-editing")} ref={canvasRef}>
        {widget(
          "identity",
          "freeform-identity",
          <>
            <div className="launch-hero-avatar">
              {skin ? (
                <SkinHead skin={skin} size={78} label={account?.username ?? "玩家"} />
              ) : (
                <CreeperMark size={78} />
              )}
            </div>
            <h1>{account?.username ?? "未选择账户"}</h1>
            <button
              type="button"
              className="launch-hero-kind launch-hero-account-link"
              onClick={() => setAccountDialogOpen(true)}
            >
              {account
                ? `${accountKindLabel(account.kind)} · 切换账户`
                : "点击创建账户"}
            </button>
          </>,
        )}

        {widget(
          "launch",
          "freeform-launch-main",
          <>
            <button
              type="button"
              className="launch-hero-button"
              onClick={() => startGame()}
              disabled={game.launching}
            >
              {!account ? (
                <UserPlus size={18} />
              ) : (
                <Play size={18} fill="currentColor" />
              )}
              {!account
                ? "创建账户"
                : game.running && game.ready
                  ? "回到游戏"
                  : game.launching || game.running
                    ? "正在启动…"
                    : "启动游戏"}
            </button>
            {latestWorld && account && !game.launching && !game.running && (
              <button
                type="button"
                className="launch-hero-resume"
                onClick={() => startGame(latestWorld)}
              >
                <Play size={12} fill="currentColor" />
                继续最近世界
                <span>{latestWorld}</span>
              </button>
            )}
          </>,
        )}

        {widget(
          "status",
          "freeform-status",
          <button
            type="button"
            className={cx("launch-status", `is-${statusTone}`)}
            onClick={() => setDiagnosticsOpen(true)}
          >
            <span className="inline-status-dot" />
            {statusText}
            <ChevronDown size={12} />
          </button>,
        )}

        {widget(
          "instance",
          "freeform-instance",
          <div className="launch-instance">
            <button
              type="button"
              className="launch-instance-main"
              onClick={() => setPickerOpen(true)}
            >
              <span className="launch-instance-icon">
                <Layers size={16} />
              </span>
              <span className="launch-instance-copy">
                <strong>
                  {versionTitle(selected.id, selected.inheritsFrom, selected.loader)}
                </strong>
                <small>
                  {loaderLabel(selected.loader)} ·{" "}
                  {boot.selectedJava ? `Java ${boot.selectedJava.major}` : "Java 自动"} ·{" "}
                  {boot.config.memoryMb} MB
                </small>
              </span>
              <ChevronDown size={14} />
            </button>
            <button
              type="button"
              className="launch-instance-settings"
              title="版本设置"
              aria-label="版本设置"
              onClick={() => setSettingsOpen(true)}
            >
              <Settings2 size={16} />
            </button>
          </div>,
        )}
      </div>

      <VersionSelectDialog open={pickerOpen} onClose={() => setPickerOpen(false)} />
      <InstanceDialog
        open={settingsOpen}
        versionId={selected.id}
        onClose={() => setSettingsOpen(false)}
      />
      <DiagnosticsDialog
        open={diagnosticsOpen}
        onClose={() => setDiagnosticsOpen(false)}
        onRepair={() => {
          setDiagnosticsOpen(false);
          void useAppStore.getState().repair(selected.id);
        }}
      />
    </div>
  );
}
