import { useAppStore } from "../store";
import { CreeperMark } from "../components/CreeperMark";
import { PageHeader } from "../components/Ui";
import { SkinDialog } from "../components/SkinDialog";

export function SkinPage() {
  const boot = useAppStore((s) => s.boot);
  const setAccountDialogOpen = useAppStore((s) => s.setAccountDialogOpen);
  const account = boot?.config.accounts.find(
    (item) => item.id === boot?.config.activeAccountId,
  );

  return (
    <div className="page skin-page">
      <PageHeader
        title="皮肤"
        description="管理当前账户的皮肤、皮肤库和披风。"
      />
      {account ? (
        <section className="panel skin-page-panel">
          <SkinDialog
            open
            inline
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
