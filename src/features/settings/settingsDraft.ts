import type { AppConfig, SettingsUpdate } from "../../lib/types";

/** 设置页的草稿形态：只有用户明确保存后才写回配置。 */
export interface SettingsDraft {
  gameDir: string;
  /** 空字符串表示自动选择。 */
  javaPath: string;
  memoryMb: number;
  jvmArgs: string;
  width: number;
  height: number;
  fullscreen: boolean;
  downloadSource: string;
  communitySource: string;
  downloadConcurrency: number;
  isolateVersions: boolean;
  minimizeOnLaunch: boolean;
  closeAfterLaunch: boolean;
  autoBackupBeforeLaunch: boolean;
  showLogOnCrash: boolean;
  backgroundAnimation: boolean;
}

export const MEMORY_MIN = 1024;
export const MEMORY_MAX = 32768;
export const MEMORY_STEP = 512;
export const WINDOW_MIN_WIDTH = 320;
export const WINDOW_MIN_HEIGHT = 240;
export const CONCURRENCY_MIN = 1;
export const CONCURRENCY_MAX = 64;

export type SettingsField = keyof SettingsDraft;
export type SettingsErrors = Partial<Record<SettingsField, string>>;
export type UpdateDraft = <K extends keyof SettingsDraft>(
  key: K,
  value: SettingsDraft[K],
) => void;

export function draftFromConfig(config: AppConfig): SettingsDraft {
  return {
    gameDir: config.gameDir,
    javaPath: config.javaPath ?? "",
    memoryMb: config.memoryMb,
    jvmArgs: config.jvmArgs,
    width: config.width,
    height: config.height,
    fullscreen: config.fullscreen,
    downloadSource: config.downloadSource,
    communitySource: config.communitySource,
    downloadConcurrency: config.downloadConcurrency,
    isolateVersions: config.isolateVersions,
    minimizeOnLaunch: config.minimizeOnLaunch,
    closeAfterLaunch: config.closeAfterLaunch,
    autoBackupBeforeLaunch: config.autoBackupBeforeLaunch,
    showLogOnCrash: config.showLogOnCrash,
    backgroundAnimation: config.backgroundAnimation,
  };
}

/** 草稿字段顺序固定，所以序列化比较对相等性判断是可靠的。 */
export function draftEquals(left: SettingsDraft | null, right: SettingsDraft | null): boolean {
  if (!left || !right) return left === right;
  return JSON.stringify(left) === JSON.stringify(right);
}

export function toSettingsUpdate(draft: SettingsDraft): SettingsUpdate {
  const javaPath = draft.javaPath.trim();
  return {
    gameDir: draft.gameDir.trim(),
    javaPath: javaPath.length > 0 ? javaPath : null,
    memoryMb: draft.memoryMb,
    jvmArgs: draft.jvmArgs,
    width: draft.width,
    height: draft.height,
    fullscreen: draft.fullscreen,
    downloadSource: draft.downloadSource,
    communitySource: draft.communitySource,
    downloadConcurrency: draft.downloadConcurrency,
    isolateVersions: draft.isolateVersions,
    backgroundAnimation: draft.backgroundAnimation,
    minimizeOnLaunch: draft.minimizeOnLaunch,
    closeAfterLaunch: draft.closeAfterLaunch,
    autoBackupBeforeLaunch: draft.autoBackupBeforeLaunch,
    showLogOnCrash: draft.showLogOnCrash,
  };
}

const ABSOLUTE_PATH = /^([A-Za-z]:[\\/]|\\\\|\/)/;

function isAbsolutePath(value: string): boolean {
  return ABSOLUTE_PATH.test(value);
}

/**
 * 前端只校验格式与范围；路径是否存在、Java 是否可用由后端在保存时校验。
 */
export function validateDraft(draft: SettingsDraft): SettingsErrors {
  const errors: SettingsErrors = {};

  const gameDir = draft.gameDir.trim();
  if (!gameDir) {
    errors.gameDir = "请选择游戏目录";
  } else if (!isAbsolutePath(gameDir)) {
    errors.gameDir = "游戏目录需要填写完整路径，例如 C:\\Users\\你\\.minecraft";
  }

  const javaPath = draft.javaPath.trim();
  if (javaPath) {
    if (!isAbsolutePath(javaPath)) {
      errors.javaPath = "请填写 java.exe 的完整路径";
    } else if (!/(java|java\.exe)$/i.test(javaPath)) {
      errors.javaPath = "路径需要指向 java.exe（或 bin/java）";
    }
  }

  if (!Number.isFinite(draft.memoryMb) || draft.memoryMb < MEMORY_MIN || draft.memoryMb > MEMORY_MAX) {
    errors.memoryMb = `内存需要设置为 ${MEMORY_MIN / 1024}–${MEMORY_MAX / 1024} GB`;
  }

  if (!Number.isInteger(draft.width) || draft.width < WINDOW_MIN_WIDTH) {
    errors.width = `宽度不能小于 ${WINDOW_MIN_WIDTH}`;
  }
  if (!Number.isInteger(draft.height) || draft.height < WINDOW_MIN_HEIGHT) {
    errors.height = `高度不能小于 ${WINDOW_MIN_HEIGHT}`;
  }

  if (!Number.isInteger(draft.downloadConcurrency) || draft.downloadConcurrency < CONCURRENCY_MIN || draft.downloadConcurrency > CONCURRENCY_MAX) {
    errors.downloadConcurrency = `并发需要设置为 ${CONCURRENCY_MIN}–${CONCURRENCY_MAX}`;
  }

  return errors;
}

export function hasErrors(errors: SettingsErrors): boolean {
  return Object.keys(errors).length > 0;
}
