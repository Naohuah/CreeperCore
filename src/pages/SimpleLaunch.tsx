import { useEffect, useState } from "react";
import {
  ChevronDown,
  Layers3,
  Play,
  RotateCcw,
  Settings2,
  UserPlus,
} from "lucide-react";
import { useAppStore } from "../store";
import { api } from "../lib/bridge";
import { accountKindLabel, cx, loaderLabel, versionTitle } from "../lib/format";
import { CreeperMark } from "../components/CreeperMark";
import { SkinHead } from "../components/SkinHead";
import { useAccountSkin } from "../lib/useAccountSkin";
import { DiagnosticsDialog } from "../components/DiagnosticsDialog";
import { VersionSelectDialog } from "../components/VersionSelectDialog";
import { InstanceDialog } from "../components/InstanceDialog";
import { CCBadge } from "../ui/primitives";

export function SimpleLaunch() {
  const boot = useAppStore((s) => s.boot);
  const game = useAppStore((s) => s.game);
  const navigate = useAppStore((s) => s.navigate);
  const launch = useAppStore((s) => s.launch);
  const showOverlay = useAppStore((s) => s.showOverlay);
  const setAccountDialogOpen = useAppStore((s) => s.setAccountDialogOpen);
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [latestWorld, setLatestWorld] = useState<string | null>(null);

  const account = boot?.config.accounts.find(
    (item) => item.id === boot?.config.activeAccountId,
  );
  const selected = boot?.versions.find(
    (item) => item.id === boot?.config.selectedVersion,
  );
  const skin = useAccountSkin(account);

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

  if (!selected) {
    return (
      <div className="cc-launch">
        <section className="cc-launch-empty">
          <CreeperMark size={64} />
          <h1>还没有可启动的版本</h1>
          <p>先安装一个 Minecraft 版本，或者把游戏目录指向已有的 .minecraft。</p>
          <button type="button" className="cc-launch-main-button" onClick={() => navigate("downloads")}>
            <Play size={17} fill="currentColor" />
            安装版本
          </button>
        </section>
      </div>
    );
  }

  return (
    <div className={cx("cc-launch", game.running && "is-running")}>
      <div className="cc-launch-stage">
        <button
          type="button"
          className="cc-launch-avatar"
          onClick={() => setAccountDialogOpen(true)}
          aria-label="切换账户"
        >
          {skin ? (
            <SkinHead skin={skin} size={92} label={account?.username ?? "玩家"} />
          ) : (
            <CreeperMark size={92} />
          )}
        </button>

        <h1>{account?.username ?? "未选择账户"}</h1>
        <button
          type="button"
          className="cc-launch-account"
          onClick={() => setAccountDialogOpen(true)}
        >
          {account ? `${accountKindLabel(account.kind)} · 切换账户` : "创建或登录账户"}
        </button>

        <button
          type="button"
          className="cc-launch-main-button"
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
          <button type="button" className="cc-launch-resume" onClick={() => startGame(latestWorld)}>
            <RotateCcw size={12} />
            继续最近世界
            <span>{latestWorld}</span>
          </button>
        )}

        <div className="cc-launch-meta">
          <button
            type="button"
            className={cx("cc-launch-status", `is-${statusTone}`)}
            onClick={() => setDiagnosticsOpen(true)}
          >
            <span />
            {statusText}
            <ChevronDown size={12} />
          </button>
          <span className="cc-launch-sep" />
          <CCBadge tone="neutral">{loaderLabel(selected.loader)}</CCBadge>
          <span>Java {boot.selectedJava?.major ?? "自动"}</span>
        </div>

        <div className="cc-launch-instance">
          <button type="button" className="cc-launch-instance-main" onClick={() => setPickerOpen(true)}>
            <span className="cc-launch-instance-icon"><Layers3 size={15} /></span>
            <span className="cc-launch-instance-copy">
              <strong>{versionTitle(selected.id, selected.inheritsFrom, selected.loader)}</strong>
              <small>{boot.config.memoryMb} MB · {selected.hasClient ? "文件完整" : "文件不全"}</small>
            </span>
            <ChevronDown size={13} />
          </button>
          <button
            type="button"
            className="cc-launch-instance-settings"
            title="版本设置"
            aria-label="版本设置"
            onClick={() => setSettingsOpen(true)}
          >
            <Settings2 size={15} />
          </button>
        </div>
      </div>

      <VersionSelectDialog open={pickerOpen} onClose={() => setPickerOpen(false)} />
      <InstanceDialog open={settingsOpen} versionId={selected.id} onClose={() => setSettingsOpen(false)} />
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
