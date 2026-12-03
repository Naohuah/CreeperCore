import { useEffect, useId, useState } from "react";
import { ShieldCheck, TriangleAlert } from "lucide-react";

import { formatDateTime } from "../../lib/format";
import { Button, Dialog, FieldHint, Input, Segmented, Textarea } from "../../ui";
import styles from "./CreateBackupDialog.module.css";

type BackupKind = "saves" | "full";

function defaultBackupName(): string {
  return "手动备份 " + formatDateTime(new Date().toISOString());
}

export function CreateBackupDialog({
  open,
  versionLabel,
  creating,
  error,
  onClose,
  onSubmit,
}: {
  open: boolean;
  versionLabel: string;
  creating: boolean;
  error: string | null;
  onClose: () => void;
  onSubmit: (values: { name: string; note: string; includeMods: boolean }) => void;
}) {
  const formId = useId();
  const [name, setName] = useState(defaultBackupName);
  const [note, setNote] = useState("");
  const [kind, setKind] = useState<BackupKind>("saves");

  useEffect(() => {
    if (!open) return;
    setName(defaultBackupName());
    setNote("");
    setKind("saves");
  }, [open]);

  const trimmedName = name.trim();
  const canSubmit = trimmedName.length > 0 && !creating;

  const submit = () => {
    if (!canSubmit) return;
    onSubmit({
      name: trimmedName.slice(0, 64),
      note: note.trim().slice(0, 240),
      includeMods: kind === "full",
    });
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="创建备份"
      description={"为「" + versionLabel + "」保存一份可以回退的快照。"}
      size="md"
      dismissible={!creating}
      footer={
        <>
          <Button onClick={onClose} disabled={creating}>
            取消
          </Button>
          <Button
            type="submit"
            form={formId}
            variant="primary"
            loading={creating}
            disabled={!trimmedName}
          >
            开始备份
          </Button>
        </>
      }
    >
      <form
        id={formId}
        className={styles.form}
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <div className={styles.field}>
          <label className={styles.label} htmlFor={formId + "-name"}>
            备份名称
          </label>
          <Input
            id={formId + "-name"}
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="例如：打末影龙之前"
            maxLength={64}
            disabled={creating}
            invalid={trimmedName.length === 0}
          />
          {trimmedName.length === 0 ? (
            <FieldHint error>名称不能为空</FieldHint>
          ) : (
            <FieldHint>以后在备份列表里用它来识别这份快照。</FieldHint>
          )}
        </div>

        <div className={styles.field}>
          <label className={styles.label} htmlFor={formId + "-note"}>
            备注（可选）
          </label>
          <Textarea
            id={formId + "-note"}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="写一句留给未来的话…"
            rows={3}
            maxLength={240}
            disabled={creating}
          />
        </div>

        <div className={styles.field}>
          <span className={styles.label}>备份类型</span>
          <Segmented<BackupKind>
            value={kind}
            onChange={setKind}
            ariaLabel="备份类型"
            className={styles.segmented}
            options={[
              { value: "saves", label: "存档" },
              { value: "full", label: "完整快照" },
            ]}
          />
          <p className={styles.typeHint}>
            {kind === "full"
              ? "额外包含 mods、config 与资源包，体积更大，恢复后与当前状态更接近。"
              : "保存世界存档、options.txt 与 servers.dat，体积更小。"}
          </p>
        </div>

        <p className={styles.safety}>
          <ShieldCheck size={14} />
          备份只是把当前文件打包到启动器数据目录，不会移动或删除现有存档。
        </p>

        {error ? (
          <p className={styles.error} role="alert">
            <TriangleAlert size={14} />
            {error}
          </p>
        ) : null}
      </form>
    </Dialog>
  );
}
