import { AlertTriangle } from "lucide-react";
import { useAppStore } from "../store";
import { cx } from "../lib/format";
import { CCButton } from "../ui/primitives";
import { Modal } from "./Modal";

export function ConfirmDialog() {
  const dialog = useAppStore((s) => s.confirmDialog);
  const finish = useAppStore((s) => s.finishConfirm);

  return (
    <Modal
      open={Boolean(dialog)}
      onClose={() => finish(false)}
      size="sm"
      className="confirm-modal"
      dismissible
    >
      {dialog && (
        <div className="cc-confirm">
          <span className={cx("cc-confirm-icon", dialog.danger && "is-danger")}>
            <AlertTriangle size={22} />
          </span>
          <div>
            <h2>{dialog.title}</h2>
            <p>{dialog.description}</p>
          </div>
          <div className="cc-confirm-actions">
            <CCButton variant="ghost" onClick={() => finish(false)}>
              {dialog.cancelLabel ?? "取消"}
            </CCButton>
            <CCButton
              variant={dialog.danger ? "danger" : "primary"}
              onClick={() => finish(true)}
              autoFocus
            >
              {dialog.confirmLabel ?? "确认"}
            </CCButton>
          </div>
        </div>
      )}
    </Modal>
  );
}
