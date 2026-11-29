import { Check, Download, Layers } from "lucide-react";
import { Modal } from "./Modal";
import { useAppStore } from "../store";
import { cx, loaderLabel, versionTitle } from "../lib/format";
import { CCBadge, CCButton } from "../ui/primitives";

interface VersionSelectDialogProps {
  open: boolean;
  onClose: () => void;
}

export function VersionSelectDialog({ open, onClose }: VersionSelectDialogProps) {
  const boot = useAppStore((s) => s.boot);
  const navigate = useAppStore((s) => s.navigate);
  const selectVersion = useAppStore((s) => s.selectVersion);
  const selectedId = boot?.config.selectedVersion;
  const versions = [...(boot?.versions ?? [])].sort(
    (a, b) => b.lastModified - a.lastModified,
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="选择版本"
      description="选中的版本会成为启动按钮使用的版本"
      size="sm"
      className="cc-version-modal"
    >
      <div className="cc-version-picker">
        {versions.length === 0 ? (
          <div className="cc-version-picker-empty">
            <Layers size={28} />
            <strong>还没有安装任何版本</strong>
            <span>安装一个版本后就能在这里切换。</span>
          </div>
        ) : (
          <div className="cc-version-picker-list">
            {versions.map((version) => {
              const active = version.id === selectedId;
              return (
                <button
                  type="button"
                  key={version.id}
                  className={cx("cc-version-picker-row", active && "is-active")}
                  onClick={() => {
                    if (!active) void selectVersion(version.id);
                    onClose();
                  }}
                >
                  <span className={cx("cc-version-picker-mark", `is-${version.loader}`)}>
                    {loaderLabel(version.loader).slice(0, 1)}
                  </span>
                  <span className="cc-version-picker-copy">
                    <strong>
                      {versionTitle(version.id, version.inheritsFrom, version.loader)}
                    </strong>
                    <small>
                      {loaderLabel(version.loader)}
                      {version.javaMajor ? ` · Java ${version.javaMajor}` : ""}
                    </small>
                  </span>
                  {!version.hasClient && <CCBadge tone="warn">文件不全</CCBadge>}
                  {active && (
                    <span className="cc-version-picker-check">
                      <Check size={13} />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
        <div className="cc-version-picker-actions">
          <CCButton
            variant="primary"
            icon={<Download size={14} />}
            onClick={() => {
              onClose();
              navigate("downloads");
            }}
          >
            安装新版本
          </CCButton>
          <CCButton
            variant="ghost"
            onClick={() => {
              onClose();
              navigate("versions");
            }}
          >
            版本管理
          </CCButton>
        </div>
      </div>
    </Modal>
  );
}
