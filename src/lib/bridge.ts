import type {
  AppConfig,
  AppInfo,
  AppUpdateInfo,
  BackupInfo,
  BootstrapData,
  CancelInstallResult,
  CrashReport,
  DiagnosticReport,
  InstallOutcome,
  InstallProgress,
  InstallReport,
  InstanceCover,
  InstanceEntry,
  JavaInfo,
  JavaScanResult,
  LaunchGameResult,
  LoaderVersionItem,
  LogFilePayload,
  ModActionReport,
  ModInfo,
  ModpackExportResult,
  ModpackInstallResult,
  ModUpdateInfo,
  ModrinthHit,
  MsaPollResponse,
  MsaProfileInfo,
  ModrinthInstallReport,
  ModrinthSearchPage,
  ModrinthProjectSummary,
  ModrinthVersionInfo,
  RemoteVersion,
  RestoreReport,
  SettingsUpdate,
  TaskSummary,
  VersionDetail,
  VersionSettingsUpdate,
  VersionManifest,
  VersionSummary,
  YggdrasilLoginResponse,
} from "./types";
import {
  mockEventBus,
  mockInvoke,
  mockIsTauriFilePickerAvailable,
} from "./mock";

export const isTauri = (): boolean =>
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

type UnlistenFn = () => void;

async function invokeCommand<T>(
  command: string,
  args?: Record<string, unknown>,
): Promise<T> {
  if (isTauri()) {
    const { invoke } = await import("@tauri-apps/api/core");
    return invoke<T>(command, args);
  }
  return mockInvoke<T>(command, args);
}

export async function listenEvent<T>(
  eventName: string,
  handler: (payload: T) => void,
): Promise<UnlistenFn> {
  if (isTauri()) {
    const { listen } = await import("@tauri-apps/api/event");
    return listen<T>(eventName, (event) => handler(event.payload));
  }
  return mockEventBus.listen(eventName, handler as (payload: unknown) => void);
}

export async function pickModFiles(): Promise<string[]> {
  if (!isTauri()) {
    return mockIsTauriFilePickerAvailable();
  }
  const { open } = await import("@tauri-apps/plugin-dialog");
  const selected = await open({
    multiple: true,
    directory: false,
    title: "选择要安装的模组",
    filters: [{ name: "Minecraft Mod", extensions: ["jar"] }],
  });
  if (!selected) return [];
  return Array.isArray(selected) ? selected : [selected];
}

export async function pickDirectory(
  title = "选择目录",
  defaultPath?: string,
): Promise<string | null> {
  if (!isTauri()) return null;
  const { open } = await import("@tauri-apps/plugin-dialog");
  const selected = await open({
    multiple: false,
    directory: true,
    title,
    defaultPath,
  });
  return typeof selected === "string" ? selected : null;
}

export async function pickJavaFile(defaultPath?: string): Promise<string | null> {
  if (!isTauri()) return null;
  const { open } = await import("@tauri-apps/plugin-dialog");
  const selected = await open({
    multiple: false,
    directory: false,
    title: "选择 java.exe",
    defaultPath,
    filters: [{ name: "Java runtime", extensions: ["exe", "bin"] }],
  });
  return typeof selected === "string" ? selected : null;
}

export async function pickModpackFile(): Promise<string | null> {
  if (!isTauri()) return null;
  const { open } = await import("@tauri-apps/plugin-dialog");
  const selected = await open({
    multiple: false,
    directory: false,
    title: "选择本地整合包 (.mrpack)",
    filters: [{ name: "Modrinth 整合包", extensions: ["mrpack"] }],
  });
  return typeof selected === "string" ? selected : null;
}

export async function pickSaveModpackFile(defaultName: string): Promise<string | null> {
  if (!isTauri()) return null;
  const { save } = await import("@tauri-apps/plugin-dialog");
  const selected = await save({
    title: "导出整合包 (.mrpack)",
    defaultPath: defaultName.endsWith(".mrpack") ? defaultName : `${defaultName}.mrpack`,
    filters: [{ name: "Modrinth 整合包", extensions: ["mrpack"] }],
  });
  return typeof selected === "string" ? selected : null;
}

export async function minimizeWindow(): Promise<void> {
  if (!isTauri()) return;
  const { getCurrentWindow } = await import("@tauri-apps/api/window");
  await getCurrentWindow().minimize();
}

export async function toggleMaximizeWindow(): Promise<void> {
  if (!isTauri()) return;
  const { getCurrentWindow } = await import("@tauri-apps/api/window");
  await getCurrentWindow().toggleMaximize();
}

export async function closeWindow(): Promise<void> {
  if (!isTauri()) return;
  try {
    await invokeCommand<void>("close_launcher");
  } catch {
    const { getCurrentWindow } = await import("@tauri-apps/api/window");
    await getCurrentWindow().close();
  }
}

export async function setWindowMode(compact: boolean): Promise<void> {
  if (!isTauri()) return;
  try {
    await invokeCommand<void>("set_window_mode", { compact });
  } catch {
    // Ignore outside desktop runtime.
  }
}

// Typed API surface used by the UI. Keeping command names in one place makes
// the Rust/TS boundary auditable.
export const api = {
  bootstrap: () => invokeCommand<BootstrapData>("get_bootstrap"),
  selectVersion: (versionId: string) =>
    invokeCommand<void>("select_version", { versionId }),
  getVersionDetail: (versionId: string) =>
    invokeCommand<VersionDetail>("get_version_detail", { versionId }),
  scanJava: () => invokeCommand<JavaScanResult>("scan_java"),
  installManagedJava: (major: number) =>
    invokeCommand<JavaInfo>("install_managed_java", { major }),
  saveWallpaper: (dataUrl: string) =>
    invokeCommand<void>("save_wallpaper", { dataUrl }),
  getWallpaper: () => invokeCommand<string | null>("get_wallpaper"),
  clearWallpaper: () => invokeCommand<void>("clear_wallpaper"),
  saveSettings: (update: SettingsUpdate) =>
    invokeCommand<AppConfig>("save_settings", { update }),
  setVersionIsolation: (versionId: string, isolate: boolean | null) =>
    invokeCommand<AppConfig>("set_version_isolation", { versionId, isolate }),
  saveVersionSettings: (versionId: string, update: VersionSettingsUpdate) =>
    invokeCommand<AppConfig>("save_version_settings", { versionId, update }),
  listInstanceEntries: (versionId: string, kind: string) =>
    invokeCommand<InstanceEntry[]>("list_instance_entries", {
      versionId,
      kind,
    }),
  getInstancesMeta: (versionIds: string[]) =>
    invokeCommand<Record<string, { mods: number; saves: number }>>(
      "get_instances_meta",
      { versionIds },
    ),
  instanceCovers: () => invokeCommand<InstanceCover[]>("instance_covers"),
  createAccount: (username: string) =>
    invokeCommand<AppConfig>("create_account", { username }),
  saveLocalSkin: (accountId: string, dataUrl: string) =>
    invokeCommand<void>("save_local_skin", { accountId, dataUrl }),
  deleteLocalSkin: (accountId: string) =>
    invokeCommand<void>("delete_local_skin", { accountId }),
  msaEmbeddedLogin: () => invokeCommand<MsaPollResponse>("msa_embedded_login"),
  msaProfile: (accountId: string) =>
    invokeCommand<MsaProfileInfo>("msa_profile", { accountId }),
  msaUploadSkin: (accountId: string, dataUrl: string, variant: string) =>
    invokeCommand<MsaProfileInfo>("msa_upload_skin", {
      accountId,
      dataUrl,
      variant,
    }),
  msaDeleteSkin: (accountId: string) =>
    invokeCommand<MsaProfileInfo>("msa_delete_skin", { accountId }),
  msaSetCape: (accountId: string, capeId: string | null) =>
    invokeCommand<MsaProfileInfo>("msa_set_cape", { accountId, capeId }),
  msaRefreshAccount: (accountId: string) =>
    invokeCommand<MsaPollResponse>("msa_refresh_account", { accountId }),
  yggdrasilLogin: (
    serverUrl: string,
    username: string,
    password: string,
    profileId?: string | null,
  ) =>
    invokeCommand<YggdrasilLoginResponse>("yggdrasil_login", {
      serverUrl,
      username,
      password,
      profileId: profileId ?? null,
    }),
  yggdrasilRefresh: (accountId: string) =>
    invokeCommand<MsaPollResponse>("yggdrasil_refresh", { accountId }),
  selectAccount: (accountId: string) =>
    invokeCommand<AppConfig>("select_account", { accountId }),
  deleteAccount: (accountId: string) =>
    invokeCommand<AppConfig>("delete_account", { accountId }),
  fetchRemoteVersions: () =>
    invokeCommand<VersionManifest>("fetch_remote_versions"),
  listLoaderVersions: (
    loader: "fabric" | "quilt" | "forge" | "neoforge",
    gameVersion: string,
  ) =>
    invokeCommand<LoaderVersionItem[]>("list_loader_versions", {
      loader,
      gameVersion,
    }),
  installGame: (
    versionId: string,
    loader: "vanilla" | "fabric" | "quilt" | "forge" | "neoforge",
    includeAssets = true,
    loaderVersion?: string | null,
  ) =>
    invokeCommand<InstallOutcome>("install_game", {
      versionId,
      loader,
      loaderVersion: loaderVersion ?? null,
      includeAssets,
    }),
  cancelInstall: () => invokeCommand<CancelInstallResult>("cancel_install"),
  listTasks: () => invokeCommand<TaskSummary[]>("list_tasks"),
  cancelTask: (taskId: string) => invokeCommand<boolean>("cancel_task", { taskId }),
  cancelModrinthInstall: () => invokeCommand<void>("cancel_modrinth_install"),
  repairGame: (versionId: string) =>
    invokeCommand<InstallReport>("repair_game", { versionId }),
  diagnoseGame: (versionId: string) =>
    invokeCommand<DiagnosticReport>("diagnose_game", { versionId }),
  searchModrinth: (versionId: string, query: string, offset = 0, limit = 20) =>
    invokeCommand<ModrinthSearchPage>("search_modrinth", {
      versionId,
      query,
      offset,
      limit,
    }),
  translateModrinthSummaries: (projectIds: string[]) =>
    invokeCommand<Record<string, string>>("translate_modrinth_summaries", { projectIds }),
  translateInstalledMods: (versionId: string) =>
    invokeCommand<Record<string, string>>("translate_installed_mods", { versionId }),
  listModrinthVersions: (versionId: string, projectId: string) =>
    invokeCommand<ModrinthVersionInfo[]>("list_modrinth_versions", {
      versionId,
      projectId,
    }),
  listModrinthProjects: (projectIds: string[]) =>
    invokeCommand<ModrinthProjectSummary[]>("list_modrinth_projects", {
      projectIds,
    }),
  checkModUpdates: (versionId: string) =>
    invokeCommand<ModUpdateInfo[]>("check_mod_updates", { versionId }),
  updateModrinthMod: (
    versionId: string,
    oldFileName: string,
    modVersionId: string,
  ) =>
    invokeCommand<ModrinthInstallReport>("update_modrinth_mod", {
      versionId,
      oldFileName,
      modVersionId,
    }),
  installModrinthVersion: (versionId: string, modVersionId: string) =>
    invokeCommand<ModrinthInstallReport>("install_modrinth_version", {
      versionId,
      modVersionId,
    }),
  installModrinth: (versionId: string, projectId: string) =>
    invokeCommand<ModrinthInstallReport>("install_modrinth", {
      versionId,
      projectId,
    }),
  searchModrinthContent: (
    versionId: string,
    projectType: "resourcepack" | "shader" | "datapack",
    query: string,
    offset = 0,
    limit = 20,
  ) =>
    invokeCommand<ModrinthSearchPage>("search_modrinth_content", {
      versionId,
      projectType,
      query,
      offset,
      limit,
    }),
  installModrinthContent: (
    versionId: string,
    projectId: string,
    projectType: "resourcepack" | "shader" | "datapack",
  ) =>
    invokeCommand<ModrinthInstallReport>("install_modrinth_content", {
      versionId,
      projectId,
      projectType,
    }),
  searchModrinthModpacks: (versionId: string, query: string, offset = 0, limit = 20) =>
    invokeCommand<ModrinthSearchPage>("search_modrinth_modpacks", {
      versionId,
      query,
      offset,
      limit,
    }),
  installModrinthModpack: (versionId: string, projectId: string) =>
    invokeCommand<ModpackInstallResult>("install_modrinth_modpack", {
      versionId,
      projectId,
    }),
  importLocalModpack: (path: string, customName?: string | null) =>
    invokeCommand<ModpackInstallResult>("import_local_modpack", {
      path,
      customName: customName ?? null,
    }),
  exportInstanceModpack: (
    versionId: string,
    outputPath: string,
    packName?: string | null,
  ) =>
    invokeCommand<ModpackExportResult>("export_instance_modpack", {
      versionId,
      outputPath,
      packName: packName ?? null,
    }),
  listMods: (versionId: string) =>
    invokeCommand<ModInfo[]>("list_mods", { versionId }),
  toggleMod: (versionId: string, fileName: string, enabled: boolean) =>
    invokeCommand<string>("toggle_mod", { versionId, fileName, enabled }),
  deleteMod: (versionId: string, fileName: string) =>
    invokeCommand<string>("delete_mod", { versionId, fileName }),
  importMods: (versionId: string, paths: string[]) =>
    invokeCommand<ModActionReport>("import_mods", { versionId, paths }),
  listBackups: (versionId: string) =>
    invokeCommand<BackupInfo[]>("list_backups", { versionId }),
  createBackup: (
    versionId: string,
    name: string,
    note: string,
    includeMods: boolean,
  ) =>
    invokeCommand<BackupInfo>("create_backup", {
      versionId,
      name,
      note,
      includeMods,
    }),
  restoreBackup: (versionId: string, backupId: string) =>
    invokeCommand<RestoreReport>("restore_backup", { versionId, backupId }),
  deleteBackup: (versionId: string, backupId: string) =>
    invokeCommand<void>("delete_backup", { versionId, backupId }),
  launchGame: (versionId: string, quickPlayWorld?: string) =>
    invokeCommand<LaunchGameResult>("launch_game", {
      versionId,
      quickPlayWorld: quickPlayWorld ?? null,
    }),
  cancelLaunch: () => invokeCommand<boolean>("cancel_launch"),
  stopGame: (pid?: number) =>
    invokeCommand<void>("stop_game", pid !== undefined ? { pid } : undefined),
  closeLauncher: () => invokeCommand<void>("close_launcher"),
  getGameStatus: () =>
    invokeCommand<{
      pid: number;
      versionId: string;
      startedAt: string;
      logPath: string;
      ready?: boolean;
    } | null>("get_game_status"),
  getRunningSessions: () =>
    invokeCommand<
      Array<{
        pid: number;
        versionId: string;
        startedAt: string;
        logPath: string;
        ready?: boolean;
      }>
    >("get_running_sessions"),
  getGameLogs: (limit = 400, pid?: number) =>
    invokeCommand<string[]>("get_game_logs", { limit, pid: pid ?? null }),
  readLatestLog: (versionId: string) =>
    invokeCommand<LogFilePayload>("read_latest_log", { versionId }),
  deleteVersion: (versionId: string) =>
    invokeCommand<void>("delete_version", { versionId }),
  cloneVersion: (sourceId: string, newName: string) =>
    invokeCommand<string>("clone_version", { sourceId, newName }),
  openExternal: (url: string) => invokeCommand<void>("open_external", { url }),
  openPath: (target: string, versionId?: string | null) =>
    invokeCommand<void>("open_path", { target, versionId: versionId ?? null }),
  revealLatestLog: () => invokeCommand<string>("reveal_latest_log"),
  exportDiagnosticBundle: () => invokeCommand<string>("export_diagnostic_bundle"),
  checkAppUpdate: () => invokeCommand<AppUpdateInfo>("check_app_update"),
  appInfo: () => invokeCommand<AppInfo>("get_app_info"),
};

export type {
  BackupInfo,
  BootstrapData,
  CrashReport,
  InstallProgress,
  ModpackInstallResult,
  ModrinthHit,
  MsaPollResponse,
  MsaProfileInfo,
  ModrinthInstallReport,
  ModrinthSearchPage,
  ModrinthProjectSummary,
  ModrinthVersionInfo,
  RemoteVersion,
  VersionManifest,
  VersionSummary,
};