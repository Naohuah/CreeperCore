import { Check, ChevronRight } from "lucide-react";

import { instanceLabel, loaderLabel, relativeFrom } from "../../lib/format";
import { historyFor } from "../../lib/history";
import { useAppStore } from "../../store";
import { Button, Dialog, EmptyState, InstanceIcon } from "../../ui";
import { CreeperMark } from "../../components/CreeperMark";
import styles from "./InstancePicker.module.css";

export function InstancePicker({ open, onClose }: { open: boolean; onClose: () => void }) {
  const boot = useAppStore((state) => state.boot);
  const selectVersion = useAppStore((state) => state.selectVersion);
  const openDownloads = useAppStore((state) => state.openDownloads);
  const navigate = useAppStore((state) => state.navigate);
  const versions = boot?.versions ?? [];
  const currentId = boot?.config.selectedVersion ?? null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="sm"
      title="选择实例"
      description="决定启动器打开哪个 Minecraft 实例。"
      footer={
        <>
          <Button variant="ghost" onClick={() => { onClose(); navigate("instances"); }}>
            管理实例
          </Button>
          <Button variant="secondary" onClick={onClose}>
            关闭
          </Button>
        </>
      }
    >
      {versions.length === 0 ? (
        <EmptyState
          compact
          art={<CreeperMark size={38} muted />}
          title="还没有安装版本"
          description="先安装一个游戏版本，再从这里选择。"
          action={
            <Button
              variant="primary"
              onClick={() => {
                onClose();
                openDownloads("game");
              }}
            >
              安装游戏版本
            </Button>
          }
        />
      ) : (
        <div className={styles.list}>
          {versions.map((version) => {
            const entry = historyFor(version.id);
            const active = version.id === currentId;
            return (
              <button
                key={version.id}
                type="button"
                className={active ? `${styles.item} ${styles.active}` : styles.item}
                onClick={() => {
                  void selectVersion(version.id);
                  onClose();
                }}
              >
                <InstanceIcon versionId={version.id} loader={version.loader} size={34} />
                <span className={styles.copy}>
                  <span className={styles.name}>
                    {instanceLabel(version.id, version.inheritsFrom, version.loader)}
                  </span>
                  <span className={styles.meta}>
                    {loaderLabel(version.loader)} · Java {version.javaMajor ?? "自动"}
                    {entry?.lastPlayedAt ? ` · ${relativeFrom(entry.lastPlayedAt)}` : " · 从未启动"}
                  </span>
                </span>
                {active ? (
                  <Check size={16} className={styles.check} />
                ) : (
                  <ChevronRight size={14} className={styles.arrow} />
                )}
              </button>
            );
          })}
        </div>
      )}
    </Dialog>
  );
}
