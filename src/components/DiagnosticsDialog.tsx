import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Info,
  RefreshCw,
  Wrench,
} from "lucide-react";
import { useAppStore } from "../store";
import { Modal } from "./Modal";
import { cx } from "../lib/format";
import { CCBadge, CCButton } from "../ui/primitives";

interface DiagnosticsDialogProps {
  open: boolean;
  onClose: () => void;
  onRepair: () => void;
}

const ICONS = {
  ok: Check,
  info: Info,
  warn: AlertTriangle,
  error: AlertCircle,
};

export function DiagnosticsDialog({
  open,
  onClose,
  onRepair,
}: DiagnosticsDialogProps) {
  const boot = useAppStore((s) => s.boot);
  const refresh = useAppStore((s) => s.refresh);
  const navigate = useAppStore((s) => s.navigate);
  const report = boot?.diagnostics;
  const issueCount =
    report?.items.filter(
      (item) => item.severity === "warn" || item.severity === "error",
    ).length ?? 0;
  const tone =
    report?.level === "danger" || report?.hasMissingFiles
      ? "danger"
      : issueCount > 0
        ? "attention"
        : "ready";
  const SummaryIcon =
    tone === "danger" ? AlertCircle : tone === "attention" ? AlertTriangle : CheckCircle2;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="运行检查"
      description="检查 Java、核心文件、资源和当前版本的模组状态。"
      size="md"
      className="cc-diagnostics-modal"
      footer={
        <>
          <CCButton
            variant="ghost"
            icon={<RefreshCw size={14} />}
            onClick={() => {
              void refresh(true);
            }}
          >
            重新检查
          </CCButton>
          {report?.hasMissingFiles ? (
            <CCButton variant="primary" icon={<Wrench size={14} />} onClick={onRepair}>
              修复核心文件
            </CCButton>
          ) : (
            <CCButton variant="secondary" onClick={onClose}>
              完成
            </CCButton>
          )}
        </>
      }
    >
      {!report ? (
        <div className="cc-instance-empty">正在读取运行环境…</div>
      ) : (
        <div className="cc-diagnostics">
          <div className={cx("cc-diagnostics-summary", `is-${tone}`)}>
            <span className="cc-diagnostics-score">{report.score}</span>
            <div>
              <strong>
                {tone === "attention"
                  ? `可以启动，有 ${issueCount} 项提示`
                  : report.headline}
              </strong>
              <span>满分 100 · 所有检查均在本地完成</span>
            </div>
            <SummaryIcon size={21} />
          </div>

          <div className="cc-diagnostics-list">
            {report.items.map((item) => {
              const Icon = ICONS[item.severity as keyof typeof ICONS] ?? Info;
              return (
                <article className={cx("cc-diagnostic-row", `is-${item.severity}`)} key={item.id}>
                  <span className="cc-diagnostic-icon">
                    <Icon size={14} />
                  </span>
                  <div>
                    <strong>{item.title}</strong>
                    <p>{item.detail}</p>
                  </div>
                  {item.fixable && <CCBadge tone="warn">可修复</CCBadge>}
                </article>
              );
            })}
          </div>

          {report.items.some((item) => item.action === "mods") && (
            <button
              type="button"
              className="cc-text-button"
              onClick={() => {
                onClose();
                navigate("mods");
              }}
            >
              前往模组管理
            </button>
          )}
        </div>
      )}
    </Modal>
  );
}
