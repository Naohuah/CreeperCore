import { useState } from "react";
import { Activity, FolderOpen } from "lucide-react";

import { isTauri, pickDirectory } from "../../../lib/bridge";
import { formatMemory } from "../../../lib/format";
import { useAppStore } from "../../../store";
import { Button, FieldHint, Input, Slider, Switch, Textarea } from "../../../ui";
import { SettingsNote, SettingsRow } from "../SettingsRow";
import {
  MEMORY_MAX,
  MEMORY_MIN,
  MEMORY_STEP,
  WINDOW_MIN_HEIGHT,
  WINDOW_MIN_WIDTH,
  type SettingsDraft,
  type SettingsErrors,
  type UpdateDraft,
} from "../settingsDraft";
import styles from "../Settings.module.css";

interface GameSectionProps {
  draft: SettingsDraft;
  update: UpdateDraft;
  errors: SettingsErrors;
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, Math.round(value)));
}

export function GameSection({ draft, update, errors }: GameSectionProps) {
  const config = useAppStore((state) => state.boot?.config);
  const system = useAppStore((state) => state.boot?.system);
  const toast = useAppStore((state) => state.toast);
  const setDiagnosticsOpen = useAppStore((state) => state.setDiagnosticsOpen);
  const [picking, setPicking] = useState(false);

  const gameDirChanged = Boolean(config && draft.gameDir.trim() !== config.gameDir);

  const changeGameDir = async () => {
    if (picking) return;
    setPicking(true);
    try {
      const dir = await pickDirectory("选择 Minecraft 游戏目录", draft.gameDir || undefined);
      if (!dir) {
        if (!isTauri()) {
          toast("info", "浏览器预览模式", "目录选择只在桌面版可用；桌面版会让你选择 .minecraft 目录");
        }
        return;
      }
      update("gameDir", dir);
      toast("info", "已选择新的游戏目录", "保存后会重新扫描版本，当前实例选择可能被重置");
    } finally {
      setPicking(false);
    }
  };

  return (
    <>
      <SettingsRow
        stacked
        label="游戏目录"
        description="Minecraft 的 .minecraft 目录。更改后会重新扫描版本列表；当前实例选择可能被重置，账户与设置不会丢失。"
        error={errors.gameDir}
        control={
          <>
            <div className={styles.pathBlock}>
              <span className={styles.monoPath} title={draft.gameDir}>
                {draft.gameDir.trim() || "未设置"}
              </span>
              <Button
                size="sm"
                variant="secondary"
                icon={<FolderOpen size={14} />}
                loading={picking}
                onClick={() => void changeGameDir()}
              >
                更改
              </Button>
            </div>
            {gameDirChanged && (
              <div className={styles.inlineNote}>
                <SettingsNote tone="warning">
                  已修改游戏目录：保存后会重新扫描该目录的版本，当前实例选择可能被重置。
                </SettingsNote>
              </div>
            )}
          </>
        }
      />

      <SettingsRow
        label="版本隔离"
        description="每个实例使用独立的 mods、存档与配置目录，互不影响。关闭后所有实例共用游戏目录。"
        control={
          <Switch
            checked={draft.isolateVersions}
            onChange={(checked) => update("isolateVersions", checked)}
            label="版本隔离"
          />
        }
      />

      <SettingsRow
        label="窗口尺寸"
        description="游戏窗口的默认宽高（像素），启动时会按此尺寸创建窗口；全屏模式下忽略。"
        error={errors.width ?? errors.height}
        control={
          <div className={styles.numberFields}>
            <Input
              className={styles.numberField}
              type="number"
              min={WINDOW_MIN_WIDTH}
              max={7680}
              step={1}
              value={draft.width}
              aria-label="游戏窗口宽度"
              onChange={(event) => update("width", Number(event.target.value) || 0)}
              onBlur={() => update("width", clamp(draft.width, WINDOW_MIN_WIDTH, 7680))}
            />
            <span className={styles.times} aria-hidden="true">
              ×
            </span>
            <Input
              className={styles.numberField}
              type="number"
              min={WINDOW_MIN_HEIGHT}
              max={4320}
              step={1}
              value={draft.height}
              aria-label="游戏窗口高度"
              onChange={(event) => update("height", Number(event.target.value) || 0)}
              onBlur={() => update("height", clamp(draft.height, WINDOW_MIN_HEIGHT, 4320))}
            />
          </div>
        }
      />

      <SettingsRow
        label="全屏启动"
        description="启动后直接进入全屏；游戏内仍可用 F11 切换窗口。"
        control={
          <Switch
            checked={draft.fullscreen}
            onChange={(checked) => update("fullscreen", checked)}
            label="全屏启动"
          />
        }
      />

      <SettingsRow
        label="启动后最小化"
        description="游戏启动后自动最小化启动器，避免挡住游戏窗口。"
        control={
          <Switch
            checked={draft.minimizeOnLaunch}
            onChange={(checked) => update("minimizeOnLaunch", checked)}
            label="启动后最小化"
          />
        }
      />

      <SettingsRow
        label="启动后关闭启动器"
        description="把游戏交给系统后退出启动器；游戏进程会继续运行，不会影响存档。"
        control={
          <Switch
            checked={draft.closeAfterLaunch}
            onChange={(checked) => update("closeAfterLaunch", checked)}
            label="启动后关闭启动器"
          />
        }
      />

      <SettingsRow
        label="启动前自动备份"
        description="每次启动前把当前实例的存档打包为安全快照，会额外占用磁盘空间。"
        control={
          <Switch
            checked={draft.autoBackupBeforeLaunch}
            onChange={(checked) => update("autoBackupBeforeLaunch", checked)}
            label="启动前自动备份"
          />
        }
      />

      <SettingsRow
        label="崩溃时显示日志"
        description="游戏异常退出时自动弹出崩溃报告与日志摘要，方便定位模组或 Java 问题。"
        control={
          <Switch
            checked={draft.showLogOnCrash}
            onChange={(checked) => update("showLogOnCrash", checked)}
            label="崩溃时显示日志"
          />
        }
      />

      <SettingsRow
        label="全局内存"
        description={`分配给游戏的堆内存。物理内存 ${formatMemory(system?.totalMemoryMb)}，建议 4096–8192 MB；过高会让系统缺少可用内存。`}
        error={errors.memoryMb}
        control={
          <span className={styles.controlSlider}>
            <Slider
              min={MEMORY_MIN}
              max={MEMORY_MAX}
              step={MEMORY_STEP}
              value={draft.memoryMb}
              onChange={(value) => update("memoryMb", value)}
              label="全局内存分配"
              format={(value) => (value >= 1024 ? `${value / 1024} GB` : `${value} MB`)}
            />
          </span>
        }
      />

      <SettingsRow
        label="运行检查"
        description="检查 Java、核心文件、内存与模组依赖；缺失文件可以在结果里一键修复。"
        control={
          <Button
            size="sm"
            variant="secondary"
            icon={<Activity size={14} />}
            onClick={() => setDiagnosticsOpen(true)}
          >
            开始检查
          </Button>
        }
      />

      <SettingsRow
        stacked
        label="全局 JVM 参数"
        description="追加到所有实例的启动参数中；实例自己的 JVM 参数会覆盖这里的值。"
        control={
          <>
            <Textarea
              value={draft.jvmArgs}
              rows={3}
              spellCheck={false}
              aria-label="全局 JVM 参数"
              placeholder="-XX:+UseG1GC -XX:MaxGCPauseMillis=50"
              onChange={(event) => update("jvmArgs", event.target.value)}
            />
            <FieldHint>
              留空使用默认参数；每行一个或空格分隔。错误参数会导致 Java 无法启动，且只在下次启动时生效。
            </FieldHint>
          </>
        }
      />
    </>
  );
}