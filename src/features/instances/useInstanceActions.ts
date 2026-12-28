import { useCallback, useState } from "react";

import { api } from "../../lib/bridge";
import {
  errorMessage,
  formatBytes,
  formatDateTime,
  instanceLabel,
} from "../../lib/format";
import { useAppStore } from "../../store";
import type { VersionSummary } from "../../lib/types";

export type InstanceBusyKind = "backup" | "clone" | "delete" | "repair";

export interface InstanceBusy {
  versionId: string;
  kind: InstanceBusyKind;
}

export const BUSY_LABEL: Record<InstanceBusyKind, string> = {
  backup: "正在创建快照…",
  clone: "正在克隆实例…",
  delete: "正在删除实例…",
  repair: "正在校验文件…",
};

export interface DeleteInstanceOptions {
  /** Drawer 先让位给全局确认框（确认框的层级低于抽屉）。 */
  beforeConfirm?: () => void;
  onCancelled?: () => void;
  onDeleted?: () => void;
}

/** Shared instance operations for cards, rows and the settings drawer. */
export function useInstanceActions() {
  const askConfirm = useAppStore((state) => state.askConfirm);
  const refresh = useAppStore((state) => state.refresh);
  const navigate = useAppStore((state) => state.navigate);
  const toast = useAppStore((state) => state.toast);
  const selectVersion = useAppStore((state) => state.selectVersion);
  const repair = useAppStore((state) => state.repair);
  const [busy, setBusy] = useState<InstanceBusy | null>(null);

  const setCurrent = useCallback(
    (versionId: string) => {
      void selectVersion(versionId);
    },
    [selectVersion],
  );

  const openDirectory = useCallback(
    (versionId: string) => {
      void api
        .openPath("game", versionId)
        .catch((error) => toast("error", "无法打开游戏目录", errorMessage(error)));
    },
    [toast],
  );

  const repairFiles = useCallback(
    async (version: VersionSummary) => {
      if (busy) return;
      setBusy({ versionId: version.id, kind: "repair" });
      try {
        await repair(version.id);
      } finally {
        setBusy(null);
      }
    },
    [busy, repair],
  );

  const createBackup = useCallback(
    async (version: VersionSummary) => {
      if (busy) return;
      setBusy({ versionId: version.id, kind: "backup" });
      const name = `手动备份 ${formatDateTime(new Date().toISOString())}`;
      try {
        const info = await api.createBackup(version.id, name, "", false);
        await refresh(true);
        toast("success", "备份已创建", `${info.name} · ${formatBytes(info.sizeBytes)}`);
      } catch (error) {
        toast("error", "无法创建备份", errorMessage(error));
      } finally {
        setBusy(null);
      }
    },
    [busy, refresh, toast],
  );

  const cloneInstance = useCallback(
    async (version: VersionSummary) => {
      if (busy) return;
      const base = `${version.id}-copy`;
      setBusy({ versionId: version.id, kind: "clone" });
      try {
        const suffix = new Date().toTimeString().slice(0, 5).replace(":", "");
        const newName = `${base}-${suffix}`;
        const created = await api.cloneVersion(version.id, newName);
        await refresh(true);
        toast("success", "实例已克隆", `已创建独立副本：${created}`);
      } catch (error) {
        toast("error", "克隆实例失败", errorMessage(error));
      } finally {
        setBusy(null);
      }
    },
    [busy, refresh, toast],
  );

  const deleteInstance = useCallback(
    async (version: VersionSummary, options: DeleteInstanceOptions = {}) => {
      if (busy) return false;
      const label = instanceLabel(version.id, version.inheritsFrom, version.loader);
      options.beforeConfirm?.();
      if (options.beforeConfirm) {
        await new Promise<void>((resolve) => {
          window.requestAnimationFrame(() => resolve());
        });
      }
      const accepted = await askConfirm({
        title: `删除实例「${label}」？`,
        description: `版本 ${version.id} 的实例目录与游戏文件会被永久删除磁盘文件，无法恢复。共享的 assets、libraries 与其他实例不会受影响。`,
        confirmLabel: "永久删除",
        cancelLabel: "保留实例",
        danger: true,
      });
      if (!accepted) {
        options.onCancelled?.();
        return false;
      }
      setBusy({ versionId: version.id, kind: "delete" });
      try {
        await api.deleteVersion(version.id);
        options.onDeleted?.();
        await refresh(true);
        navigate("instances");
        toast("success", "实例已删除", `${label} 的磁盘文件已移除`);
        return true;
      } catch (error) {
        toast("error", "无法删除实例", errorMessage(error));
        return false;
      } finally {
        setBusy(null);
      }
    },
    [askConfirm, busy, navigate, refresh, toast],
  );

  return {
    busy,
    setCurrent,
    openDirectory,
    repairFiles,
    createBackup,
    cloneInstance,
    deleteInstance,
  };
}