import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  DownloadCloud,
  Search,
} from "lucide-react";

import type { ModInfo } from "../../lib/types";
import { Badge, Button } from "../../ui";
import { modIssues, summarizeIssueKinds } from "./issues";
import styles from "./ModsPage.module.css";

interface ModIssuesBannerProps {
  mods: ModInfo[];
  onLocate: (fileName: string) => void;
  onSearchDep: (dep: string) => void;
}

export function ModIssuesBanner({
  mods,
  onLocate,
  onSearchDep,
}: ModIssuesBannerProps) {
  const [expanded, setExpanded] = useState(false);
  const entries = useMemo(
    () => mods.flatMap((mod) => modIssues(mod).map((issue) => ({ mod, issue }))),
    [mods],
  );
  if (entries.length === 0) return null;
  const firstMissingDep =
    mods.find((m) => m.missingDependencies.length > 0)?.missingDependencies[0] ?? "";

  return (
    <div className={styles.issueBanner}>
      <div className={styles.issueHead}>
        <span className={styles.issueIcon}>
          <AlertTriangle size={16} />
        </span>
        <div className={styles.issueCopy}>
          <p className={styles.issueTitle}>{mods.length} 个模组需要处理</p>
          <p className={styles.issueSummary}>{summarizeIssueKinds(mods)}</p>
        </div>
        <Button
          variant="ghost"
          size="sm"
          aria-expanded={expanded}
          iconRight={expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? "收起问题" : "查看问题"}
        </Button>
      </div>
      {expanded ? (
        <div className={styles.issueBody}>
          <ul className={styles.issueList}>
            {entries.map(({ mod, issue }, index) => (
              <li
                className={styles.issueRow}
                key={mod.fileName + "-" + issue.kind + "-" + index}
              >
                <span className={styles.issueRowName}>
                  {mod.name}
                  {!mod.enabled ? (
                    <span className={styles.issueRowDisabled}>已禁用</span>
                  ) : null}
                </span>
                <Badge tone="warning">{issue.label}</Badge>
                <span className={styles.issueRowDetail} title={issue.detail}>
                  {issue.detail}
                </span>
                {issue.kind === "dependency" && mod.missingDependencies[0] ? (
                  <Button
                    variant="soft"
                    size="sm"
                    icon={<Search size={12} />}
                    onClick={() => onSearchDep(mod.missingDependencies[0])}
                  >
                    搜索 {mod.missingDependencies[0]}
                  </Button>
                ) : null}
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => onLocate(mod.fileName)}
                >
                  定位
                </Button>
              </li>
            ))}
          </ul>
          <div className={styles.issueFoot}>
            <span className={styles.issueHint}>
              安装缺失的前置模组，或禁用、删除冲突的模组后再启动游戏。
            </span>
            <Button
              variant="secondary"
              size="sm"
              icon={<DownloadCloud size={13} />}
              onClick={() => onSearchDep(firstMissingDep)}
            >
              去资源中心找前置
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
