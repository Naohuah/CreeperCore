import { ChevronsUpDown } from "lucide-react";

import { accountKindLabel, cx } from "../../lib/format";
import { useAccountSkin } from "../../lib/useAccountSkin";
import { useAppStore } from "../../store";
import { SkinHead } from "../../components/SkinCanvas";
import { CreeperMark } from "../../components/CreeperMark";
import styles from "./AccountCard.module.css";

export function AccountCard({ collapsed = false }: { collapsed?: boolean }) {
  const account = useAppStore((state) =>
    state.boot?.config.accounts.find(
      (item) => item.id === state.boot?.config.activeAccountId,
    ),
  );
  const setAccountDialogOpen = useAppStore((state) => state.setAccountDialogOpen);
  const skin = useAccountSkin(account);

  return (
    <button
      type="button"
      className={cx(styles.card, collapsed && styles.collapsed)}
      onClick={() => setAccountDialogOpen(true)}
      title={account ? `切换账户：${account.username}` : "创建或登录账户"}
    >
      <span className={styles.avatar}>
        {account ? (
          <SkinHead skin={skin} size={34} label={account.username} />
        ) : (
          <CreeperMark size={26} muted />
        )}
      </span>
      <span className={styles.copy}>
        <span className={styles.name}>{account?.username ?? "未登录"}</span>
        <span className={styles.kind}>
          {account ? accountKindLabel(account.kind) : "点击创建账户"}
        </span>
      </span>
      <ChevronsUpDown size={14} className={styles.switch} />
    </button>
  );
}
