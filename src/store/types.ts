import type { StateCreator } from "zustand";

import type { ThemePrefs } from "../lib/theme";
import type {
  AppConfig,
  BootstrapData,
  CrashReport,
  GameLaunchStagePayload,
  GameLogPayload,
  GameStartPayload,
  GameStatus,
  InstallProgress,
  LaunchStageKey,
  PageId,
} from "../lib/types";

export type DownloadSection =
  | "game"
  | "mods"
  | "packs"
  | "resourcepack"
  | "shader"
  | "datapack";

export type SettingsSectionId =
  | "appearance"
  | "game"
  | "java"
  | "network"
  | "data"
  | "about";

export const PAGES: PageId[] = [
  "home",
  "instances",
  "downloads",
  "mods",
  "backups",
  "skin",
  "settings",
];

const LEGACY_ROUTES: Record<string, PageId> = {
  launch: "home",
  home: "home",
  versions: "instances",
  instances: "instances",
  downloads: "downloads",
  mods: "mods",
  backups: "backups",
  skin: "skin",
  settings: "settings",
  about: "settings",
};

export function pageFromHash(hash = window.location.hash): PageId {
  const raw = hash.replace(/^#\/?/, "").split("?")[0].trim();
  return LEGACY_ROUTES[raw] ?? "home";
}

export type ToastKind = "info" | "success" | "warning" | "error";

export interface ToastMessage {
  id: number;
  kind: ToastKind;
  title: string;
  detail?: string;
}

export interface ConfirmOptions {
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

export interface ConfirmState extends ConfirmOptions {
  resolve: (value: boolean) => void;
}

export interface GameLogLine {
  line: string;
  stream: string;
  timestamp: string;
}

export interface InstallUiState {
  taskId: string | null;
  versionId: string;
  loader: string;
  progress: InstallProgress | null;
  running: boolean;
  error: string | null;
}

export interface ContentTask {
  title: string;
  detail: string;
}

export interface GameUiState {
  launching: boolean;
  cancellingLaunch: boolean;
  running: boolean;
  ready: boolean;
  stopping: boolean;
  pid: number | null;
  versionId: string | null;
  startedAt: string | null;
  logPath: string | null;
  launchStage: LaunchStageKey | null;
  launchStageLabel: string | null;
  launchStageDetail: string | null;
  logs: GameLogLine[];
  sessions: GameStatus[];
  result: CrashReport | null;
  overlayOpen: boolean;
  collapsed: boolean;
  warnings: string[];
}

export const EMPTY_GAME_STATE: GameUiState = {
  launching: false,
  cancellingLaunch: false,
  running: false,
  ready: false,
  stopping: false,
  pid: null,
  versionId: null,
  startedAt: null,
  logPath: null,
  launchStage: null,
  launchStageLabel: null,
  launchStageDetail: null,
  logs: [],
  sessions: [],
  result: null,
  overlayOpen: false,
  collapsed: false,
  warnings: [],
};

export interface UiSlice {
  route: PageId;
  downloadSection: DownloadSection;
  downloadQuery: string;
  settingsSection: SettingsSectionId;
  toasts: ToastMessage[];
  confirmDialog: ConfirmState | null;
  accountDialogOpen: boolean;
  paletteOpen: boolean;
  instanceDrawerId: string | null;
  diagnosticsOpen: boolean;
  theme: ThemePrefs;
  navigate: (page: PageId) => void;
  setDownloadSection: (section: DownloadSection) => void;
  setDownloadQuery: (query: string) => void;
  openDownloads: (section: DownloadSection, query?: string) => void;
  setSettingsSection: (section: SettingsSectionId) => void;
  openSettings: (section?: SettingsSectionId) => void;
  toast: (kind: ToastKind, title: string, detail?: string) => void;
  dismissToast: (id: number) => void;
  askConfirm: (options: ConfirmOptions) => Promise<boolean>;
  finishConfirm: (value: boolean) => void;
  setAccountDialogOpen: (open: boolean) => void;
  setPaletteOpen: (open: boolean) => void;
  openInstanceDrawer: (versionId: string) => void;
  closeInstanceDrawer: () => void;
  setDiagnosticsOpen: (open: boolean) => void;
  setTheme: (patch: Partial<ThemePrefs>) => void;
}

export interface BootSlice {
  boot: BootstrapData | null;
  loading: boolean;
  refreshing: boolean;
  bootError: string | null;
  initialize: () => Promise<void>;
  refresh: (quiet?: boolean) => Promise<void>;
  selectVersion: (versionId: string) => Promise<void>;
  applyConfig: (config: AppConfig) => void;
}

export interface TaskSlice {
  install: InstallUiState | null;
  contentTask: ContentTask | null;
  setContentTask: (task: ContentTask | null) => void;
  startInstall: (
    versionId: string,
    loader: "vanilla" | "fabric" | "quilt" | "forge" | "neoforge",
    loaderVersion?: string | null,
  ) => Promise<void>;
  cancelInstall: () => Promise<void>;
  repair: (versionId?: string) => Promise<void>;
}

export interface GameSlice {
  game: GameUiState;
  launch: (versionId?: string, quickPlayWorld?: string) => Promise<void>;
  cancelLaunch: () => Promise<void>;
  stopGame: (pid?: number) => Promise<void>;
  selectSession: (pid: number) => Promise<void>;
  syncGameStatus: () => Promise<void>;
  confirmStopGame: (pid?: number) => Promise<void>;
  restartGame: () => Promise<void>;
  showOverlay: () => void;
  hideOverlay: () => void;
  dismissGameResult: () => void;
  noteLaunchStage: (payload: GameLaunchStagePayload) => void;
  noteGameStarted: (payload: GameStartPayload, warnings?: string[]) => void;
  noteGameLog: (payload: GameLogPayload) => void;
  noteGameExit: (report: CrashReport, pid?: number) => void;
}

export type AppStore = UiSlice & BootSlice & TaskSlice & GameSlice;
export type SliceCreator<T> = StateCreator<AppStore, [], [], T>;
