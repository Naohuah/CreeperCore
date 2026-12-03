import { useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ChevronsUpDown,
  Flag,
  LayoutGrid,
  UserRound,
} from "lucide-react";

import { accountKindLabel } from "../../lib/format";
import { useAccountSkin } from "../../lib/useAccountSkin";
import { useAppStore } from "../../store";
import {
  Button,
  Card,
  Dialog,
  EmptyState,
  PageHeader,
  Segmented,
  SkinBody,
  SkinHead,
  Tabs,
} from "../../ui";
import { CreeperMark } from "../../components/CreeperMark";
import { CapesPanel } from "./CapesPanel";
import { SkinAccountPanel } from "./SkinAccountPanel";
import { SkinLibraryPanel } from "./SkinLibraryPanel";
import { SkinPreview } from "./SkinPreview";
import { useSkinStudio, type SkinTab } from "./useSkinStudio";
import styles from "./SkinPage.module.css";

const TAB_ICONS = {
  library: <LayoutGrid size={14} />,
  capes: <Flag size={14} />,
  account: <UserRound size={14} />,
} as const;

export function SkinPage() {
  const boot = useAppStore((state) => state.boot);
  const activeAccountId = useAppStore((state) => state.boot?.config.activeAccountId);
  const accounts = useAppStore((state) => state.boot?.config.accounts);
  const setAccountDialogOpen = useAppStore((state) => state.setAccountDialogOpen);
  const motionPref = useAppStore((state) => state.theme.motion);

  const account = useMemo(
    () => accounts?.find((item) => item.id === activeAccountId),
    [accounts, activeAccountId],
  );
  const headSkin = useAccountSkin(account);
  const studio = useSkinStudio(account);
  const [tab, setTab] = useState<SkinTab>("library");
  const localInputRef = useRef<HTMLInputElement>(null);
  const libraryInputRef = useRef<HTMLInputElement>(null);

  const reducedMotion = useMemo(() => {
    if (motionPref === "reduce") return true;
    return (
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    );
  }, [motionPref]);

  if (!boot) return null;

  const handleLocalFile = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) void studio.importSkin(file);
  };

  const handleLibraryFile = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) void studio.importLibrarySkin(file);
  };

  const isMsa = account?.kind === "msa";
  const uploadBusy = studio.busy === "upload";

  return (
    <div className={styles.page}>
      <PageHeader
        title="皮肤与披风"
        description="预览与切换角色皮肤，管理本机皮肤库与 Microsoft 披风。"
        actions={
          account ? (
            <button
              type="button"
              className={styles.accountChip}
              title="切换账户"
              onClick={() => setAccountDialogOpen(true)}
            >
              <span className={styles.accountChipAvatar}>
                <SkinHead skin={headSkin} size={30} label={account.username} />
              </span>
              <span className={styles.accountChipCopy}>
                <span className={styles.accountChipName}>{account.username}</span>
                <span className={styles.accountChipKind}>
                  {accountKindLabel(account.kind)}
                </span>
              </span>
              <ChevronsUpDown size={14} className={styles.accountChipChevron} />
            </button>
          ) : (
            <Button
              variant="primary"
              icon={<UserRound size={15} />}
              onClick={() => setAccountDialogOpen(true)}
            >
              创建或登录
            </Button>
          )
        }
      />

      {!account ? (
        <Card className={styles.emptyCard} padded={false}>
          <EmptyState
            art={<CreeperMark size={48} />}
            title="还没有玩家账户"
            description="创建离线账户或登录 Microsoft 账户后，就能设置皮肤、管理皮肤库与披风。"
            action={
              <Button variant="primary" onClick={() => setAccountDialogOpen(true)}>
                创建或登录账户
              </Button>
            }
          />
        </Card>
      ) : (
        <div className={styles.layout}>
          <SkinPreview
            account={account}
            studio={studio}
            reducedMotion={reducedMotion}
            onPickLocalSkin={() => localInputRef.current?.click()}
            onOpenLibrary={() => setTab("library")}
          />
          <Card className={styles.workspace} padded={false}>
            <div className={styles.tabsWrap}>
              <Tabs
                value={tab}
                onChange={setTab}
                ariaLabel="皮肤工作区"
                options={[
                  {
                    value: "library",
                    label: "皮肤库",
                    icon: TAB_ICONS.library,
                    count: studio.library.length,
                  },
                  {
                    value: "capes",
                    label: "披风",
                    icon: TAB_ICONS.capes,
                    count: isMsa ? studio.profile?.capes.length : undefined,
                  },
                  {
                    value: "account",
                    label: "我的账户",
                    icon: TAB_ICONS.account,
                  },
                ]}
              />
            </div>
            {tab === "library" && (
              <SkinLibraryPanel
                studio={studio}
                onPickFile={() => libraryInputRef.current?.click()}
              />
            )}
            {tab === "capes" && <CapesPanel studio={studio} />}
            {tab === "account" && <SkinAccountPanel account={account} studio={studio} />}
          </Card>
        </div>
      )}

      <input
        ref={localInputRef}
        type="file"
        accept="image/png"
        className={styles.fileInput}
        onChange={handleLocalFile}
        aria-hidden="true"
        tabIndex={-1}
      />
      <input
        ref={libraryInputRef}
        type="file"
        accept="image/png"
        className={styles.fileInput}
        onChange={handleLibraryFile}
        aria-hidden="true"
        tabIndex={-1}
      />

      <Dialog
        open={studio.upload.open}
        onClose={studio.closeUpload}
        title="上传皮肤到 Microsoft"
        description="上传后，其他玩家会在游戏中看到这张皮肤；本机的本地覆盖会被移除。"
        size="sm"
        footer={
          <>
            <Button onClick={studio.closeUpload} disabled={uploadBusy}>
              取消
            </Button>
            <Button
              variant="primary"
              onClick={() => void studio.uploadSkin()}
              loading={uploadBusy}
              disabled={!studio.previewSkin}
            >
              上传并应用
            </Button>
          </>
        }
      >
        <div className={styles.uploadBody}>
          <div className={styles.uploadPreview}>
            <span className={styles.uploadPreviewSkin}>
              {studio.previewSkin ? (
                <SkinBody skin={studio.previewSkin} label="待上传的皮肤" size={34} />
              ) : (
                <CreeperMark size={36} muted />
              )}
            </span>
            <div className={styles.uploadCopy}>
              <p className={styles.uploadName}>{studio.previewLabel}</p>
              <p className={styles.uploadSource}>{studio.previewSource}</p>
            </div>
          </div>
          <div className={styles.uploadField}>
            <span className={styles.uploadLabel}>手臂模型</span>
            <Segmented
              value={studio.upload.variant}
              onChange={studio.setUploadVariant}
              ariaLabel="皮肤模型"
              options={[
                { value: "classic", label: "宽臂 Classic" },
                { value: "slim", label: "细臂 Slim" },
              ]}
            />
          </div>
          <p className={styles.uploadHint}>
            上传会覆盖该 Microsoft 账户当前的公开皮肤；如果只想自己看到，可以先在本地皮肤上预览。
          </p>
          {studio.upload.error && (
            <p className={styles.uploadError}>
              <AlertTriangle size={13} />
              {studio.upload.error}
            </p>
          )}
        </div>
      </Dialog>
    </div>
  );
}