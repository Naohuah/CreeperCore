import {
  CircleCheckBig,
  DownloadCloud,
  Info,
  Power,
  PowerOff,
  Trash2,
} from "lucide-react";

import { formatBytes, formatDateTime, loaderLabel } from "../../lib/format";
import type { ModInfo, ModUpdateInfo } from "../../lib/types";
import { Badge, Button, Dialog } from "../../ui";
import { ModIcon } from "./ModIcon";
import { modIssues, type ModBusyKind } from "./issues";
import styles from "./ModDetailDialog.module.css";

export function ModDetailDialog({
  mod,
  description,
  update,
  busy,
  gameRunning,
  onClose,
  onToggle,
  onDelete,
  onUpdate,
  onOpenDownloads,
}: {
  mod: ModInfo;
  description: string;
  update: ModUpdateInfo | null;
  busy: ModBusyKind | null;
  gameRunning: boolean;
  onClose: () => void;
  onToggle: (mod: ModInfo, next: boolean) => void;
  onDelete: (mod: ModInfo) => void;
  onUpdate: (mod: ModInfo) => void;
  onOpenDownloads: () => void;
}) {
  const issues = modIssues(mod);
  return (
    <Dialog
      open
      onClose={onClose}
      title={mod.name}
      description={mod.authors.length > 0 ? "作者 " + mod.authors.join("、") : "未知作者"}
      size="lg"
      footer={
        <div className={styles.footer}>
          <Button
            variant="ghost"
            className={styles.deleteButton}
            icon={<Trash2 size={14} />}
            onClick={() => onDelete(mod)}
            loading={busy === "delete"}
            disabled={busy !== null && busy !== "delete"}
          >
            删除模组
          </Button>
          <span className={styles.footerGap} />
          <Button variant="ghost" onClick={onClose}>
            关闭
          </Button>
          <Button
            variant="secondary"
            icon={mod.enabled ? <PowerOff size={14} /> : <Power size={14} />}
            onClick={() => onToggle(mod, !mod.enabled)}
            loading={busy === "toggle"}
            disabled={busy !== null && busy !== "toggle"}
          >
            {mod.enabled ? "禁用" : "启用"}
          </Button>
          {update ? (
            <Button
              variant="primary"
              icon={<DownloadCloud size={14} />}
              onClick={() => onUpdate(mod)}
              loading={busy === "update"}
              disabled={busy !== null && busy !== "update"}
            >
              更新到 {update.latestVersion}
            </Button>
          ) : null}
        </div>
      }
    >
      <div className={styles.hero}>
        <ModIcon mod={mod} size={56} />
        <div className={styles.heroCopy}>
          <div className={styles.heroMeta}>
            <span className={styles.heroVersion}>
              {mod.version ? "v" + mod.version : "版本未知"}
            </span>
            <span className={styles.sep}>·</span>
            <span>{loaderLabel(mod.loader)}</span>
            {mod.modId ? (
              <>
                <span className={styles.sep}>·</span>
                <span className={styles.mono}>{mod.modId}</span>
              </>
            ) : null}
          </div>
          <div className={styles.heroBadges}>
            <Badge tone={mod.enabled ? "success" : "neutral"} dot>
              {mod.enabled ? "已启用" : "已禁用"}
            </Badge>
            {update ? (
              <Badge tone="info" icon={<DownloadCloud size={11} />}>
                可更新至 {update.latestVersion}
              </Badge>
            ) : null}
            {mod.duplicate ? <Badge tone="warning">重复 mod ID</Badge> : null}
            {mod.readError ? <Badge tone="danger">读取失败</Badge> : null}
          </div>
        </div>
      </div>

      <p className={styles.description}>{description}</p>

      {gameRunning ? (
        <p className={styles.restartHint}>
          <Info size={13} />
          游戏正在运行，启用、禁用或更新会在重启游戏后生效。
        </p>
      ) : null}

      <div className={styles.columns}>
        <section className={styles.panel}>
          <h3 className={styles.panelTitle}>依赖与兼容性</h3>
          {issues.length === 0 ? (
            <p className={styles.okRow}>
              <CircleCheckBig size={14} />
              依赖已满足，未发现冲突。
            </p>
          ) : (
            <ul className={styles.issueList}>
              {issues.map((issue, index) => (
                <li className={styles.issueRow} key={issue.kind + "-" + index}>
                  <Badge
                    tone={issue.kind === "read" ? "danger" : "warning"}
                  >
                    {issue.label}
                  </Badge>
                  <span className={styles.issueDetail}>{issue.detail}</span>
                </li>
              ))}
            </ul>
          )}
          {issues.length > 0 ? (
            <div className={styles.panelFoot}>
              <Button
                variant="ghost"
                size="sm"
                icon={<DownloadCloud size={13} />}
                onClick={onOpenDownloads}
              >
                去资源中心找前置模组
              </Button>
            </div>
          ) : null}
        </section>

        <section className={styles.panel}>
          <h3 className={styles.panelTitle}>文件信息</h3>
          <dl className={styles.fileList}>
            <div className={styles.fileRow}>
              <dt>文件名</dt>
              <dd className={styles.monoBreak}>{mod.fileName}</dd>
            </div>
            <div className={styles.fileRow}>
              <dt>大小</dt>
              <dd>{formatBytes(mod.size)}</dd>
            </div>
            <div className={styles.fileRow}>
              <dt>修改时间</dt>
              <dd>
                {mod.modified > 0
                  ? formatDateTime(new Date(mod.modified).toISOString())
                  : "未知"}
              </dd>
            </div>
            <div className={styles.fileRow}>
              <dt>加载器</dt>
              <dd>{loaderLabel(mod.loader)}</dd>
            </div>
            <div className={styles.fileRow}>
              <dt>相对路径</dt>
              <dd className={styles.monoBreak}>{mod.path}</dd>
            </div>
          </dl>
        </section>
      </div>
    </Dialog>
  );
}
