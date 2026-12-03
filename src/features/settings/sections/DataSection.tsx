import { useState } from "react";
import { FileText, FolderOpen, HardDrive } from "lucide-react";

import { api } from "../../../lib/bridge";
import { errorMessage } from "../../../lib/format";
import { useAppStore } from "../../../store";
import { Button } from "../../../ui";
import { SettingsNote, SettingsRow } from "../SettingsRow";
import styles from "../Settings.module.css";

type DataTarget = "root" | "game" | "logs";

const TARGET_LABEL: Record<DataTarget, string> = {
  root: "启动器目录",
  game: "游戏目录",
  logs: "日志目录",
};

export function DataSection() {
  const gameDir = useAppStore((state) => state.boot?.config.gameDir);
  const toast = useAppStore((state) => state.toast);
  const [busy, setBusy] = useState<DataTarget | null>(null);
  const [error, setError] = useState<string | null>(null);

  const open = async (target: DataTarget) => {
    if (busy) return;
    setBusy(target);
    setError(null);
    try {
      await api.openPath(target);
    } catch (err) {
      const message = errorMessage(err);
      setError(`无法打开${TARGET_LABEL[target]}：${message}`);
      toast("error", `无法打开${TARGET_LABEL[target]}`, message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <SettingsRow
        label="启动器目录"
        description="配置、账户、皮肤缓存与启动日志都保存在这里；可以直接备份整个目录来迁移启动器数据。"
        control={
          <Button
            size="sm"
            variant="secondary"
            icon={<HardDrive size={14} />}
            loading={busy === "root"}
            disabled={busy !== null}
            onClick={() => void open("root")}
          >
            打开目录
          </Button>
        }
      />

      <SettingsRow
        label="游戏目录"
        description="Minecraft 的游戏文件、存档、资源包与模组都在这里。"
        control={
          <Button
            size="sm"
            variant="secondary"
            icon={<FolderOpen size={14} />}
            loading={busy === "game"}
            disabled={busy !== null}
            onClick={() => void open("game")}
          >
            打开目录
          </Button>
        }
      />

      <SettingsRow
        label="日志目录"
        description="启动器与游戏运行日志用于排查启动失败、崩溃与模组冲突。"
        control={
          <Button
            size="sm"
            variant="secondary"
            icon={<FileText size={14} />}
            loading={busy === "logs"}
            disabled={busy !== null}
            onClick={() => void open("logs")}
          >
            打开目录
          </Button>
        }
      />

      <div className={styles.infoHeader}>
        <span className={styles.infoHeaderTitle}>数据位置</span>
        <span className={styles.infoHeaderHint}>便携说明</span>
      </div>
      <div className={styles.infoRow}>
        <div className={styles.accountEmptyCopy}>
          <span className={styles.accountEmptyTitle}>全部数据都在本机</span>
          <span className={styles.javaMeta}>
            启动器数据保存在系统应用数据目录，游戏本体与存档保存在下面的游戏目录；主题、背景图与皮肤库保存在本机浏览器存储中。卸载启动器默认不会删除游戏目录。
          </span>
          <span className={styles.monoPath} title={gameDir}>
            {gameDir ?? "未设置游戏目录"}
          </span>
        </div>
      </div>

      {error && (
        <div className={styles.noteBlock}>
          <SettingsNote tone="danger">{error}。请确认目录存在，或检查系统权限。</SettingsNote>
        </div>
      )}

      <div className={styles.noteBlock}>
        <SettingsNote>
          Creeper Core 不提供自定义数据目录，避免迁移后账户与皮肤缓存失效；如需迁移，请直接复制上面的启动器目录。
        </SettingsNote>
      </div>
    </>
  );
}
