import { useState } from "react";
import {
  Archive,
  CircleAlert,
  FolderOpen,
  LogIn,
  MonitorPlay,
  Play,
  Save,
  Square,
  Trash,
  Wrench,
} from "lucide-react";

import { api } from "../../lib/bridge";
import {
  cx,
  errorMessage,
  formatElapsed,
  formatMemory,
  formatPlaytime,
  relativeFrom,
  instanceLabel,
  loaderLabel,
  shortPath,
} from "../../lib/format";
import { historyFor } from "../../lib/history";
import { useInstanceCovers } from "../../lib/useInstanceCovers";
import { useNow } from "../../lib/useNow";
import { useAppStore } from "../../store";
import type { VersionSettings } from "../../lib/types";
import {
  Badge,
  Button,
  Drawer,
  EmptyState,
  InstanceCover,
  Section,
  Select,
  Slider,
  Spinner,
  Switch,
  Textarea,
} from "../../ui";
import { gameVersionOf, isInstanceBroken } from "./InstanceCard";
import { useInstanceActions } from "./useInstanceActions";
import styles from "./InstanceDrawer.module.css";

type IsolateMode = "inherit" | "on" | "off";

interface FormSnapshot {
  javaPath: string;
  jvmArgs: string;
  isolateMode: IsolateMode;
  memoryMb: number;
  memoryOverride: boolean;
}

function snapshotFrom(
  settings: VersionSettings | undefined,
  globalMemory: number,
): FormSnapshot {
  return {
    javaPath: settings?.javaPath ?? "",
    jvmArgs: settings?.jvmArgs ?? "",
    isolateMode:
      settings?.isolate == null ? "inherit" : settings.isolate ? "on" : "off",
    memoryMb: settings?.memoryMb ?? globalMemory,
    memoryOverride: settings?.memoryMb != null,
  };
}

export function InstanceDrawer() {
  const versionId = useAppStore((state) => state.instanceDrawerId);
  if (!versionId) return null;
  return <InstanceDrawerContent key={versionId} versionId={versionId} />;
}

function InstanceDrawerContent({ versionId }: { versionId: string }) {
  const boot = useAppStore((state) => state.boot);
  const game = useAppStore((state) => state.game);
  const close = useAppStore((state) => state.closeInstanceDrawer);
  const openDrawer = useAppStore((state) => state.openInstanceDrawer);
  const refresh = useAppStore((state) => state.refresh);
  const toast = useAppStore((state) => state.toast);
  const launch = useAppStore((state) => state.launch);
  const showOverlay = useAppStore((state) => state.showOverlay);
  const confirmStopGame = useAppStore((state) => state.confirmStopGame);
  const selectVersion = useAppStore((state) => state.selectVersion);
  const setAccountDialogOpen = useAppStore((state) => state.setAccountDialogOpen);
  const actions = useInstanceActions();
  const covers = useInstanceCovers([versionId]);
  const now = useNow(1000, Boolean(versionId) && game.running);

  const version = boot?.versions.find((item) => item.id === versionId) ?? null;
  const settings = boot?.config.versionSettings?.[versionId];
  const globalMemory = boot?.config.memoryMb ?? 4096;
  const globalIsolate = boot?.config.isolateVersions ?? false;

  const [javaPath, setJavaPath] = useState(() => settings?.javaPath ?? "");
  const [jvmArgs, setJvmArgs] = useState(() => settings?.jvmArgs ?? "");
  const [isolateMode, setIsolateMode] = useState<IsolateMode>(
    () => snapshotFrom(settings, globalMemory).isolateMode,
  );
  const [memoryMb, setMemoryMb] = useState(
    () => settings?.memoryMb ?? globalMemory,
  );
  const [memoryOverride, setMemoryOverride] = useState(
    () => settings?.memoryMb != null,
  );
  const [baseline, setBaseline] = useState<FormSnapshot>(() =>
    snapshotFrom(settings, globalMemory),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!boot || !version) {
    return (
      <Drawer
        open
        onClose={close}
        width={460}
        title="实例不存在"
        description="它可能刚刚被删除，或者版本目录已经被移走"
      >
        <EmptyState
          compact
          art={<CircleAlert size={22} />}
          title="找不到这个实例"
          description="刷新实例列表，或者回到资源中心重新安装这个版本。"
          action={
            <Button variant="secondary" size="sm" onClick={() => void refresh(true)}>
              刷新实例列表
            </Button>
          }
        />
      </Drawer>
    );
  }

  const config = boot.config;
  const label = instanceLabel(version.id, version.inheritsFrom, version.loader);
  const current = config.selectedVersion === versionId;
  const running = game.running && game.versionId === versionId;
  const launching = game.launching && game.versionId === versionId;
  const broken = isInstanceBroken(version);
  const account =
    config.accounts.find((item) => item.id === config.activeAccountId) ??
    config.accounts[0] ??
    null;
  const history = historyFor(versionId);
  const savedIsolate = settings?.isolate ?? globalIsolate;
  const effectiveGameDir = savedIsolate
    ? `${config.gameDir}\\versions\\${versionId}\\game`
    : config.gameDir;
  const isolateEffective = isolateMode === "inherit" ? globalIsolate : isolateMode === "on";
  const chosenJava = boot.javas.find((java) => java.path === javaPath) ?? null;
  const javaWarning =
    chosenJava && version.javaMajor && chosenJava.major !== version.javaMajor
      ? `此实例建议 Java ${version.javaMajor}，所选 Java ${chosenJava.major} 可能导致无法启动`
      : null;
  const dirty =
    javaPath !== baseline.javaPath ||
    jvmArgs !== baseline.jvmArgs ||
    isolateMode !== baseline.isolateMode ||
    memoryOverride !== baseline.memoryOverride ||
    (memoryOverride && memoryMb !== baseline.memoryMb);
  const repairing = actions.busy?.versionId === versionId && actions.busy.kind === "repair";
  const backingUp =
    actions.busy?.versionId === versionId && actions.busy.kind === "backup";
  const deleting = actions.busy?.versionId === versionId && actions.busy.kind === "delete";

  const javaOptions = [
    {
      value: "",
      label: boot.selectedJava ? `自动（Java ${boot.selectedJava.major}）` : "自动选择",
      hint: boot.selectedJava?.vendor,
    },
    ...boot.javas.map((java) => ({
      value: java.path,
      label: `Java ${java.major}`,
      hint: `${java.vendor}${java.recommended ? " · 推荐" : ""}`,
    })),
  ];

  const primaryLabel = running
    ? "回到游戏"
    : launching
      ? "正在启动…"
      : broken
        ? "校验并修复"
        : !account
          ? "创建账户"
          : "进入游戏";
  const primaryIcon = running ? (
    <MonitorPlay size={17} />
  ) : broken ? (
    <Wrench size={17} />
  ) : !account ? (
    <LogIn size={17} />
  ) : (
    <Play size={17} fill="currentColor" />
  );

  const onPrimary = () => {
    if (running) {
      showOverlay();
      return;
    }
    if (launching) return;
    if (broken) {
      void actions.repairFiles(version);
      return;
    }
    if (!account) {
      setAccountDialogOpen(true);
      return;
    }
    void launch(versionId);
  };

  const save = async () => {
    if (saving || !dirty) return;
    setSaving(true);
    setError(null);
    try {
      const payload = {
        memoryMb: memoryOverride ? memoryMb : null,
        javaPath: javaPath.trim() ? javaPath.trim() : null,
        jvmArgs: jvmArgs.trim() ? jvmArgs.trim() : null,
        isolate: isolateMode === "inherit" ? null : isolateMode === "on",
      };
      await api.saveVersionSettings(versionId, payload);
      await refresh(true);
      setJavaPath(payload.javaPath ?? "");
      setJvmArgs(payload.jvmArgs ?? "");
      setBaseline({
        javaPath: payload.javaPath ?? "",
        jvmArgs: payload.jvmArgs ?? "",
        isolateMode,
        memoryMb: memoryOverride ? memoryMb : globalMemory,
        memoryOverride,
      });
      toast("success", "启动设置已保存", label);
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setSaving(false);
    }
  };

  const reset = () => {
    setJavaPath(baseline.javaPath);
    setJvmArgs(baseline.jvmArgs);
    setIsolateMode(baseline.isolateMode);
    setMemoryMb(baseline.memoryMb);
    setMemoryOverride(baseline.memoryOverride);
    setError(null);
  };

  return (
    <Drawer
      open
      onClose={close}
      width={460}
      title={label}
      description={`${loaderLabel(version.loader)}${version.loaderVersion ? ` ${version.loaderVersion}` : ""} · 游戏 ${gameVersionOf(version)} · Java ${version.javaMajor ?? "自动"}`}
      headerExtra={
        running ? (
          <Badge tone="success" dot>
            运行中
          </Badge>
        ) : current ? (
          <Badge tone="accent">当前实例</Badge>
        ) : undefined
      }
      footer={
        <>
          <span className={styles.footerHint}>
            {dirty ? "启动设置已修改" : "启动设置已保存"}
          </span>
          <Button variant="ghost" size="sm" disabled={!dirty || saving} onClick={reset}>
            放弃
          </Button>
          <Button
            variant="primary"
            size="sm"
            icon={<Save size={14} />}
            loading={saving}
            disabled={!dirty}
            onClick={() => void save()}
          >
            保存设置
          </Button>
        </>
      }
    >
      <div className={styles.body}>
        <InstanceCover
          versionId={version.id}
          loader={version.loader}
          coverUrl={covers[versionId]}
          className={styles.cover}
        >
          <div className={styles.coverOverlay}>
            <div className={styles.coverTop}>
              {running ? (
                <span className={cx(styles.status, styles.statusRunning)}>
                  <span className={styles.statusDot} />
                  运行中
                </span>
              ) : current ? (
                <span className={cx(styles.status, styles.statusCurrent)}>
                  <span className={styles.statusDot} />
                  当前实例
                </span>
              ) : (
                <span className={styles.status}>已安装</span>
              )}
              {broken && (
                <span className={cx(styles.status, styles.statusDanger)}>
                  <CircleAlert size={11} />
                  文件缺失
                </span>
              )}
            </div>
            <span className={styles.coverLabel} title={version.id}>
              {label}
            </span>
          </div>
        </InstanceCover>

        <div className={styles.actions}>
          <Button
            variant="primary"
            size="lg"
            className={styles.primaryAction}
            icon={primaryIcon}
            loading={launching || repairing}
            disabled={launching}
            onClick={onPrimary}
          >
            {repairing ? "正在校验…" : primaryLabel}
          </Button>
          <Button
            variant="secondary"
            size="lg"
            icon={<FolderOpen size={15} />}
            onClick={() => actions.openDirectory(versionId)}
          >
            打开目录
          </Button>
        </div>

        {running && (
          <p className={styles.runningLine} role="status">
            <span className={styles.runningDot} />
            已运行
            <span className="sl-mono">{formatElapsed(game.startedAt, now)}</span>
            {game.ready ? " · 窗口已就绪" : " · 正在等待窗口"}
            <Button
              size="sm"
              variant="ghost"
              icon={<Square size={12} />}
              onClick={() => void confirmStopGame()}
            >
              停止
            </Button>
          </p>
        )}
        {launching && (
          <p className={styles.runningLine} role="status">
            <Spinner size={13} />
            正在构建启动链，请稍候…
          </p>
        )}

        <div className={styles.facts}>
          <div className={styles.fact}>
            <span className={styles.factLabel}>游戏目录</span>
            <code className={styles.factValue} title={effectiveGameDir}>
              {shortPath(effectiveGameDir, 42)}
            </code>
          </div>
          <div className={styles.fact}>
            <span className={styles.factLabel}>上次游玩</span>
            <span className={styles.factValue}>
              {history?.lastPlayedAt
                ? `${relativeFrom(history.lastPlayedAt)} · 累计 ${formatPlaytime(history.playSeconds)}`
                : "从未启动"}
            </span>
          </div>
        </div>

        <Section title="启动设置" description="只对这个实例生效">
          <div className={styles.settings}>
            <div className={styles.settingRow}>
              <div className={styles.settingCopy}>
                <p className={styles.settingLabel}>Java 运行时</p>
                <p className={styles.settingDesc}>
                  选择启动这个实例使用的 Java，自动会匹配版本所需的 Java 大版本。
                </p>
              </div>
              <div className={styles.settingControl}>
                <Select
                  ariaLabel="Java 运行时"
                  className={styles.controlSelect}
                  value={javaPath}
                  onChange={setJavaPath}
                  options={javaOptions}
                />
                {javaWarning ? (
                  <p className={styles.fieldWarning}>
                    <CircleAlert size={12} />
                    {javaWarning}
                  </p>
                ) : (
                  <p className={styles.fieldHint}>
                    {javaPath ? "仅对此实例生效" : "跟随全局设置"}
                  </p>
                )}
              </div>
            </div>

            <div className={styles.settingRow}>
              <div className={styles.settingCopy}>
                <p className={styles.settingLabel}>内存分配</p>
                <p className={styles.settingDesc}>
                  给这个实例分配的堆内存。模组越多、视距越大，需要的内存越多。
                </p>
              </div>
              <div className={styles.settingControl}>
                <Slider
                  className={styles.controlSlider}
                  min={512}
                  max={32768}
                  step={512}
                  value={memoryMb}
                  label="实例内存"
                  format={(value) => formatMemory(value)}
                  onChange={(value) => {
                    setMemoryMb(value);
                    setMemoryOverride(true);
                  }}
                />
                <p className={styles.fieldHint}>
                  {memoryOverride ? (
                    <>
                      单独设置 ·{" "}
                      <button
                        type="button"
                        className={styles.linkButton}
                        onClick={() => {
                          setMemoryMb(globalMemory);
                          setMemoryOverride(false);
                        }}
                      >
                        跟随全局 {formatMemory(globalMemory)}
                      </button>
                    </>
                  ) : (
                    <>
                      跟随全局 {formatMemory(globalMemory)} ·{" "}
                      <button
                        type="button"
                        className={styles.linkButton}
                        onClick={() => setMemoryOverride(true)}
                      >
                        单独设置
                      </button>
                    </>
                  )}
                </p>
              </div>
            </div>

            <div className={styles.settingBlock}>
              <div className={styles.settingCopy}>
                <p className={styles.settingLabel}>JVM 参数</p>
                <p className={styles.settingDesc}>
                  追加到启动命令的参数，留空时使用全局设置。
                </p>
              </div>
              <Textarea
                rows={3}
                value={jvmArgs}
                placeholder={config.jvmArgs || "例如 -XX:+UseG1GC -XX:MaxGCPauseMillis=50"}
                aria-label="JVM 参数"
                onChange={(event) => setJvmArgs(event.target.value)}
              />
              {config.jvmArgs && (
                <p className={styles.blockHint} title={config.jvmArgs}>
                  全局参数：{config.jvmArgs}
                </p>
              )}
            </div>

            <div className={styles.settingRow}>
              <div className={styles.settingCopy}>
                <p className={styles.settingLabel}>版本隔离</p>
                <p className={styles.settingDesc}>
                  开启后使用独立的 mods、config 与存档目录；关闭则与其他实例共用游戏目录。
                </p>
              </div>
              <div className={styles.settingControl}>
                <Switch
                  checked={isolateEffective}
                  label="版本隔离"
                  onChange={(checked) => setIsolateMode(checked ? "on" : "off")}
                />
                <p className={styles.fieldHint}>
                  {isolateMode === "inherit"
                    ? `跟随全局（${globalIsolate ? "开启" : "关闭"}）`
                    : isolateMode === "on"
                      ? "此实例单独开启"
                      : "此实例单独关闭"}
                  {isolateMode !== "inherit" && (
                    <>
                      {" · "}
                      <button
                        type="button"
                        className={styles.linkButton}
                        onClick={() => setIsolateMode("inherit")}
                      >
                        跟随全局
                      </button>
                    </>
                  )}
                </p>
              </div>
            </div>
          </div>
          {error && (
            <p className={styles.formError} role="alert">
              <CircleAlert size={13} />
              {error}
            </p>
          )}
        </Section>

        <Section title="实例操作" description="维护这个实例的数据">
          <div className={styles.actionList}>
            <div className={styles.actionRow}>
              <div className={styles.actionCopy}>
                <p className={styles.actionLabel}>设为当前实例</p>
                <p className={styles.actionDesc}>
                  主页、状态栏与 Ctrl+Enter 都会使用这个实例。
                </p>
              </div>
              <Button
                size="sm"
                variant={current ? "ghost" : "secondary"}
                disabled={current || Boolean(actions.busy)}
                onClick={() => void selectVersion(versionId)}
              >
                {current ? "当前实例" : "设为当前"}
              </Button>
            </div>
            <div className={styles.actionRow}>
              <div className={styles.actionCopy}>
                <p className={styles.actionLabel}>创建备份</p>
                <p className={styles.actionDesc}>
                  立即备份存档与设置，稍后可以在备份页恢复。
                </p>
              </div>
              <Button
                size="sm"
                variant="secondary"
                icon={<Archive size={14} />}
                loading={backingUp}
                disabled={Boolean(actions.busy)}
                onClick={() => void actions.createBackup(version)}
              >
                立即备份
              </Button>
            </div>
            <div className={styles.actionRow}>
              <div className={styles.actionCopy}>
                <p className={styles.actionLabel}>校验并修复文件</p>
                <p className={styles.actionDesc}>
                  检查核心文件、资源对象与缺失依赖，自动补全缺失文件。
                </p>
              </div>
              <Button
                size="sm"
                variant="secondary"
                icon={<Wrench size={14} />}
                loading={repairing}
                disabled={Boolean(actions.busy)}
                onClick={() => void actions.repairFiles(version)}
              >
                校验修复
              </Button>
            </div>
          </div>
        </Section>

        <section className={styles.danger}>
          <div className={styles.dangerCopy}>
            <p className={styles.dangerTitle}>危险区</p>
            <p className={styles.dangerText}>
              删除后这个实例的版本目录与游戏文件会被永久删除磁盘文件，无法恢复。共享的
              assets、libraries 与其他实例不受影响。
              {running && <span className={styles.dangerNote}>这个实例正在运行，需要先停止游戏。</span>}
            </p>
          </div>
          <Button
            variant="danger"
            size="sm"
            icon={<Trash size={14} />}
            loading={deleting}
            disabled={Boolean(actions.busy) || running}
            onClick={() =>
              void actions.deleteInstance(version, {
                beforeConfirm: close,
                onCancelled: () => openDrawer(versionId),
              })
            }
          >
            永久删除实例
          </Button>
        </section>
      </div>
    </Drawer>
  );
}