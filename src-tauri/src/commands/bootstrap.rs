//! Bootstrap, settings, diagnostics, managed Java installation, and wallpaper asset storage.

use crate::commands::{choose_java, game_dir_for, java_required, mark_recommended, selected_version, CmdResult};
use crate::state::{ActiveInstallState, AppState, GameStatus};
use crate::tasks::TaskKind;
use creeper_core::model::*;
use creeper_core::{backups, diagnose, download, java, java_runtime, mods, system, version};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use tauri::{AppHandle, Emitter, State};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BootstrapData {
    pub config: creeper_core::config::AppConfig,
    pub versions: Vec<VersionSummary>,
    pub javas: Vec<JavaInfo>,
    pub selected_java: Option<JavaInfo>,
    pub system: SystemInfo,
    pub diagnostics: Option<DiagnosticReport>,
    pub mods: Vec<ModInfo>,
    pub backups: Vec<BackupInfo>,
    pub game_status: Option<GameStatus>,
    pub running_sessions: Vec<GameStatus>,
    pub active_install: Option<ActiveInstallState>,
    pub logs: Vec<String>,
    pub last_crash: Option<CrashReport>,
    pub system_clock: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct JavaScanResult {
    pub javas: Vec<JavaInfo>,
    pub recommended: Option<JavaInfo>,
    pub required_major: Option<u32>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SettingsUpdate {
    pub game_dir: String,
    pub java_path: Option<String>,
    pub memory_mb: u32,
    pub jvm_args: String,
    pub width: u32,
    pub height: u32,
    pub fullscreen: bool,
    pub download_source: String,
    pub community_source: String,
    pub download_concurrency: usize,
    pub isolate_versions: bool,
    pub background_animation: bool,
    pub minimize_on_launch: bool,
    pub close_after_launch: bool,
    pub auto_backup_before_launch: bool,
    pub show_log_on_crash: bool,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VersionSettingsUpdate {
    pub memory_mb: Option<u32>,
    pub java_path: Option<String>,
    pub jvm_args: Option<String>,
    pub isolate: Option<bool>,
}

#[tauri::command]
pub async fn get_bootstrap(app: AppHandle, state: State<'_, AppState>) -> CmdResult<BootstrapData> {
    let mut config = state.config();
    let root = config.root();
    if let Err(err) = creeper_core::ensure_game_layout(&root) {
        return Err(format!("无法初始化游戏目录：{err}"));
    }
    let root_for_versions = root.clone();
    let root_for_java = root.clone();
    let configured_java = config.java_path.clone();
    let versions_task =
        tauri::async_runtime::spawn_blocking(move || version::scan_versions(&root_for_versions));
    let java_task = tauri::async_runtime::spawn_blocking(move || {
        java::discover_java(&root_for_java, configured_java.as_deref())
    });
    let (versions_result, javas_result) = tokio::join!(versions_task, java_task);
    let versions = versions_result
        .map_err(|err| format!("版本扫描失败：{err}"))?
        .map_err(|err| err.to_string())?;
    let mut javas = javas_result.map_err(|err| format!("Java 扫描失败：{err}"))?;

    let selected = selected_version(&config, &versions);
    let required = java_required(&root, selected.as_deref());
    let mut selected_java = choose_java(&config, &javas, selected.as_deref(), required);
    mark_recommended(&mut javas, &selected_java);
    if let Some(java) = &selected_java {
        let missing_configured = config
            .java_path
            .as_deref()
            .map(|path| creeper_core::util::normalize_path_key(Path::new(path)))
            .map(|key| {
                javas.iter().all(|candidate| {
                    creeper_core::util::normalize_path_key(Path::new(&candidate.path)) != key
                })
            })
            .unwrap_or(true);
        if missing_configured {
            config.java_path = Some(java.path.clone());
        }
        if let Some(selected) = &selected {
            if let Some(override_path) = config
                .version_settings
                .get(selected)
                .and_then(|settings| settings.java_path.clone())
            {
                let key = creeper_core::util::normalize_path_key(Path::new(&override_path));
                let valid = javas.iter().any(|candidate| {
                    creeper_core::util::normalize_path_key(Path::new(&candidate.path)) == key
                });
                if !valid {
                    if let Some(settings) = config.version_settings.get_mut(selected) {
                        settings.java_path = None;
                    }
                }
            }
        }
    }
    config.selected_version = selected.clone();
    let _ = state.save_config(&config);

    let account = config.active_account().cloned();
    let version_for_diag = selected.clone();
    let config_for_diag = config.clone();
    let selected_java_for_diag = selected_java.clone();
    let root_for_diag = root.clone();
    let (diagnostics, mods_list, backup_list) = if let Some(version_id) = version_for_diag {
        let game_dir = game_dir_for(&config_for_diag, &version_id);
        let diag_root = root_for_diag.clone();
        let diag_game = game_dir.clone();
        let java_for_diag = selected_java_for_diag.clone();
        let account_for_diag = account.clone();
        let memory = config_for_diag.memory_for(&version_id);
        let diag_task = tauri::async_runtime::spawn_blocking(move || {
            diagnose::diagnose(diagnose::DiagnoseInput {
                root: &diag_root,
                version_id: &version_id,
                game_dir: &diag_game,
                java: java_for_diag.as_ref(),
                memory_mb: memory,
                account: account_for_diag.as_ref(),
            })
        });
        let mods_game = game_dir.clone();
        let mods_task = tauri::async_runtime::spawn_blocking(move || mods::list_mods(&mods_game));
        let backups_root = root_for_diag.clone();
        let backups_version = config.selected_version.clone().unwrap_or_default();
        let backups_task = tauri::async_runtime::spawn_blocking(move || {
            backups::list_backups(&backups_root, &backups_version)
        });
        let (diag, mods_result, backup_result) = tokio::join!(diag_task, mods_task, backups_task);
        (
            diag.map_err(|err| err.to_string())
                .ok()
                .and_then(|r| r.ok()),
            mods_result
                .map_err(|err| err.to_string())
                .ok()
                .and_then(|r| r.ok())
                .unwrap_or_default(),
            backup_result
                .map_err(|err| err.to_string())
                .ok()
                .and_then(|r| r.ok())
                .unwrap_or_default(),
        )
    } else {
        (None, Vec::new(), Vec::new())
    };

    let active_install = state.active_install_state();
    let running_sessions = state.running_sessions();
    let game_status = running_sessions.first().cloned();
    let logs = state.log_tail(400);
    let last_crash = state.last_crash();
    if let Some(java) = &mut selected_java {
        java.recommended = true;
    }

    let _ = app.emit("bootstrap-ready", true);
    Ok(BootstrapData {
        config: config.redacted(),
        versions,
        javas,
        selected_java,
        system: system::system_info(),
        diagnostics,
        mods: mods_list,
        backups: backup_list,
        game_status,
        running_sessions,
        active_install,
        logs,
        last_crash,
        system_clock: chrono::Local::now().to_rfc3339(),
    })
}

#[tauri::command]
pub async fn scan_java(state: State<'_, AppState>) -> CmdResult<JavaScanResult> {
    let config = state.config();
    let root = config.root();
    let selected = config.selected_version.clone();
    let required = java_required(&root, selected.as_deref());
    let configured = config.java_for(selected.as_deref().unwrap_or_default());
    let mut javas = tauri::async_runtime::spawn_blocking(move || {
        java::discover_java(&root, configured.as_deref())
    })
    .await
    .map_err(|err| err.to_string())?;
    let recommended = java::select_best(&javas, required);
    mark_recommended(&mut javas, &recommended);
    Ok(JavaScanResult {
        javas,
        recommended,
        required_major: required,
    })
}

#[tauri::command]
pub async fn install_managed_java(
    app: AppHandle,
    state: State<'_, AppState>,
    major: u32,
) -> CmdResult<JavaInfo> {
    let config = state.config();
    let root = config.root();
    let (task_id, cancel) = state
        .tasks
        .register(TaskKind::Java, format!("安装托管 Java {major}"), true)?;
    let _ = app.emit(
        "install-start",
        crate::commands::install::InstallStartPayload {
            task_id: task_id.clone(),
            version_id: format!("Java {major}"),
            loader: "java".to_string(),
        },
    );
    let progress_app = app.clone();
    let progress_task = task_id.clone();
    let progress: download::ProgressFn = Arc::new(move |mut progress| {
        progress.task_id = progress_task.clone();
        let _ = progress_app.emit("install-progress", progress);
    });

    let result = java_runtime::install_managed_java(
        &state.http,
        &root,
        major,
        &task_id,
        progress,
        cancel,
    )
    .await;
    state.tasks.finish(&task_id);

    match result {
        Ok(info) => {
            let _ = app.emit("install-finish", &info);
            Ok(info)
        }
        Err(err) => {
            let message = if download::is_cancelled(&err) {
                "Java 安装已取消".to_string()
            } else {
                err.to_string()
            };
            let _ = app.emit("install-error", message.clone());
            Err(message)
        }
    }
}

#[tauri::command]
pub async fn diagnose_game(
    state: State<'_, AppState>,
    version_id: String,
) -> CmdResult<DiagnosticReport> {
    let config = state.config();
    let root = config.root();
    let java_path = config.java_for(&version_id);
    let javas = tauri::async_runtime::spawn_blocking({
        let root = root.clone();
        move || java::discover_java(&root, java_path.as_deref())
    })
    .await
    .map_err(|err| err.to_string())?;
    let required = java_required(&root, Some(&version_id));
    let selected_java = choose_java(&config, &javas, Some(&version_id), required);
    let game_dir = config.game_dir_for(&version_id);
    let memory = config.memory_for(&version_id);
    let account = config.active_account().cloned();
    tauri::async_runtime::spawn_blocking(move || {
        diagnose::diagnose(diagnose::DiagnoseInput {
            root: &root,
            version_id: &version_id,
            game_dir: &game_dir,
            java: selected_java.as_ref(),
            memory_mb: memory,
            account: account.as_ref(),
        })
    })
    .await
    .map_err(|err| err.to_string())?
    .map_err(|err| err.to_string())
}

#[tauri::command]
pub async fn save_settings(
    state: State<'_, AppState>,
    update: SettingsUpdate,
) -> CmdResult<creeper_core::config::AppConfig> {
    let new_root = PathBuf::from(update.game_dir.trim());
    if update.game_dir.trim().is_empty() {
        return Err("游戏目录不能为空".to_string());
    }
    let java_path = update
        .java_path
        .map(|path| path.trim().to_string())
        .filter(|path| !path.is_empty());
    let root_for_fs = new_root.clone();
    let java_for_fs = java_path.clone();
    tauri::async_runtime::spawn_blocking(move || -> CmdResult<()> {
        std::fs::create_dir_all(&root_for_fs)
            .map_err(|err| format!("无法创建游戏目录：{err}"))?;
        creeper_core::ensure_game_layout(&root_for_fs).map_err(|err| err.to_string())?;
        if let Some(path) = &java_for_fs {
            if !Path::new(path).is_file() {
                return Err(format!("Java 路径不存在：{path}"));
            }
        }
        Ok(())
    })
    .await
    .map_err(|err| err.to_string())??;
    if !matches!(update.download_source.as_str(), "official" | "bmclapi") {
        return Err("未知下载源".to_string());
    }
    if !matches!(update.community_source.as_str(), "official" | "mcim") {
        return Err("未知社区资源来源".to_string());
    }
    let new_config = state
        .mutate_config(|config| {
            let old_root = config.root();
            let root_changed = creeper_core::util::normalize_path_key(&old_root)
                != creeper_core::util::normalize_path_key(&new_root);
            config.game_dir = new_root.to_string_lossy().to_string();
            if root_changed {
                config.selected_version = None;
                config.version_settings.clear();
            }
            config.java_path = java_path;
            config.memory_mb = update.memory_mb.clamp(MIN_MEMORY_MB, MAX_MEMORY_MB);
            config.jvm_args = update.jvm_args;
            config.width = update.width.max(320);
            config.height = update.height.max(240);
            config.fullscreen = update.fullscreen;
            config.download_source = update.download_source;
            config.community_source = update.community_source;
            config.download_concurrency = update.download_concurrency.clamp(1, 64);
            config.isolate_versions = update.isolate_versions;
            config.background_animation = update.background_animation;
            config.minimize_on_launch = update.minimize_on_launch;
            config.close_after_launch = update.close_after_launch;
            config.auto_backup_before_launch = update.auto_backup_before_launch;
            config.show_log_on_crash = update.show_log_on_crash;
            config.clone()
        })
        .map_err(|err| err.to_string())?;
    Ok(new_config.redacted())
}

#[tauri::command]
pub async fn set_version_isolation(
    state: State<'_, AppState>,
    version_id: String,
    isolate: Option<bool>,
) -> CmdResult<creeper_core::config::AppConfig> {
    state
        .mutate_config(|config| {
            let entry = config.version_settings.entry(version_id).or_default();
            entry.isolate = isolate;
            config.redacted()
        })
        .map_err(|err| err.to_string())
}

#[tauri::command]
pub async fn save_version_settings(
    state: State<'_, AppState>,
    version_id: String,
    update: VersionSettingsUpdate,
) -> CmdResult<creeper_core::config::AppConfig> {
    let config = state
        .mutate_config(|config| {
            let entry = config
                .version_settings
                .entry(version_id.clone())
                .or_default();
            entry.memory_mb = update
                .memory_mb
                .filter(|value| *value >= 512)
                .map(|value| value.clamp(512, 32768));
            entry.java_path = update
                .java_path
                .filter(|value| !value.trim().is_empty());
            entry.jvm_args = update
                .jvm_args
                .filter(|value| !value.trim().is_empty());
            entry.isolate = update.isolate;
            if entry.memory_mb.is_none()
                && entry.java_path.is_none()
                && entry.jvm_args.is_none()
                && entry.isolate.is_none()
            {
                config.version_settings.remove(&version_id);
            }
            config.redacted()
        })
        .map_err(|err| err.to_string())?;
    Ok(config)
}

fn wallpaper_file_path(state: &AppState) -> PathBuf {
    state
        .config_path
        .parent()
        .unwrap_or_else(|| Path::new("."))
        .join("wallpaper.dataurl")
}

/// Disk-backed custom wallpaper storage (keeps WebView `localStorage` lightweight).
#[tauri::command]
pub async fn save_wallpaper(state: State<'_, AppState>, data_url: String) -> CmdResult<()> {
    if !data_url.starts_with("data:image/") {
        return Err("壁纸格式无效".to_string());
    }
    if data_url.len() > 8_000_000 {
        return Err("壁纸文件过大（最大 8 MB）".to_string());
    }
    let path = wallpaper_file_path(&state);
    tauri::async_runtime::spawn_blocking(move || -> CmdResult<()> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        let tmp = path.with_extension("tmp");
        std::fs::write(&tmp, data_url.as_bytes()).map_err(|e| e.to_string())?;
        if path.exists() {
            let _ = std::fs::remove_file(&path);
        }
        std::fs::rename(&tmp, &path).map_err(|e| e.to_string())?;
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn get_wallpaper(state: State<'_, AppState>) -> CmdResult<Option<String>> {
    let path = wallpaper_file_path(&state);
    tauri::async_runtime::spawn_blocking(move || -> CmdResult<Option<String>> {
        if !path.exists() {
            return Ok(None);
        }
        let raw = std::fs::read_to_string(&path).map_err(|e| e.to_string())?;
        if raw.starts_with("data:image/") {
            Ok(Some(raw))
        } else {
            Ok(None)
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn clear_wallpaper(state: State<'_, AppState>) -> CmdResult<()> {
    let path = wallpaper_file_path(&state);
    tauri::async_runtime::spawn_blocking(move || {
        if path.exists() {
            let _ = std::fs::remove_file(&path);
        }
    })
    .await
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn get_app_info() -> CmdResult<serde_json::Value> {
    Ok(serde_json::json!({
        "name": LAUNCHER_NAME,
        "version": LAUNCHER_VERSION,
        "identifier": "com.creepercore.launcher",
        "debugBuild": cfg!(debug_assertions),
    }))
}
