import { useEffect, useState } from "react";
import { Check, FolderOpen, RefreshCw } from "lucide-react";

import { CreeperMark } from "../../../components/CreeperMark";
import { api, isTauri, pickJavaFile } from "../../../lib/bridge";
import { errorMessage } from "../../../lib/format";
import { useAppStore } from "../../../store";
import type { JavaInfo } from "../../../lib/types";
import { Badge, Button, EmptyState, Select, Skeleton } from "../../../ui";
import { SettingsNote, SettingsRow } from "../SettingsRow";
import type { SettingsDraft, SettingsErrors, UpdateDraft } from "../settingsDraft";
import styles from "../Settings.module.css";

interface JavaSectionProps {
  draft: SettingsDraft;
  update: UpdateDraft;
  errors: SettingsErrors;
}

export function JavaSection({ draft, update, errors }: JavaSectionProps) {
  const bootJavas = useAppStore((state) => state.boot?.javas);
  const selectedJava = useAppStore((state) => state.boot?.selectedJava);
  const versions = useAppStore((state) => state.boot?.versions);
  const selectedVersionId = useAppStore((state) => state.boot?.config.selectedVersion);
  const refresh = useAppStore((state) => state.refresh);
  const toast = useAppStore((state) => state.toast);
  const [javas, setJavas] = useState<JavaInfo[]>(bootJavas ?? []);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [requiredMajor, setRequiredMajor] = useState<number | null>(null);

  useEffect(() => {
    if (bootJavas) setJavas(bootJavas);
  }, [bootJavas]);

  const versionMajor =
    versions?.find((version) => version.id === selectedVersionId)?.javaMajor ?? null;
  const targetMajor = requiredMajor ?? versionMajor;
  const currentPath = draft.javaPath.trim();
  const current = javas.find((java) => java.path.toLowerCase() === currentPath.toLowerCase());
  const isAuto = currentPath.length === 0;
  const customNotDetected = !isAuto && !current;

  const scan = async () => {
    if (scanning) return;
    setScanning(true);
    setScanError(null);
    try {
      const result = await api.scanJava();
      setJavas(result.javas);
      setRequiredMajor(result.requiredMajor);
      await refresh(true);
      toast(
        "success",
        "Java 扫描完成",
        `发现 ${result.javas.length} 个运行时${result.recommended ? `，推荐 Java ${result.recommended.major}` : ""}`,
      );
    } catch (err) {
      const message = errorMessage(err);
      setScanError(message);
      toast("error", "扫描 Java 失败", message);
    } finally {
      setScanning(false);
    }
  };

  const pickManual = async () => {
    const path = await pickJavaFile(draft.javaPath || undefined);
    if (!path) {
      if (!isTauri()) {
        toast("info", "浏览器预览模式", "手动选择 Java 只在桌面版可用，当前显示的是内置示例数据");
      }
      return;
    }
    update("javaPath", path);
    toast("success", "已指定 Java 路径", "保存设置后生效");
  };

  const options = [
    {
      value: "",
      label: "自动选择（推荐）",
      hint: selectedJava ? `Java ${selectedJava.major}` : undefined,
    },
    ...javas.map((java) => ({
      value: java.path,
      label: `Java ${java.major} · ${java.vendor}`,
      hint: `${java.architecture} · ${java.source}`,
    })),
  ];
  if (customNotDetected) {
    options.push({
      value: currentPath,
      label: "手动指定的 Java",
      hint: "不在扫描结果中",
    });
  }

  const selectedHint = isAuto
    ? selectedJava
      ? `自动匹配：当前会使用 Java ${selectedJava.major}（${selectedJava.vendor}）`
      : "自动匹配与实例版本相符的 Java 主版本"
    : current
      ? `${current.is64bit ? "64 位" : "32 位"} · ${current.source} · ${current.path}`
      : currentPath;

  return (
    <>
      <SettingsRow
        label="当前 Java"
        description={
          <>
            {targetMajor
              ? `当前实例建议 Java ${targetMajor} 或更高版本。`
              : "启动器会自动匹配兼容的 Java 主版本。"}
            <span className={styles.monoPath} title={!isAuto ? currentPath : undefined}>
              {selectedHint}
            </span>
          </>
        }
        error={errors.javaPath}
        control={
          <Select
            className={styles.selectWide}
            value={currentPath}
            onChange={(value) => update("javaPath", value)}
            options={options}
            ariaLabel="当前 Java 运行时"
            minWidth={240}
          />
        }
      />

      <div className={styles.javaHeader}>
        <span className={styles.javaHeaderTitle}>
          已检测的 Java
          <span className={styles.javaCount}>{scanning ? "扫描中…" : `${javas.length} 个`}</span>
        </span>
        <span className={styles.inlineGroup}>
          <Button
            size="sm"
            variant="ghost"
            icon={<RefreshCw size={13} className={scanning ? "sl-spin" : undefined} />}
            loading={scanning}
            onClick={() => void scan()}
          >
            重新扫描
          </Button>
          <Button size="sm" variant="ghost" icon={<FolderOpen size={13} />} onClick={() => void pickManual()}>
            手动选择
          </Button>
        </span>
      </div>

      {scanError && (
        <div className={styles.noteBlock}>
          <SettingsNote
            tone="danger"
            action={
              <Button size="sm" variant="soft" onClick={() => void scan()}>
                重试
              </Button>
            }
          >
            扫描失败：{scanError}。可以重试，或手动指定 java.exe 的完整路径。
          </SettingsNote>
        </div>
      )}

      {scanning && javas.length === 0 ? (
        <div className={styles.javaList} aria-busy="true">
          {[0, 1, 2].map((index) => (
            <div key={index} className={styles.javaSkeleton}>
              <Skeleton width={38} height={38} radius={8} />
              <div className={styles.javaSkeletonCopy}>
                <Skeleton width="42%" height={12} />
                <Skeleton width="68%" height={10} />
              </div>
            </div>
          ))}
        </div>
      ) : javas.length === 0 ? (
        <EmptyState
          compact
          art={<CreeperMark size={26} muted />}
          title="还没有检测到 Java"
          description="重新扫描本机 Java，或手动指定 java.exe 的路径；否则游戏无法启动。"
          action={
            <>
              <Button size="sm" variant="secondary" loading={scanning} onClick={() => void scan()}>
                重新扫描
              </Button>
              <Button size="sm" variant="ghost" onClick={() => void pickManual()}>
                手动选择
              </Button>
            </>
          }
        />
      ) : (
        <div className={scanning ? `${styles.javaList} ${styles.javaListBusy}` : styles.javaList}>
          {javas.map((java) => {
            const active = !isAuto && java.path.toLowerCase() === currentPath.toLowerCase();
            return (
              <div
                key={java.path}
                className={active ? `${styles.javaRow} ${styles.javaRowActive}` : styles.javaRow}
              >
                <span className={styles.javaBadge} aria-hidden="true">
                  {java.major}
                </span>
                <div className={styles.javaCopy}>
                  <span className={styles.javaName}>
                    Java {java.major}
                    <span>·</span>
                    {java.vendor}
                    {java.recommended && <Badge tone="accent">推荐</Badge>}
                    {active && (
                      <Badge tone="success">
                        <Check size={11} aria-hidden="true" />
                        当前
                      </Badge>
                    )}
                  </span>
                  <span className={styles.javaMeta}>
                    {java.version} · {java.is64bit ? "64 位" : "32 位"} · {java.architecture} ·{" "}
                    {java.source}
                  </span>
                  <span className={styles.javaPath} title={java.path}>
                    {java.path}
                  </span>
                </div>
                <div className={styles.javaActions}>
                  <Button
                    size="sm"
                    variant={active ? "ghost" : "secondary"}
                    disabled={active}
                    onClick={() => update("javaPath", java.path)}
                  >
                    {active ? "已选择" : "使用"}
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
