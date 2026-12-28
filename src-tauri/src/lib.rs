mod commands;
mod state;
mod tasks;

use serde::{Deserialize, Serialize};
use std::io::Write;
use std::path::PathBuf;
use tauri::{LogicalSize, Manager, WebviewWindow};

const WINDOW_STATE_VERSION: u8 = 2;
const NORMAL_DEFAULT_SIZE: (f64, f64) = (940.0, 600.0);
const NORMAL_MIN_SIZE: (f64, f64) = (760.0, 500.0);
const COMPACT_DEFAULT_SIZE: (f64, f64) = (430.0, 580.0);
const COMPACT_MIN_SIZE: (f64, f64) = (380.0, 510.0);

#[derive(Debug, Clone, Serialize, Deserialize)]
struct LauncherWindowState {
    #[serde(default)]
    version: u8,
    width: f64,
    height: f64,
    #[serde(default)]
    compact: bool,
    #[serde(default)]
    compact_width: Option<f64>,
    #[serde(default)]
    compact_height: Option<f64>,
}

fn window_state_path() -> PathBuf {
    creeper_core::config::config_dir().join("window.json")
}

fn is_valid_normal_size(width: f64, height: f64) -> bool {
    (NORMAL_MIN_SIZE.0..=1560.0).contains(&width) && (NORMAL_MIN_SIZE.1..=1040.0).contains(&height)
}

fn is_valid_compact_size(width: f64, height: f64) -> bool {
    (COMPACT_MIN_SIZE.0..=560.0).contains(&width) && (COMPACT_MIN_SIZE.1..=840.0).contains(&height)
}

fn read_window_state() -> Option<LauncherWindowState> {
    let text = std::fs::read_to_string(window_state_path()).ok()?;
    let state: LauncherWindowState = serde_json::from_str(&text).ok()?;
    if state.version < WINDOW_STATE_VERSION {
        return None;
    }
    Some(state)
}

fn write_window_state(state: &LauncherWindowState) {
    if let Some(parent) = window_state_path().parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    if let Ok(text) = serde_json::to_string(state) {
        let _ = std::fs::write(window_state_path(), text);
    }
}

/// First launch: pick a nimble desktop window leaving clean proportions without
/// excessive empty canvas.
fn adaptive_window_size(window: &WebviewWindow) -> (f64, f64) {
    if let Ok(Some(monitor)) = window.current_monitor() {
        let scale = monitor.scale_factor();
        let area = monitor.work_area();
        let width = area.size.width as f64 / scale;
        let height = area.size.height as f64 / scale;
        if width > 0.0 && height > 0.0 {
            return (
                (width * 0.50).clamp(900.0, 960.0).round(),
                (height * 0.58).clamp(570.0, 620.0).round(),
            );
        }
    }
    NORMAL_DEFAULT_SIZE
}

fn clamp_to_monitor(window: &WebviewWindow, mut size: (f64, f64), min: (f64, f64)) -> (f64, f64) {
    if let Ok(Some(monitor)) = window.current_monitor() {
        let scale = monitor.scale_factor();
        let area = monitor.work_area();
        let max_width = area.size.width as f64 / scale - 48.0;
        let max_height = area.size.height as f64 / scale - 48.0;
        if max_width >= min.0 {
            size.0 = size.0.min(max_width.round());
        }
        if max_height >= min.1 {
            size.1 = size.1.min(max_height.round());
        }
    }
    (size.0.max(min.0).round(), size.1.max(min.1).round())
}

fn apply_window_geometry(window: &WebviewWindow) {
    let saved = read_window_state();
    let compact = saved.as_ref().is_some_and(|s| s.compact);
    let (min_size, target_size) = if compact {
        let preferred = saved
            .as_ref()
            .and_then(|s| Some((s.compact_width?, s.compact_height?)))
            .filter(|(w, h)| is_valid_compact_size(*w, *h))
            .unwrap_or(COMPACT_DEFAULT_SIZE);
        (COMPACT_MIN_SIZE, preferred)
    } else {
        let preferred = saved
            .as_ref()
            .map(|s| (s.width, s.height))
            .filter(|(w, h)| is_valid_normal_size(*w, *h))
            .unwrap_or_else(|| adaptive_window_size(window));
        (NORMAL_MIN_SIZE, preferred)
    };
    let size = clamp_to_monitor(window, target_size, min_size);
    let _ = window.set_min_size(Some(LogicalSize::new(min_size.0, min_size.1)));
    let _ = window.set_size(LogicalSize::new(size.0, size.1));
    let _ = window.center();
    let _ = window.show();
    let _ = window.set_focus();
}

pub(crate) fn apply_window_mode(window: &WebviewWindow, compact: bool) {
    let mut state = read_window_state().unwrap_or_else(|| {
        let normal = adaptive_window_size(window);
        LauncherWindowState {
            version: WINDOW_STATE_VERSION,
            width: normal.0,
            height: normal.1,
            compact: false,
            compact_width: Some(COMPACT_DEFAULT_SIZE.0),
            compact_height: Some(COMPACT_DEFAULT_SIZE.1),
        }
    });

    let scale = window.scale_factor().unwrap_or(1.0);
    let current = window
        .inner_size()
        .ok()
        .map(|s| {
            let l = s.to_logical::<f64>(scale);
            (l.width.round(), l.height.round())
        });
    let maximized = window.is_maximized().unwrap_or(false);

    if state.compact == compact {
        let min_size = if compact { COMPACT_MIN_SIZE } else { NORMAL_MIN_SIZE };
        let _ = window.set_min_size(Some(LogicalSize::new(min_size.0, min_size.1)));
        if let Some((w, h)) = current {
            let fits = if compact {
                is_valid_compact_size(w, h)
            } else {
                maximized || is_valid_normal_size(w, h)
            };
            if fits {
                return;
            }
        }
    } else if !maximized {
        if let Some((w, h)) = current {
            if state.compact && is_valid_compact_size(w, h) {
                state.compact_width = Some(w);
                state.compact_height = Some(h);
            } else if !state.compact && is_valid_normal_size(w, h) {
                state.width = w;
                state.height = h;
            }
        }
    }

    if compact && maximized {
        let _ = window.unmaximize();
    }

    let (min_size, target_size) = if compact {
        let preferred = state
            .compact_width
            .zip(state.compact_height)
            .filter(|(w, h)| is_valid_compact_size(*w, *h))
            .unwrap_or(COMPACT_DEFAULT_SIZE);
        (COMPACT_MIN_SIZE, preferred)
    } else {
        let preferred = if is_valid_normal_size(state.width, state.height) {
            (state.width, state.height)
        } else {
            adaptive_window_size(window)
        };
        (NORMAL_MIN_SIZE, preferred)
    };

    let size = clamp_to_monitor(window, target_size, min_size);
    let _ = window.set_min_size(Some(LogicalSize::new(min_size.0, min_size.1)));
    let _ = window.set_size(LogicalSize::new(size.0, size.1));
    let _ = window.center();

    state.version = WINDOW_STATE_VERSION;
    state.compact = compact;
    if compact {
        state.compact_width = Some(size.0);
        state.compact_height = Some(size.1);
    } else {
        state.width = size.0;
        state.height = size.1;
    }
    write_window_state(&state);
}

pub(crate) fn remember_window_size(window: &WebviewWindow) {
    if window.is_maximized().unwrap_or(false) {
        return;
    }
    let scale = window.scale_factor().unwrap_or(1.0);
    if let Ok(size) = window.inner_size() {
        let logical = size.to_logical::<f64>(scale);
        let w = logical.width.round();
        let h = logical.height.round();
        let mut state = read_window_state().unwrap_or(LauncherWindowState {
            version: WINDOW_STATE_VERSION,
            width: NORMAL_DEFAULT_SIZE.0,
            height: NORMAL_DEFAULT_SIZE.1,
            compact: false,
            compact_width: Some(COMPACT_DEFAULT_SIZE.0),
            compact_height: Some(COMPACT_DEFAULT_SIZE.1),
        });
        state.version = WINDOW_STATE_VERSION;
        if state.compact {
            if is_valid_compact_size(w, h) {
                state.compact_width = Some(w);
                state.compact_height = Some(h);
            }
        } else if is_valid_normal_size(w, h) {
            state.width = w;
            state.height = h;
        }
        write_window_state(&state);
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
            commands::set_window_mode,
            commands::check_app_update,
            commands::export_diagnostic_bundle,
            commands::create_account,
            commands::msa_embedded_login,
            commands::msa_refresh_account,
            commands::msa_profile,
            commands::msa_upload_skin,
            commands::msa_delete_skin,
            commands::msa_set_cape,
            commands::yggdrasil_login,
            commands::yggdrasil_refresh,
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
            commands::import_local_modpack,
            commands::export_instance_modpack,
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_normal_and_compact_window_bounds() {
        assert!(is_valid_normal_size(940.0, 600.0));
        assert!(!is_valid_normal_size(430.0, 580.0));
        assert!(!is_valid_normal_size(3000.0, 600.0));

        assert!(is_valid_compact_size(430.0, 580.0));
        assert!(is_valid_compact_size(380.0, 510.0));
        assert!(!is_valid_compact_size(940.0, 600.0));
        assert!(!is_valid_compact_size(200.0, 400.0));
    }
}