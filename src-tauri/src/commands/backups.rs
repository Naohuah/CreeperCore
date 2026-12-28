//! Time Machine content-addressed snapshot commands.

use crate::commands::CmdResult;
use crate::state::AppState;
use creeper_core::backups;
use creeper_core::model::{BackupInfo, RestoreReport};
use tauri::State;

#[tauri::command]
pub async fn list_backups(
    state: State<'_, AppState>,
    version_id: String,
) -> CmdResult<Vec<BackupInfo>> {
    let config = state.config();
    let root = config.root();
    tauri::async_runtime::spawn_blocking(move || backups::list_backups(&root, &version_id))
        .await
        .map_err(|err| err.to_string())?
        .map_err(|err| err.to_string())
}

#[tauri::command]
pub async fn create_backup(
    state: State<'_, AppState>,
    version_id: String,
    name: String,
    note: Option<String>,
    include_mods: Option<bool>,
) -> CmdResult<BackupInfo> {
    let config = state.config();
    let root = config.root();
    let game_dir = config.game_dir_for(&version_id);
    tauri::async_runtime::spawn_blocking(move || {
        backups::create_backup(
            &root,
            &game_dir,
            &version_id,
            &name,
            note.as_deref().unwrap_or(""),
            include_mods.unwrap_or(false),
        )
    })
    .await
    .map_err(|err| err.to_string())?
    .map_err(|err| err.to_string())
}

#[tauri::command]
pub async fn restore_backup(
    state: State<'_, AppState>,
    version_id: String,
    backup_id: String,
) -> CmdResult<RestoreReport> {
    let config = state.config();
    let root = config.root();
    let game_dir = config.game_dir_for(&version_id);
    tauri::async_runtime::spawn_blocking(move || {
        backups::restore_backup(&root, &game_dir, &version_id, &backup_id)
    })
    .await
    .map_err(|err| err.to_string())?
    .map_err(|err| err.to_string())
}

#[tauri::command]
pub async fn delete_backup(
    state: State<'_, AppState>,
    version_id: String,
    backup_id: String,
) -> CmdResult<()> {
    let config = state.config();
    let root = config.root();
    tauri::async_runtime::spawn_blocking(move || {
        backups::delete_backup(&root, &version_id, &backup_id)
    })
    .await
    .map_err(|err| err.to_string())?
    .map_err(|err| err.to_string())
}
