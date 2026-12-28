import { useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  Globe,
  KeyRound,
  LogIn,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  TriangleAlert,
  UserRound,
} from "lucide-react";

import { SkinHead } from "../../components/SkinCanvas";
import { api } from "../../lib/bridge";
import { accountKindLabel, errorMessage, formatRelative } from "../../lib/format";
import { removeLocalSkin, writeCape, writeOnlineSkin } from "../../lib/skins";
import type { AccountProfile, YggdrasilProfile } from "../../lib/types";
import { notifySkinChanged, useAccountSkin } from "../../lib/useAccountSkin";
import { useAppStore } from "../../store";
import {
  Badge,
  Button,
  Dialog,
  EmptyState,
  FieldHint,
  IconButton,
  Input,
  ProgressBar,
  Spinner,
  Tabs,
} from "../../ui";
import styles from "./AccountDialog.module.css";

type AccountTab = "msa" | "authlib" | "offline";

const PRESET_LITTLESKIN = "https://littleskin.cn/api/yggdrasil";

const EMPTY_ACCOUNTS: AccountProfile[] = [];
const USERNAME_PATTERN = /^[A-Za-z0-9_]{3,16}$/;

function usernameErrorFor(value: string, accounts: AccountProfile[]): string {
  const trimmed = value.trim();
  if (!trimmed) return "";
  if (!USERNAME_PATTERN.test(trimmed)) {
    return "用户名仅支持 3–16 位英文字母、数字和下划线";
  }
  if (accounts.some((account) => account.username.toLowerCase() === trimmed.toLowerCase())) {
    return "已存在同名账户，请换一个名字";
  }
  return "";
}

export function AccountDialog() {
  const open = useAppStore((state) => state.accountDialogOpen);
  const setOpen = useAppStore((state) => state.setAccountDialogOpen);
  const accountList = useAppStore((state) => state.boot?.config.accounts);
  const activeId = useAppStore((state) => state.boot?.config.activeAccountId);
  const applyConfig = useAppStore((state) => state.applyConfig);
  const refresh = useAppStore((state) => state.refresh);
  const toast = useAppStore((state) => state.toast);
  const askConfirm = useAppStore((state) => state.askConfirm);

  const accounts = accountList ?? EMPTY_ACCOUNTS;
  const active = accounts.find((account) => account.id === activeId);
  const msaAccounts = accounts.filter((account) => account.kind === "msa");

  const [tab, setTab] = useState<AccountTab>("offline");
  const [username, setUsername] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [msaWaiting, setMsaWaiting] = useState(false);
  const [msaError, setMsaError] = useState<string | null>(null);
  const [msaSuccess, setMsaSuccess] = useState<string | null>(null);
  const [yggServer, setYggServer] = useState(PRESET_LITTLESKIN);
  const [yggUser, setYggUser] = useState("");
  const [yggPass, setYggPass] = useState("");
  const [yggBusy, setYggBusy] = useState(false);
  const [yggError, setYggError] = useState<string | null>(null);
  const [yggProfiles, setYggProfiles] = useState<YggdrasilProfile[]>([]);
  const [yggServerName, setYggServerName] = useState<string | null>(null);
  const [refreshingId, setRefreshingId] = useState<string | null>(null);
  const [refreshedAt, setRefreshedAt] = useState<Record<string, number>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const msaAttempt = useRef(0);

  useEffect(() => {
    if (!open) return;
    setTab(active?.kind === "msa" ? "msa" : active?.kind === "authlib" ? "authlib" : "offline");
    setCreateError(null);
    setMsaError(null);
    setMsaSuccess(null);
    setYggError(null);
    setYggProfiles([]);
    setYggPass("");
    setListError(null);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const close = () => setOpen(false);

  const startMsa = async () => {
    if (msaWaiting) return;
    const attempt = msaAttempt.current + 1;
    msaAttempt.current = attempt;
    setMsaError(null);
    setMsaSuccess(null);
    setMsaWaiting(true);
    try {
      const result = await api.msaEmbeddedLogin();
      if (msaAttempt.current !== attempt) return;
      setMsaWaiting(false);
      if (!result.config) {
        throw new Error("Microsoft 登录没有返回账户信息");
      }
      const profile =
        result.config.accounts.find((account) => account.id === result.config?.activeAccountId) ??
        result.config.accounts.find((account) => account.kind === "msa");
      if (profile) {
        if (result.skinDataUrl) writeOnlineSkin(profile, result.skinDataUrl);
        removeLocalSkin(profile);
        notifySkinChanged();
      }
      applyConfig(result.config);
      await refresh(true);
      setMsaSuccess(profile?.username ?? "Microsoft 账户");
      toast(
        "success",
        "Microsoft 登录成功",
        result.skinDataUrl
          ? `已切换到 ${profile?.username ?? "新账户"}，并同步在线皮肤`
          : `已切换到 ${profile?.username ?? "新账户"}`,
      );
    } catch (err) {
      if (msaAttempt.current !== attempt) return;
      setMsaWaiting(false);
      const message = errorMessage(err);
      if (/登录窗口已关闭|已取消|取消登录/.test(message)) {
        toast("info", "已取消 Microsoft 登录");
        return;
      }
      setMsaError(message);
    }
  };

  const stopWaiting = () => {
    msaAttempt.current += 1;
    setMsaWaiting(false);
    toast("info", "已停止等待登录", "登录窗口可能仍然打开，可以手动关闭它");
  };

  const submitYggdrasil = async (profileId?: string) => {
    if (yggBusy) return;
    const server = yggServer.trim();
    const user = yggUser.trim();
    if (!server || !user || !yggPass) {
      setYggError("请完整填写服务器地址、账号与密码");
      return;
    }
    setYggBusy(true);
    setYggError(null);
    try {
      const result = await api.yggdrasilLogin(server, user, yggPass, profileId);
      if (result.status === "choose_profile") {
        setYggProfiles(result.profiles);
        setYggServerName(result.serverName);
        return;
      }
      if (!result.config) {
        throw new Error("外置登录没有返回账户信息");
      }
      const profile = result.config.accounts.find(
        (account) => account.id === result.config?.activeAccountId,
      );
      if (profile && result.skinDataUrl) {
        writeOnlineSkin(profile, result.skinDataUrl);
        removeLocalSkin(profile);
        notifySkinChanged();
      }
      applyConfig(result.config);
      await refresh(true);
      setYggPass("");
      setYggProfiles([]);
      toast(
        "success",
        "外置登录成功",
        `${profile?.username ?? user} · ${result.serverName}`,
      );
      close();
    } catch (err) {
      setYggError(errorMessage(err));
    } finally {
      setYggBusy(false);
    }
  };

  const createOffline = async () => {
    if (creating) return;
    const trimmed = username.trim();
    const error = usernameErrorFor(trimmed, accounts);
    if (!trimmed || error) {
      setCreateError(error || "请输入用户名");
      return;
    }
    setCreating(true);
    setCreateError(null);
    try {
      const nextConfig = await api.createAccount(trimmed);
      applyConfig(nextConfig);
      await refresh(true);
      setUsername("");
      toast("success", "离线账户已创建", `已切换到 ${trimmed}`);
      close();
    } catch (err) {
      setCreateError(errorMessage(err));
    } finally {
      setCreating(false);
    }
  };

  const switchAccount = async (account: AccountProfile) => {
    if (busyId || account.id === activeId) return;
    setBusyId(account.id);
    setListError(null);
    try {
      const nextConfig = await api.selectAccount(account.id);
      applyConfig(nextConfig);
      await refresh(true);
      toast("success", "已切换账户", account.username);
    } catch (err) {
      const message = errorMessage(err);
      setListError(message);
      toast("error", "切换账户失败", message);
    } finally {
      setBusyId(null);
    }
  };

  const deleteAccount = async (account: AccountProfile) => {
    if (busyId) return;
    const accepted = await askConfirm({
      title: `删除 ${account.username}？`,
      description: "只会从启动器移除这个账户记录，不会删除存档、皮肤库或游戏文件。",
      confirmLabel: "删除账户",
      cancelLabel: "保留",
      danger: true,
    });
    if (!accepted) return;
    setBusyId(account.id);
    setListError(null);
    try {
      await api.deleteAccount(account.id);
      removeLocalSkin(account);
      writeOnlineSkin(account, null);
      writeCape(account, null);
      await refresh(true);
      toast("success", "账户已删除", account.username);
    } catch (err) {
      const message = errorMessage(err);
      setListError(message);
      toast("error", "无法删除账户", message);
    } finally {
      setBusyId(null);
    }
  };

  const refreshMsa = async (account: AccountProfile) => {
    if (refreshingId || msaWaiting) return;
    setRefreshingId(account.id);
    setMsaError(null);
    try {
      const result = await api.msaRefreshAccount(account.id);
      if (result.config) applyConfig(result.config);
      if (result.skinDataUrl) {
        writeOnlineSkin(account, result.skinDataUrl);
        notifySkinChanged();
      }
      await refresh(true);
      setRefreshedAt((current) => ({ ...current, [account.id]: Date.now() }));
      toast("success", "登录已刷新", account.username);
    } catch (err) {
      const message = errorMessage(err);
      setMsaError(`刷新 ${account.username} 失败：${message}`);
      toast("error", "刷新登录失败", message);
    } finally {
      setRefreshingId(null);
    }
  };

  const usernameError = usernameErrorFor(username, accounts);
  const canCreate = username.trim().length > 0 && !usernameError && !creating;
  const sortedAccounts = [...accounts].sort((left, right) => {
    if (left.id === activeId) return -1;
    if (right.id === activeId) return 1;
    return (right.lastUsed ?? right.createdAt).localeCompare(left.lastUsed ?? left.createdAt);
  });

  return (
    <Dialog
      open={open}
      onClose={close}
      title="账户"
      description="登录 Microsoft 账户或创建离线账户；可以保存多个账户随时切换。"
      icon={<UserRound size={18} />}
      size="lg"
      className={styles.dialog}
    >
      <Tabs
        className={styles.tabs}
        value={tab}
        onChange={(next) => {
          setTab(next);
          setCreateError(null);
          setMsaError(null);
          setMsaSuccess(null);
          setYggError(null);
        }}
        ariaLabel="账户类型"
        options={[
          { value: "msa", label: "正版登录", icon: <ShieldCheck size={14} /> },
          { value: "authlib", label: "外置登录", icon: <Globe size={14} /> },
          { value: "offline", label: "离线账户", icon: <UserRound size={14} /> },
        ]}
      />

      {tab === "msa" ? (
        <div className={styles.panel}>
          {msaWaiting ? (
            <>
              <div className={styles.waiting} aria-live="polite">
                <span className={styles.waitingIcon}>
                  <Spinner size={20} />
                </span>
                <div className={styles.waitingCopy}>
                  <p className={styles.waitingTitle}>已打开登录窗口…</p>
                  <p className={styles.waitingDesc}>
                    请在弹出的 Microsoft 登录窗口中完成授权。登录成功后账户会自动保存并切换，不需要再点其他按钮。
                  </p>
                </div>
                <Button size="sm" variant="ghost" onClick={stopWaiting}>
                  停止等待
                </Button>
                <div className={styles.waitingBar}>
                  <ProgressBar indeterminate />
                </div>
              </div>
              <p className={styles.msaHint}>
                如果没有看到登录窗口，请检查任务栏或最小化的窗口；登录过程不支持在浏览器预览中使用。
              </p>
            </>
          ) : (
            <>
              <div className={styles.msaIntro}>
                <span className={styles.msaIcon}>
                  <ShieldCheck size={20} />
                </span>
                <div className={styles.msaCopy}>
                  <p className={styles.msaTitle}>使用 Microsoft 登录</p>
                  <p className={styles.msaDesc}>
                    正版账户可以进入需要验证的服务器，并同步官方皮肤与披风。登录在启动器内嵌的 Microsoft
                    页面中完成，密码不会经过启动器。
                  </p>
                </div>
              </div>
              <div className={styles.msaActions}>
                <Button
                  variant="primary"
                  icon={<LogIn size={15} />}
                  loading={msaWaiting}
                  onClick={() => void startMsa()}
                >
                  使用 Microsoft 登录
                </Button>
                <span className={styles.msaHint}>需要联网；授权可在 Microsoft 账户设置中随时撤销</span>
              </div>
              {msaError && (
                <div className={styles.errorBox} role="alert">
                  <TriangleAlert size={15} className={styles.errorIcon} />
                  <div className={styles.errorCopy}>
                    <span className={styles.errorTitle}>登录失败</span>
                    <span className={styles.errorText}>{msaError}</span>
                    <span className={styles.errorAdvice}>
                      请检查网络连接或系统代理后重试；如果登录窗口被意外关闭，重新点击登录即可。浏览器预览模式无法打开登录窗口，请使用桌面版。
                    </span>
                    <div className={styles.errorActions}>
                      <Button size="sm" variant="soft" onClick={() => void startMsa()}>
                        重试
                      </Button>
                    </div>
                  </div>
                </div>
              )}
              {msaSuccess && (
                <div className={styles.successBox} role="status">
                  <CheckCircle2 size={15} className={styles.successIcon} />
                  <span>已登录 {msaSuccess}，账户已保存并切换。</span>
                </div>
              )}
              {msaAccounts.length > 0 && (
                <div className={styles.msaList}>
                  <span className={styles.blockLabel}>已登录的 Microsoft 账户</span>
                  {msaAccounts.map((account) => (
                    <MsaAccountRow
                      key={account.id}
                      account={account}
                      active={account.id === activeId}
                      refreshing={refreshingId === account.id}
                      refreshed={refreshedAt[account.id]}
                      disabled={msaWaiting}
                      onRefresh={() => void refreshMsa(account)}
                    />
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      ) : tab === "authlib" ? (
        <div className={styles.panel}>
          <form
            className={styles.offlineForm}
            onSubmit={(event) => {
              event.preventDefault();
              void submitYggdrasil();
            }}
          >
            <div className={styles.presetHeader}>
              <label className={styles.fieldLabel} htmlFor="account-ygg-server">
                认证服务器（Yggdrasil / Authlib-Injector）
              </label>
              <Button
                size="sm"
                variant="ghost"
                type="button"
                onClick={() => {
                  setYggServer(PRESET_LITTLESKIN);
                  setYggProfiles([]);
                  setYggError(null);
                }}
              >
                填入 LittleSkin
              </Button>
            </div>
            <Input
              id="account-ygg-server"
              value={yggServer}
              autoComplete="url"
              spellCheck={false}
              icon={<Globe size={15} />}
              placeholder="例如 https://littleskin.cn/api/yggdrasil"
              onChange={(event) => {
                setYggServer(event.target.value);
                setYggProfiles([]);
                setYggError(null);
              }}
            />

            <label className={styles.fieldLabel} htmlFor="account-ygg-user">
              邮箱或用户名
            </label>
            <Input
              id="account-ygg-user"
              value={yggUser}
              autoComplete="username"
              spellCheck={false}
              icon={<UserRound size={15} />}
              placeholder="皮肤站注册邮箱或用户名"
              onChange={(event) => {
                setYggUser(event.target.value);
                setYggError(null);
              }}
            />

            <label className={styles.fieldLabel} htmlFor="account-ygg-pass">
              密码
            </label>
            <Input
              id="account-ygg-pass"
              type="password"
              value={yggPass}
              autoComplete="current-password"
              icon={<KeyRound size={15} />}
              placeholder="仅用于向皮肤站换取令牌，不会保存到本地"
              onChange={(event) => {
                setYggPass(event.target.value);
                setYggError(null);
              }}
            />

            <FieldHint>
              支持 LittleSkin、Blessing Skin 及兼容 Authlib-Injector (ALI) 规范的皮肤站；令牌使用系统本机加密保存。
            </FieldHint>

            {yggProfiles.length > 0 && (
              <div className={styles.msaList}>
                <span className={styles.blockLabel}>
                  选择 {yggServerName ?? "皮肤站"} 下的游戏角色
                </span>
                <div className={styles.profilePickList}>
                  {yggProfiles.map((profile) => (
                    <Button
                      key={profile.id}
                      type="button"
                      size="sm"
                      variant="secondary"
                      loading={yggBusy}
                      onClick={() => void submitYggdrasil(profile.id)}
                    >
                      {profile.name}
                    </Button>
                  ))}
                </div>
              </div>
            )}

            <div className={styles.offlineActions}>
              <Button
                type="submit"
                variant="primary"
                icon={<LogIn size={15} />}
                loading={yggBusy}
                disabled={!yggServer.trim() || !yggUser.trim() || !yggPass || yggBusy}
              >
                登录并切换
              </Button>
              <span className={styles.msaHint}>启动时自动下载并校验 authlib-injector</span>
            </div>

            {yggError && (
              <div className={styles.errorBox} role="alert">
                <TriangleAlert size={15} className={styles.errorIcon} />
                <div className={styles.errorCopy}>
                  <span className={styles.errorTitle}>外置登录失败</span>
                  <span className={styles.errorText}>{yggError}</span>
                </div>
              </div>
            )}
          </form>
        </div>
      ) : (
        <div className={styles.panel}>
          <form
            className={styles.offlineForm}
            onSubmit={(event) => {
              event.preventDefault();
              void createOffline();
            }}
          >
            <label className={styles.fieldLabel} htmlFor="account-offline-username">
              用户名
            </label>
            <Input
              id="account-offline-username"
              value={username}
              maxLength={16}
              autoComplete="off"
              spellCheck={false}
              icon={<UserRound size={15} />}
              placeholder="3–16 位字母、数字或下划线"
              invalid={Boolean(usernameError)}
              aria-label="离线账户用户名"
              onChange={(event) => {
                setUsername(event.target.value.replace(/\s/g, ""));
                setCreateError(null);
              }}
            />
            {usernameError ? (
              <FieldHint error>{usernameError}</FieldHint>
            ) : (
              <FieldHint>离线账户只用于单人游戏与局域网联机，不能进入正版验证服务器。</FieldHint>
            )}
            <div className={styles.offlineActions}>
              <Button
                type="submit"
                variant="primary"
                icon={<Plus size={15} />}
                loading={creating}
                disabled={!canCreate}
              >
                创建并切换
              </Button>
              <span className={styles.msaHint}>名字创建后无法修改；可以继续添加其他账户</span>
            </div>
            {createError && (
              <div className={styles.errorBox} role="alert">
                <TriangleAlert size={15} className={styles.errorIcon} />
                <div className={styles.errorCopy}>
                  <span className={styles.errorTitle}>创建失败</span>
                  <span className={styles.errorText}>{createError}</span>
                  <span className={styles.errorAdvice}>
                    换一个用户名再试；若问题持续，请检查启动器数据目录是否可写。
                  </span>
                </div>
              </div>
            )}
          </form>

          <ul className={styles.tips}>
            <li className={styles.tipRow}>
              <span className={styles.tipDot} aria-hidden="true" />
              离线账户使用本地生成的 UUID，适合单人存档与局域网联机。
            </li>
            <li className={styles.tipRow}>
              <span className={styles.tipDot} aria-hidden="true" />
              皮肤可以在「皮肤」页导入，启动离线版本时会应用到游戏。
            </li>
          </ul>
        </div>
      )}

      <div className={styles.listSection}>
        <div className={styles.listHeader}>
          <span className={styles.blockLabel}>已保存账户</span>
          <span className={styles.listCount}>{accounts.length} 个</span>
        </div>
        {listError && (
          <div className={styles.listError} role="alert">
            <TriangleAlert size={13} />
            {listError}
          </div>
        )}
        {accounts.length === 0 ? (
          <EmptyState
            compact
            art={<UserRound size={18} />}
            title="还没有账户"
            description="先在上方创建离线账户或登录 Microsoft 账户，之后可以在这里切换。"
          />
        ) : (
          <ul className={styles.accountList}>
            {sortedAccounts.map((account) => (
              <AccountRow
                key={account.id}
                account={account}
                active={account.id === activeId}
                busy={busyId === account.id}
                disabled={busyId !== null}
                onSwitch={() => void switchAccount(account)}
                onDelete={() => void deleteAccount(account)}
              />
            ))}
          </ul>
        )}
      </div>
    </Dialog>
  );
}

function AccountRow({
  account,
  active,
  busy,
  disabled,
  onSwitch,
  onDelete,
}: {
  account: AccountProfile;
  active: boolean;
  busy: boolean;
  disabled: boolean;
  onSwitch: () => void;
  onDelete: () => void;
}) {
  const skin = useAccountSkin(account);
  return (
    <li className={active ? `${styles.accountRow} ${styles.accountRowActive}` : styles.accountRow}>
      <span className={styles.rowAvatar}>
        <SkinHead skin={skin} size={32} label={account.username} />
      </span>
      <div className={styles.rowCopy}>
        <span className={styles.rowName}>
          <span className={styles.rowNameText}>{account.username}</span>
          {active && (
            <Badge tone="success" dot>
              使用中
            </Badge>
          )}
        </span>
        <span className={styles.rowMeta}>
          {accountKindLabel(account.kind, account.serverName)} · 最近使用 {formatRelative(account.lastUsed)}
        </span>
      </div>
      <div className={styles.rowActions}>
        {!active && (
          <Button size="sm" variant="secondary" loading={busy} disabled={disabled} onClick={onSwitch}>
            切换
          </Button>
        )}
        <IconButton
          size="sm"
          variant="danger"
          label={`删除账户 ${account.username}`}
          icon={<Trash2 size={14} />}
          disabled={disabled}
          onClick={onDelete}
        />
      </div>
    </li>
  );
}

function MsaAccountRow({
  account,
  active,
  refreshing,
  refreshed,
  disabled,
  onRefresh,
}: {
  account: AccountProfile;
  active: boolean;
  refreshing: boolean;
  refreshed?: number;
  disabled: boolean;
  onRefresh: () => void;
}) {
  const skin = useAccountSkin(account);
  return (
    <div className={styles.msaRow}>
      <span className={styles.msaAvatar}>
        <SkinHead skin={skin} size={34} label={account.username} />
      </span>
      <div className={styles.msaRowCopy}>
        <span className={styles.msaName}>
          {account.username}
          {active && (
            <Badge tone="accent" className={styles.msaBadge}>
              当前
            </Badge>
          )}
        </span>
        <span className={styles.msaMeta}>
          最近使用 {formatRelative(account.lastUsed)}
          {refreshed ? (
            <span className={styles.msaRefreshed}> · {formatRelative(new Date(refreshed).toISOString())}刷新</span>
          ) : null}
        </span>
      </div>
      <Button
        size="sm"
        variant="ghost"
        icon={<RefreshCw size={13} className={refreshing ? "sl-spin" : undefined} />}
        loading={refreshing}
        disabled={disabled || refreshing}
        onClick={onRefresh}
      >
        刷新登录
      </Button>
    </div>
  );
}