import { useEffect, useMemo, useState } from "react";

import { api } from "../../lib/bridge";
import { errorMessage } from "../../lib/format";
import {
  readCape,
  readLocalSkin,
  readOnlineSkin,
  removeLocalSkin,
  writeCape,
  writeLocalSkin,
  writeOnlineSkin,
} from "../../lib/skins";
import {
  addSkinToLibrary,
  readSkinLibrary,
  removeSkinFromLibrary,
  type LibrarySkin,
} from "../../lib/skinLibrary";
import type { AccountProfile, MsaProfileInfo } from "../../lib/types";
import { notifySkinChanged, SKIN_CHANGED_EVENT } from "../../lib/useAccountSkin";
import { useAppStore } from "../../store";
import {
  MAX_LIBRARY_SKINS,
  readSkinFile,
  skinLabelFromFile,
  type SkinVariant,
} from "./skinFiles";

export type SkinTab = "library" | "capes" | "account";

export interface SkinUploadState {
  open: boolean;
  variant: SkinVariant;
  error: string | null;
}

export interface SkinStudio {
  isMsa: boolean;
  library: LibrarySkin[];
  selectedId: string | null;
  currentSkin: string | null;
  localSkin: string | null;
  onlineSkin: string | null;
  previewSkin: string | null;
  previewLabel: string;
  previewSource: string;
  previewVariant: SkinVariant;
  previewing: boolean;
  hasLocalOverride: boolean;
  canSaveToLibrary: boolean;
  cape: string | null;
  profile: MsaProfileInfo | null;
  profileLoading: boolean;
  profileError: string | null;
  busy: string | null;
  upload: SkinUploadState;
  selectSkin: (id: string | null) => void;
  importSkin: (file: File) => Promise<void>;
  importLibrarySkin: (file: File) => Promise<void>;
  saveToLibrary: () => void;
  applyLibrarySkin: (item: LibrarySkin) => Promise<void>;
  removeLibrarySkin: (item: LibrarySkin) => Promise<void>;
  restoreOnlineSkin: () => Promise<void>;
  openUpload: () => void;
  closeUpload: () => void;
  setUploadVariant: (variant: SkinVariant) => void;
  uploadSkin: () => Promise<void>;
  reloadProfile: () => void;
  useCape: (capeId: string | null) => Promise<void>;
  deleteAccount: () => Promise<void>;
  switchAccount: () => void;
}

function readAccountLocalSkin(account: AccountProfile | undefined): string | null {
  return account ? readLocalSkin(account) : null;
}

function readAccountOnlineSkin(account: AccountProfile | undefined): string | null {
  return account && account.kind === "msa" ? readOnlineSkin(account) : null;
}

function readAccountCape(account: AccountProfile | undefined): string | null {
  return account ? readCape(account) : null;
}

/**
 * 皮肤工作室的数据与操作。页面只负责渲染，所有异步读写、皮肤库状态、
 * 上传 Microsoft 与账户删除都集中在这里，保证 3D 预览与列表状态一致。
 */
export function useSkinStudio(account: AccountProfile | undefined): SkinStudio {
  const toast = useAppStore((state) => state.toast);
  const askConfirm = useAppStore((state) => state.askConfirm);
  const refresh = useAppStore((state) => state.refresh);
  const setAccountDialogOpen = useAppStore((state) => state.setAccountDialogOpen);

  const isMsa = account?.kind === "msa";

  const [library, setLibrary] = useState<LibrarySkin[]>(() => readSkinLibrary());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [localSkin, setLocalSkin] = useState<string | null>(() => readAccountLocalSkin(account));
  const [onlineSkin, setOnlineSkin] = useState<string | null>(() => readAccountOnlineSkin(account));
  const [cape, setCape] = useState<string | null>(() => readAccountCape(account));
  const [localVariant, setLocalVariant] = useState<SkinVariant | null>(null);
  const [profile, setProfile] = useState<MsaProfileInfo | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileNonce, setProfileNonce] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadVariant, setUploadVariant] = useState<SkinVariant>("classic");
  const [uploadError, setUploadError] = useState<string | null>(null);

  // 账户切换时清空临时状态，再从本地缓存同步一次皮肤与披风。
  useEffect(() => {
    setSelectedId(null);
    setBusy(null);
    setUploadOpen(false);
    setUploadError(null);
    setProfile(null);
    setProfileError(null);
    setLocalVariant(null);
  }, [account?.id]);

  useEffect(() => {
    if (!account) {
      setLocalSkin(null);
      setOnlineSkin(null);
      setCape(null);
      return;
    }
    const sync = () => {
      setLocalSkin(readLocalSkin(account));
      setOnlineSkin(account.kind === "msa" ? readOnlineSkin(account) : null);
      setCape(readCape(account));
    };
    sync();
    window.addEventListener(SKIN_CHANGED_EVENT, sync);
    return () => window.removeEventListener(SKIN_CHANGED_EVENT, sync);
  }, [account]);

  // Microsoft 账户：读取在线皮肤、披风与模型信息。
  useEffect(() => {
    if (!account || account.kind !== "msa") {
      setProfile(null);
      setProfileLoading(false);
      setProfileError(null);
      return;
    }
    let active = true;
    setProfileLoading(true);
    setProfileError(null);
    void api
      .msaProfile(account.id)
      .then((result) => {
        if (!active) return;
        setProfile(result);
        writeOnlineSkin(account, result.skinDataUrl ?? null);
        const activeCape = result.capes.find((item) => item.active) ?? null;
        writeCape(account, activeCape?.dataUrl ?? null);
        notifySkinChanged();
      })
      .catch((error) => {
        if (active) setProfileError(errorMessage(error));
      })
      .finally(() => {
        if (active) setProfileLoading(false);
      });
    return () => {
      active = false;
    };
  }, [account, profileNonce]);

  const selected = useMemo(
    () => library.find((item) => item.id === selectedId) ?? null,
    [library, selectedId],
  );

  const currentSkin = localSkin ?? (isMsa ? onlineSkin : null);
  const previewSkin = selected?.dataUrl ?? currentSkin;
  const previewing = Boolean(selected);
  const previewVariant: SkinVariant =
    selected?.variant ?? localVariant ?? (profile?.skinVariant === "slim" ? "slim" : "classic");

  const previewLabel = selected
    ? selected.name
    : localSkin
      ? "本地皮肤"
      : onlineSkin
        ? "Microsoft 在线皮肤"
        : "尚未设置皮肤";

  const previewSource = selected
    ? `皮肤库预览 · ${selected.variant === "slim" ? "细臂模型" : "宽臂模型"}`
    : localSkin
      ? isMsa
        ? "本地皮肤覆盖 · 上传后才会同步到 Microsoft"
        : "本地皮肤 · 离线启动时写入资源包"
      : onlineSkin
        ? "来自 Microsoft 账户的在线皮肤"
        : "导入一张 PNG，或从皮肤库选择一张开始";

  const hasLocalOverride = Boolean(localSkin) && isMsa;
  const canSaveToLibrary =
    Boolean(previewSkin) && !library.some((item) => item.dataUrl === previewSkin);

  const selectSkin = (id: string | null) => setSelectedId(id);

  const warnSaveFailure = (error: unknown) => {
    toast("warning", "本地写入失败", `预览已生效，但启动器数据未能写入：${errorMessage(error)}`);
  };

  const persistLocalSkin = async (dataUrl: string) => {
    if (!account) return;
    writeLocalSkin(account, dataUrl);
    notifySkinChanged();
    try {
      await api.saveLocalSkin(account.id, dataUrl);
    } catch (error) {
      warnSaveFailure(error);
    }
  };

  const importSkin = async (file: File) => {
    if (!account) return;
    setBusy("import-skin");
    try {
      const skin = await readSkinFile(file);
      setLocalVariant(skin.variant);
      setSelectedId(null);
      await persistLocalSkin(skin.dataUrl);
      if (isMsa) {
        toast(
          "success",
          "已更新本地皮肤",
          "3D 预览已切换；点「上传到 Microsoft」才会同步到账户。",
        );
      } else {
        toast("success", "皮肤已应用", "离线启动时会生成资源包，重启游戏后生效。");
      }
    } catch (error) {
      toast("error", "无法导入皮肤", errorMessage(error));
    } finally {
      setBusy(null);
    }
  };

  const importLibrarySkin = async (file: File) => {
    if (library.length >= MAX_LIBRARY_SKINS) {
      toast(
        "warning",
        "皮肤库已满",
        `最多保存 ${MAX_LIBRARY_SKINS} 张皮肤，先从皮肤库删除一张再导入。`,
      );
      return;
    }
    setBusy("import-library");
    try {
      const skin = await readSkinFile(file);
      const name = skinLabelFromFile(file);
      const next = addSkinToLibrary(name, skin.dataUrl, skin.variant);
      const added = next.find((item) => item.dataUrl === skin.dataUrl);
      setLibrary(next);
      if (added) {
        setSelectedId(added.id);
        toast("success", "已加入皮肤库", added.name);
      } else {
        toast("info", "皮肤库中已有这张皮肤");
      }
    } catch (error) {
      toast("error", "无法加入皮肤库", errorMessage(error));
    } finally {
      setBusy(null);
    }
  };

  const saveToLibrary = () => {
    if (!previewSkin) return;
    if (library.length >= MAX_LIBRARY_SKINS && !library.some((item) => item.dataUrl === previewSkin)) {
      toast(
        "warning",
        "皮肤库已满",
        `最多保存 ${MAX_LIBRARY_SKINS} 张皮肤，先从皮肤库删除一张再保存。`,
      );
      return;
    }
    const name = selected
      ? selected.name
      : localSkin
        ? `${account?.username ?? "玩家"} 的本地皮肤`
        : `${account?.username ?? "玩家"} 的在线皮肤`;
    const next = addSkinToLibrary(name, previewSkin, previewVariant);
    setLibrary(next);
    const added = next.find((item) => item.dataUrl === previewSkin);
    if (added) {
      setSelectedId(added.id);
      toast("success", "已保存到皮肤库", added.name);
    } else {
      toast("info", "皮肤库中已有这张皮肤");
    }
  };

  const applyLibrarySkin = async (item: LibrarySkin) => {
    if (!account) return;
    setBusy(`apply:${item.id}`);
    try {
      setLocalVariant(item.variant);
      setSelectedId(item.id);
      await persistLocalSkin(item.dataUrl);
      if (isMsa) {
        toast(
          "success",
          "已应用皮肤库皮肤",
          "本地预览已切换；点「上传到 Microsoft」才会同步到账户。",
        );
      } else {
        toast("success", "已应用皮肤库皮肤", "离线启动时写入资源包，重启游戏后生效。");
      }
    } finally {
      setBusy(null);
    }
  };

  const removeLibrarySkin = async (item: LibrarySkin) => {
    const confirmed = await askConfirm({
      title: "从皮肤库删除",
      description: `「${item.name}」会从这台电脑的皮肤库移除，不会影响账户当前使用的皮肤。`,
      confirmLabel: "删除",
      danger: true,
    });
    if (!confirmed) return;
    setLibrary(removeSkinFromLibrary(item.id));
    if (selectedId === item.id) setSelectedId(null);
    toast("success", "已从皮肤库移除", item.name);
  };

  const restoreOnlineSkin = async () => {
    if (!account) return;
    setBusy("restore-online");
    try {
      removeLocalSkin(account);
      setSelectedId(null);
      setLocalVariant(null);
      notifySkinChanged();
      try {
        await api.deleteLocalSkin(account.id);
      } catch {
        // 本地缓存已移除，启动器数据清理失败不影响本次预览。
      }
      toast(
        "success",
        "已恢复在线皮肤",
        isMsa ? "本地覆盖已移除，重新使用 Microsoft 账户皮肤。" : "本地皮肤已移除。",
      );
    } finally {
      setBusy(null);
    }
  };

  const openUpload = () => {
    if (!isMsa || !previewSkin) return;
    setUploadVariant(previewVariant);
    setUploadError(null);
    setUploadOpen(true);
  };

  const closeUpload = () => {
    setUploadOpen(false);
    setUploadError(null);
  };

  const setUploadVariantSafe = (variant: SkinVariant) => setUploadVariant(variant);

  const uploadSkin = async () => {
    if (!account || !isMsa || !previewSkin) return;
    setBusy("upload");
    setUploadError(null);
    try {
      const result = await api.msaUploadSkin(account.id, previewSkin, uploadVariant);
      setProfile(result);
      writeOnlineSkin(account, result.skinDataUrl ?? previewSkin);
      const activeCape = result.capes.find((item) => item.active) ?? null;
      writeCape(account, activeCape?.dataUrl ?? null);
      removeLocalSkin(account);
      setSelectedId(null);
      setLocalVariant(null);
      notifySkinChanged();
      try {
        await api.deleteLocalSkin(account.id);
      } catch {
        // 在线皮肤已更新，本地覆盖清理失败时下次进入页面仍会尝试。
      }
      setUploadOpen(false);
      toast(
        "success",
        "皮肤已上传到 Microsoft",
        `${account.username} · ${uploadVariant === "slim" ? "细臂" : "宽臂"}模型`,
      );
    } catch (error) {
      setUploadError(errorMessage(error));
    } finally {
      setBusy(null);
    }
  };

  const reloadProfile = () => setProfileNonce((value) => value + 1);

  const useCape = async (capeId: string | null) => {
    if (!account || !isMsa) return;
    setBusy(`cape:${capeId ?? "hide"}`);
    try {
      const result = await api.msaSetCape(account.id, capeId);
      setProfile(result);
      const activeCape = result.capes.find((item) => item.active) ?? null;
      writeCape(account, activeCape?.dataUrl ?? null);
      notifySkinChanged();
      toast(
        "success",
        capeId ? "披风已切换" : "披风已隐藏",
        activeCape?.alias ?? "进入游戏后生效",
      );
    } catch (error) {
      toast("error", "披风切换失败", errorMessage(error));
    } finally {
      setBusy(null);
    }
  };

  const deleteAccount = async () => {
    if (!account) return;
    const confirmed = await askConfirm({
      title: "删除账户",
      description: `将从启动器移除账户「${account.username}」，这台电脑上缓存的皮肤与披风也会清理。如果这是唯一账户，需要重新创建或登录后才能启动游戏。`,
      confirmLabel: "删除账户",
      danger: true,
    });
    if (!confirmed) return;
    setBusy("delete-account");
    try {
      removeLocalSkin(account);
      writeOnlineSkin(account, null);
      writeCape(account, null);
      await api.deleteAccount(account.id);
      await refresh(true);
      toast("success", "账户已删除", account.username);
    } catch (error) {
      toast("error", "删除账户失败", errorMessage(error));
    } finally {
      setBusy(null);
    }
  };

  return {
    isMsa,
    library,
    selectedId,
    currentSkin,
    localSkin,
    onlineSkin,
    previewSkin,
    previewLabel,
    previewSource,
    previewVariant,
    previewing,
    hasLocalOverride,
    canSaveToLibrary,
    cape,
    profile,
    profileLoading,
    profileError,
    busy,
    upload: { open: uploadOpen, variant: uploadVariant, error: uploadError },
    selectSkin,
    importSkin,
    importLibrarySkin,
    saveToLibrary,
    applyLibrarySkin,
    removeLibrarySkin,
    restoreOnlineSkin,
    openUpload,
    closeUpload,
    setUploadVariant: setUploadVariantSafe,
    uploadSkin,
    reloadProfile,
    useCape,
    deleteAccount,
    switchAccount: () => setAccountDialogOpen(true),
  };
}
