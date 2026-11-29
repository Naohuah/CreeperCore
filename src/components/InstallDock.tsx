import { DownloadCloud, Loader2, X } from "lucide-react";
import { api } from "../lib/bridge";
import { useAppStore } from "../store";
import { cx, formatBytes } from "../lib/format";

const PHASE_LABEL: Record<string, string> = {
  resolve: "解析版本清单",
  client: "校验客户端核心",
  libraries: "同步运行库",
  assets: "同步资源对象",
  logging: "同步日志配置",
  loader: "运行加载器安装器",
  done: "完成",
};

export function InstallDock() {
  const install = useAppStore((s) => s.install);
  const contentTask = useAppStore((s) => s.contentTask);
  const cancelInstall = useAppStore((s) => s.cancelInstall);
  if (!install?.running && !contentTask) return null;

  if (!install?.running && contentTask) {
    return (
      <aside className="cc-install-dock is-indeterminate" aria-live="polite">
        <div className="cc-install-head">
          <span className="cc-install-icon">
            <Loader2 size={16} className="spin" />
          </span>
          <div className="cc-install-copy">
            <strong>{contentTask.title}</strong>
            <span>{contentTask.detail}</span>
          </div>
          <button
            type="button"
            className="cc-install-cancel"
            onClick={() => void api.cancelModrinthInstall().catch(() => {})}
            title="取消下载"
          >
            <X size={12} />
            取消
          </button>
        </div>
        <div className="cc-install-progress">
          <span style={{ width: "40%" }} />
        </div>
        <div className="cc-install-meta">
          <span>正在下载</span>
          <span>取消后可以重新下载</span>
        </div>
      </aside>
    );
  }

  const progress = install?.progress;
  const percent = progress?.percent ?? 0;
  const loader = install?.loader;
  const title =
    loader === "repair"
      ? "修复检查中"
      : loader === "fabric"
        ? "安装 Fabric"
        : loader === "forge"
          ? "安装 Forge"
          : loader === "neoforge"
            ? "安装 NeoForge"
            : "安装原版";
  const detail = progress
    ? `${PHASE_LABEL[progress.phase] ?? progress.label} · ${progress.current}/${progress.total || "?"}`
    : "正在准备下载管线…";

  return (
    <aside className={cx("cc-install-dock", !progress && "is-indeterminate")} aria-live="polite">
      <div className="cc-install-head">
        <span className="cc-install-icon">
          {progress ? <DownloadCloud size={16} /> : <Loader2 size={16} className="spin" />}
        </span>
        <div className="cc-install-copy">
          <strong>{title}</strong>
          <span>{detail}</span>
        </div>
        <button
          type="button"
          className="cc-install-cancel"
          onClick={() => void cancelInstall()}
          title="取消下载"
        >
          <X size={12} />
          取消
        </button>
      </div>
      <div className="cc-install-progress">
        <span style={{ width: `${progress ? percent : 40}%` }} />
      </div>
      <div className="cc-install-meta">
        <span>{progress ? `${percent.toFixed(0)}%` : "正在准备"}</span>
        <span>
          {progress && progress.bytesTotal > 0
            ? `${formatBytes(progress.bytesDone)} / ${formatBytes(progress.bytesTotal)}`
            : "校验完成后开始下载"}
        </span>
      </div>
    </aside>
  );
}
