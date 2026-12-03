import { Check, Download } from "lucide-react";

import { compactNumber, formatRelative } from "../../lib/format";
import type { ModrinthHit } from "../../lib/types";
import { Button, Chip, Spinner } from "../../ui";
import { ProjectIcon } from "./ProjectVisual";
import { projectChips } from "./resourceMeta";
import styles from "./ProjectCard.module.css";

export function ProjectCard({
  hit,
  translated,
  installed,
  installing,
  disabled,
  onOpen,
  onInstall,
  onCancel,
}: {
  hit: ModrinthHit;
  translated?: string;
  installed: boolean;
  installing: boolean;
  disabled: boolean;
  onOpen: () => void;
  onInstall: () => void;
  onCancel: () => void;
}) {
  const chips = projectChips(hit);
  return (
    <article
      className={styles.card}
      role="button"
      tabIndex={0}
      aria-label={`查看 ${hit.title} 详情`}
      onClick={onOpen}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onOpen();
        }
      }}
    >
      <header className={styles.head}>
        <ProjectIcon
          title={hit.title}
          projectId={hit.projectId}
          iconUrl={hit.iconUrl}
          size={64}
          className={styles.icon}
        />
        <div className={styles.headCopy}>
          <p className={styles.title} title={hit.title}>
            {hit.title}
          </p>
          <p className={styles.author} title={hit.author}>
            {hit.author || "未知作者"}
          </p>
          <div className={styles.meta}>
            <span className={styles.metaItem}>
              <Download size={12} />
              {compactNumber(hit.downloads)}
            </span>
            <span className={styles.metaDot} aria-hidden="true" />
            <span className={styles.metaItem}>
              {hit.dateModified ? formatRelative(hit.dateModified) : "时间未知"}
            </span>
          </div>
        </div>
      </header>

      <p className={styles.summary} title={translated ?? hit.description}>
        {translated ?? hit.description ?? "暂无简介"}
      </p>

      <footer className={styles.foot}>
        <div className={styles.tags}>
          {chips.map((chip) => (
            <Chip key={chip}>{chip}</Chip>
          ))}
        </div>
        <div
          className={styles.actions}
          onClick={(event) => event.stopPropagation()}
          onKeyDown={(event) => event.stopPropagation()}
        >
          {installed ? (
            <span className={styles.installed}>
              <Check size={13} />
              已安装
            </span>
          ) : installing ? (
            <Button
              size="sm"
              variant="secondary"
              icon={<Spinner size={12} />}
              onClick={onCancel}
            >
              取消
            </Button>
          ) : (
            <Button
              size="sm"
              variant="primary"
              icon={<Download size={13} />}
              disabled={disabled}
              onClick={onInstall}
            >
              安装
            </Button>
          )}
        </div>
      </footer>
    </article>
  );
}
