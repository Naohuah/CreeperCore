import { useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FileDown,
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
  const navigate = useAppStore((state) => state.navigate);
  const openSettings = useAppStore((state) => state.openSettings);
  const setAccountDialogOpen = useAppStore((state) => state.setAccountDialogOpen);
  const toast = useAppStore((state) => state.toast);
  const [exporting, setExporting] = useState(false);
  const diagnostics = boot?.diagnostics;
  const selected = boot?.versions.find((version) => version.id === boot?.config.selectedVersion);

  const items = [...(diagnostics?.items ?? [])].sort((left, right) => {
    const order = { error: 0, warn: 1, info: 2, ok: 3 } as Record<string, number>;
    return (order[left.severity] ?? 4) - (order[right.severity] ?? 4);
  });

  const exportReport = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const savedPath = await api.exportDiagnosticBundle();
      toast("success", "诊断报告已导出", `已自动脱敏并定位到 ${savedPath}`);
    } catch (error) {
      toast("error", "导出诊断报告失败", errorMessage(error));
    } finally {
      setExporting(false);
    }
  };

  const openDir = async () => {
    try {
      await api.openPath("game", selected?.id);
    } catch (error) {
      toast("error", "无法打开目录", errorMessage(error));
    }
  };

  const renderAction = (action: string, severity: string) => {
    if (!action || action === "none" || severity === "ok") return null;
    if (action === "repair") {
      return (
        <Button
          size="sm"
          variant="soft"
          onClick={() => {
            onClose();
            void repair(selected?.id);
          }}
        >
          修复文件
        </Button>
      );
    }
    if (action === "java") {
      return (
        <Button
          size="sm"
          variant="secondary"
          iconRight={<ArrowRight size={12} />}
          onClick={() => {
            onClose();
            openSettings("java");
          }}
        >
          配置 Java
        </Button>
      );
    }
    if (action === "mods") {
      return (
        <Button
          size="sm"
          variant="secondary"
          iconRight={<ArrowRight size={12} />}
          onClick={() => {
            onClose();
            navigate("mods");
          }}
        >
          管理模组
        </Button>
      );
    }
    if (action === "account") {
      return (
        <Button
          size="sm"
          variant="secondary"
          iconRight={<ArrowRight size={12} />}
          onClick={() => {
            onClose();
            setAccountDialogOpen(true);
          }}
        >
          账户管理
        </Button>
      );
    }
    if (action === "settings") {
      return (
        <Button
          size="sm"
          variant="secondary"
          iconRight={<ArrowRight size={12} />}
          onClick={() => {
            onClose();
            openSettings("game");
          }}
        >
          游戏设置
        </Button>
      );
    }
    return null;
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
          <Button
            variant="ghost"
            icon={<FileDown size={14} />}
            loading={exporting}
            onClick={() => void exportReport()}
          >
            导出诊断报告
          </Button>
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
            <span
              className={cx(
                styles.score,
                diagnostics.level === "attention" && styles.scoreWarn,
                diagnostics.level === "danger" && styles.scoreDanger,
              )}
            >
              {Math.round(diagnostics.score)}
            </span>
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
              const actionNode = renderAction(item.action, item.severity);
              return (
                <div key={item.id} className={styles.item}>
                  <Icon size={17} className={cx(styles.itemIcon, styles[item.severity])} />
                  <div className={styles.itemCopy}>
                    <p className={styles.itemTitle}>{item.title}</p>
                    <p className={styles.itemDetail}>{item.detail}</p>
                  </div>
                  {actionNode && <div className={styles.itemBtn}>{actionNode}</div>}
                </div>
              );
            })}
          </div>
        </>
      )}
    </Dialog>
  );
}
