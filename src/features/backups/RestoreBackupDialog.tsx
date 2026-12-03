import { Archive, ArchiveRestore, ShieldCheck, TriangleAlert } from "lucide-react";

import { formatBytes, formatDateTime } from "../../lib/format";
import type { BackupInfo } from "../../lib/types";
import { Badge, Button, Dialog } from "../../ui";
import styles from "./RestoreBackupDialog.module.css";

export function RestoreBackupDialog({
  backup,
  targetLabel,
  gameRunning,
  restoring,
  error,
  onClose,
  onConfirm,
}: {
  backup: BackupInfo | null;
  targetLabel: string;
  gameRunning: boolean;
  restoring: boolean;
  error: string | null;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <Dialog
      open={Boolean(backup)}
      onClose={onClose}
      title="恢复备份"
      description={
        backup
          ? "「" + backup.name + "」会覆盖「" + targetLabel + "」的当前存档与配置。"
          : undefined
      }
      size="md"
      dismissible={!restoring}
      footer={
        <>
          <Button onClick={onClose} disabled={restoring}>
            取消
          </Button>
          <Button
            variant="danger"
            icon={<ArchiveRestore size={14} />}
            loading={restoring}
            onClick={onConfirm}
          >
            开始恢复
          </Button>
        </>
      }
    >
      {backup ? (
        <div className={styles.body}>
          <div className={styles.summary}>
            <span className={styles.summaryIcon}>
              <Archive size={18} />
            </span>
            <div className={styles.summaryCopy}>
              <div className={styles.summaryTitleRow}>
                <span className={styles.summaryName} title={backup.name}>
                  {backup.name}
                </span>
                <Badge tone={backup.kind === "full" ? "accent" : "neutral"}>
                  {backup.kind === "full" ? "完整快照" : "存档备份"}
                </Badge>
              </div>
              <div className={styles.summaryMeta}>
                <span>{formatDateTime(backup.createdAt)}</span>
                <span>{formatBytes(backup.sizeBytes)}</span>
                <span>{backup.fileCount} 个文件</span>
              </div>
            </div>
          </div>

          {backup.note ? (
            <p className={styles.note}>「{backup.note}」</p>
          ) : null}

          <p className={styles.safety}>
            <ShieldCheck size={14} />
            恢复前会自动为当前状态创建一份安全快照，如果恢复结果不满意，可以再恢复回来。
          </p>

          {gameRunning ? (
            <p className={styles.warn}>
              <TriangleAlert size={14} />
              游戏正在运行，恢复可能因文件占用而失败，建议先退出游戏。
            </p>
          ) : null}

          {error ? (
            <p className={styles.error} role="alert">
              <TriangleAlert size={14} />
              {error}
            </p>
          ) : null}
        </div>
      ) : null}
    </Dialog>
  );
}
