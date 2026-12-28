import { useCallback, useEffect, useState } from "react";
import { ExternalLink, RefreshCw, ShieldCheck } from "lucide-react";

import { CreeperMark } from "../../../components/CreeperMark";
import { api } from "../../../lib/bridge";
import { errorMessage } from "../../../lib/format";
import { useAppStore } from "../../../store";
import type { AppInfo, AppUpdateInfo } from "../../../lib/types";
import { Badge, Button, FieldHint, Skeleton } from "../../../ui";
import styles from "../Settings.module.css";

const PROJECT_URL = "https://github.com/Naohuah/CreeperCore";
const FALLBACK_VERSION = "0.2.0";

export function AboutSection() {
  const toast = useAppStore((state) => state.toast);
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<AppUpdateInfo | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setInfo(await api.appInfo());
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const openProject = async (url = PROJECT_URL) => {
    if (opening) return;
    setOpening(true);
    try {
      await api.openExternal(url);
    } catch (err) {
      toast("error", "无法打开链接", errorMessage(err));
    } finally {
      setOpening(false);
    }
  };

  const checkUpdate = async () => {
    if (checkingUpdate) return;
    setCheckingUpdate(true);
    try {
      const result = await api.checkAppUpdate();
      setUpdateInfo(result);
      if (result.hasUpdate) {
        toast("info", `发现新版本 v${result.latestVersion}`, "点击前往 GitHub Release 下载更新");
      } else {
        toast("success", "当前已是最新版本", `v${result.currentVersion}`);
      }
    } catch (err) {
      toast("error", "检查更新失败", errorMessage(err));
    } finally {
      setCheckingUpdate(false);
    }
  };

  const version = info?.version ?? FALLBACK_VERSION;

  return (
    <>
      <div className={styles.aboutHero}>
        <span className={styles.aboutMark}>
          <CreeperMark size={44} halo />
        </span>
        <div className={styles.aboutCopy}>
          <p className={styles.aboutName}>苦力怕启动器</p>
          <div className={styles.aboutVersionRow}>
            {loading ? (
              <Skeleton width={56} height={14} radius={4} />
            ) : (
              <span className={styles.aboutVersion}>v{version}</span>
            )}
            <Badge tone="neutral">Creeper Core</Badge>
            {info?.debugBuild && <Badge tone="warning">调试构建</Badge>}
          </div>
          <p className={styles.aboutDesc}>
            本地优先的 Minecraft 启动器：管理实例、Java、模组、备份与账户。不包含任何游戏文件，需要自备正版账户。
          </p>
          {error && (
            <FieldHint error>
              版本信息读取失败（{error}），当前显示构建版本号。
            </FieldHint>
          )}
        </div>
        {error && (
          <div className={styles.aboutActions}>
            <Button size="sm" variant="ghost" onClick={() => void load()}>
              重试
            </Button>
          </div>
        )}
      </div>

      <div className={styles.aboutFoot}>
        <span className={styles.license}>
          <ShieldCheck size={15} aria-hidden="true" />
          <span>
            许可证 <strong>MIT</strong> · 基于 Rust、Tauri、React 构建
          </span>
        </span>
        <div className={styles.inlineGroup}>
          {updateInfo?.hasUpdate ? (
            <Button
              size="sm"
              variant="primary"
              icon={<ExternalLink size={13} />}
              onClick={() => void openProject(updateInfo.releaseUrl)}
            >
              下载 v{updateInfo.latestVersion}
            </Button>
          ) : (
            <Button
              size="sm"
              variant="secondary"
              icon={<RefreshCw size={13} />}
              loading={checkingUpdate}
              onClick={() => void checkUpdate()}
            >
              检查更新
            </Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            icon={<ExternalLink size={13} />}
            loading={opening}
            onClick={() => void openProject()}
          >
            {PROJECT_URL.replace("https://github.com/", "github.com/")}
          </Button>
        </div>
      </div>

      <p className={styles.aboutDisclaim}>
        本软件不是 Mojang Studios 或 Microsoft 的官方产品，也未获得其背书。Minecraft 是 Mojang Studios 的商标。
        第三方组件与许可证清单见仓库 docs/THIRD_PARTY.md；源码以 MIT 协议开源。
      </p>
    </>
  );
}