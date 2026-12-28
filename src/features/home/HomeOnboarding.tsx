import { Check, Download, UserPlus } from "lucide-react";

import { CreeperMark } from "../../components/CreeperMark";
import { cx, instanceLabel } from "../../lib/format";
import type { AccountProfile, PageId, VersionSummary } from "../../lib/types";
import type { DownloadSection } from "../../store";
import { Button } from "../../ui";
import styles from "./HomePage.module.css";

interface HomeOnboardingProps {
  account: AccountProfile | undefined;
  selected: VersionSummary | null;
  onAddAccount: () => void;
  onOpenDownloads: (section: DownloadSection) => void;
  onNavigate: (page: PageId) => void;
}

export function HomeOnboarding({
  account,
  selected,
  onAddAccount,
  onOpenDownloads,
  onNavigate,
}: HomeOnboardingProps) {
  return (
    <div className={styles.onboardWrap}>
      <section className={styles.onboardCard}>
        <div className={styles.onboardHead}>
          <span className={styles.onboardMark}>
            <CreeperMark size={32} halo />
          </span>
          <div className={styles.onboardCopy}>
            <h1 className={styles.onboardTitle}>欢迎使用 CreeperCore</h1>
            <p className={styles.onboardDesc}>
              完成下面两步即可启动 Minecraft，所有数据与令牌均加密保存于本机。
            </p>
          </div>
        </div>

        <div className={styles.stepList}>
          <div className={cx(styles.stepItem, Boolean(account) && styles.stepDone)}>
            <div className={styles.stepHead}>
              <span className={styles.stepNum}>{account ? <Check size={14} /> : "1"}</span>
              <div className={styles.stepInfo}>
                <p className={styles.stepTitle}>
                  {account ? `已登录玩家：${account.username}` : "创建或登录玩家账户"}
                </p>
                <p className={styles.stepSub}>
                  支持 Microsoft 正版、外置皮肤站登录（令牌本机加密保存）与离线档案。
                </p>
              </div>
            </div>
            {!account && (
              <div className={styles.stepActions}>
                <Button
                  variant="primary"
                  size="sm"
                  icon={<UserPlus size={14} />}
                  onClick={onAddAccount}
                >
                  添加账户
                </Button>
              </div>
            )}
          </div>

          <div className={cx(styles.stepItem, Boolean(selected) && styles.stepDone)}>
            <div className={styles.stepHead}>
              <span className={styles.stepNum}>{selected ? <Check size={14} /> : "2"}</span>
              <div className={styles.stepInfo}>
                <p className={styles.stepTitle}>
                  {selected
                    ? `已就绪实例：${instanceLabel(selected.id, selected.inheritsFrom, selected.loader)}`
                    : "安装一个游戏版本"}
                </p>
                <p className={styles.stepSub}>
                  前往资源中心下载原版、Fabric、Quilt、Forge 或 NeoForge，或在设置指向已有目录。
                </p>
              </div>
            </div>
            {!selected && (
              <div className={styles.stepActions}>
                <Button
                  variant={account ? "primary" : "secondary"}
                  size="sm"
                  icon={<Download size={14} />}
                  onClick={() => onOpenDownloads("game")}
                >
                  安装版本
                </Button>
                <Button variant="ghost" size="sm" onClick={() => onNavigate("settings")}>
                  已有目录
                </Button>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
