import {
  AlertTriangle,
  CheckCircle2,
  Info,
  XCircle,
} from "lucide-react";

import { api } from "../../lib/bridge";
import { cx, errorMessage, formatDateTime } from "../../lib/format";
import { useAppStore } from "../../store";
import { Button, Dialog } from "../../ui";
import styles from "./DiagnosticsDialog.module.css";

const ICONS = {
  ok: CheckCircle2,
  info: Info,
  warn: AlertTriangle,
  error: XCircle,
} as const;

export function DiagnosticsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const boot = useAppStore((state) => state.boot);
  const repair = useAppStore((state) => state.repair);
  const toast = useAppStore((state) => state.toast);
  const diagnostics = boot?.diagnostics;
  const selected = boot?.versions.find((version) => version.id === boot?.config.selectedVersion);

  const items = [...(diagnostics?.items ?? [])].sort((left, right) => {
    const order = { error: 0, warn: 1, info: 2, ok: 3 } as Record<string, number>;
    return (order[left.severity] ?? 4) - (order[right.severity] ?? 4);
  });

  const openDir = async () => {
    try {
      await api.openPath("game", selected?.id);
    } catch (error) {
      toast("error", "无法打开目录", errorMessage(error));
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="lg"
      title="运行检查"
      description={
        selected
          ? `检查 Java、核心文件、内存与模组依赖 · ${formatDateTime(diagnostics?.checkedAt)}`
          : "选择一个实例后可以运行检查"
      }
      footer={
        <>
          <span className={styles.footerNote}>
            {diagnostics?.javaMajor ? `Java ${diagnostics.javaMajor}` : "Java 未知"}
          </span>
          <Button variant="ghost" onClick={() => void openDir()}>
            打开目录
          </Button>
          {diagnostics?.hasMissingFiles && (
            <Button
              variant="primary"
              onClick={() => {
                onClose();
                void repair(selected?.id);
              }}
            >
              修复缺失文件
            </Button>
          )}
          <Button variant="secondary" onClick={onClose}>
            关闭
          </Button>
        </>
      }
    >
      {!diagnostics ? (
        <p style={{ color: "var(--text-3)", padding: "12px 0" }}>
          还没有检查结果。选择一个实例并启动一次后，这里会显示诊断详情。
        </p>
      ) : (
        <>
          <div className={styles.summary}>
            <span className={styles.score}>{Math.round(diagnostics.score)}</span>
            <div className={styles.summaryCopy}>
              <p className={styles.summaryTitle}>{diagnostics.headline}</p>
              <p className={styles.summaryText}>
                {diagnostics.level === "ready"
                  ? "可以放心启动游戏"
                  : diagnostics.level === "attention"
                    ? "建议处理后再启动，体验会更稳定"
                    : "存在阻塞启动的问题，请先修复"}
              </p>
            </div>
          </div>
          <div className={styles.list}>
            {items.map((item) => {
              const Icon = ICONS[item.severity as keyof typeof ICONS] ?? Info;
              return (
                <div key={item.id} className={styles.item}>
                  <Icon size={17} className={cx(styles.itemIcon, styles[item.severity])} />
                  <div className={styles.itemCopy}>
                    <p className={styles.itemTitle}>{item.title}</p>
                    <p className={styles.itemDetail}>{item.detail}</p>
                    {item.action && <p className={styles.itemAction}>{item.action}</p>}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </Dialog>
  );
}