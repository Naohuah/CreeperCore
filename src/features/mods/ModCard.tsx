import {
  AlertTriangle,
  DownloadCloud,
  EllipsisVertical,
  Info,
  Search,
  Trash2,
} from "lucide-react";

import { cx, formatBytes, relativeFrom } from "../../lib/format";
import type { ModInfo, ModUpdateInfo } from "../../lib/types";
import {
  Badge,
  Card,
  IconButton,
  Menu,
  MenuItem,
  MenuSeparator,
  Skeleton,
  Switch,
} from "../../ui";
import { ModIcon } from "./ModIcon";
import { modWarningLabels, normalizeModFile } from "./issues";
import styles from "./ModsPage.module.css";

interface ModCardItemProps {
  mod: ModInfo;
  description: string;
  update?: ModUpdateInfo;
  busy: boolean;
  highlighted: boolean;
  onOpen: () => void;
  onToggle: (next: boolean) => void;
  onUpdate: () => void;
  onDelete: () => void;
  onSearchDep: (dep: string) => void;
}

export function ModCardItem({
  mod,
  description,
  update,
  busy,
  highlighted,
  onOpen,
  onToggle,
  onUpdate,
  onDelete,
  onSearchDep,
}: ModCardItemProps) {
  const warnings = modWarningLabels(mod);
  return (
    <Card
      surface={1}
      padded={false}
      data-mod-key={normalizeModFile(mod.fileName)}
      className={cx(
        styles.card,
        !mod.enabled && styles.cardDisabled,
        highlighted && styles.cardHighlight,
      )}
    >
      <div className={styles.cardHead}>
        <button
          type="button"
          className={styles.cardMain}
          onClick={onOpen}
          title={"查看 " + mod.name + " 的详情"}
        >
          <ModIcon mod={mod} size={38} className={styles.cardIcon} />
          <span className={styles.cardCopy}>
            <span className={styles.cardTitleRow}>
              <span className={styles.cardName}>{mod.name}</span>
              {update ? (
                <Badge tone="info" icon={<DownloadCloud size={10} />}>
                  可更新
                </Badge>
              ) : null}
            </span>
            <span className={styles.cardSub}>
              <span className={styles.cardVersion}>
                {mod.version ? "v" + mod.version : "版本未知"}
              </span>
              {mod.authors.length > 0
                ? " · " + mod.authors.slice(0, 2).join("、")
                : ""}
            </span>
          </span>
        </button>
        <span className={styles.cardTools}>
          <Switch
            checked={mod.enabled}
            onChange={onToggle}
            label={(mod.enabled ? "禁用 " : "启用 ") + mod.name}
            disabled={busy}
          />
          <Menu
            trigger={
              <IconButton
                size="sm"
                label={mod.name + " 的更多操作"}
                icon={<EllipsisVertical size={15} />}
              />
            }
          >
            <MenuItem icon={<Info size={15} />} onSelect={onOpen}>
              查看详情
            </MenuItem>
            {update ? (
              <MenuItem
                icon={<DownloadCloud size={15} />}
                onSelect={onUpdate}
                disabled={busy}
              >
                更新到 {update.latestVersion}
              </MenuItem>
            ) : null}
            <MenuSeparator />
            <MenuItem
              danger
              icon={<Trash2 size={15} />}
              onSelect={onDelete}
              disabled={busy}
            >
              删除模组
            </MenuItem>
          </Menu>
        </span>
      </div>
      <p className={styles.cardDesc} title={description}>
        {description}
      </p>
      {warnings.length > 0 ? (
        <div className={styles.cardWarnings}>
          {warnings.slice(0, 2).map((warning) => (
            <Badge
              key={warning}
              tone="warning"
              icon={<AlertTriangle size={10} />}
            >
              {warning}
            </Badge>
          ))}
          {mod.missingDependencies.length > 0 && (
            <button
              type="button"
              className={styles.fixDepBtn}
              onClick={() => onSearchDep(mod.missingDependencies[0])}
              title={`去资源中心搜索 ${mod.missingDependencies[0]}`}
            >
              <Search size={10} />
              补齐前置
            </button>
          )}
        </div>
      ) : null}
      <div className={styles.cardFoot}>
        <span className={styles.cardFile} title={mod.fileName}>
          {mod.fileName}
        </span>
        <span className={styles.cardMetaRow}>
          <span>{formatBytes(mod.size)}</span>
          <span className={styles.metaDot}>·</span>
          <span>{relativeFrom(mod.modified)}</span>
        </span>
      </div>
    </Card>
  );
}

interface ModListRowProps {
  mod: ModInfo;
  description: string;
  update?: ModUpdateInfo;
  busy: boolean;
  highlighted: boolean;
  onOpen: () => void;
  onToggle: (next: boolean) => void;
  onUpdate: () => void;
  onDelete: () => void;
}

export function ModListRow({
  mod,
  description,
  update,
  busy,
  highlighted,
  onOpen,
  onToggle,
  onUpdate,
  onDelete,
}: ModListRowProps) {
  const warnings = modWarningLabels(mod);
  return (
    <div
      data-mod-key={normalizeModFile(mod.fileName)}
      className={cx(
        styles.listRow,
        !mod.enabled && styles.cardDisabled,
        highlighted && styles.listRowHighlight,
      )}
    >
      <button type="button" className={styles.listMain} onClick={onOpen}>
        <ModIcon mod={mod} size={32} className={styles.cardIcon} />
        <div className={styles.listCopy}>
          <div className={styles.listTitleRow}>
            <span className={styles.cardName}>{mod.name}</span>
            <span className={styles.listVer}>{mod.version ? "v" + mod.version : ""}</span>
            {update ? <Badge tone="info">可更新</Badge> : null}
            {warnings[0] ? <Badge tone="warning">{warnings[0]}</Badge> : null}
          </div>
          <p className={styles.listSub}>{description}</p>
        </div>
      </button>
      <span className={styles.listSize}>{formatBytes(mod.size)}</span>
      <div className={styles.listActions}>
        <Switch
          checked={mod.enabled}
          onChange={onToggle}
          label={(mod.enabled ? "禁用 " : "启用 ") + mod.name}
          disabled={busy}
        />
        <Menu
          trigger={
            <IconButton
              size="sm"
              label={mod.name + " 的更多操作"}
              icon={<EllipsisVertical size={15} />}
            />
          }
        >
          <MenuItem icon={<Info size={15} />} onSelect={onOpen}>
            查看详情
          </MenuItem>
          {update ? (
            <MenuItem icon={<DownloadCloud size={15} />} onSelect={onUpdate} disabled={busy}>
              更新到 {update.latestVersion}
            </MenuItem>
          ) : null}
          <MenuSeparator />
          <MenuItem danger icon={<Trash2 size={15} />} onSelect={onDelete} disabled={busy}>
            删除模组
          </MenuItem>
        </Menu>
      </div>
    </div>
  );
}

export function ModsSkeletonGrid() {
  return (
    <div className={styles.grid} role="status" aria-label="正在读取模组列表">
      {Array.from({ length: 6 }, (_, index) => (
        <Card key={index} padded={false} className={styles.skeletonCard}>
          <div className={styles.skeletonHead}>
            <Skeleton width={38} height={38} radius={9} />
            <div className={styles.skeletonCopy}>
              <Skeleton width="62%" height={14} />
              <Skeleton width="40%" height={11} />
            </div>
          </div>
          <Skeleton width="100%" height={11} />
          <Skeleton width="84%" height={11} />
          <div className={styles.skeletonFoot}>
            <Skeleton width="52%" height={10} />
            <Skeleton width={48} height={10} />
          </div>
        </Card>
      ))}
    </div>
  );
}
