mod commands;
mod state;
mod tasks;

use serde::{Deserialize, Serialize};
use std::io::Write;
use std::path::PathBuf;
use tauri::{LogicalSize, Manager, WebviewWindow};

#[derive(Debug, Serialize, Deserialize)]
struct LauncherWindowState {
    width: f64,
    height: f64,
}

fn window_state_path() -> PathBuf {
    creeper_core::config::config_dir().join("window.json")
}

fn saved_window_size() -> Option<(f64, f64)> {
    let text = std::fs::read_to_string(window_state_path()).ok()?;
    let state: LauncherWindowState = serde_json::from_str(&text).ok()?;
    // Ignore nonsense from a corrupted file or a wildly different display.
    if !(920.0..=1600.0).contains(&state.width) || !(600.0..=1080.0).contains(&state.height) {
        return None;
    }
    Some((state.width.round(), state.height.round()))
}

/// First launch: pick a balanced desktop window leaving comfortable room for the
/// sidebar, hero launch cockpit, and multi-column grids.
fn adaptive_window_size(window: &WebviewWindow) -> (f64, f64) {
    if let Ok(Some(monitor)) = window.current_monitor() {
        let scale = monitor.scale_factor();
        let area = monitor.work_area();
        let width = area.size.width as f64 / scale;
        let height = area.size.height as f64 / scale;
        if width > 0.0 && height > 0.0 {
            return (
                (width * 0.58).clamp(1060.0, 1180.0).round(),
                (height * 0.68).clamp(660.0, 760.0).round(),
            );
        }
    }
    (1120.0, 700.0)
}

fn apply_window_geometry(window: &WebviewWindow) {
    let mut size = saved_window_size().unwrap_or_else(|| adaptive_window_size(window));
    // Keep a restored size inside the current monitor even after moving screens.
    if let Ok(Some(monitor)) = window.current_monitor() {
        let scale = monitor.scale_factor();
        let area = monitor.work_area();
        let max_width = area.size.width as f64 / scale - 60.0;
        let max_height = area.size.height as f64 / scale - 60.0;
        if max_width >= 920.0 {
            size.0 = size.0.min(max_width.round());
        }
        if max_height >= 600.0 {
            size.1 = size.1.min(max_height.round());
        }
    }
    let _ = window.set_size(LogicalSize::new(size.0, size.1));
    let _ = window.center();
    let _ = window.show();
    let _ = window.set_focus();
}

pub(crate) fn remember_window_size(window: &WebviewWindow) {
    let scale = window.scale_factor().unwrap_or(1.0);
    if let Ok(size) = window.inner_size() {
        let logical = size.to_logical::<f64>(scale);
        let state = LauncherWindowState {
            width: logical.width.round(),
            height: logical.height.round(),
        };
        if let Some(parent) = window_state_path().parent() {
            let _ = std::fs::create_dir_all(parent);
        }
        if let Ok(text) = serde_json::to_string(&state) {
            let _ = std::fs::write(window_state_path(), text);
        }
    }
}

fn install_panic_hook() {
    let previous = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        let message = format!("{info}");
        eprintln!("{message}");
        let directory = creeper_core::config::config_dir();
        let _ = std::fs::create_dir_all(&directory);
        if let Ok(mut file) = std::fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(directory.join("panic.log"))
        {
            let _ = writeln!(
                file,
                "[{}] {message}",
                chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Secs, true)
            );
        }
        previous(info);
    }));
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    install_panic_hook();
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let state = state::AppState::new()?;
            app.manage(state);

            // Re-apply the icon at runtime as well: on Windows, a previously
            // cached shell icon can otherwise hide an updated .exe icon until
            // Explorer's icon cache is rebuilt.
            if let Some(window) = app.get_webview_window("main") {
                if let Ok(icon) =
                    tauri::image::Image::from_bytes(include_bytes!("../icons/128x128.png"))
                {
                    let _ = window.set_icon(icon);
                }
                apply_window_geometry(&window);
                let handle = window.clone();
                let app_handle = app.handle().clone();
                window.on_window_event(move |event| {
                    if matches!(event, tauri::WindowEvent::CloseRequested { .. }) {
                        remember_window_size(&handle);
                        for (label, other) in app_handle.webview_windows() {
                            if label != "main" {
                                let _ = other.close();
                            }
                        }
                        app_handle.exit(0);
                    }
                });
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_bootstrap,
            commands::select_version,
            commands::get_version_detail,
            commands::scan_java,
            commands::install_managed_java,
            commands::save_settings,
            commands::set_version_isolation,
            commands::save_wallpaper,
            commands::get_wallpaper,
            commands::clear_wallpaper,
            commands::create_account,
            commands::msa_embedded_login,
            commands::msa_refresh_account,
            commands::msa_profile,
            commands::msa_upload_skin,
            commands::msa_delete_skin,
            commands::msa_set_cape,
            commands::list_modrinth_projects,
            commands::save_local_skin,
            commands::delete_local_skin,
            commands::select_account,
            commands::delete_account,
            commands::fetch_remote_versions,
            commands::list_loader_versions,
            commands::install_game,
            commands::cancel_install,
            commands::repair_game,
            commands::list_tasks,
            commands::cancel_task,
            commands::diagnose_game,
            commands::search_modrinth,
            commands::translate_modrinth_summaries,
            commands::translate_installed_mods,
            commands::search_modrinth_content,
            commands::install_modrinth_content,
            commands::list_modrinth_versions,
            commands::install_modrinth_version,
            commands::install_modrinth,
            commands::check_mod_updates,
            commands::update_modrinth_mod,
            commands::cancel_modrinth_install,
            commands::search_modrinth_modpacks,
            commands::install_modrinth_modpack,
            commands::list_mods,
            commands::toggle_mod,
            commands::delete_mod,
            commands::import_mods,
            commands::list_backups,
            commands::create_backup,
            commands::restore_backup,
            commands::delete_backup,
            commands::launch_game,
            commands::cancel_launch,
            commands::stop_game,
            commands::close_launcher,
            commands::get_game_status,
            commands::get_running_sessions,
            commands::get_game_logs,
            commands::read_latest_log,
            commands::delete_version,
            commands::clone_version,
            commands::list_instance_entries,
            commands::get_instances_meta,
            commands::instance_covers,
            commands::save_version_settings,
            commands::open_external,
            commands::open_path,
            commands::reveal_latest_log,
            commands::get_app_info,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Creeper Core");
}