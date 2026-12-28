use crate::tasks::TaskManager;
use creeper_core::config::AppConfig;
use creeper_core::model::CrashReport;
use serde::Serialize;
use std::collections::{HashMap, VecDeque};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Instant;

const MAX_SESSION_LOGS: usize = 800;

pub struct GameSession {
    pub pid: u32,
    pub version_id: String,
    pub started_at_iso: String,
    pub started_instant: Instant,
    pub log_path: String,
    pub ready: Arc<AtomicBool>,
    pub stop_requested: Arc<AtomicBool>,
    pub logs: VecDeque<String>,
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

    pub fn push_log(&self, line: &str) {
        let mut logs = self.logs.lock().unwrap_or_else(|e| e.into_inner());
        logs.push_back(line.to_string());
        while logs.len() > MAX_SESSION_LOGS {
            logs.pop_front();
        }
    }

    /// Append a line into a specific game session's isolated ring buffer so
    /// concurrent multi-instance launches never interleave log streams.
    pub fn push_session_log(&self, pid: u32, line: &str) {
        let mut guard = self.sessions.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(session) = guard.get_mut(&pid) {
            session.logs.push_back(line.to_string());
            while session.logs.len() > MAX_SESSION_LOGS {
                session.logs.pop_front();
            }
        } else {
            drop(guard);
            self.push_log(line);
        }
    }

    /// Copy an exiting session's log tail into the fallback buffer so post-exit
    /// log inspection still works after the session is removed from `sessions`.
    pub fn snapshot_session_logs(&self, pid: u32) {
        let snapshot = {
            let guard = self.sessions.lock().unwrap_or_else(|e| e.into_inner());
            guard.get(&pid).map(|session| session.logs.clone())
        };
        if let Some(lines) = snapshot {
            let mut logs = self.logs.lock().unwrap_or_else(|e| e.into_inner());
            *logs = lines;
        }
    }

    pub fn log_tail(&self, limit: usize) -> Vec<String> {
        self.log_tail_for(None, limit)
    }

    pub fn log_tail_for(&self, pid: Option<u32>, limit: usize) -> Vec<String> {
        {
            let guard = self.sessions.lock().unwrap_or_else(|e| e.into_inner());
            let target = match pid {
                Some(id) => guard.get(&id),
                None => guard.values().max_by_key(|session| session.started_instant),
            };
            if let Some(session) = target {
                let start = session.logs.len().saturating_sub(limit);
                return session.logs.iter().skip(start).cloned().collect();
            }
        }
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

#[cfg(test)]
mod tests {
    use super::*;

    fn test_state() -> AppState {
        AppState {
            config_path: PathBuf::from("test-config.json"),
            config: std::sync::RwLock::new(AppConfig::default()),
            http: reqwest::Client::new(),
            tasks: TaskManager::new(),
            launch_cancel: Mutex::new(None),
            sessions: Mutex::new(HashMap::new()),
            logs: Mutex::new(VecDeque::new()),
            last_crash: Mutex::new(None),
            translations: Mutex::new(HashMap::new()),
        }
    }

    fn make_session(pid: u32, version: &str) -> GameSession {
        GameSession {
            pid,
            version_id: version.to_string(),
            started_at_iso: "2026-01-01T00:00:00Z".to_string(),
            started_instant: Instant::now(),
            log_path: format!("{version}.log"),
            ready: Arc::new(AtomicBool::new(false)),
            stop_requested: Arc::new(AtomicBool::new(false)),
            logs: VecDeque::new(),
        }
    }

    #[test]
    fn isolates_logs_between_concurrent_sessions() {
        let state = test_state();
        {
            let mut guard = state.sessions.lock().unwrap();
            guard.insert(101, make_session(101, "1.21.1-fabric"));
            guard.insert(202, make_session(202, "1.20.1-forge"));
        }
        state.push_session_log(101, "fabric line A");
        state.push_session_log(202, "forge line B");
        state.push_session_log(101, "fabric line C");

        assert_eq!(
            state.log_tail_for(Some(101), 10),
            vec!["fabric line A".to_string(), "fabric line C".to_string()]
        );
        assert_eq!(
            state.log_tail_for(Some(202), 10),
            vec!["forge line B".to_string()]
        );

        state.snapshot_session_logs(202);
        state.sessions.lock().unwrap().clear();
        assert_eq!(state.log_tail(10), vec!["forge line B".to_string()]);
    }
}
