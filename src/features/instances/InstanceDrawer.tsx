import { useEffect, useState } from "react";
import {
  Archive,
  CheckCircle2,
  CircleAlert,
  FolderOpen,
  Globe,
  LogIn,
  MonitorPlay,
  Play,
  Package,
  Save,
  Settings2,
  ShieldAlert,
  Square,
  Trash,
  Wrench,
} from "lucide-react";

import { api, isTauri, pickSaveModpackFile } from "../../lib/bridge";
import {
  cx,
  errorMessage,
  formatBytes,
  formatElapsed,
  formatMemory,
  formatPlaytime,
  formatRelative,
  relativeFrom,
  instanceLabel,
  loaderLabel,
  shortPath,
} from "../../lib/format";
import { historyFor } from "../../lib/history";
import { useNow } from "../../lib/useNow";
import { useAppStore } from "../../store";
import type { InstanceEntry, VersionDetail, VersionSettings } from "../../lib/types";
import {
  Badge,
  Button,
  Drawer,
  EmptyState,
  Section,
  Select,
  Slider,
  Switch,
  Tabs,
  Textarea,
} from "../../ui";
import { gameVersionOf, isInstanceBroken } from "./InstanceCard";
import { useInstanceActions } from "./useInstanceActions";
import styles from "./InstanceDrawer.module.css";

type IsolateMode = "inherit" | "on" | "off";
type DrawerTab = "config" | "worlds";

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
  const askConfirm = useAppStore((state) => state.askConfirm);
  const actions = useInstanceActions();
  const now = useNow(1000, Boolean(versionId) && game.running);

  const version = boot?.versions.find((item) => item.id === versionId) ?? null;
  const settings = boot?.config.versionSettings?.[versionId];
  const globalMemory = boot?.config.memoryMb ?? 4096;
  const globalIsolate = boot?.config.isolateVersions ?? false;

  const [tab, setTab] = useState<DrawerTab>("config");
  const [detail, setDetail] = useState<VersionDetail | null>(null);
  const [saves, setSaves] = useState<InstanceEntry[]>([]);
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
  const [exportingPack, setExportingPack] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void api
      .getVersionDetail(versionId)
      .then((res) => {
        if (active) setDetail(res);
      })
      .catch(() => undefined);
    void api
      .listInstanceEntries(versionId, "saves")
      .then((entries) => {
        if (active) {
          setSaves(
            entries
              .filter((e) => e.isDir)
              .sort((a, b) => (b.modified ?? "").localeCompare(a.modified ?? "")),
          );
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [versionId]);

  if (!boot || !version) {
    return (
      <Drawer
        open
        onClose={close}
        width={480}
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
  const effectiveGameDir =
    detail?.gameDir ??
    (savedIsolate
      ? `${config.gameDir}\\versions\\${versionId}\\game`
      : config.gameDir);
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

  const requestClose = () => {
    if (!dirty) {
      close();
      return;
    }
    void askConfirm({
      title: "放弃未保存的启动设置？",
      description: `你在「${label}」修改的启动参数尚未保存，关闭抽屉将丢失这些改动。`,
      confirmLabel: "放弃并关闭",
      cancelLabel: "继续编辑",
      danger: true,
    }).then((accepted) => {
      if (accepted) close();
    });
  };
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
    ? "查看日志"
    : launching
      ? "正在启动…"
      : broken
        ? "校验并修复"
        : !account
          ? "创建账户"
          : "进入游戏";
  const primaryIcon = running ? (
    <MonitorPlay size={16} />
  ) : broken ? (
    <Wrench size={16} />
  ) : !account ? (
    <LogIn size={16} />
  ) : (
    <Play size={16} fill="currentColor" />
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

  const missingTotal =
    detail ? (detail.clientJarExists ? 0 : 1) + detail.librariesMissing + detail.assetsMissing : 0;

  return (
    <Drawer
      open
      onClose={requestClose}
      width={640}
      title={label}
      description={`${loaderLabel(version.loader)}${version.loaderVersion ? ` ${version.loaderVersion}` : ""} · 游戏 ${gameVersionOf(version)} · Java ${version.javaMajor ?? "自动"}`}
      headerExtra={
        running ? (
          <Badge tone="success" dot>
            运行中
          </Badge>
        ) : broken ? (
          <Badge tone="danger">文件缺失</Badge>
        ) : current ? (
          <Badge tone="accent">当前实例</Badge>
        ) : undefined
      }
      footer={
        tab === "config" || dirty ? (
          <>
            <span className={styles.footerHint}>
              {dirty ? "启动设置已修改" : "启动设置已同步"}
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
        ) : (
          <>
            <span className={styles.footerHint}>实例标识：{version.id}</span>
            <Button variant="secondary" size="sm" onClick={requestClose}>
              关闭
            </Button>
          </>
        )
      }
    >
      <div className={styles.body}>
        <div className={styles.actions}>
          <Button
            variant="primary"
            size="md"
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
            size="md"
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

        <Tabs<DrawerTab>
          value={tab}
          onChange={setTab}
          ariaLabel="实例详情分区"
          options={[
            { value: "config", label: "启动配置", icon: <Settings2 size={14} /> },
            {
              value: "worlds",
              label: "存档与维护",
              icon: <ShieldAlert size={14} />,
              count: saves.length > 0 ? saves.length : undefined,
            },
          ]}
        />

        {tab === "config" ? (
          <>
            <div className={styles.facts}>
              <div className={styles.fact}>
                <span className={styles.factLabel}>游戏目录</span>
                <code className={styles.factValue} title={effectiveGameDir}>
                  {shortPath(effectiveGameDir, 44)}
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

            <Section title="启动参数" description="仅作用于当前实例">
              <div className={styles.settings}>
                <div className={styles.settingRow}>
                  <div className={styles.settingCopy}>
                    <p className={styles.settingLabel}>Java 运行时</p>
                    <p className={styles.settingDesc}>
                      自动模式会优先匹配版本要求的 Java 大版本。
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
                        {javaPath ? "单独指定" : "跟随全局设置"}
                      </p>
                    )}
                  </div>
                </div>

                <div className={styles.settingRow}>
                  <div className={styles.settingCopy}>
                    <p className={styles.settingLabel}>内存分配</p>
                    <p className={styles.settingDesc}>
                      模组较多或视距较高时建议分配 4–8 GB。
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
                            恢复全局 {formatMemory(globalMemory)}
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
                      留空时使用全局参数；填入则追加或覆盖本实例启动参数。
                    </p>
                  </div>
                  <Textarea
                    rows={2}
                    value={jvmArgs}
                    placeholder={config.jvmArgs || "例如 -XX:+UseG1GC -XX:MaxGCPauseMillis=50"}
                    aria-label="JVM 参数"
                    onChange={(event) => setJvmArgs(event.target.value)}
                  />
                </div>

                <div className={styles.settingRow}>
                  <div className={styles.settingCopy}>
                    <p className={styles.settingLabel}>版本隔离</p>
                    <p className={styles.settingDesc}>
                      独立存放本实例的 mods、config 与 saves。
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
                          ? "单独开启"
                          : "单独关闭"}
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
          </>
        ) : (
          <>
            {detail && (
              <div className={styles.integrityGrid}>
                <div className={styles.integrityTile}>
                  <span className={styles.integrityLabel}>核心完整度</span>
                  <span className={styles.integrityVal}>
                    {missingTotal === 0 ? (
                      <span className={styles.okInline}>
                        <CheckCircle2 size={13} /> 完整
                      </span>
                    ) : (
                      <span className={styles.warnInline}>缺 {missingTotal} 项</span>
                    )}
                  </span>
                </div>
                <div className={styles.integrityTile}>
                  <span className={styles.integrityLabel}>运行库</span>
                  <span className={cx(styles.integrityVal, "sl-tabular")}>
                    {detail.librariesCount} 个
                  </span>
                </div>
                <div className={styles.integrityTile}>
                  <span className={styles.integrityLabel}>模组数</span>
                  <span className={cx(styles.integrityVal, "sl-tabular")}>
                    {detail.modsCount} 个
                  </span>
                </div>
              </div>
            )}

            <Section
              title="单人存档"
              description={saves.length > 0 ? "点击可直接进入对应世界" : "暂无本地存档"}
            >
              {saves.length === 0 ? (
                <p className={styles.emptySaves}>
                  该实例下还没有存档。启动游戏并创建世界后，这里会支持一键直达。
                </p>
              ) : (
                <div className={styles.savesList}>
                  {saves.map((world) => (
                    <div key={world.name} className={styles.saveRow}>
                      <span className={styles.saveIcon}>
                        <Globe size={15} />
                      </span>
                      <div className={styles.saveCopy}>
                        <span className={styles.saveName}>{world.name}</span>
                        <span className={styles.saveMeta}>
                          {world.modified
                            ? `最近修改 ${formatRelative(world.modified)}`
                            : "本地存档"}
                        </span>
                      </div>
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={running || launching || !account}
                        icon={<Play size={12} fill="currentColor" />}
                        onClick={() => void launch(versionId, world.name)}
                      >
                        进入世界
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </Section>

            <Section title="维护操作">
              <div className={styles.actionList}>
                <div className={styles.actionRow}>
                  <div className={styles.actionCopy}>
                    <p className={styles.actionLabel}>设为当前实例</p>
                    <p className={styles.actionDesc}>
                      主页与快捷键 Ctrl+Enter 将默认启动这个实例。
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
                      快速打包存档与配置快照，可在备份页随时回退。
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
                    <p className={styles.actionLabel}>导出整合包（.mrpack）</p>
                    <p className={styles.actionDesc}>
                      打包模组、配置、光影与资源包便于分享，自动排除个人存档与日志。
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    icon={<Package size={14} />}
                    loading={exportingPack}
                    disabled={Boolean(actions.busy) || exportingPack}
                    onClick={() => {
                      void (async () => {
                        if (!isTauri()) {
                          toast("info", "桌面版支持导出整合包", "请在桌面客户端中使用导出功能");
                          return;
                        }
                        const out = await pickSaveModpackFile(version.id);
                        if (!out) return;
                        setExportingPack(true);
                        try {
                          const res = await api.exportInstanceModpack(version.id, out, version.displayName);
                          toast(
                            "success",
                            "整合包导出完成",
                            `已打包 ${res.fileCount} 个文件（${formatBytes(res.totalBytes)}）`,
                          );
                        } catch (err) {
                          toast("error", "导出整合包失败", errorMessage(err));
                        } finally {
                          setExportingPack(false);
                        }
                      })();
                    }}
                  >
                    导出整合包
                  </Button>
                </div>
                <div className={styles.actionRow}>
                  <div className={styles.actionCopy}>
                    <p className={styles.actionLabel}>校验并修复文件</p>
                    <p className={styles.actionDesc}>
                      重新校验核心 JAR、运行库与资源文件，补全缺失项。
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
                  永久删除此实例目录与游戏文件，共享的 assets 与 libraries 不受影响。
                  {running && <span className={styles.dangerNote}>实例正在运行，需先停止游戏。</span>}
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
                永久删除
              </Button>
            </section>
          </>
        )}
      </div>
    </Drawer>
  );
}
