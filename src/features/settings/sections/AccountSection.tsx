import { UserRound } from "lucide-react";

import { SkinHead } from "../../../components/SkinCanvas";
import { accountKindLabel, formatRelative } from "../../../lib/format";
import { useAccountSkin } from "../../../lib/useAccountSkin";
import { useAppStore } from "../../../store";
import { Badge, Button } from "../../../ui";
import styles from "../Settings.module.css";

export function AccountSection() {
  const account = useAppStore((state) =>
    state.boot?.config.accounts.find(
      (item) => item.id === state.boot?.config.activeAccountId,
    ),
  );
  const accountCount = useAppStore((state) => state.boot?.config.accounts.length ?? 0);
  const setAccountDialogOpen = useAppStore((state) => state.setAccountDialogOpen);
  const skin = useAccountSkin(account);

  if (!account) {
    return (
      <div className={styles.accountEmpty}>
        <span className={styles.accountAvatar}>
          <UserRound size={22} />
        </span>
        <div className={styles.accountEmptyCopy}>
          <span className={styles.accountEmptyTitle}>还没有账户</span>
          <span className={styles.accountEmptyDesc}>
            离线账户可以立刻开始单人游戏；Microsoft 账户可以进入正版服务器。
          </span>
        </div>
        <Button
          size="sm"
          variant="primary"
          icon={<UserRound size={14} />}
          onClick={() => setAccountDialogOpen(true)}
        >
          创建或登录
        </Button>
      </div>
    );
  }

  return (
    <div className={styles.accountCard}>
      <span className={styles.accountAvatar}>
        <SkinHead skin={skin} size={48} label={account.username} />
      </span>
      <div className={styles.accountCopy}>
        <span className={styles.accountName}>{account.username}</span>
        <span className={styles.accountMeta}>
          <span>{accountKindLabel(account.kind, account.serverName)}</span>
          <span aria-hidden="true">·</span>
          <span>最近使用 {formatRelative(account.lastUsed)}</span>
          {accountCount > 1 && (
            <>
              <span aria-hidden="true">·</span>
              <span>共 {accountCount} 个账户</span>
            </>
          )}
        </span>
      </div>
      <div className={styles.accountActions}>
        <Badge tone={account.kind === "msa" || account.kind === "authlib" ? "accent" : "neutral"}>
          {account.kind === "msa" ? "正版" : account.kind === "authlib" ? "外置" : "离线"}
        </Badge>
        <Button
          size="sm"
          variant="secondary"
          icon={<UserRound size={14} />}
          onClick={() => setAccountDialogOpen(true)}
        >
          管理账户
        </Button>
      </div>
    </div>
  );
}