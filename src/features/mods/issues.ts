import type { ModInfo } from "../../lib/types";

export type ModBusyKind = "toggle" | "delete" | "update";

export interface ModIssue {
  kind: "read" | "dependency" | "version" | "conflict" | "duplicate";
  label: string;
  detail: string;
}

/** 启用 / 禁用会改变文件名（.disabled 后缀），比较时先归一化。 */
export function normalizeModFile(fileName: string): string {
  return fileName.replace(/\.disabled$/i, "").toLowerCase();
}

export function modIssues(mod: ModInfo): ModIssue[] {
  const issues: ModIssue[] = [];
  if (mod.readError) {
    issues.push({ kind: "read", label: "读取失败", detail: mod.readError });
  }
  if (mod.missingDependencies.length > 0) {
    issues.push({
      kind: "dependency",
      label: "缺少依赖",
      detail: "需要 " + mod.missingDependencies.join("、"),
    });
  }
  for (const detail of mod.dependencyIssues ?? []) {
    issues.push({ kind: "version", label: "依赖版本不匹配", detail });
  }
  for (const detail of mod.conflicts ?? []) {
    issues.push({ kind: "conflict", label: "存在冲突", detail });
  }
  if (mod.duplicate) {
    issues.push({
      kind: "duplicate",
      label: "重复 mod ID",
      detail: "mod ID「" + (mod.modId ?? "未知") + "」在 mods 目录中出现了多次",
    });
  }
  return issues;
}

export function modHasIssue(mod: ModInfo): boolean {
  return modIssues(mod).length > 0;
}

/** 卡片底部紧凑提示，最多显示 2 条。 */
export function modWarningLabels(mod: ModInfo): string[] {
  const labels: string[] = [];
  if (mod.readError) labels.push("读取失败");
  if (mod.missingDependencies.length > 0) {
    const names = mod.missingDependencies.slice(0, 2).join("、");
    const more =
      mod.missingDependencies.length > 2
        ? " 等 " + mod.missingDependencies.length + " 项"
        : "";
    labels.push("缺少 " + names + more);
  }
  if ((mod.dependencyIssues?.length ?? 0) > 0) labels.push("依赖版本不匹配");
  if ((mod.conflicts?.length ?? 0) > 0) labels.push("存在模组冲突");
  if (mod.duplicate) labels.push("重复 mod ID");
  return labels;
}

export function summarizeIssueKinds(mods: ModInfo[]): string {
  const counts = new Map<string, number>();
  for (const mod of mods) {
    for (const issue of modIssues(mod)) {
      counts.set(issue.label, (counts.get(issue.label) ?? 0) + 1);
    }
  }
  return [...counts.entries()].map(([label, count]) => label + " " + count).join(" · ");
}
