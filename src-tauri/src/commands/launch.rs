//! Game launch lifecycle, multi-session tracking, window readiness probe,
//! log streaming, crash triage, and launcher shutdown.

use crate::commands::{choose_java, java_required, CmdResult};
use crate::state::{AppState, GameSession, GameStatus};
use creeper_core::download::DownloadSource;
use creeper_core::model::*;
use creeper_core::{auth, backups, crash, java, launch, mods, msa, offline_skin, system, yggdrasil};
use serde::Serialize;
use std::collections::VecDeque;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant, SystemTime};
use tauri::{AppHandle, Emitter, Manager, State};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader, BufWriter};
use tokio::process::Command;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LaunchGameResult {
    pub pid: u32,
    pub version_id: String,
    pub started_at: String,
    pub log_path: String,
    pub warnings: Vec<String>,
    pub java_path: String,
    pub java_major: Option<u32>,
    pub game_dir: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GameLogPayload {
    pub pid: u32,
    pub line: String,
    pub stream: String,
    pub timestamp: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GameStartPayload {
    pub pid: u32,
    pub version_id: String,
    pub started_at: String,
    pub log_path: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GameReadyPayload {
    pub pid: u32,
    pub version_id: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GameLaunchStagePayload {
    pub stage: String,
    pub label: String,
    pub detail: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LogFilePayload {
    pub path: String,
    pub content: String,
}

fn emit_launch_stage(app: &AppHandle, stage: &str, label: &str, detail: &str) {
    let _ = app.emit(
        "game-launch-stage",
        &GameLaunchStagePayload {
            stage: stage.to_string(),
            label: label.to_string(),
            detail: detail.to_string(),
        },
    );
}

struct LaunchCancelGuard {
    slot: Arc<AtomicBool>,
    app: AppHandle,
}

impl Drop for LaunchCancelGuard {
    fn drop(&mut self) {
        if let Some(state) = self.app.try_state::<AppState>() {
            let mut guard = state
                .launch_cancel
                .lock()
                .unwrap_or_else(|err| err.into_inner());
            if guard
                .as_ref()
                .is_some_and(|existing| Arc::ptr_eq(existing, &self.slot))
            {
                *guard = None;
            }
        }
    }
}

async fn wait_for_flag(flag: Arc<AtomicBool>) {
    while !flag.load(Ordering::SeqCst) {
        tokio::time::sleep(Duration::from_millis(80)).await;
    }
}

#[cfg(windows)]
fn game_window_visible(pid: u32) -> bool {
    use windows_sys::Win32::Foundation::{HWND, LPARAM, RECT, TRUE};
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        EnumWindows, GetWindowRect, GetWindowTextLengthW, GetWindowThreadProcessId,
        IsWindowVisible,
    };

    struct Search {
        pid: u32,
        found: bool,
    }

    unsafe extern "system" fn visit(hwnd: HWND, lparam: LPARAM) -> i32 {
        let search = &mut *(lparam as *mut Search);
        let mut owner = 0u32;
        GetWindowThreadProcessId(hwnd, &mut owner);
        if owner == search.pid && IsWindowVisible(hwnd) != 0 {
            let mut rect = RECT {
                left: 0,
                top: 0,
                right: 0,
                bottom: 0,
            };
            let has_size = GetWindowRect(hwnd, &mut rect) != 0
                && (rect.right - rect.left) >= 160
                && (rect.bottom - rect.top) >= 120;
            if has_size || GetWindowTextLengthW(hwnd) > 0 {
                search.found = true;
                return 0;
            }
        }
        TRUE
    }

    let mut search = Search { pid, found: false };
    unsafe {
        EnumWindows(Some(visit), &mut search as *mut Search as LPARAM);
    }
    search.found
}

#[cfg(not(windows))]
fn game_window_visible(_pid: u32) -> bool {
    false
}

async fn wait_for_game_window(
    app: AppHandle,
    pid: u32,
    version_id: String,
    ready_flag: Arc<AtomicBool>,
    minimize_on_launch: bool,
    close_after_launch: bool,
) {
    let started = Instant::now();
    loop {
        let still_tracking = app
            .try_state::<AppState>()
            .map(|state| {
                let guard = state.sessions.lock().unwrap_or_else(|err| err.into_inner());
                guard.contains_key(&pid)
            })
            .unwrap_or(false);
        if !still_tracking {
            return;
        }
        if started.elapsed() >= Duration::from_secs(2) && !crate::state::is_process_alive(pid) {
            return;
        }
        if ready_flag.load(Ordering::SeqCst) || game_window_visible(pid) {
            if !ready_flag.swap(true, Ordering::SeqCst) {
                let _ = app.emit("game-ready", &GameReadyPayload { pid, version_id });
            }
            if close_after_launch {
                tokio::time::sleep(Duration::from_millis(900)).await;
                let _ = close_launcher_inner(&app);
            } else if minimize_on_launch {
                tokio::time::sleep(Duration::from_millis(900)).await;
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.minimize();
                }
            }
            return;
        }
        let poll_ms = if started.elapsed() < Duration::from_secs(45) {
            250
        } else {
            650
        };
        tokio::time::sleep(Duration::from_millis(poll_ms)).await;
    }
}

pub fn close_launcher_inner(app: &AppHandle) -> CmdResult<()> {
    if let Some(window) = app.get_webview_window("main") {
        crate::remember_window_size(&window);
    }
    for (label, win) in app.webview_windows() {
        if label != "main" {
            let _ = win.close();
        }
    }
    app.exit(0);
    Ok(())
}

#[tauri::command]
pub async fn launch_game(
    app: AppHandle,
    state: State<'_, AppState>,
    version_id: String,
    quick_play_world: Option<String>,
) -> CmdResult<LaunchGameResult> {
    if state.is_version_running(&version_id) {
        return Err("该实例已经在运行中".to_string());
    }
    let cancel_flag = Arc::new(AtomicBool::new(false));
    {
        let mut guard = state
            .launch_cancel
            .lock()
            .unwrap_or_else(|err| err.into_inner());
        if guard.is_some() {
            return Err("已有启动任务正在准备中".to_string());
        }
        *guard = Some(cancel_flag.clone());
    }
    let _cancel_guard = LaunchCancelGuard {
        slot: cancel_flag.clone(),
        app: app.clone(),
    };
    let check_cancelled = || -> CmdResult<()> {
        if cancel_flag.load(Ordering::SeqCst) {
            Err("已取消启动".to_string())
        } else {
            Ok(())
        }
    };

    let launch_started = Instant::now();
    emit_launch_stage(&app, "auth", "校验玩家会话", "正在读取账户信息与启动配置");
    let mut config = state.config();
    let mut account = config
        .active_account()
        .cloned()
        .ok_or_else(|| "请先创建并选择一个玩家档案".to_string())?;
    let mut warnings = Vec::new();
    if account.kind.eq_ignore_ascii_case("msa") {
        let expires = account.expires_at.unwrap_or(0);
        let expired = account.access_token.as_deref().unwrap_or_default().is_empty()
            || expires <= chrono::Utc::now().timestamp() + 120;
        if let Some(refresh) = account
            .refresh_token
            .clone()
            .filter(|value| !value.is_empty())
        {
            emit_launch_stage(
                &app,
                "auth",
                "刷新正版会话",
                if expired {
                    "正在连接 Microsoft 验证登录状态"
                } else {
                    "正在快速校验 Microsoft 令牌，超时将沿用本地凭证"
                },
            );
            let timeout_secs = if expired { 35 } else { 10 };
            let refresh_outcome = tokio::select! {
                _ = wait_for_flag(cancel_flag.clone()) => return Err("已取消启动".to_string()),
                res = tokio::time::timeout(
                    Duration::from_secs(timeout_secs),
                    msa::refresh_session(&state.http, &refresh),
                ) => res,
            };
            match refresh_outcome {
                Ok(Ok(identity)) => {
                    account.username = identity.username.clone();
                    account.uuid = identity.uuid.clone();
                    account.access_token = Some(identity.access_token);
                    account.refresh_token = Some(identity.refresh_token);
                    account.expires_at = Some(identity.expires_at);
                    account.xuid = identity.xuid.clone();
                    account.last_used = Some(auth::now_iso());
                    if let Some(saved) = config
                        .accounts
                        .iter_mut()
                        .find(|item| item.id == account.id)
                    {
                        *saved = account.clone();
                    }
                    state.save_config(&config).map_err(|err| err.to_string())?;
                }
                Ok(Err(err)) if expired => {
                    return Err(format!(
                        "Microsoft 登录已失效，请在玩家档案中重新登录：{err}"
                    ));
                }
                Err(_) if expired => {
                    return Err(
                        "连接 Microsoft 验证服务超时，请检查网络或在账户管理中重新登录"
                            .to_string(),
                    );
                }
                Ok(Err(err)) => warnings.push(format!(
                    "Microsoft 登录刷新失败，继续使用本地令牌；若进入游戏后提示身份验证失败，请重新登录：{err}"
                )),
                Err(_) => warnings.push(
                    "Microsoft 登录校验超时，已直接使用未过期的本地令牌启动".to_string(),
                ),
            }
        } else if expired {
            return Err("Microsoft 登录已失效，请在玩家档案中重新登录".to_string());
        }
    }
    let mut authlib_injector_jar: Option<String> = None;
    let mut authlib_prefetched_b64: Option<String> = None;
    if account.kind.eq_ignore_ascii_case("authlib") {
        let server_url = account
            .server_url
            .clone()
            .filter(|s| !s.is_empty())
            .ok_or_else(|| "外置登录缺少服务器地址，请在账户管理中重新登录".to_string())?;
        let access_token = account
            .access_token
            .clone()
            .filter(|s| !s.is_empty())
            .ok_or_else(|| "外置登录令牌已失效，请在账户管理中重新登录".to_string())?;
        let client_token = account.client_token.clone();

        emit_launch_stage(&app, "auth", "校验外置登录会话", "正在验证外置皮肤站令牌并准备注入器");
        let valid = tokio::select! {
            _ = wait_for_flag(cancel_flag.clone()) => return Err("已取消启动".to_string()),
            res = yggdrasil::validate(&state.http, &server_url, &access_token, client_token.as_deref()) => res,
        };
        match valid {
            Ok(true) => {}
            Ok(false) => {
                let refreshed = tokio::select! {
                    _ = wait_for_flag(cancel_flag.clone()) => return Err("已取消启动".to_string()),
                    res = yggdrasil::refresh(&state.http, &server_url, &access_token, client_token.as_deref(), None) => res,
                };
                match refreshed {
                    Ok(session) => {
                        account.access_token = Some(session.access_token);
                        if !session.client_token.is_empty() {
                            account.client_token = Some(session.client_token);
                        }
                        if let Some(profile) = session.selected_profile {
                            account.username = profile.name;
                        }
                        account.last_used = Some(auth::now_iso());
                        if let Some(saved) = config.accounts.iter_mut().find(|item| item.id == account.id) {
                            *saved = account.clone();
                        }
                        state.save_config(&config).map_err(|err| err.to_string())?;
                    }
                    Err(err) => {
                        return Err(format!("外置登录已失效，请在账户管理中重新登录：{err}"));
                    }
                }
            }
            Err(err) => {
                warnings.push(format!("无法连接外置登录服务器校验令牌，将使用本地凭证继续启动：{err}"));
            }
        }
        check_cancelled()?;

        let source = DownloadSource::parse(&config.download_source);
        let authlib_root = config.root();
        let jar = tokio::select! {
            _ = wait_for_flag(cancel_flag.clone()) => return Err("已取消启动".to_string()),
            res = yggdrasil::ensure_authlib_injector(&state.http, &authlib_root, source) => res,
        }
        .map_err(|err| format!("准备 authlib-injector 失败：{err}"))?;
        authlib_injector_jar = Some(jar.to_string_lossy().to_string());

        if let Ok(b64) = yggdrasil::prefetch_metadata_b64(&state.http, &server_url).await {
            authlib_prefetched_b64 = Some(b64);
        }
    }
    check_cancelled()?;

    let auth_elapsed = launch_started.elapsed();
    let java_started = Instant::now();
    emit_launch_stage(&app, "java", "匹配 Java 运行环境", "正在校验实例所需的 Java 版本");
    let required = java_required(&config.root(), Some(&version_id));
    let configured_java = config.java_for(&version_id);
    let mut selected_java = if let Some(path) = configured_java.clone() {
        tauri::async_runtime::spawn_blocking(move || {
            java::validate_java_for_version(Path::new(&path), required).ok()
        })
        .await
        .map_err(|err| err.to_string())?
    } else {
        None
    };
    if selected_java.is_none() {
        let javas = tauri::async_runtime::spawn_blocking({
            let root = config.root();
            let configured = configured_java.clone();
            move || java::discover_java(&root, configured.as_deref())
        })
        .await
        .map_err(|err| err.to_string())?;
        selected_java = choose_java(&config, &javas, Some(&version_id), required);
    }
    check_cancelled()?;
    let selected_java = selected_java.ok_or_else(|| {
        format!(
            "没有找到满足要求的 Java{}，请在「设置 → Java」一键自动安装托管运行时",
            required
                .map(|m| format!(" {m}+"))
                .unwrap_or_default()
        )
    })?;
    let java_elapsed = java_started.elapsed();
    if config.java_path.is_none() {
        config.java_path = Some(selected_java.path.clone());
        let _ = state.save_config(&config);
    }
    let memory = config.memory_for(&version_id);
    let game_dir = config.game_dir_for(&version_id);
    let quick_play_world = if let Some(world) = quick_play_world {
        if world.is_empty()
            || world == "."
            || world == ".."
            || world.contains(['/', '\\'])
            || !game_dir.join("saves").join(&world).is_dir()
        {
            return Err("指定存档不存在".to_string());
        }
        Some(world)
    } else {
        None
    };
    let settings = LaunchSettings {
        memory_mb: memory,
        java_path: selected_java.path.clone(),
        jvm_args: config.jvm_args_for(&version_id),
        width: config.width,
        height: config.height,
        fullscreen: config.fullscreen,
        demo: false,
        extra_game_args: String::new(),
        quick_play_world,
        authlib_injector_jar,
        authlib_prefetched_b64,
    };

    emit_launch_stage(&app, "prepare", "准备核心与运行库", "解析版本继承、同步皮肤与本地库");
    let skin_data_dir = state
        .config_path
        .parent()
        .unwrap_or_else(|| Path::new("."))
        .to_path_buf();
    let skin_root = config.root();
    let skin_version = version_id.clone();
    let skin_game_dir = game_dir.clone();
    let skin_account = account.clone();
    let skin_result = tauri::async_runtime::spawn_blocking(move || {
        if skin_account.kind.eq_ignore_ascii_case("offline") {
            offline_skin::sync_account(
                &skin_game_dir,
                &skin_root,
                &skin_version,
                &skin_data_dir,
                &skin_account.id,
            )
        } else {
            offline_skin::clear(&skin_game_dir)
        }
    })
    .await
    .map_err(|err| err.to_string())?;
    if let Err(err) = skin_result {
        warnings.push(format!("离线皮肤资源包应用失败：{err}"));
    }
    check_cancelled()?;

    if config.auto_backup_before_launch {
        emit_launch_stage(&app, "prepare", "创建启动前自动快照", "正在增量记录当前实例存档快照");
        let root = config.root();
        let game_dir_for_backup = game_dir.clone();
        let version_for_backup = version_id.clone();
        let result = tauri::async_runtime::spawn_blocking(move || {
            backups::create_backup(
                &root,
                &game_dir_for_backup,
                &version_for_backup,
                "启动前自动快照",
                "由「启动前自动快照」设置创建",
                false,
            )
        })
        .await
        .map_err(|err| err.to_string())?;
        if let Err(err) = result {
            warnings.push(format!("自动快照失败：{err}"));
        }
    }
    check_cancelled()?;

    let plan_started = Instant::now();
    let root_for_plan = config.root();
    let version_for_plan = version_id.clone();
    let game_dir_for_plan = game_dir.clone();
    let account_for_plan = account.clone();
    let settings_for_plan = settings.clone();
    let mut plan = tauri::async_runtime::spawn_blocking(move || {
        launch::build_launch_plan(
            &root_for_plan,
            &version_for_plan,
            &game_dir_for_plan,
            &account_for_plan,
            &settings_for_plan,
        )
    })
    .await
    .map_err(|err| err.to_string())?
    .map_err(|err| err.to_string())?;
    check_cancelled()?;
    let plan_elapsed = plan_started.elapsed();
    let prep_elapsed = launch_started.elapsed();
    warnings.append(&mut plan.warnings);
    let header = format!(
        "==== Creeper Core {} | {} | Java {} | {} MB ====\n游戏目录：{}\n启动时间：{}\n阶段耗时：会话 {}ms · Java {}ms · 启动计划 {}ms · 总准备 {}ms\n\n",
        LAUNCHER_VERSION,
        version_id,
        selected_java.major,
        memory,
        game_dir.display(),
        chrono::Local::now().to_rfc3339(),
        auth_elapsed.as_millis(),
        java_elapsed.as_millis(),
        plan_elapsed.as_millis(),
        prep_elapsed.as_millis()
    );
    let log_path_init = plan.log_path.clone();
    let header_bytes = header.clone();
    tauri::async_runtime::spawn_blocking(move || -> CmdResult<()> {
        if let Some(parent) = Path::new(&log_path_init).parent() {
            std::fs::create_dir_all(parent)
                .map_err(|err| format!("无法创建日志目录：{err}"))?;
        }
        std::fs::write(&log_path_init, header_bytes.as_bytes())
            .map_err(|err| format!("无法写入日志文件：{err}"))?;
        Ok(())
    })
    .await
    .map_err(|err| err.to_string())??;
    check_cancelled()?;

    emit_launch_stage(&app, "spawn", "启动 Java 进程", "正在创建游戏进程并接管实时日志");
    let file = tokio::fs::OpenOptions::new()
        .append(true)
        .open(&plan.log_path)
        .await
        .map_err(|err| format!("无法打开日志文件：{err}"))?;
    let mut command = Command::new(&plan.program);
    command
        .args(&plan.args)
        .current_dir(&plan.game_dir)
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::piped());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.as_std_mut().creation_flags(0x0800_0000);
    }
    let mut child = command
        .spawn()
        .map_err(|err| format!("无法启动 Java：{err}"))?;
    let pid = child
        .id()
        .ok_or_else(|| "无法获取游戏进程 PID".to_string())?;
    let started_at = chrono::Local::now().to_rfc3339();
    let started_instant = Instant::now();
    let started_at_sys = SystemTime::now();
    let ready_flag = Arc::new(AtomicBool::new(false));
    let stop_requested = Arc::new(AtomicBool::new(false));
    {
        let mut initial_logs = VecDeque::new();
        initial_logs.push_back(header.clone());
        let mut guard = state.sessions.lock().unwrap_or_else(|err| err.into_inner());
        guard.insert(
            pid,
            GameSession {
                pid,
                version_id: version_id.clone(),
                started_at_iso: started_at.clone(),
                started_instant,
                log_path: plan.log_path.clone(),
                ready: ready_flag.clone(),
                stop_requested: stop_requested.clone(),
                logs: initial_logs,
            },
        );
    }
    let startup = GameStartPayload {
        pid,
        version_id: version_id.clone(),
        started_at: started_at.clone(),
        log_path: plan.log_path.clone(),
    };
    let _ = app.emit("game-start", &startup);
    emit_launch_stage(
        &app,
        "window",
        "等待游戏窗口",
        "正在加载游戏与模组资源，窗口出现后自动就绪",
    );
    tauri::async_runtime::spawn(wait_for_game_window(
        app.clone(),
        pid,
        version_id.clone(),
        ready_flag.clone(),
        config.minimize_on_launch,
        config.close_after_launch,
    ));

    let stdout = child.stdout.take();
    let stderr = child.stderr.take();
    let log_file = Arc::new(tokio::sync::Mutex::new(BufWriter::new(file)));
    let tail = Arc::new(tokio::sync::Mutex::new(VecDeque::<String>::new()));
    let stdout_handle = stdout.map(|stream| {
        tauri::async_runtime::spawn(pump_stream(
            app.clone(),
            pid,
            stream,
            "stdout",
            log_file.clone(),
            tail.clone(),
        ))
    });
    let stderr_handle = stderr.map(|stream| {
        tauri::async_runtime::spawn(pump_stream(
            app.clone(),
            pid,
            stream,
            "stderr",
            log_file.clone(),
            tail.clone(),
        ))
    });

    let log_path_for_monitor = plan.log_path.clone();
    let app_for_monitor = app.clone();
    let tail_for_monitor = tail;
    let stop_for_monitor = stop_requested;
    let game_dir_for_monitor = game_dir.clone();
    let version_for_monitor = version_id.clone();
    let allocated_memory_mb = u64::from(memory);
    let java_major_for_monitor = Some(selected_java.major);
    let has_custom_jvm_args = !settings.jvm_args.trim().is_empty();
    tauri::async_runtime::spawn(async move {
        let status = child.wait().await;
        if let Some(mut handle) = stdout_handle {
            if tokio::time::timeout(Duration::from_millis(900), &mut handle)
                .await
                .is_err()
            {
                handle.abort();
            }
        }
        if let Some(mut handle) = stderr_handle {
            if tokio::time::timeout(Duration::from_millis(900), &mut handle)
                .await
                .is_err()
            {
                handle.abort();
            }
        }
        let exit_code = status.as_ref().ok().and_then(|status| status.code());
        let log_text = {
            let tail = tail_for_monitor.lock().await;
            tail.iter().cloned().collect::<Vec<_>>().join("\n")
        };
        let play_time_secs = started_instant.elapsed().as_secs();
        let log_path_for_analysis = log_path_for_monitor.clone();
        let stopped_by_user = stop_for_monitor.load(Ordering::SeqCst);
        let report = tauri::async_runtime::spawn_blocking(move || {
            let installed_mods = mods::list_mods(&game_dir_for_monitor)
                .unwrap_or_default()
                .into_iter()
                .filter(|m| m.enabled)
                .map(|m| crash::InstalledModHint {
                    file_name: m.file_name,
                    mod_id: m.mod_id,
                    name: m.name,
                })
                .collect();
            let system_memory_mb = system::system_info().total_memory_mb;
            let ctx = crash::CrashContext {
                stdout_stderr: log_text,
                game_dir: game_dir_for_monitor,
                version_id: version_for_monitor,
                pid: Some(pid),
                started_at: started_at_sys,
                exit_code,
                log_path: log_path_for_analysis,
                play_time_secs,
                allocated_memory_mb,
                system_memory_mb,
                java_major: java_major_for_monitor,
                has_custom_jvm_args,
                installed_mods,
            };
            let mut report = crash::analyze_session_crash(&ctx);
            if stopped_by_user {
                report.level = "info".to_string();
                report.kind = "stopped".to_string();
                report.code = "user_stopped".to_string();
                report.confidence = "high".to_string();
                report.title = "游戏已由启动器终止".to_string();
                report.summary =
                    "进程已被手动结束，存档通常会保留最近一次自动保存。".to_string();
                report.suggestions = vec!["如果误触终止，请重新启动游戏".to_string()];
                report.culprits.clear();
                report.missing_mods.clear();
                report.matched_mod_files.clear();
                report.actions.clear();
            }
            report
        })
        .await
        .unwrap_or_else(|_| CrashReport {
            level: "info".to_string(),
            kind: "unknown".to_string(),
            code: "unknown".to_string(),
            exit_code,
            title: "游戏已退出".to_string(),
            summary: "进程已结束。".to_string(),
            log_path: log_path_for_monitor,
            play_time_secs,
            ..Default::default()
        });
        let emitted = {
            let app_state = app_for_monitor.state::<AppState>();
            app_state.snapshot_session_logs(pid);
            let mut guard = app_state
                .sessions
                .lock()
                .unwrap_or_else(|err| err.into_inner());
            let removed = guard.remove(&pid).is_some();
            app_state.set_last_crash(report.clone());
            removed
        };
        if emitted {
            let _ = app_for_monitor.emit(
                "game-session-exit",
                serde_json::json!({ "pid": pid, "report": report }),
            );
            let _ = app_for_monitor.emit("game-exit", report);
        }
    });

    Ok(LaunchGameResult {
        pid,
        version_id,
        started_at,
        log_path: plan.log_path,
        warnings,
        java_path: selected_java.path,
        java_major: Some(selected_java.major),
        game_dir: game_dir.to_string_lossy().to_string(),
    })
}

#[derive(Default)]
struct LogXmlContext {
    thread: String,
    level: String,
}

impl LogXmlContext {
    fn attr(line: &str, name: &str) -> Option<String> {
        let marker = format!("{name}=\"");
        let start = line.find(&marker)? + marker.len();
        let rest = &line[start..];
        let end = rest.find('"')?;
        Some(rest[..end].to_string())
    }

    fn clean(&mut self, line: &str) -> Option<String> {
        let trimmed = line.trim();
        if trimmed.starts_with("<log4j:Event") {
            if let Some(thread) = Self::attr(trimmed, "thread") {
                self.thread = thread;
            }
            if let Some(level) = Self::attr(trimmed, "level") {
                self.level = level;
            }
            return None;
        }
        if trimmed.starts_with("</log4j:Event") || trimmed.starts_with("<?xml") {
            return None;
        }
        if let Some(start) = line.find("<log4j:Message><![CDATA[") {
            let start = start + "<log4j:Message><![CDATA[".len();
            let rest = &line[start..];
            let message = rest
                .split("]]></log4j:Message>")
                .next()
                .unwrap_or(rest)
                .trim();
            if message.is_empty() {
                return None;
            }
            let prefix = if self.thread.is_empty() {
                String::new()
            } else {
                format!("[{}/{}] ", self.thread, self.level)
            };
            return Some(format!("{prefix}{message}"));
        }
        if let Some(start) = line.find("<log4j:Throwable><![CDATA[") {
            let start = start + "<log4j:Throwable><![CDATA[".len();
            let rest = &line[start..];
            let message = rest
                .split("]]></log4j:Throwable>")
                .next()
                .unwrap_or(rest)
                .trim();
            if message.is_empty() {
                return None;
            }
            return Some(message.to_string());
        }
        if trimmed.contains("]]></log4j:Throwable>") || trimmed.starts_with("<log4j:") {
            return None;
        }
        Some(line.to_string())
    }
}

async fn pump_stream<R>(
    app: AppHandle,
    pid: u32,
    stream: R,
    stream_name: &'static str,
    log_file: Arc<tokio::sync::Mutex<BufWriter<tokio::fs::File>>>,
    tail: Arc<tokio::sync::Mutex<VecDeque<String>>>,
) where
    R: tokio::io::AsyncRead + Unpin + Send + 'static,
{
    let mut lines = BufReader::new(stream).lines();
    let mut xml = LogXmlContext::default();
    let mut buffered_lines = 0u32;
    while let Ok(Some(line)) = lines.next_line().await {
        {
            let mut file = log_file.lock().await;
            let _ = file.write_all(line.as_bytes()).await;
            let _ = file.write_all(b"\n").await;
            buffered_lines += 1;
            if buffered_lines >= 24 {
                let _ = file.flush().await;
                buffered_lines = 0;
            }
        }
        {
            let mut tail = tail.lock().await;
            tail.push_back(line.clone());
            while tail.len() > 1200 {
                tail.pop_front();
            }
        }
        let Some(display_line) = xml.clean(&line) else {
            continue;
        };
        if let Some(state) = app.try_state::<AppState>() {
            state.push_session_log(pid, &display_line);
        }
        let _ = app.emit(
            "game-log",
            GameLogPayload {
                pid,
                line: display_line,
                stream: stream_name.to_string(),
                timestamp: chrono::Local::now().to_rfc3339(),
            },
        );
    }
    let mut file = log_file.lock().await;
    let _ = file.flush().await;
}

#[tauri::command]
pub async fn cancel_launch(state: State<'_, AppState>) -> CmdResult<bool> {
    let guard = state
        .launch_cancel
        .lock()
        .unwrap_or_else(|err| err.into_inner());
    if let Some(flag) = guard.as_ref() {
        flag.store(true, Ordering::SeqCst);
        Ok(true)
    } else {
        Ok(false)
    }
}

#[tauri::command]
pub async fn close_launcher(app: AppHandle) -> CmdResult<()> {
    close_launcher_inner(&app)
}

#[tauri::command]
pub async fn stop_game(
    app: AppHandle,
    state: State<'_, AppState>,
    pid: Option<u32>,
) -> CmdResult<()> {
    let (target_pid, stop_requested, version_id, log_path, started_instant) = {
        let guard = state.sessions.lock().unwrap_or_else(|err| err.into_inner());
        let session = match pid {
            Some(p) => guard.get(&p),
            None => guard.values().max_by_key(|s| s.started_instant),
        }
        .ok_or_else(|| "游戏尚未运行".to_string())?;
        (
            session.pid,
            session.stop_requested.clone(),
            session.version_id.clone(),
            session.log_path.clone(),
            session.started_instant,
        )
    };
    stop_requested.store(true, Ordering::SeqCst);
    let _ = app.emit(
        "game-stopping",
        serde_json::json!({ "pid": target_pid, "versionId": version_id }),
    );
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        let mut command = Command::new("taskkill");
        command
            .arg("/PID")
            .arg(target_pid.to_string())
            .arg("/T")
            .arg("/F")
            .stdin(std::process::Stdio::null())
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null());
        command.as_std_mut().creation_flags(0x0800_0000);
        let _ = command.status().await;
    }
    #[cfg(not(windows))]
    {
        let _ = Command::new("kill")
            .arg("-TERM")
            .arg(target_pid.to_string())
            .status()
            .await;
    }
    tokio::time::sleep(Duration::from_millis(250)).await;
    if !crate::state::is_process_alive(target_pid) {
        state.snapshot_session_logs(target_pid);
        let cleared = {
            let mut guard = state.sessions.lock().unwrap_or_else(|err| err.into_inner());
            guard.remove(&target_pid).is_some()
        };
        if cleared {
            let report = CrashReport {
                level: "info".to_string(),
                kind: "stopped".to_string(),
                code: "user_stopped".to_string(),
                confidence: "high".to_string(),
                title: "游戏已结束".to_string(),
                summary: "进程已经结束，启动器已同步释放运行状态。".to_string(),
                log_path,
                play_time_secs: started_instant.elapsed().as_secs(),
                ..Default::default()
            };
            state.set_last_crash(report.clone());
            let _ = app.emit(
                "game-session-exit",
                serde_json::json!({ "pid": target_pid, "report": report }),
            );
            let _ = app.emit("game-exit", report);
        }
    }
    Ok(())
}

#[tauri::command]
pub async fn get_game_status(state: State<'_, AppState>) -> CmdResult<Option<GameStatus>> {
    Ok(state.game_status())
}

#[tauri::command]
pub async fn get_running_sessions(state: State<'_, AppState>) -> CmdResult<Vec<GameStatus>> {
    Ok(state.running_sessions())
}

#[tauri::command]
pub async fn get_game_logs(
    state: State<'_, AppState>,
    limit: Option<usize>,
    pid: Option<u32>,
) -> CmdResult<Vec<String>> {
    Ok(state.log_tail_for(pid, limit.unwrap_or(400).min(2000)))
}

#[tauri::command]
pub async fn read_latest_log(
    state: State<'_, AppState>,
    version_id: String,
) -> CmdResult<LogFilePayload> {
    let config = state.config();
    let active_log_path = state
        .running_sessions()
        .into_iter()
        .find(|status| status.version_id == version_id)
        .map(|status| status.log_path);
    let log_dir = config.root().join(".creeper").join("logs").join(
        creeper_core::util::sanitize_component(&version_id)
            .unwrap_or_else(|| "version".to_string()),
    );
    tauri::async_runtime::spawn_blocking(move || -> CmdResult<LogFilePayload> {
        if let Some(log_path) = active_log_path {
            let path = PathBuf::from(&log_path);
            if path.exists() {
                let content = launch::read_log_tail(&path, 800).map_err(|err| err.to_string())?;
                return Ok(LogFilePayload {
                    path: log_path,
                    content,
                });
            }
        }
        let latest = std::fs::read_dir(&log_dir)
            .ok()
            .into_iter()
            .flatten()
            .filter_map(|entry| entry.ok().map(|e| e.path()))
            .filter(|path| path.extension().and_then(|ext| ext.to_str()) == Some("log"))
            .max_by_key(|path| std::fs::metadata(path).and_then(|m| m.modified()).ok());
        if let Some(path) = latest {
            let content = launch::read_log_tail(&path, 800).map_err(|err| err.to_string())?;
            return Ok(LogFilePayload {
                path: path.to_string_lossy().to_string(),
                content,
            });
        }
        Err("还没有这个版本的启动日志".to_string())
    })
    .await
    .map_err(|err| err.to_string())?
}
