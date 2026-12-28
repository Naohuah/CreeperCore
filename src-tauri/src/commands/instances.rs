//! Instance management: selection, detail, deletion, cloning, covers, entries, and OS openers.

use crate::commands::CmdResult;
use crate::state::AppState;
use crate::tasks::TaskKind;
use anyhow::Result;
use creeper_core::model::VersionDetail;
use creeper_core::{backups, diagnose, mods, version};
use serde::Serialize;
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::time::Duration;
use tauri::State;
use tokio::process::Command;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InstanceCover {
    pub version_id: String,
    pub data_url: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InstanceMetaCount {
    pub mods: usize,
    pub saves: usize,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InstanceEntry {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub size: u64,
    pub modified: Option<String>,
}

#[tauri::command]
pub async fn select_version(state: State<'_, AppState>, version_id: String) -> CmdResult<()> {
    if !version::version_json_path(&state.config().root(), &version_id).exists() {
        return Err("版本不存在".to_string());
    }
    state
        .mutate_config(|config| {
            config.selected_version = Some(version_id);
        })
        .map_err(|err| err.to_string())?;
    Ok(())
}

#[tauri::command]
pub async fn get_version_detail(
    state: State<'_, AppState>,
    version_id: String,
) -> CmdResult<VersionDetail> {
    let config = state.config();
    let root = config.root();
    tauri::async_runtime::spawn_blocking(move || {
        version_detail_blocking(&config, &root, &version_id)
    })
    .await
    .map_err(|err| err.to_string())?
    .map_err(|err| err.to_string())
}

fn version_detail_blocking(
    config: &creeper_core::config::AppConfig,
    root: &Path,
    version_id: &str,
) -> Result<VersionDetail> {
    let resolved = version::resolve_version(root, version_id)?;
    let platform = version::Platform::current();
    let mut libraries_missing = 0usize;
    for library in &resolved.libraries {
        for file in version::library_files(library, &platform) {
            if !version::libraries_dir(root).join(&file.path).exists() {
                libraries_missing += 1;
            }
        }
    }
    let client_jar_exists = version::effective_client_jar(root, &resolved).exists();
    let assets = diagnose::summarize_assets(root, resolved.asset_index.as_ref());
    let game_dir = config.game_dir_for(version_id);
    let (enabled_mods, disabled_mods) = mods::quick_mod_summary(&game_dir);
    let (loader, loader_version) = version::detect_loader(
        &resolved.id,
        (!resolved.main_class.is_empty()).then_some(resolved.main_class.as_str()),
        resolved.inherits_from.as_deref(),
    );
    Ok(VersionDetail {
        id: resolved.id.clone(),
        display_name: resolved.id.clone(),
        main_class: resolved.main_class.clone(),
        version_type: resolved.version_type.clone(),
        loader,
        loader_version,
        inherits_from: resolved.inherits_from.clone(),
        jar_id: resolved.jar_id.clone(),
        java_major: resolved.java_major,
        assets_id: resolved.assets_id.clone(),
        libraries_count: resolved.libraries.len(),
        libraries_missing,
        client_jar_exists,
        asset_index_exists: assets.index_exists,
        assets_missing: assets.missing,
        game_dir: game_dir.to_string_lossy().to_string(),
        is_isolated: config.isolation_for(version_id),
        mods_count: enabled_mods + disabled_mods,
        total_download_size: resolved.total_download_size,
    })
}

#[allow(clippy::permissions_set_readonly_false)]
fn clear_readonly(path: &Path) {
    if let Ok(metadata) = std::fs::metadata(path) {
        let mut permissions = metadata.permissions();
        if permissions.readonly() {
            permissions.set_readonly(false);
            let _ = std::fs::set_permissions(path, permissions);
        }
        if path.is_dir() {
            if let Ok(entries) = std::fs::read_dir(path) {
                for entry in entries.flatten() {
                    clear_readonly(&entry.path());
                }
            }
        }
    }
}

async fn remove_version_dir(source: &Path) -> CmdResult<()> {
    let mut last_error = None;
    for attempt in 0..4 {
        let path = source.to_path_buf();
        let result = tauri::async_runtime::spawn_blocking(move || -> std::io::Result<()> {
            if path.exists() {
                std::fs::remove_dir_all(&path)
            } else {
                Ok(())
            }
        })
        .await
        .map_err(|err| err.to_string())?;
        match result {
            Ok(()) => return Ok(()),
            Err(err) => {
                last_error = Some(err);
                if attempt < 3 {
                    if attempt == 0 {
                        let path = source.to_path_buf();
                        let _ = tauri::async_runtime::spawn_blocking(move || {
                            clear_readonly(&path);
                        })
                        .await;
                    }
                    tokio::time::sleep(Duration::from_millis(350)).await;
                }
            }
        }
    }
    Err(format!(
        "无法删除版本：{}。请先完全退出该版本的游戏；如果仍失败，关闭正在占用该目录的窗口或杀毒软件扫描后重试。",
        last_error
            .map(|err| err.to_string())
            .unwrap_or_else(|| "未知错误".to_string())
    ))
}

#[tauri::command]
pub async fn delete_version(state: State<'_, AppState>, version_id: String) -> CmdResult<()> {
    let config = state.config();
    if state.tasks.has_kind(TaskKind::Install) || state.tasks.has_kind(TaskKind::Repair) {
        return Err("安装/修复进行中，暂时不能删除版本".to_string());
    }
    if state
        .launch_cancel
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .is_some()
    {
        return Err("游戏正在启动，请稍候或取消启动后再删除版本".to_string());
    }
    if state.is_version_running(&version_id) {
        return Err("该版本正在运行".to_string());
    }
    let root = config.root();
    let root_for_scan = root.clone();
    let versions =
        tauri::async_runtime::spawn_blocking(move || version::scan_versions(&root_for_scan))
            .await
            .map_err(|err| err.to_string())?
            .map_err(|err| err.to_string())?;
    if !versions.iter().any(|item| item.id == version_id) {
        return Err("版本不存在".to_string());
    }
    if let Some(child) = versions
        .iter()
        .find(|item| item.inherits_from.as_deref() == Some(version_id.as_str()))
    {
        return Err(format!("版本 {} 正在继承它，请先处理派生版本", child.id));
    }
    let safe_id = creeper_core::util::safe_component(&version_id).map_err(|err| err.to_string())?;
    let source = version::versions_dir(&root).join(&safe_id);
    if !source.exists() {
        return Err("版本目录不存在".to_string());
    }
    remove_version_dir(&source).await?;
    state
        .mutate_config(|config| {
            if config.selected_version.as_deref() == Some(version_id.as_str()) {
                config.selected_version = None;
            }
            config.version_settings.remove(&version_id);
        })
        .map_err(|err| err.to_string())?;
    Ok(())
}

fn copy_dir_recursive(src: &Path, dst: &Path) -> std::io::Result<()> {
    std::fs::create_dir_all(dst)?;
    for entry in std::fs::read_dir(src)? {
        let entry = entry?;
        let name = entry.file_name();
        let lower = name.to_string_lossy().to_ascii_lowercase();
        if matches!(lower.as_str(), "logs" | "crash-reports" | ".creeper") {
            continue;
        }
        let target = dst.join(&name);
        if entry.file_type()?.is_dir() {
            copy_dir_recursive(&entry.path(), &target)?;
        } else if entry.file_type()?.is_file() {
            std::fs::copy(entry.path(), target)?;
        }
    }
    Ok(())
}

/// Clone an existing instance profile (including isolated mods/config/saves if present).
#[tauri::command]
pub async fn clone_version(
    state: State<'_, AppState>,
    source_id: String,
    new_name: String,
) -> CmdResult<String> {
    let config = state.config();
    let root = config.root();
    let target_id = creeper_core::util::safe_component(new_name.trim())
        .map_err(|_| "新实例名称不合法（请勿包含特殊路径字符）".to_string())?;
    if version::version_json_path(&root, &target_id).exists() {
        return Err(format!("实例「{target_id}」已存在"));
    }
    let src_json = version::version_json_path(&root, &source_id);
    if !src_json.exists() {
        return Err("源实例不存在".to_string());
    }
    let src_dir = version::versions_dir(&root).join(&source_id);
    let dst_dir = version::versions_dir(&root).join(&target_id);
    let src_id_clone = source_id.clone();
    let target_id_clone = target_id.clone();
    tauri::async_runtime::spawn_blocking(move || -> CmdResult<()> {
        let raw = std::fs::read_to_string(&src_json)
            .map_err(|e| format!("无法读取源实例配置：{e}"))?;
        let mut json: serde_json::Value =
            serde_json::from_str(&raw).map_err(|e| format!("源实例配置损坏：{e}"))?;
        json["id"] = serde_json::Value::String(target_id_clone.clone());
        std::fs::create_dir_all(&dst_dir).map_err(|e| format!("无法创建实例目录：{e}"))?;
        let dst_json = dst_dir.join(format!("{target_id_clone}.json"));
        creeper_core::util::write_json_atomic_sync(&dst_json, &json)
            .map_err(|e| format!("无法写入新实例配置：{e}"))?;

        let src_jar = src_dir.join(format!("{src_id_clone}.jar"));
        if src_jar.is_file() {
            let dst_jar = dst_dir.join(format!("{target_id_clone}.jar"));
            let _ = std::fs::copy(&src_jar, &dst_jar);
        }
        let src_game = src_dir.join("game");
        if src_game.is_dir() {
            copy_dir_recursive(&src_game, &dst_dir.join("game"))
                .map_err(|e| format!("无法复制实例游戏目录：{e}"))?;
        }
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())??;

    state
        .mutate_config(|cfg| {
            let mut cloned_settings = cfg
                .version_settings
                .get(&source_id)
                .cloned()
                .unwrap_or_default();
            cloned_settings.isolate = Some(true);
            cfg.version_settings
                .insert(target_id.clone(), cloned_settings);
            cfg.selected_version = Some(target_id.clone());
        })
        .map_err(|e| e.to_string())?;
    Ok(target_id)
}

#[tauri::command]
pub async fn get_instances_meta(
    state: State<'_, AppState>,
    version_ids: Vec<String>,
) -> CmdResult<HashMap<String, InstanceMetaCount>> {
    let config = state.config();
    tauri::async_runtime::spawn_blocking(move || {
        let mut result = HashMap::with_capacity(version_ids.len());
        for version_id in version_ids {
            let game_dir = config.game_dir_for(&version_id);
            let (enabled, disabled) = mods::quick_mod_summary(&game_dir);
            let saves = std::fs::read_dir(game_dir.join("saves"))
                .map(|entries| {
                    entries
                        .flatten()
                        .filter(|entry| {
                            entry
                                .file_type()
                                .map(|kind| {
                                    kind.is_dir() || (kind.is_symlink() && entry.path().is_dir())
                                })
                                .unwrap_or(false)
                        })
                        .count()
                })
                .unwrap_or(0);
            result.insert(
                version_id,
                InstanceMetaCount {
                    mods: enabled + disabled,
                    saves,
                },
            );
        }
        Ok(result)
    })
    .await
    .map_err(|err| err.to_string())?
}

#[tauri::command]
pub async fn instance_covers(state: State<'_, AppState>) -> CmdResult<Vec<InstanceCover>> {
    use base64::Engine as _;

    const MAX_COVER_BYTES: u64 = 2_000_000;
    let config = state.config();
    tauri::async_runtime::spawn_blocking(move || {
        let versions = version::scan_versions(&config.root()).map_err(|err| err.to_string())?;
        let mut covers = Vec::new();
        for summary in versions {
            let game_dir = config.game_dir_for(&summary.id);
            let saves = game_dir.join("saves");
            let screenshots = game_dir.join("screenshots");
            let mut latest: Option<(std::time::SystemTime, PathBuf)> = None;

            if let Ok(entries) = std::fs::read_dir(&screenshots) {
                for entry in entries.flatten() {
                    let path = entry.path();
                    let extension = path
                        .extension()
                        .and_then(|value| value.to_str())
                        .map(|value| value.to_ascii_lowercase())
                        .unwrap_or_default();
                    if !matches!(extension.as_str(), "png" | "jpg" | "jpeg") {
                        continue;
                    }
                    let Ok(meta) = path.metadata() else { continue };
                    if !meta.is_file() || meta.len() > MAX_COVER_BYTES {
                        continue;
                    }
                    let Ok(modified) = meta.modified() else { continue };
                    if latest
                        .as_ref()
                        .map(|(time, _)| modified > *time)
                        .unwrap_or(true)
                    {
                        latest = Some((modified, path));
                    }
                }
            }

            if let Ok(entries) = std::fs::read_dir(&saves) {
                for entry in entries.flatten() {
                    let icon = entry.path().join("icon.png");
                    let Ok(meta) = icon.metadata() else { continue };
                    if !meta.is_file() || meta.len() > MAX_COVER_BYTES {
                        continue;
                    }
                    let Ok(modified) = meta.modified() else { continue };
                    if latest
                        .as_ref()
                        .map(|(time, _)| modified > *time)
                        .unwrap_or(true)
                    {
                        latest = Some((modified, icon));
                    }
                }
            }

            let Some((_, image)) = latest else { continue };
            let Ok(bytes) = std::fs::read(&image) else { continue };
            let mime = match image
                .extension()
                .and_then(|value| value.to_str())
                .map(|value| value.to_ascii_lowercase())
                .as_deref()
            {
                Some("jpg" | "jpeg") => "image/jpeg",
                _ => "image/png",
            };
            covers.push(InstanceCover {
                version_id: summary.id,
                data_url: format!(
                    "data:{mime};base64,{}",
                    base64::engine::general_purpose::STANDARD.encode(bytes)
                ),
            });
        }
        Ok(covers)
    })
    .await
    .map_err(|err| err.to_string())?
}

#[tauri::command]
pub async fn list_instance_entries(
    state: State<'_, AppState>,
    version_id: String,
    kind: String,
) -> CmdResult<Vec<InstanceEntry>> {
    let config = state.config();
    let game_dir = config.game_dir_for(&version_id);
    let dir = match kind.as_str() {
        "saves" => game_dir.join("saves"),
        "resourcepacks" => game_dir.join("resourcepacks"),
        "shaderpacks" => game_dir.join("shaderpacks"),
        "datapacks" => game_dir.join("datapacks"),
        "mods" => game_dir.join("mods"),
        _ => return Err("未知的实例目录".to_string()),
    };
    let entries =
        tauri::async_runtime::spawn_blocking(move || -> std::io::Result<Vec<InstanceEntry>> {
            if !dir.exists() {
                return Ok(Vec::new());
            }
            let mut result = Vec::new();
            for entry in std::fs::read_dir(dir)? {
                let Ok(entry) = entry else { continue };
                let path = entry.path();
                let Ok(metadata) = entry.metadata() else { continue };
                let is_dir = metadata.is_dir();
                let modified = metadata.modified().ok().map(|time| {
                    let date: chrono::DateTime<chrono::Utc> = time.into();
                    date.to_rfc3339_opts(chrono::SecondsFormat::Secs, true)
                });
                result.push(InstanceEntry {
                    name: entry.file_name().to_string_lossy().to_string(),
                    path: path.to_string_lossy().to_string(),
                    is_dir,
                    size: if is_dir { 0 } else { metadata.len() },
                    modified,
                });
            }
            result.sort_by(|a, b| {
                b.is_dir
                    .cmp(&a.is_dir)
                    .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
            });
            Ok(result)
        })
        .await
        .map_err(|err| err.to_string())?
        .map_err(|err| format!("无法读取实例目录：{err}"))?;
    Ok(entries)
}

#[tauri::command]
pub async fn open_path(
    state: State<'_, AppState>,
    target: String,
    version_id: Option<String>,
) -> CmdResult<()> {
    let config = state.config();
    let root = config.root();
    let version = version_id
        .clone()
        .or_else(|| config.selected_version.clone())
        .unwrap_or_default();
    let game_dir = if version.is_empty() {
        root.clone()
    } else {
        config.game_dir_for(&version)
    };
    let path = match target.as_str() {
        "root" => root.clone(),
        "game" => game_dir.clone(),
        "mods" => game_dir.join("mods"),
        "resourcepacks" => game_dir.join("resourcepacks"),
        "shaderpacks" => game_dir.join("shaderpacks"),
        "datapacks" => game_dir.join("datapacks"),
        "saves" => game_dir.join("saves"),
        "config" => game_dir.join("config"),
        "crash_reports" => game_dir.join("crash-reports"),
        "screenshots" => game_dir.join("screenshots"),
        "logs" => {
            if version.is_empty() {
                root.join(".creeper").join("logs")
            } else {
                root.join(".creeper").join("logs").join(
                    creeper_core::util::sanitize_component(&version)
                        .unwrap_or_else(|| "version".to_string()),
                )
            }
        }
        "backups" => backups::backups_root(&root),
        "version" => {
            if version.is_empty() {
                root.join("versions")
            } else {
                version::versions_dir(&root).join(
                    creeper_core::util::sanitize_component(&version)
                        .unwrap_or_else(|| "version".to_string()),
                )
            }
        }
        _ => return Err("未知目录".to_string()),
    };
    let path_for_dir = path.clone();
    tauri::async_runtime::spawn_blocking(move || {
        if !path_for_dir.exists() {
            let _ = std::fs::create_dir_all(&path_for_dir);
        }
    })
    .await
    .map_err(|err| err.to_string())?;
    #[cfg(windows)]
    {
        Command::new("explorer.exe")
            .arg(&path)
            .spawn()
            .map_err(|err| format!("无法打开目录：{err}"))?;
    }
    #[cfg(target_os = "macos")]
    {
        Command::new("open")
            .arg(&path)
            .spawn()
            .map_err(|err| format!("无法打开目录：{err}"))?;
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        Command::new("xdg-open")
            .arg(&path)
            .spawn()
            .map_err(|err| format!("无法打开目录：{err}"))?;
    }
    Ok(())
}

#[tauri::command]
pub async fn open_external(url: String) -> CmdResult<()> {
    if url.chars().any(char::is_control) {
        return Err("外部链接格式无效".to_string());
    }
    let parsed = reqwest::Url::parse(&url).map_err(|_| "外部链接格式无效".to_string())?;
    if parsed.scheme() != "https" {
        return Err("只允许打开 HTTPS 链接".to_string());
    }
    let host = parsed.host_str().unwrap_or_default().to_ascii_lowercase();
    let allowed = host == "modrinth.com"
        || host == "www.modrinth.com"
        || host == "github.com"
        || host == "www.github.com"
        || host == "mcmod.cn"
        || host == "www.mcmod.cn"
        || host.ends_with(".mcmod.cn")
        || host == "microsoft.com"
        || host == "www.microsoft.com"
        || host.ends_with(".microsoft.com")
        || host == "aka.ms"
        || host.ends_with(".aka.ms");
    if !allowed {
        return Err("不支持的外部站点".to_string());
    }
    let canonical = parsed.as_str();
    #[cfg(windows)]
    {
        std::process::Command::new("rundll32.exe")
            .args(["url.dll,FileProtocolHandler", canonical])
            .spawn()
            .map_err(|err| format!("无法打开浏览器：{err}"))?;
    }
    #[cfg(not(windows))]
    {
        let program = if cfg!(target_os = "macos") {
            "open"
        } else {
            "xdg-open"
        };
        std::process::Command::new(program)
            .arg(canonical)
            .spawn()
            .map_err(|err| format!("无法打开浏览器：{err}"))?;
    }
    Ok(())
}

#[tauri::command]
pub async fn reveal_latest_log(state: State<'_, AppState>) -> CmdResult<String> {
    let config = state.config();
    let log_dir = config.root().join(".creeper").join("logs");
    let log_dir_for_create = log_dir.clone();
    tauri::async_runtime::spawn_blocking(move || -> std::io::Result<()> {
        if !log_dir_for_create.exists() {
            std::fs::create_dir_all(&log_dir_for_create)?;
        }
        Ok(())
    })
    .await
    .map_err(|err| err.to_string())?
    .map_err(|err| err.to_string())?;
    #[cfg(windows)]
    {
        let _ = Command::new("explorer.exe").arg(&log_dir).spawn();
    }
    Ok(log_dir.to_string_lossy().to_string())
}
