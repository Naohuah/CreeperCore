import { Info, Trash2, UserRound } from "lucide-react";

import {
  accountKindLabel,
  formatDate,
  formatRelative,
} from "../../lib/format";
import type { AccountProfile } from "../../lib/types";
import { Badge, Button, SkinHead } from "../../ui";
import type { SkinStudio } from "./useSkinStudio";
import styles from "./SkinPage.module.css";

export function SkinAccountPanel({
  account,
  studio,
}: {
  account: AccountProfile;
  studio: SkinStudio;
}) {
  const isMsa = account.kind === "msa";
  const isAuthlib = account.kind === "authlib";
  const shortUuid = account.uuid
    ? `${account.uuid.slice(0, 8)}…${account.uuid.slice(-4)}`
    : "未生成";
  const skinSource = studio.localSkin
    ? "本地皮肤"
    : studio.onlineSkin
      ? isAuthlib
        ? `${account.serverName ?? "外置皮肤站"}在线皮肤`
        : "Microsoft 在线皮肤"
      : "尚未设置";
  const deleting = studio.busy === "delete-account";

  return (
    <div className={styles.panel}>
      <header className={styles.accountHead}>
        <span className={styles.accountAvatar}>
          <SkinHead skin={studio.currentSkin} size={56} label={account.username} />
        </span>
        <div className={styles.accountCopy}>
          <div className={styles.accountNameRow}>
            <h2 className={styles.accountName}>{account.username}</h2>
            <Badge tone={isMsa || isAuthlib ? "accent" : "neutral"} dot>
              {isMsa ? "正版登录" : isAuthlib ? account.serverName ?? "外置登录" : "离线账户"}
            </Badge>
          </div>
          <p className={styles.accountUuid}>UUID · {shortUuid}</p>
        </div>
        <div className={styles.accountActions}>
          <Button
            size="sm"
            variant="secondary"
            icon={<UserRound size={14} />}
            onClick={studio.switchAccount}
            disabled={deleting}
          >
            切换账户
          </Button>
          <Button
            size="sm"
            variant="danger"
            icon={<Trash2 size={14} />}
            onClick={() => void studio.deleteAccount()}
            loading={deleting}
            disabled={studio.busy !== null && !deleting}
          >
            删除账户
          </Button>
        </div>
      </header>

      <div className={styles.infoGrid}>
        <div className={styles.infoItem}>
          <span className={styles.infoLabel}>账户类型</span>
          <span className={styles.infoValue}>
            {accountKindLabel(account.kind, account.serverName)}
          </span>
        </div>
        <div className={styles.infoItem}>
          <span className={styles.infoLabel}>最近使用</span>
          <span className={styles.infoValue}>{formatRelative(account.lastUsed)}</span>
        </div>
        <div className={styles.infoItem}>
          <span className={styles.infoLabel}>创建时间</span>
          <span className={styles.infoValue}>{formatDate(account.createdAt)}</span>
        </div>
        <div className={styles.infoItem}>
          <span className={styles.infoLabel}>当前皮肤</span>
          <span className={styles.infoValue}>{skinSource}</span>
        </div>
      </div>

      <div className={styles.noteBox}>
        <Info size={14} />
        <p>
          {isMsa
            ? "皮肤与披风通过 Microsoft 账户同步；本地皮肤覆盖只影响这台电脑，需要点「上传到 Microsoft」才会公开。"
            : isAuthlib
              ? "外置登录账户的皮肤与披风由所绑定的皮肤站托管，启动游戏时通过 authlib-injector 自动加载。"
              : "离线皮肤保存在本机；离线启动时会生成资源包，修改后需要重启游戏才会生效。"}
        </p>
      </div>

      <p className={styles.panelNote}>
        该 UUID 是本地档案标识，只在离线模式下使用；正版账户的 UUID 由 Microsoft 分配，不会在这里修改。
      </p>
    </div>
  );
}