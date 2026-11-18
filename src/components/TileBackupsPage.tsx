import { useCallback, useEffect, useState } from "react";
import {
  Archive,
  Clock3,
  FolderOpen,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { useAppStore } from "../store";
import { api } from "../lib/bridge";
import {
  cx,
  errorMessage,
  formatBytes,
  formatDateTime,
} from "../lib/format";
import type { BackupInfo } from "../lib/types";
import { CreeperMark } from "./CreeperMark";
import { Modal } from "./Modal";
import { Toggle } from "./Ui";
import { TileRail } from "./TileRail";
import { tileWallpaperFor } from "../lib/tileWallpapers";

export function TileBackupsPage() {
  const boot = useAppStore((s) => s.boot);
  const appearance = useAppStore((s) => s.appearance);
  const navigate = useAppStore((s) => s.navigate);
  const toast = useAppStore((s) => s.toast);
  const askConfirm = useAppStore((s) => s.askConfirm);
  const refresh = useAppStore((s) => s.refresh);
  const selectedId = boot?.config.selectedVersion ?? null;
  const version = boot?.versions.find((item) => item.id === selectedId);
  const [backups, setBackups] = useState<BackupInfo[]>(boot?.backups ?? []);
  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [includeMods, setIncludeMods] = useState(false);
  const [creating, setCreating] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    setBackups(boot?.backups ?? []);
  }, [boot?.backups]);

  const loadBackups = useCallback(async () => {
    if (!selectedId) return;
    try {
      setBackups(await api.listBackups(selectedId));
    } catch (error) {
      toast("error", "无法读取备份列表", errorMessage(error));
    }
  }, [selectedId, toast]);

  useEffect(() => {
    if (selectedId) void loadBackups();
  }, [selectedId, loadBackups]);

  if (!boot) return null;

  const totalSize = backups.reduce((sum, item) => sum + item.sizeBytes, 0);

  const openFolder = async () => {
    try {
      await api.openPath("backups", selectedId);
    } catch (error) {
      toast("error", "无法打开备份目录", errorMessage(error));
    }
  };

  const create = async () => {
    if (!selectedId || creating) return;
    setCreating(true);
    try {
      const backup = await api.createBackup(
        selectedId,
        name.trim() || "手动备份",
        note.trim(),
        includeMods,
      );
      setBackups((items) => [backup, ...items]);
      setModalOpen(false);
      setName("");
      setNote("");
      setIncludeMods(false);
      toast("success", "备份已创建", `${backup.fileCount} 个文件 · ${formatBytes(backup.sizeBytes)}`);
      await refresh(true);
    } catch (error) {
      toast("error", "创建备份失败", errorMessage(error));
    } finally {
      setCreating(false);
    }
  };

  const restore = async (backup: BackupInfo) => {
    if (!selectedId) return;
    const accepted = await askConfirm({
      title: `恢复备份「${backup.name}」？`,
      description:
        "当前存档与配置会被备份覆盖。启动器会先自动创建一份恢复前备份，仍然可以再退回来。",
      confirmLabel: "开始恢复",
      danger: true,
    });
    if (!accepted) return;
    setBusyId(backup.id);
    try {
      const report = await api.restoreBackup(selectedId, backup.id);
      toast("success", "恢复完成", report.message);
      await refresh(true);
      await loadBackups();
    } catch (error) {
      toast("error", "恢复失败", errorMessage(error));
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (backup: BackupInfo) => {
    if (!selectedId) return;
    const accepted = await askConfirm({
      title: `删除备份「${backup.name}」？`,
      description: "备份文件会永久删除。恢复前自动创建的备份不会受影响。",
      confirmLabel: "永久删除",
      danger: true,
    });
    if (!accepted) return;
    setBusyId(backup.id);
    try {
      await api.deleteBackup(selectedId, backup.id);
      setBackups((items) => items.filter((item) => item.id !== backup.id));
      toast("success", "备份已删除");
    } catch (error) {
      toast("error", "删除失败", errorMessage(error));
    } finally {
      setBusyId(null);
    }
  };

  const ambient = tileWallpaperFor(appearance, 22);

  return (
    <div className="tile-versions-page tile-backups-page">
      {ambient && (
        <div
          className="tile-page-ambient"
          style={{ backgroundImage: `url("${ambient}")` }}
          aria-hidden="true"
        />
      )}

      <header className="tile-versions-bar">
        <div className="tile-versions-title">
          <span>安全</span>
          <strong>备份</strong>
        </div>

        <div className="tile-backup-context">
          <span>{version?.id ?? selectedId ?? "未选择版本"}</span>
          <span>{backups.length} 个</span>
          <span>{formatBytes(totalSize)}</span>
        </div>

        <div className="tile-page-actions">
          <button type="button" className="tile-page-action" title="打开备份目录" onClick={() => void openFolder()}>
            <FolderOpen size={13} />
          </button>
          <button type="button" className="tile-page-action" title="刷新" onClick={() => void loadBackups()}>
            <RefreshCw size={13} />
          </button>
          <button
            type="button"
            className="tile-page-action is-primary"
            onClick={() => setModalOpen(true)}
            disabled={!selectedId}
          >
            <Plus size={13} />
            创建备份
          </button>
        </div>

        <span className="tile-version-count">{backups.length} 个</span>
      </header>

      {!selectedId ? (
        <div className="tile-versions-empty">
          <CreeperMark size={56} />
          <strong>先选择一个版本</strong>
          <span>备份属于具体版本，选择一个版本后再来。</span>
          <button type="button" className="wall-launch-button" onClick={() => navigate("versions")}>
            前往版本
          </button>
        </div>
      ) : backups.length === 0 ? (
        <div className="backup-empty">
          <div className="backup-empty-copy">
            <span className="backup-empty-kicker">
              <Clock3 size={12} />
              0 个快照 · {version?.id ?? selectedId}
            </span>
            <h2>还没有备份</h2>
            <p>
              先存下这一刻。之后无论是换模组、改配置，还是误删了世界，
              都能从这面墙里退回来。
            </p>
            <button
              type="button"
              className="backup-empty-create"
              onClick={() => setModalOpen(true)}
            >
              <Plus size={16} />
              创建第一个备份
            </button>
            <div className="backup-empty-notes">
              <span><ShieldCheck size={11} /> 恢复前自动快照</span>
              <span><Archive size={11} /> 保存在本机</span>
            </div>
          </div>

          <div className="backup-empty-stack" aria-hidden="true">
            <div className="backup-empty-card is-back">
              <img
                className="wall-tile-wallpaper"
                src={tileWallpaperFor(appearance, 41)}
                alt=""
              />
              <span>完整备份</span>
            </div>
            <div className="backup-empty-card is-middle">
              <img
                className="wall-tile-wallpaper"
                src={tileWallpaperFor(appearance, 42)}
                alt=""
              />
              <span>存档 + 配置</span>
            </div>
            <div className="backup-empty-card is-front">
              <span className="backup-empty-plus"><Plus size={22} /></span>
              <strong>第一次快照</strong>
              <em>创建后会出现在这面墙上</em>
            </div>
          </div>
        </div>
      ) : (
        <div className="backup-wall">
          {backups.map((backup, index) => (
            <article
              key={backup.id}
              className={cx(
                "wall-tile",
                "wall-backup",
                backup.kind === "full" ? "is-full" : "is-saves",
                index % 4 === 0 && "is-tall",
              )}
            >
              <div className="backup-art" aria-hidden="true">
                <img
                  className="wall-tile-wallpaper"
                  src={tileWallpaperFor(appearance, index)}
                  alt=""
                />
                <span className="wall-grid" />
                <Archive size={30} />
                <span className="backup-day">
                  {new Date(backup.createdAt).getDate().toString().padStart(2, "0")}
                </span>
              </div>

              <div className="wall-top">
                <span className="wall-kicker">
                  {backup.kind === "full" ? "完整备份" : "存档备份"}
                </span>
                <span className="wall-badge is-soft">{backup.fileCount} 个文件</span>
              </div>

              <div className="backup-copy">
                <strong>{backup.name}</strong>
                {backup.note && <p>{backup.note}</p>}
                <span>{formatDateTime(backup.createdAt)}</span>
                <small>{formatBytes(backup.sizeBytes)}</small>
              </div>

              <div className="backup-actions">
                <button
                  type="button"
                  className="wall-version-action is-primary"
                  disabled={busyId !== null}
                  onClick={() => void restore(backup)}
                >
                  {busyId === backup.id ? "恢复中…" : "恢复"}
                </button>
                <button
                  type="button"
                  className="wall-version-action is-icon is-danger"
                  title="删除备份"
                  disabled={busyId !== null}
                  onClick={() => void remove(backup)}
                >
                  <Trash2 size={12} />
                </button>
              </div>
            </article>
          ))}

          <button type="button" className="wall-tile wall-add" onClick={() => setModalOpen(true)}>
            <span className="wall-add-icon"><Plus size={18} /></span>
            <strong>创建备份</strong>
            <span>保存当前存档与配置</span>
          </button>
        </div>
      )}

      <div className="backup-footnote">
        <ShieldCheck size={12} />
        恢复前会自动创建安全备份，避免误操作丢失存档。
      </div>

      <TileRail active="backups" />

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="创建备份"
        description="备份范围可以只包含存档，也可以包含模组和配置。"
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setModalOpen(false)}>
              取消
            </button>
            <button type="button" className="btn btn-primary" disabled={creating} onClick={() => void create()}>
              {creating ? "正在创建…" : "创建备份"}
            </button>
          </>
        }
      >
        <div className="form-stack">
          <label className="field">
            <span>备份名称</span>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="例如：打末影龙之前"
              maxLength={64}
            />
          </label>
          <label className="field">
            <span>备注（可选）</span>
            <textarea
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="写一句留给未来的话…"
              rows={3}
              maxLength={240}
            />
          </label>
          <div className="choice-row">
            <div>
              <strong>包含模组与配置</strong>
              <span>额外保存 mods、config 和资源包，体积会更大。</span>
            </div>
            <Toggle checked={includeMods} onChange={setIncludeMods} label="包含模组与配置" />
          </div>
          <p className="field-hint">
            {includeMods
              ? "保存 saves、mods、config 与 resourcepacks。"
              : "保存 saves、options.txt 与 servers.dat。"}
          </p>
        </div>
      </Modal>
    </div>
  );
}
