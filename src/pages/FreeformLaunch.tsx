import { useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  Grip,
  Layers3,
  Maximize2,
  Minimize2,
  Play,
  RotateCcw,
  Settings2,
  UserPlus,
} from "lucide-react";
import { useAppStore } from "../store";
import { api } from "../lib/bridge";
import { accountKindLabel, cx, loaderLabel, versionTitle } from "../lib/format";
import {
  DEFAULT_HOME_LAYOUT,
  HOME_WIDGET_IDS,
  type HomeLayout,
  type HomeWidgetId,
} from "../lib/homeLayout";
import { CreeperMark } from "../components/CreeperMark";
import { SkinHead } from "../components/SkinHead";
import { useAccountSkin } from "../lib/useAccountSkin";
import { DiagnosticsDialog } from "../components/DiagnosticsDialog";
import { VersionSelectDialog } from "../components/VersionSelectDialog";
import { InstanceDialog } from "../components/InstanceDialog";
import { CCBadge, CCButton } from "../ui/primitives";

export function FreeformLaunch() {
  const boot = useAppStore((s) => s.boot);
  const game = useAppStore((s) => s.game);
  const navigate = useAppStore((s) => s.navigate);
  const launch = useAppStore((s) => s.launch);
  const showOverlay = useAppStore((s) => s.showOverlay);
  const setAccountDialogOpen = useAppStore((s) => s.setAccountDialogOpen);
  const appearance = useAppStore((s) => s.appearance);
  const setAppearance = useAppStore((s) => s.setAppearance);
  const editing = useAppStore((s) => s.homeEditing);
  const setHomeEditing = useAppStore((s) => s.setHomeEditing);
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [latestWorld, setLatestWorld] = useState<string | null>(null);
  const [draft, setDraft] = useState<HomeLayout>(appearance.home);
  const [dragId, setDragId] = useState<HomeWidgetId | null>(null);

  const account = boot?.config.accounts.find(
    (item) => item.id === boot?.config.activeAccountId,
  );
  const selected = boot?.versions.find(
    (item) => item.id === boot?.config.selectedVersion,
  );
  const skin = useAccountSkin(account);

  useEffect(() => {
    if (!editing) setDraft(appearance.home);
  }, [appearance.home, editing]);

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

  const moveWidget = (id: HomeWidgetId, direction: -1 | 1) => {
    setDraft((current) => {
      const order = [...current.order];
      const index = order.indexOf(id);
      const next = index + direction;
      if (index < 0 || next < 0 || next >= order.length) return current;
      [order[index], order[next]] = [order[next], order[index]];
      return { ...current, order };
    });
  };

  const reorder = (target: HomeWidgetId) => {
    if (!dragId || dragId === target) return;
    setDraft((current) => {
      const order = current.order.filter((id) => id !== dragId);
      const index = order.indexOf(target);
      order.splice(index < 0 ? order.length : index, 0, dragId);
      return { ...current, order };
    });
    setDragId(null);
  };

  const toggleSize = (id: HomeWidgetId) => {
    setDraft((current) => ({
      ...current,
      sizes: {
        ...current.sizes,
        [id]: current.sizes[id] === "wide" ? "compact" : "wide",
      },
    }));
  };

  const finishEditing = () => {
    setAppearance({ home: draft });
    setHomeEditing(false);
  };

  const resetLayout = () => {
    setDraft({ ...DEFAULT_HOME_LAYOUT, sizes: { ...DEFAULT_HOME_LAYOUT.sizes }, order: [...DEFAULT_HOME_LAYOUT.order] });
  };

  const widget = (id: HomeWidgetId, content: React.ReactNode) => {
    const size = draft.sizes[id] ?? "compact";
    return (
      <section
        key={id}
        className={cx(
          "cc-home-widget",
          `cc-home-${id}`,
          `is-${size}`,
          editing && "is-editing",
          dragId === id && "is-dragging",
        )}
        draggable={editing}
        onDragStart={() => setDragId(id)}
        onDragOver={(event) => {
          if (editing) event.preventDefault();
        }}
        onDrop={() => reorder(id)}
      >
        {editing && (
          <div className="cc-home-widget-tools">
            <span className="cc-home-drag" title="拖动排序">
              <Grip size={12} />
            </span>
            <button type="button" onClick={() => moveWidget(id, -1)} title="前移">
              <ArrowLeft size={12} />
            </button>
            <button type="button" onClick={() => moveWidget(id, 1)} title="后移">
              <ArrowRight size={12} />
            </button>
            <button
              type="button"
              onClick={() => toggleSize(id)}
              title={size === "wide" ? "改为窄卡" : "改为宽卡"}
            >
              {size === "wide" ? <Minimize2 size={12} /> : <Maximize2 size={12} />}
            </button>
          </div>
        )}
        {content}
      </section>
    );
  };

  if (!selected) {
    return (
      <div className="cc-page cc-home">
        <section className="cc-empty">
          <CreeperMark size={52} />
          <strong>还没有可启动的版本</strong>
          <p>先安装一个 Minecraft 版本，或者把游戏目录指向已有的 .minecraft。</p>
          <CCButton variant="primary" onClick={() => navigate("downloads")}>
            安装版本
          </CCButton>
        </section>
      </div>
    );
  }

  const layout = editing ? draft : appearance.home;
  const ordered = layout.order.filter((id) => HOME_WIDGET_IDS.includes(id));

  return (
    <div className={cx("cc-page cc-home", editing && "is-editing")}>
      {editing && (
        <div className="cc-home-toolbar">
          <span>拖动卡片排序，箭头微调，按钮切换宽窄</span>
          <CCButton variant="ghost" size="sm" onClick={resetLayout}>
            <RotateCcw size={13} />
            恢复默认
          </CCButton>
          <CCButton variant="primary" size="sm" onClick={finishEditing}>
            完成
          </CCButton>
        </div>
      )}

      <div className="cc-home-grid">
        {ordered.map((id) => {
          if (id === "identity") {
            return widget(
              id,
              <>
                <div className="cc-home-avatar">
                  {skin ? (
                    <SkinHead skin={skin} size={72} label={account?.username ?? "玩家"} />
                  ) : (
                    <CreeperMark size={72} />
                  )}
                </div>
                <h1>{account?.username ?? "未选择账户"}</h1>
                <button
                  type="button"
                  className="cc-home-account-link"
                  onClick={() => setAccountDialogOpen(true)}
                >
                  {account
                    ? `${accountKindLabel(account.kind)} · 切换账户`
                    : "点击创建账户"}
                </button>
                <div className="cc-home-identity-actions">
                  <CCButton size="sm" variant="secondary" onClick={() => navigate("skin")}>
                    皮肤
                  </CCButton>
                  <CCButton size="sm" variant="ghost" onClick={() => setAccountDialogOpen(true)}>
                    账户
                  </CCButton>
                </div>
              </>,
            );
          }
          if (id === "launch") {
            return widget(
              id,
              <>
                <span className="cc-widget-label">启动</span>
                <button
                  type="button"
                  className="cc-home-play"
                  onClick={() => startGame()}
                  disabled={game.launching}
                >
                  {!account ? <UserPlus size={18} /> : <Play size={18} fill="currentColor" />}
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
                    className="cc-home-resume"
                    onClick={() => startGame(latestWorld)}
                  >
                    <Play size={11} fill="currentColor" />
                    继续最近世界
                    <span>{latestWorld}</span>
                  </button>
                )}
              </>,
            );
          }
          if (id === "status") {
            return widget(
              id,
              <>
                <span className="cc-widget-label">运行状态</span>
                <button
                  type="button"
                  className={cx("cc-status-button", `is-${statusTone}`)}
                  onClick={() => setDiagnosticsOpen(true)}
                >
                  <span className="cc-status-dot" />
                  {statusText}
                  <ChevronDown size={12} />
                </button>
                <div className="cc-home-stats">
                  <span><strong>{boot.mods.length}</strong> 模组</span>
                  <span><strong>{boot.backups.length}</strong> 备份</span>
                  <span><strong>{boot.versions.length}</strong> 版本</span>
                </div>
              </>,
            );
          }
          return widget(
            id,
            <>
              <span className="cc-widget-label">当前实例</span>
              <div className="cc-instance-panel">
                <button
                  type="button"
                  className="cc-instance-main"
                  onClick={() => setPickerOpen(true)}
                >
                  <span className="cc-instance-icon">
                    <Layers3 size={16} />
                  </span>
                  <span className="cc-instance-copy">
                    <strong>{versionTitle(selected.id, selected.inheritsFrom, selected.loader)}</strong>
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
                  className="cc-instance-settings"
                  title="版本设置"
                  aria-label="版本设置"
                  onClick={() => setSettingsOpen(true)}
                >
                  <Settings2 size={16} />
                </button>
              </div>
              <div className="cc-instance-meta">
                <CCBadge tone="neutral">{selected.displayName}</CCBadge>
                <CCBadge tone="accent">{loaderLabel(selected.loader)}</CCBadge>
              </div>
            </>,
          );
        })}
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
