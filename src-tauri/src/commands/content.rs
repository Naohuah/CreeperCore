//! Modrinth discovery/install/updates, multi-loader modpacks, MCIM translations,
//! and local mod directory management — backed by `TaskManager`.

use crate::commands::{community_source, CmdResult};
use crate::state::AppState;
use crate::tasks::TaskKind;
use anyhow::Result;
use creeper_core::download::CancelFlag;
use creeper_core::download::DownloadSource;
use creeper_core::model::{ModActionReport, ModInfo};
use creeper_core::{modpack, modrinth, mods, version};
use futures_util::{stream, StreamExt};
use serde::Deserialize;
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::time::Duration;
use tauri::State;

async fn wait_cancel_flag(flag: CancelFlag) {
    while !flag.is_cancelled() {
        tokio::time::sleep(Duration::from_millis(80)).await;
    }
}

async fn run_content_task<F, T>(
    state: &AppState,
    label: impl Into<String>,
    future: F,
) -> CmdResult<T>
where
    F: std::future::Future<Output = Result<T>>,
{
    let (task_id, cancel) = state.tasks.register(TaskKind::Content, label, false)?;
    let result = tokio::select! {
        result = future => result.map_err(|err| err.to_string()),
        _ = wait_cancel_flag(cancel) => Err("下载已取消".to_string()),
    };
    state.tasks.finish(&task_id);
    result
}

#[tauri::command]
pub fn cancel_modrinth_install(state: State<'_, AppState>) {
    let _ = state.tasks.cancel_kind(TaskKind::Content);
}

fn content_target(
    config: &creeper_core::config::AppConfig,
    version_id: &str,
) -> CmdResult<(PathBuf, String)> {
    let root = config.root();
    let summary = version::scan_versions(&root)
        .map_err(|err| format!("无法扫描版本：{err}"))?
        .into_iter()
        .find(|item| item.id == version_id)
        .ok_or_else(|| "目标版本不存在".to_string())?;
    let game_version = summary
        .inherits_from
        .clone()
        .unwrap_or_else(|| summary.id.clone());
    Ok((config.game_dir_for(version_id), game_version))
}

fn content_folder(game_dir: &Path, project_type: &str) -> CmdResult<PathBuf> {
    match project_type {
        "resourcepack" => Ok(game_dir.join("resourcepacks")),
        "shader" => Ok(game_dir.join("shaderpacks")),
        "datapack" => Ok(game_dir.join("datapacks")),
        _ => Err("不支持的内容类型".to_string()),
    }
}

fn modrinth_target(
    config: &creeper_core::config::AppConfig,
    version_id: &str,
) -> CmdResult<(PathBuf, String, String)> {
    let root = config.root();
    let summary = version::scan_versions(&root)
        .map_err(|err| format!("无法扫描版本：{err}"))?
        .into_iter()
        .find(|item| item.id == version_id)
        .ok_or_else(|| "目标版本不存在".to_string())?;
    modrinth::loader_category(&summary.loader).map_err(|err| err.to_string())?;
    let game_version = summary
        .inherits_from
        .clone()
        .unwrap_or_else(|| summary.id.clone());
    let mods_dir = modrinth::mods_directory(&config.game_dir_for(version_id));
    Ok((mods_dir, game_version, summary.loader))
}

#[tauri::command]
pub async fn search_modrinth(
    state: State<'_, AppState>,
    version_id: String,
    query: String,
    offset: Option<u64>,
    limit: Option<u64>,
) -> CmdResult<modrinth::ModrinthSearchPage> {
    let config = state.config();
    let (_, game_version, loader) = modrinth_target(&config, &version_id)?;
    modrinth::search(
        &state.http,
        community_source(&config),
        &query,
        &game_version,
        &loader,
        offset.unwrap_or(0),
        limit.unwrap_or(20).clamp(1, 30),
    )
    .await
    .map_err(|err| err.to_string())
}

#[derive(Debug, Deserialize)]
struct McimTranslation {
    #[serde(default)]
    translated: Option<String>,
}

#[tauri::command]
pub async fn translate_modrinth_summaries(
    state: State<'_, AppState>,
    project_ids: Vec<String>,
) -> CmdResult<HashMap<String, String>> {
    let ids: Vec<String> = project_ids
        .into_iter()
        .filter(|id| {
            !id.is_empty()
                && id.len() <= 128
                && id
                    .chars()
                    .all(|ch| ch.is_ascii_alphanumeric() || matches!(ch, '-' | '_'))
        })
        .take(40)
        .collect();
    let mut cached_hits = HashMap::new();
    let mut missing = Vec::new();
    {
        let guard = state.translations.lock().unwrap_or_else(|e| e.into_inner());
        for id in ids {
            if let Some(val) = guard.get(&id) {
                cached_hits.insert(id, val.clone());
            } else {
                missing.push(id);
            }
        }
    }
    let client = state.http.clone();
    let fetched: Vec<(String, Option<String>)> =
        stream::iter(missing.into_iter().map(|project_id| {
            let client = client.clone();
            async move {
                let response = client
                    .get("https://mod.mcimirror.top/translate/modrinth")
                    .query(&[("project_id", project_id.as_str())])
                    .timeout(Duration::from_secs(8))
                    .send()
                    .await;
                let translated = match response {
                    Ok(response) if response.status().is_success() => {
                        match response.json::<McimTranslation>().await {
                            Ok(value) => value.translated.filter(|text| !text.trim().is_empty()),
                            Err(_) => None,
                        }
                    }
                    _ => None,
                };
                (project_id, translated)
            }
        }))
        .buffer_unordered(6)
        .collect()
        .await;

    {
        let mut guard = state.translations.lock().unwrap_or_else(|e| e.into_inner());
        for (id, text) in fetched {
            if let Some(text) = text {
                guard.insert(id.clone(), text.clone());
                cached_hits.insert(id, text);
            }
        }
    }
    Ok(cached_hits)
}

#[derive(Debug, Deserialize)]
struct ModrinthVersionFile {
    project_id: String,
}

#[tauri::command]
pub async fn translate_installed_mods(
    state: State<'_, AppState>,
    version_id: String,
) -> CmdResult<HashMap<String, String>> {
    let config = state.config();
    let source = community_source(&config);
    let game_dir = config.game_dir_for(&version_id);
    let mods_dir = mods::mods_dir(&game_dir);
    let files = tauri::async_runtime::spawn_blocking(move || {
        let Ok(entries) = std::fs::read_dir(&mods_dir) else {
            return Vec::new();
        };
        entries
            .filter_map(|entry| entry.ok())
            .filter_map(|entry| {
                let name = entry.file_name().to_string_lossy().to_string();
                let lower = name.to_ascii_lowercase();
                if !lower.ends_with(".jar") && !lower.ends_with(".jar.disabled") {
                    return None;
                }
                Some((name, entry.path()))
            })
            .take(40)
            .collect::<Vec<_>>()
    })
    .await
    .unwrap_or_default();
    if files.is_empty() {
        return Ok(HashMap::new());
    }

    let client = state.http.clone();
    let mut hashed = Vec::new();
    for (file_name, path) in files {
        if let Ok(hash) = creeper_core::util::sha1_file_async(&path).await {
            hashed.push((file_name, hash));
        }
    }
    let project_pairs: Vec<(String, String)> = stream::iter(hashed.into_iter().map(
        |(file_name, hash)| {
            let client = client.clone();
            async move {
                let response = client
                    .get(format!(
                        "{}/version_file/{}?algorithm=sha1",
                        source.api_base(),
                        hash
                    ))
                    .timeout(Duration::from_secs(10))
                    .send()
                    .await;
                let project_id = match response {
                    Ok(response) if response.status().is_success() => response
                        .json::<ModrinthVersionFile>()
                        .await
                        .ok()
                        .map(|value| value.project_id)
                        .filter(|value| !value.is_empty()),
                    _ => None,
                };
                (file_name, project_id)
            }
        },
    ))
    .buffer_unordered(6)
    .filter_map(|(file_name, project_id)| async move { project_id.map(|id| (file_name, id)) })
    .collect()
    .await;

    if project_pairs.is_empty() {
        return Ok(HashMap::new());
    }
    let project_ids: Vec<String> = project_pairs.iter().map(|(_, id)| id.clone()).collect();
    let by_project = translate_modrinth_summaries(state, project_ids).await?;
    Ok(project_pairs
        .into_iter()
        .filter_map(|(file_name, pid)| by_project.get(&pid).map(|t| (file_name, t.clone())))
        .collect())
}

#[tauri::command]
pub async fn list_modrinth_projects(
    state: State<'_, AppState>,
    project_ids: Vec<String>,
) -> CmdResult<Vec<modrinth::ModrinthProjectSummary>> {
    let config = state.config();
    modrinth::list_projects(&state.http, community_source(&config), &project_ids)
        .await
        .map_err(|err| err.to_string())
}

#[tauri::command]
pub async fn search_modrinth_content(
    state: State<'_, AppState>,
    version_id: String,
    project_type: String,
    query: String,
    offset: Option<u64>,
    limit: Option<u64>,
) -> CmdResult<modrinth::ModrinthSearchPage> {
    if !matches!(project_type.as_str(), "resourcepack" | "shader" | "datapack") {
        return Err("不支持的内容类型".to_string());
    }
    let config = state.config();
    let (_, game_version) = content_target(&config, &version_id)?;
    modrinth::search_content(
        &state.http,
        community_source(&config),
        &project_type,
        &query,
        &game_version,
        offset.unwrap_or(0),
        limit.unwrap_or(20).clamp(1, 30),
    )
    .await
    .map_err(|err| err.to_string())
}

#[tauri::command]
pub async fn install_modrinth_content(
    state: State<'_, AppState>,
    version_id: String,
    project_id: String,
    project_type: String,
) -> CmdResult<modrinth::ModrinthInstallReport> {
    let config = state.config();
    let (game_dir, game_version) = content_target(&config, &version_id)?;
    let destination = content_folder(&game_dir, &project_type)?;
    run_content_task(
        &state,
        format!("安装内容 {project_id}"),
        modrinth::install_content_latest(
            &state.http,
            community_source(&config),
            &project_id,
            &destination,
            &game_version,
        ),
    )
    .await
}

#[tauri::command]
pub async fn list_modrinth_versions(
    state: State<'_, AppState>,
    version_id: String,
    project_id: String,
) -> CmdResult<Vec<modrinth::ModrinthVersionInfo>> {
    let config = state.config();
    let (_, game_version, loader) = modrinth_target(&config, &version_id)?;
    modrinth::list_versions(
        &state.http,
        community_source(&config),
        &project_id,
        &game_version,
        &loader,
    )
    .await
    .map_err(|err| err.to_string())
}

#[tauri::command]
pub async fn install_modrinth_version(
    state: State<'_, AppState>,
    version_id: String,
    mod_version_id: String,
) -> CmdResult<modrinth::ModrinthInstallReport> {
    let config = state.config();
    let (mods_dir, game_version, loader) = modrinth_target(&config, &version_id)?;
    run_content_task(
        &state,
        format!("安装模组版本 {mod_version_id}"),
        modrinth::install_selected(
            &state.http,
            community_source(&config),
            &mod_version_id,
            &mods_dir,
            &game_version,
            &loader,
        ),
    )
    .await
}

#[tauri::command]
pub async fn check_mod_updates(
    state: State<'_, AppState>,
    version_id: String,
) -> CmdResult<Vec<modrinth::ModUpdateInfo>> {
    let config = state.config();
    let (mods_dir, game_version, loader) = modrinth_target(&config, &version_id)?;
    run_content_task(
        &state,
        "检查模组更新",
        modrinth::check_updates(
            &state.http,
            community_source(&config),
            &mods_dir,
            &game_version,
            &loader,
        ),
    )
    .await
}

#[tauri::command]
pub async fn update_modrinth_mod(
    state: State<'_, AppState>,
    version_id: String,
    old_file_name: String,
    mod_version_id: String,
) -> CmdResult<modrinth::ModrinthInstallReport> {
    let config = state.config();
    let (mods_dir, game_version, loader) = modrinth_target(&config, &version_id)?;
    if old_file_name.is_empty()
        || old_file_name.contains(['/', '\\'])
        || old_file_name == "."
        || old_file_name == ".."
    {
        return Err("模组文件名无效".to_string());
    }
    let old_path = mods_dir.join(&old_file_name);
    if !old_path.is_file() {
        return Err("旧模组文件不存在".to_string());
    }
    let backup = mods_dir.join(format!("{old_file_name}.creeper-backup"));
    if backup.exists() {
        return Err("更新备份已存在，请先清理模组目录".to_string());
    }
    std::fs::rename(&old_path, &backup).map_err(|err| format!("暂存旧模组失败：{err}"))?;

    let result = run_content_task(
        &state,
        format!("更新模组 {old_file_name}"),
        modrinth::install_selected(
            &state.http,
            community_source(&config),
            &mod_version_id,
            &mods_dir,
            &game_version,
            &loader,
        ),
    )
    .await;

    match result {
        Ok(report) if !report.installed.is_empty() => {
            let _ = std::fs::remove_file(&backup);
            Ok(report)
        }
        Ok(report) => {
            let _ = std::fs::rename(&backup, &old_path);
            let detail = report
                .warnings
                .first()
                .cloned()
                .unwrap_or_else(|| "没有下载新的模组文件".to_string());
            Err(format!("更新未完成：{detail}"))
        }
        Err(err) => {
            let _ = std::fs::rename(&backup, &old_path);
            Err(err)
        }
    }
}

#[tauri::command]
pub async fn install_modrinth(
    state: State<'_, AppState>,
    version_id: String,
    project_id: String,
) -> CmdResult<modrinth::ModrinthInstallReport> {
    let config = state.config();
    let (mods_dir, game_version, loader) = modrinth_target(&config, &version_id)?;
    run_content_task(
        &state,
        format!("安装模组 {project_id}"),
        modrinth::install_latest(
            &state.http,
            community_source(&config),
            &project_id,
            &mods_dir,
            &game_version,
            &loader,
        ),
    )
    .await
}

#[tauri::command]
pub async fn search_modrinth_modpacks(
    state: State<'_, AppState>,
    version_id: String,
    query: String,
    offset: Option<u64>,
    limit: Option<u64>,
) -> CmdResult<modrinth::ModrinthSearchPage> {
    let config = state.config();
    let (_, game_version, loader) = modrinth_target(&config, &version_id)?;
    modrinth::search_packs(
        &state.http,
        community_source(&config),
        &query,
        &game_version,
        &loader,
        offset.unwrap_or(0),
        limit.unwrap_or(20).clamp(1, 30),
    )
    .await
    .map_err(|err| err.to_string())
}

#[tauri::command]
pub async fn install_modrinth_modpack(
    state: State<'_, AppState>,
    version_id: String,
    project_id: String,
) -> CmdResult<modrinth::ModpackInstallResult> {
    let config = state.config();
    let _ = modrinth_target(&config, &version_id)?;
    let result = run_content_task(
        &state,
        format!("安装整合包 {project_id}"),
        modrinth::install_latest_modpack(
            &state.http,
            community_source(&config),
            &project_id,
            &version_id,
            &config.root(),
        ),
    )
    .await?;
    state
        .mutate_config(|config| {
            let entry = config
                .version_settings
                .entry(result.version_id.clone())
                .or_default();
            entry.isolate = Some(true);
            config.selected_version = Some(result.version_id.clone());
        })
        .map_err(|err| err.to_string())?;
    Ok(result)
}

#[tauri::command]
pub async fn import_local_modpack(
    state: State<'_, AppState>,
    path: String,
    custom_name: Option<String>,
) -> CmdResult<modrinth::ModpackInstallResult> {
    let config = state.config();
    let root = config.root();
    let source = DownloadSource::parse(&config.download_source);
    let mrpack_path = std::path::PathBuf::from(path);
    let label = mrpack_path
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("本地整合包")
        .to_string();
    let result = run_content_task(
        &state,
        format!("导入整合包 {label}"),
        modpack::import_local_mrpack(
            &state.http,
            &root,
            &mrpack_path,
            source,
            custom_name.as_deref(),
        ),
    )
    .await?;
    state
        .mutate_config(|config| {
            let entry = config
                .version_settings
                .entry(result.version_id.clone())
                .or_default();
            entry.isolate = Some(true);
            config.selected_version = Some(result.version_id.clone());
        })
        .map_err(|err| err.to_string())?;
    Ok(result)
}

#[tauri::command]
pub async fn export_instance_modpack(
    state: State<'_, AppState>,
    version_id: String,
    output_path: String,
    pack_name: Option<String>,
) -> CmdResult<modpack::ModpackExportResult> {
    let config = state.config();
    let root = config.root();
    let game_dir = config.game_dir_for(&version_id);
    let out = std::path::PathBuf::from(output_path);
    tauri::async_runtime::spawn_blocking(move || {
        modpack::export_instance_mrpack(
            &root,
            &version_id,
            &game_dir,
            &out,
            pack_name.as_deref(),
            None,
        )
    })
    .await
    .map_err(|err| err.to_string())?
    .map_err(|err| err.to_string())
}

#[tauri::command]
pub async fn list_mods(state: State<'_, AppState>, version_id: String) -> CmdResult<Vec<ModInfo>> {
    let config = state.config();
    let game_dir = config.game_dir_for(&version_id);
    tauri::async_runtime::spawn_blocking(move || mods::list_mods(&game_dir))
        .await
        .map_err(|err| err.to_string())?
        .map_err(|err| err.to_string())
}

#[tauri::command]
pub async fn toggle_mod(
    state: State<'_, AppState>,
    version_id: String,
    file_name: String,
    enabled: bool,
) -> CmdResult<String> {
    let config = state.config();
    let game_dir = config.game_dir_for(&version_id);
    tauri::async_runtime::spawn_blocking(move || {
        mods::set_mod_enabled(&game_dir, &file_name, enabled)
    })
    .await
    .map_err(|err| err.to_string())?
    .map_err(|err| err.to_string())
}

#[tauri::command]
pub async fn delete_mod(
    state: State<'_, AppState>,
    version_id: String,
    file_name: String,
) -> CmdResult<String> {
    let config = state.config();
    let game_dir = config.game_dir_for(&version_id);
    tauri::async_runtime::spawn_blocking(move || mods::delete_mod(&game_dir, &file_name))
        .await
        .map_err(|err| err.to_string())?
        .map_err(|err| err.to_string())
}

#[tauri::command]
pub async fn import_mods(
    state: State<'_, AppState>,
    version_id: String,
    paths: Vec<String>,
) -> CmdResult<ModActionReport> {
    let config = state.config();
    let game_dir = config.game_dir_for(&version_id);
    tauri::async_runtime::spawn_blocking(move || mods::import_mods(&game_dir, &paths))
        .await
        .map_err(|err| err.to_string())
}
