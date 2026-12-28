use crate::tasks::TaskManager;
use creeper_core::config::AppConfig;
use creeper_core::model::CrashReport;
use serde::Serialize;
use std::collections::{HashMap, VecDeque};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Instant;

pub struct GameSession {
    pub pid: u32,
    pub version_id: String,
    pub started_at_iso: String,
    pub started_instant: Instant,
    pub log_path: String,
    pub ready: Arc<AtomicBool>,
    pub stop_requested: Arc<AtomicBool>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GameStatus {
    pub pid: u32,
    pub version_id: String,
    pub started_at: String,
    pub log_path: String,
    pub ready: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ActiveInstallState {
    pub task_id: String,
    pub label: String,
}

pub struct AppState {
    pub config_path: PathBuf,
    config: std::sync::RwLock<AppConfig>,
    pub http: reqwest::Client,
    pub tasks: TaskManager,
    pub launch_cancel: Mutex<Option<Arc<AtomicBool>>>,
    /// Active running game sessions keyed by OS PID (supports concurrent multi-instance launch).
    pub sessions: Mutex<HashMap<u32, GameSession>>,
    pub logs: Mutex<VecDeque<String>>,
    pub last_crash: Mutex<Option<CrashReport>>,
    pub translations: Mutex<HashMap<String, String>>,
}

impl AppState {
    pub fn new() -> anyhow::Result<Self> {
        let config_path = creeper_core::config::default_config_path();
        let config = AppConfig::load(&config_path)?;
        creeper_core::ensure_game_layout(&config.root())?;
        let http = creeper_core::download::default_client()?;
        Ok(Self {
            config_path,
            config: std::sync::RwLock::new(config),
            http,
            tasks: TaskManager::new(),
            launch_cancel: Mutex::new(None),
            sessions: Mutex::new(HashMap::new()),
            logs: Mutex::new(VecDeque::new()),
            last_crash: Mutex::new(None),
            translations: Mutex::new(HashMap::new()),
        })
    }

    pub fn config(&self) -> AppConfig {
        self.config
            .read()
            .unwrap_or_else(|e| e.into_inner())
            .clone()
    }

    pub fn mutate_config<F, T>(&self, action: F) -> anyhow::Result<T>
    where
        F: FnOnce(&mut AppConfig) -> T,
    {
        let mut guard = self.config.write().unwrap_or_else(|e| e.into_inner());
        let result = action(&mut guard);
        guard.normalize();
        guard.save(&self.config_path)?;
        Ok(result)
    }

    pub fn save_config(&self, config: &AppConfig) -> anyhow::Result<()> {
        let mut guard = self.config.write().unwrap_or_else(|e| e.into_inner());
        *guard = config.clone();
        guard.normalize();
        guard.save(&self.config_path)
    }

    /// Prune any dead OS processes from the session map and return live sessions
    /// ordered most-recently-started first.
    pub fn running_sessions(&self) -> Vec<GameStatus> {
        let mut guard = self.sessions.lock().unwrap_or_else(|e| e.into_inner());
        guard.retain(|_, session| {
            session.started_instant.elapsed().as_secs() < 2 || is_process_alive(session.pid)
        });
        let mut entries: Vec<&GameSession> = guard.values().collect();
        entries.sort_by_key(|session| std::cmp::Reverse(session.started_instant));
        entries
            .into_iter()
            .map(|session| GameStatus {
                pid: session.pid,
                version_id: session.version_id.clone(),
                started_at: session.started_at_iso.clone(),
                log_path: session.log_path.clone(),
                ready: session.ready.load(Ordering::SeqCst),
            })
            .collect()
    }

    /// Returns the most recent live game session (for single-primary HUD callers).
    pub fn game_status(&self) -> Option<GameStatus> {
        self.running_sessions().into_iter().next()
    }

    pub fn is_version_running(&self, version_id: &str) -> bool {
        self.running_sessions()
            .iter()
            .any(|session| session.version_id == version_id)
    }

    pub fn active_install_state(&self) -> Option<ActiveInstallState> {
        self.tasks
            .active_install_summary()
            .map(|task| ActiveInstallState {
                task_id: task.task_id,
                label: task.label,
            })
    }

    pub fn clear_logs(&self) {
        self.logs.lock().unwrap_or_else(|e| e.into_inner()).clear();
    }

    pub fn push_log(&self, line: &str) {
        let mut logs = self.logs.lock().unwrap_or_else(|e| e.into_inner());
        logs.push_back(line.to_string());
        while logs.len() > 500 {
            logs.pop_front();
        }
    }

    pub fn log_tail(&self, limit: usize) -> Vec<String> {
        let logs = self.logs.lock().unwrap_or_else(|e| e.into_inner());
        let start = logs.len().saturating_sub(limit);
        logs.iter().skip(start).cloned().collect()
    }

    pub fn set_last_crash(&self, report: CrashReport) {
        *self.last_crash.lock().unwrap_or_else(|e| e.into_inner()) = Some(report);
    }

    pub fn last_crash(&self) -> Option<CrashReport> {
        self.last_crash
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .clone()
    }
}

#[cfg(windows)]
pub fn is_process_alive(pid: u32) -> bool {
    use windows_sys::Win32::Foundation::CloseHandle;
    use windows_sys::Win32::System::Threading::{
        GetExitCodeProcess, OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION,
    };
    const STILL_ACTIVE: u32 = 259;

    unsafe {
        let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if handle.is_null() {
            return false;
        }
        let mut exit_code = 0u32;
        let ok = GetExitCodeProcess(handle, &mut exit_code);
        CloseHandle(handle);
        ok != 0 && exit_code == STILL_ACTIVE
    }
}

#[cfg(not(windows))]
pub fn is_process_alive(_pid: u32) -> bool {
    true
}
