//! Game installation, loader version discovery (Fabric/Quilt/Forge/NeoForge),
//! file repair, and TaskManager inspection/cancellation commands.

use crate::commands::{pick_installer_java, CmdResult};
use crate::state::AppState;
use crate::tasks::{TaskKind, TaskSummary};
use creeper_core::model::*;
use creeper_core::{download, java, loader_install, version};
use serde::Serialize;
use std::sync::Arc;
use tauri::{AppHandle, Emitter, State};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InstallOutcome {
    pub version_id: String,
    pub loader: String,
    pub report: InstallReport,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InstallStartPayload {
    pub task_id: String,
    pub version_id: String,
    pub loader: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CancelInstallResult {
    pub cancelled: bool,
}

#[tauri::command]
pub async fn fetch_remote_versions(state: State<'_, AppState>) -> CmdResult<VersionManifest> {
    let config = state.config();
    let source = download::DownloadSource::parse(&config.download_source);
    download::read_remote_manifest_cached(&state.http, &config.root(), source)
        .await
        .map_err(|err| format!("无法获取版本清单：{err}"))
}

#[tauri::command]
pub async fn list_loader_versions(
    state: State<'_, AppState>,
    loader: String,
    game_version: String,
) -> CmdResult<Vec<LoaderVersionItem>> {
    let config = state.config();
    let source = download::DownloadSource::parse(&config.download_source);
    match loader.to_ascii_lowercase().as_str() {
        "fabric" => {
            let list = download::fetch_fabric_loaders(&state.http, &game_version, source)
                .await
                .map_err(|e| e.to_string())?;
            let rec_idx = list.iter().position(|item| item.stable).unwrap_or(0);
            Ok(list
                .into_iter()
                .enumerate()
                .map(|(idx, item)| LoaderVersionItem {
                    version: item.version,
                    stable: item.stable,
                    recommended: idx == rec_idx,
                })
                .collect())
        }
        "quilt" => download::fetch_quilt_loaders(&state.http, &game_version, source)
            .await
            .map_err(|e| e.to_string()),
        "forge" => loader_install::list_forge_versions(&state.http, &game_version, source)
            .await
            .map_err(|e| e.to_string()),
        "neoforge" => loader_install::list_neoforge_versions(&state.http, &game_version, source)
            .await
            .map_err(|e| e.to_string()),
        _ => Err(format!("不支持的加载器：{loader}")),
    }
}

#[tauri::command]
pub async fn install_game(
    app: AppHandle,
    state: State<'_, AppState>,
    version_id: String,
    loader: Option<String>,
    loader_version: Option<String>,
    include_assets: Option<bool>,
) -> CmdResult<InstallOutcome> {
    let loader = loader.unwrap_or_else(|| "vanilla".to_string());
    if !matches!(
        loader.as_str(),
        "vanilla" | "fabric" | "quilt" | "forge" | "neoforge"
    ) {
        return Err("暂只支持原版、Fabric、Quilt、Forge 与 NeoForge".to_string());
    }
    let config = state.config();
    let options = download::DownloadOptions {
        source: download::DownloadSource::parse(&config.download_source),
        concurrency: config.download_concurrency,
        include_assets: include_assets.unwrap_or(true),
    };
    let root = config.root();
    let installer_java = if matches!(loader.as_str(), "forge" | "neoforge") {
        let configured = config.java_for(&version_id);
        let scan_root = root.clone();
        let javas = tauri::async_runtime::spawn_blocking(move || {
            java::discover_java(&scan_root, configured.as_deref())
        })
        .await
        .map_err(|err| format!("扫描 Java 失败：{err}"))?;
        Some(
            pick_installer_java(&javas).ok_or_else(|| {
                "安装 Forge/NeoForge 需要可用的 Java 17 或更高版本，请在设置 → Java 一键自动安装"
                    .to_string()
            })?,
        )
    } else {
        None
    };

    let task_label = format!(
        "安装 {} {}",
        version_id,
        match loader.as_str() {
            "fabric" => "Fabric",
            "quilt" => "Quilt",
            "forge" => "Forge",
            "neoforge" => "NeoForge",
            _ => "原版",
        }
    );
    let (task_id, cancel) = state.tasks.register(TaskKind::Install, task_label, true)?;
    let _ = app.emit(
        "install-start",
        InstallStartPayload {
            task_id: task_id.clone(),
            version_id: version_id.clone(),
            loader: loader.clone(),
        },
    );
    let progress_app = app.clone();
    let progress_task = task_id.clone();
    let progress: download::ProgressFn = Arc::new(move |mut progress| {
        progress.task_id = progress_task.clone();
        let _ = progress_app.emit("install-progress", progress);
    });
    let client = state.http.clone();
    let preferred_loader = loader_version.as_deref();

    let result = match loader.as_str() {
        "fabric" => download::install_fabric_version(
            &client,
            &root,
            &version_id,
            preferred_loader,
            &options,
            &task_id,
            progress.clone(),
            cancel.clone(),
        )
        .await
        .map(|result| InstallOutcome {
            version_id: result.version_id.clone(),
            loader: "fabric".to_string(),
            report: InstallReport {
                version_id: result.version_id.clone(),
                ..result.report
            },
            warnings: Vec::new(),
        }),
        "quilt" => download::install_quilt_version(
            &client,
            &root,
            &version_id,
            preferred_loader,
            &options,
            &task_id,
            progress.clone(),
            cancel.clone(),
        )
        .await
        .map(|result| InstallOutcome {
            version_id: result.version_id.clone(),
            loader: "quilt".to_string(),
            report: InstallReport {
                version_id: result.version_id.clone(),
                ..result.report
            },
            warnings: Vec::new(),
        }),
        "forge" | "neoforge" => {
            async {
                let mut base_report = InstallReport {
                    version_id: version_id.clone(),
                    ..Default::default()
                };
                if !version::version_json_path(&root, &version_id).exists() {
                    base_report = download::install_version(
                        &client,
                        &root,
                        &version_id,
                        &options,
                        &task_id,
                        progress.clone(),
                        cancel.clone(),
                    )
                    .await?;
                }
                let java = installer_java
                    .as_deref()
                    .ok_or_else(|| anyhow::anyhow!("没有可用的加载器安装 Java"))?;
                let label = if loader == "forge" {
                    "Forge"
                } else {
                    "NeoForge"
                };
                (progress)(InstallProgress {
                    task_id: task_id.clone(),
                    phase: "loader".to_string(),
                    label: format!("正在运行 {label} 安装器"),
                    message: preferred_loader
                        .map(|v| format!("版本 {v}"))
                        .unwrap_or_default(),
                    current: 0,
                    total: 1,
                    bytes_done: 0,
                    bytes_total: 0,
                    percent: 0.0,
                });
                let installed = if loader == "forge" {
                    loader_install::install_forge(
                        &client,
                        &root,
                        &version_id,
                        java,
                        options.source,
                        preferred_loader,
                        cancel.clone(),
                    )
                    .await?
                } else {
                    loader_install::install_neoforge(
                        &client,
                        &root,
                        &version_id,
                        java,
                        options.source,
                        preferred_loader,
                        cancel.clone(),
                    )
                    .await?
                };
                Ok::<_, anyhow::Error>(InstallOutcome {
                    version_id: installed.version_id.clone(),
                    loader: loader.clone(),
                    report: InstallReport {
                        version_id: installed.version_id,
                        ..base_report
                    },
                    warnings: Vec::new(),
                })
            }
            .await
        }
        _ => download::install_version(
            &client,
            &root,
            &version_id,
            &options,
            &task_id,
            progress.clone(),
            cancel.clone(),
        )
        .await
        .map(|report| InstallOutcome {
            version_id: report.version_id.clone(),
            loader: "vanilla".to_string(),
            report,
            warnings: Vec::new(),
        }),
    };

    state.tasks.finish(&task_id);
    match result {
        Ok(outcome) => {
            let installed_id = outcome.version_id.clone();
            let _ = state.mutate_config(|config| {
                config.selected_version = Some(installed_id);
            });
            let _ = app.emit("install-finish", &outcome);
            Ok(outcome)
        }
        Err(err) => {
            let message = if download::is_cancelled(&err) {
                "安装已取消".to_string()
            } else {
                err.to_string()
            };
            let _ = app.emit("install-error", message.clone());
            Err(message)
        }
    }
}

#[tauri::command]
pub async fn cancel_install(state: State<'_, AppState>) -> CmdResult<CancelInstallResult> {
    let cancelled = state.tasks.cancel_kind(TaskKind::Install)
        || state.tasks.cancel_kind(TaskKind::Repair)
        || state.tasks.cancel_kind(TaskKind::Java);
    Ok(CancelInstallResult { cancelled })
}

#[tauri::command]
pub async fn repair_game(
    app: AppHandle,
    state: State<'_, AppState>,
    version_id: String,
) -> CmdResult<InstallReport> {
    let config = state.config();
    let options = download::DownloadOptions {
        source: download::DownloadSource::parse(&config.download_source),
        concurrency: config.download_concurrency,
        include_assets: true,
    };
    let (task_id, cancel) =
        state
            .tasks
            .register(TaskKind::Repair, format!("修复 {version_id}"), true)?;
    let _ = app.emit(
        "install-start",
        InstallStartPayload {
            task_id: task_id.clone(),
            version_id: version_id.clone(),
            loader: "repair".to_string(),
        },
    );
    let progress_app = app.clone();
    let progress_task = task_id.clone();
    let progress: download::ProgressFn = Arc::new(move |mut progress| {
        progress.task_id = progress_task.clone();
        let _ = progress_app.emit("install-progress", progress);
    });
    let result = download::repair_version(
        &state.http,
        &config.root(),
        &version_id,
        &options,
        &task_id,
        progress,
        cancel,
    )
    .await;
    state.tasks.finish(&task_id);
    match result {
        Ok(report) => {
            let _ = app.emit("install-finish", report.clone());
            Ok(report)
        }
        Err(err) => {
            let message = if download::is_cancelled(&err) {
                "修复已取消".to_string()
            } else {
                err.to_string()
            };
            let _ = app.emit("install-error", message.clone());
            Err(message)
        }
    }
}

#[tauri::command]
pub async fn list_tasks(state: State<'_, AppState>) -> CmdResult<Vec<TaskSummary>> {
    Ok(state.tasks.list())
}

#[tauri::command]
pub async fn cancel_task(state: State<'_, AppState>, task_id: String) -> CmdResult<bool> {
    Ok(state.tasks.cancel_by_id(&task_id))
}
