import { api } from "../../lib/bridge";
import { errorMessage, formatMemory } from "../../lib/format";
import type { CrashFixAction, SettingsUpdate, VersionSettingsUpdate } from "../../lib/types";
import { useAppStore } from "../../store";

function currentVersionSettings(versionId: string): VersionSettingsUpdate {
  const existing = useAppStore.getState().boot?.config.versionSettings?.[versionId];
  return {
    memoryMb: existing?.memoryMb ?? null,
    javaPath: existing?.javaPath ?? null,
    jvmArgs: existing?.jvmArgs ?? null,
    isolate: existing?.isolate ?? null,
  };
}

function buildGlobalSettingsUpdate(overrides: Partial<SettingsUpdate>): SettingsUpdate | null {
  const cfg = useAppStore.getState().boot?.config;
  if (!cfg) return null;
  return {
    gameDir: cfg.gameDir,
    javaPath: cfg.javaPath,
    memoryMb: cfg.memoryMb,
    jvmArgs: cfg.jvmArgs,
    width: cfg.width,
    height: cfg.height,
    fullscreen: cfg.fullscreen,
    downloadSource: cfg.downloadSource,
    communitySource: cfg.communitySource,
    downloadConcurrency: cfg.downloadConcurrency,
    isolateVersions: cfg.isolateVersions,
    backgroundAnimation: cfg.backgroundAnimation,
    minimizeOnLaunch: cfg.minimizeOnLaunch,
    closeAfterLaunch: cfg.closeAfterLaunch,
    autoBackupBeforeLaunch: cfg.autoBackupBeforeLaunch,
    showLogOnCrash: cfg.showLogOnCrash,
    ...overrides,
  };
}

export async function executeCrashFix(
  action: CrashFixAction,
  versionId: string | null,
): Promise<void> {
  const store = useAppStore.getState();
  const targetVersion = versionId ?? store.boot?.config.selectedVersion ?? null;

  try {
    switch (action.kind) {
      case "install_java": {
        const parsed = Number(action.value ?? "21");
        const major = Number.isFinite(parsed) && parsed >= 8 ? parsed : 21;
        store.toast("info", `正在安装托管 Java ${major}`, "完成后将自动绑定到当前实例并重试启动");
        const installed = await api.installManagedJava(major);
        if (targetVersion) {
          const next = { ...currentVersionSettings(targetVersion), javaPath: installed.path };
          const updated = await api.saveVersionSettings(targetVersion, next);
          store.applyConfig(updated);
        }
        await store.refresh(true);
        store.toast("success", `已切换至 Java ${installed.major}`, installed.path);
        store.dismissGameResult();
        if (targetVersion) void store.launch(targetVersion);
        return;
      }

      case "raise_memory":
      case "lower_memory": {
        const memoryMb = Number(action.value ?? "4096");
        if (!Number.isFinite(memoryMb) || memoryMb < 512) {
          throw new Error("无效的内存建议值");
        }
        if (targetVersion) {
          const next = { ...currentVersionSettings(targetVersion), memoryMb };
          const updated = await api.saveVersionSettings(targetVersion, next);
          store.applyConfig(updated);
        } else {
          const payload = buildGlobalSettingsUpdate({ memoryMb });
          if (payload) {
            const updated = await api.saveSettings(payload);
            store.applyConfig(updated);
          }
        }
        store.toast(
          "success",
          `已将内存调整为 ${formatMemory(memoryMb)}`,
          "正在为你重新启动当前实例",
        );
        store.dismissGameResult();
        if (targetVersion) void store.launch(targetVersion);
        return;
      }

      case "reset_jvm_args": {
        if (targetVersion) {
          const next = { ...currentVersionSettings(targetVersion), jvmArgs: null };
          const updated = await api.saveVersionSettings(targetVersion, next);
          store.applyConfig(updated);
        }
        const cfg = useAppStore.getState().boot?.config;
        if (cfg && cfg.jvmArgs.trim().length > 0) {
          const payload = buildGlobalSettingsUpdate({ jvmArgs: "" });
          if (payload) {
            const updated = await api.saveSettings(payload);
            store.applyConfig(updated);
          }
        }
        store.toast("success", "已重置自定义 JVM 参数", "正在使用推荐参数重新启动");
        store.dismissGameResult();
        if (targetVersion) void store.launch(targetVersion);
        return;
      }

      case "disable_mods": {
        const targets = action.targets ?? [];
        if (!targetVersion || targets.length === 0) {
          store.dismissGameResult();
          store.navigate("mods");
          return;
        }
        const disabled: string[] = [];
        for (const fileName of targets) {
          await api.toggleMod(targetVersion, fileName, false);
          disabled.push(fileName);
        }
        await store.refresh(true);
        store.toast(
          "success",
          `已禁用 ${disabled.length} 个疑似冲突模组`,
          disabled.join("、"),
        );
        store.dismissGameResult();
        void store.launch(targetVersion);
        return;
      }

      case "search_mod": {
        store.dismissGameResult();
        store.openDownloads("mods", action.value ?? "");
        return;
      }

      case "open_mods": {
        store.dismissGameResult();
        store.navigate("mods");
        return;
      }

      case "open_backups": {
        store.dismissGameResult();
        store.navigate("backups");
        return;
      }

      case "open_accounts": {
        store.dismissGameResult();
        store.setAccountDialogOpen(true);
        return;
      }

      case "open_config": {
        await api.openPath("config", targetVersion);
        return;
      }

      case "open_crash_report": {
        await api.openPath("crash_reports", targetVersion);
        return;
      }

      case "repair_files": {
        store.dismissGameResult();
        void store.repair(targetVersion ?? undefined);
        return;
      }

      case "export_diagnostics": {
        const path = await api.exportDiagnosticBundle();
        store.toast("success", "诊断报告已导出", path);
        return;
      }

      default:
        store.toast("info", "请按建议步骤排查", action.label);
    }
  } catch (err) {
    store.toast("error", "一键修复未能完成", errorMessage(err));
  }
}
