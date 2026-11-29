import { useAppStore } from "../store";
import { CreeperMark } from "../components/CreeperMark";
import { PageHeader } from "../components/Ui";
import { SkinDialog } from "../components/SkinDialog";
import { SkinHead } from "../components/SkinHead";
import { accountKindLabel } from "../lib/format";
import { useAccountSkin } from "../lib/useAccountSkin";

export function SkinPage() {
  const boot = useAppStore((s) => s.boot);
  const setAccountDialogOpen = useAppStore((s) => s.setAccountDialogOpen);
  const account = boot?.config.accounts.find(
    (item) => item.id === boot?.config.activeAccountId,
  );
  const skin = useAccountSkin(account);

  return (
    <div className="page skin-page">
      <PageHeader
        title="皮肤"
        description="管理角色皮肤、皮肤库与披风。"
        actions={
          account ? (
            <div className="skin-account-chip">
              {skin ? (
                <SkinHead skin={skin} size={28} label={account.username} />
              ) : (
                <CreeperMark size={28} />
              )}
              <span>
                <strong>{account.username}</strong>
                <small>{accountKindLabel(account.kind)}</small>
              </span>
            </div>
          ) : undefined
        }
      />
      {account ? (
        <section className="panel skin-page-panel">
          <SkinDialog
            open
            inline
            initialTab="library"
            account={account}
            onClose={() => {
              /* The page stays open; management happens in place. */
            }}
          />
        </section>
      ) : (
        <section className="panel skin-page-empty">
          <CreeperMark size={44} />
          <h2>还没有选择账户</h2>
          <p>登录或创建账户后，就可以管理皮肤和披风。</p>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setAccountDialogOpen(true)}
          >
            管理账户
          </button>
        </section>
      )}
    </div>
  );
}
