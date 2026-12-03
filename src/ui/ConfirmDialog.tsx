import { useAppStore } from "../store";
import { Button } from "./Button";
import { Dialog } from "./Overlay";
import styles from "./ConfirmDialog.module.css";

export function ConfirmDialog() {
  const confirmDialog = useAppStore((state) => state.confirmDialog);
  const finish = useAppStore((state) => state.finishConfirm);
  return (
    <Dialog
      open={Boolean(confirmDialog)}
      onClose={() => finish(false)}
      title={confirmDialog?.title}
      size="sm"
      footer={
        <>
          <Button onClick={() => finish(false)}>
            {confirmDialog?.cancelLabel ?? "取消"}
          </Button>
          <Button
            variant={confirmDialog?.danger ? "danger" : "primary"}
            onClick={() => finish(true)}
          >
            {confirmDialog?.confirmLabel ?? "确认"}
          </Button>
        </>
      }
    >
      <p className={styles.copy}>{confirmDialog?.description}</p>
    </Dialog>
  );
}
