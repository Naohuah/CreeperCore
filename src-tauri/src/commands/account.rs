//! Account management, Microsoft OAuth login, and skin/cape profile commands.

use crate::commands::CmdResult;
use crate::state::AppState;
use creeper_core::model::AccountProfile;
use creeper_core::{auth, msa, offline_skin, yggdrasil};
use serde::Serialize;
use std::path::Path;
use std::time::Duration;
use tauri::{AppHandle, Manager, State, Url, WebviewUrl, WebviewWindowBuilder, WindowEvent};

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MsaPollResponse {
    pub status: String,
    pub config: Option<creeper_core::config::AppConfig>,
    pub skin_data_url: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MsaCapeInfo {
    pub id: String,
    pub alias: String,
    pub active: bool,
    pub data_url: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MsaProfileInfo {
    pub skin_data_url: Option<String>,
    pub skin_variant: Option<String>,
    pub capes: Vec<MsaCapeInfo>,
    pub active_cape_id: Option<String>,
}

#[tauri::command]
pub async fn create_account(
    state: State<'_, AppState>,
    username: String,
) -> CmdResult<creeper_core::config::AppConfig> {
    let account = auth::make_offline_account(username.trim()).map_err(|err| err.to_string())?;
    let mut config = state.config();
    if config
        .accounts
        .iter()
        .any(|item| item.username.eq_ignore_ascii_case(&account.username))
    {
        return Err("已存在同名离线档案".to_string());
    }
    config.accounts.push(account.clone());
    config.active_account_id = Some(account.id.clone());
    state.save_config(&config).map_err(|err| err.to_string())?;
    Ok(config.redacted())
}

#[tauri::command]
pub async fn select_account(
    state: State<'_, AppState>,
    account_id: String,
) -> CmdResult<creeper_core::config::AppConfig> {
    let mut config = state.config();
    if !config.accounts.iter().any(|item| item.id == account_id) {
        return Err("档案不存在".to_string());
    }
    config.active_account_id = Some(account_id.clone());
    config.touch_account(&account_id);
    state.save_config(&config).map_err(|err| err.to_string())?;
    Ok(config.redacted())
}

#[tauri::command]
pub async fn delete_account(
    state: State<'_, AppState>,
    account_id: String,
) -> CmdResult<creeper_core::config::AppConfig> {
    let mut config = state.config();
    if config.accounts.len() <= 1 {
        return Err("至少保留一个玩家档案".to_string());
    }
    let before = config.accounts.len();
    config.accounts.retain(|item| item.id != account_id);
    if config.accounts.len() == before {
        return Err("档案不存在".to_string());
    }
    if config.active_account_id.as_deref() == Some(account_id.as_str()) {
        config.active_account_id = config.accounts.first().map(|item| item.id.clone());
    }
    state.save_config(&config).map_err(|err| err.to_string())?;
    Ok(config.redacted())
}

#[tauri::command]
pub async fn save_local_skin(
    state: State<'_, AppState>,
    account_id: String,
    data_url: String,
) -> CmdResult<()> {
    let config = state.config();
    if !config.accounts.iter().any(|account| account.id == account_id) {
        return Err("账户不存在".to_string());
    }
    let data_dir = state
        .config_path
        .parent()
        .unwrap_or_else(|| Path::new("."))
        .to_path_buf();
    tauri::async_runtime::spawn_blocking(move || {
        offline_skin::save_local_skin(&data_dir, &account_id, &data_url)
    })
    .await
    .map_err(|err| err.to_string())?
    .map(|_| ())
    .map_err(|err| err.to_string())
}

#[tauri::command]
pub async fn delete_local_skin(
    state: State<'_, AppState>,
    account_id: String,
) -> CmdResult<()> {
    let data_dir = state
        .config_path
        .parent()
        .unwrap_or_else(|| Path::new("."))
        .to_path_buf();
    tauri::async_runtime::spawn_blocking(move || {
        offline_skin::delete_local_skin(&data_dir, &account_id)
    })
    .await
    .map_err(|err| err.to_string())?
    .map_err(|err| err.to_string())
}

fn save_msa_identity(state: &AppState, identity: msa::MsaIdentity) -> CmdResult<MsaPollResponse> {
    let mut config = state.config();
    let existing = config.accounts.iter().position(|account| {
        account.kind.eq_ignore_ascii_case("msa")
            && account.uuid.eq_ignore_ascii_case(&identity.uuid)
    });
    let account = if let Some(index) = existing {
        let account = &mut config.accounts[index];
        account.username = identity.username.clone();
        account.access_token = Some(identity.access_token.clone());
        account.refresh_token = Some(identity.refresh_token.clone());
        account.expires_at = Some(identity.expires_at);
        account.xuid = identity.xuid.clone();
        account.last_used = Some(auth::now_iso());
        account.clone()
    } else {
        let now = auth::now_iso();
        let account = AccountProfile {
            id: uuid::Uuid::new_v4().to_string(),
            username: identity.username.clone(),
            uuid: identity.uuid.clone(),
            kind: "msa".to_string(),
            created_at: now.clone(),
            last_used: Some(now),
            access_token: Some(identity.access_token.clone()),
            refresh_token: Some(identity.refresh_token.clone()),
            expires_at: Some(identity.expires_at),
            xuid: identity.xuid.clone(),
            server_url: None,
            server_name: None,
            client_token: None,
        };
        config.accounts.push(account.clone());
        account
    };
    config.active_account_id = Some(account.id.clone());
    state.save_config(&config).map_err(|err| err.to_string())?;
    Ok(MsaPollResponse {
        status: "complete".to_string(),
        config: Some(config.redacted()),
        skin_data_url: identity.skin_data_url,
    })
}

async fn msa_access_token(state: &AppState, account_id: &str) -> CmdResult<String> {
    let mut config = state.config();
    let index = config
        .accounts
        .iter()
        .position(|account| account.id == account_id)
        .ok_or_else(|| "账户不存在".to_string())?;
    if !config.accounts[index].kind.eq_ignore_ascii_case("msa") {
        return Err("只有 Microsoft 账户支持在线皮肤和披风".to_string());
    }
    let expires = config.accounts[index].expires_at.unwrap_or(0);
    if expires <= chrono::Utc::now().timestamp() + 120
        || config.accounts[index]
            .access_token
            .as_deref()
            .unwrap_or_default()
            .is_empty()
    {
        let refresh = config.accounts[index]
            .refresh_token
            .clone()
            .filter(|value| !value.is_empty())
            .ok_or_else(|| "Microsoft 登录已失效，请重新登录".to_string())?;
        let identity = msa::refresh_session(&state.http, &refresh)
            .await
            .map_err(|err| format!("Microsoft 登录刷新失败：{err}"))?;
        {
            let account = &mut config.accounts[index];
            account.username = identity.username.clone();
            account.uuid = identity.uuid.clone();
            account.access_token = Some(identity.access_token.clone());
            account.refresh_token = Some(identity.refresh_token);
            account.expires_at = Some(identity.expires_at);
            account.xuid = identity.xuid.clone();
            account.last_used = Some(auth::now_iso());
        }
        state.save_config(&config).map_err(|err| err.to_string())?;
        Ok(identity.access_token)
    } else {
        Ok(config.accounts[index]
            .access_token
            .clone()
            .unwrap_or_default())
    }
}

async fn msa_profile_from_value(
    http: &reqwest::Client,
    value: serde_json::Value,
) -> CmdResult<MsaProfileInfo> {
    let skin = value
        .get("skins")
        .and_then(|v| v.as_array())
        .and_then(|items| {
            items
                .iter()
                .find(|item| {
                    item.get("state")
                        .and_then(|v| v.as_str())
                        .map(|state| state.eq_ignore_ascii_case("ACTIVE"))
                        .unwrap_or(true)
                })
                .or_else(|| items.first())
        });
    let skin_data_url = if let Some(url) = skin
        .and_then(|item| item.get("url"))
        .and_then(|v| v.as_str())
    {
        msa::download_texture(http, url).await
    } else {
        None
    };
    let skin_variant = skin
        .and_then(|item| item.get("variant"))
        .and_then(|v| v.as_str())
        .map(|value| value.to_ascii_lowercase());
    let mut capes = Vec::new();
    let mut active_cape_id = None;
    if let Some(items) = value.get("capes").and_then(|v| v.as_array()) {
        for item in items {
            let Some(id) = item.get("id").and_then(|v| v.as_str()) else {
                continue;
            };
            let active = item
                .get("state")
                .and_then(|v| v.as_str())
                .map(|state| state.eq_ignore_ascii_case("ACTIVE"))
                .unwrap_or(false);
            if active {
                active_cape_id = Some(id.to_string());
            }
            let data_url = if let Some(url) = item.get("url").and_then(|v| v.as_str()) {
                msa::download_texture(http, url).await
            } else {
                None
            };
            capes.push(MsaCapeInfo {
                id: id.to_string(),
                alias: item
                    .get("alias")
                    .and_then(|v| v.as_str())
                    .unwrap_or("披风")
                    .to_string(),
                active,
                data_url,
            });
        }
    }
    Ok(MsaProfileInfo {
        skin_data_url,
        skin_variant,
        capes,
        active_cape_id,
    })
}

fn decode_skin_data_url(data_url: &str) -> CmdResult<Vec<u8>> {
    use base64::Engine as _;
    let payload = data_url
        .strip_prefix("data:image/png;base64,")
        .ok_or_else(|| "皮肤必须是 PNG 文件".to_string())?;
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(payload)
        .map_err(|_| "皮肤文件解码失败".to_string())?;
    if bytes.len() > 1_500_000 {
        return Err("皮肤文件不能超过 1.5 MB".to_string());
    }
    if !bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        return Err("皮肤不是有效的 PNG 文件".to_string());
    }
    Ok(bytes)
}

#[tauri::command]
pub async fn msa_profile(
    state: State<'_, AppState>,
    account_id: String,
) -> CmdResult<MsaProfileInfo> {
    let token = msa_access_token(&state, &account_id).await?;
    let value = msa::fetch_profile(&state.http, &token)
        .await
        .map_err(|err| err.to_string())?;
    msa_profile_from_value(&state.http, value).await
}

#[tauri::command]
pub async fn msa_upload_skin(
    state: State<'_, AppState>,
    account_id: String,
    data_url: String,
    variant: String,
) -> CmdResult<MsaProfileInfo> {
    let token = msa_access_token(&state, &account_id).await?;
    let bytes = decode_skin_data_url(&data_url)?;
    let value = msa::upload_skin(&state.http, &token, bytes, &variant)
        .await
        .map_err(|err| err.to_string())?;
    msa_profile_from_value(&state.http, value).await
}

#[tauri::command]
pub async fn msa_delete_skin(
    state: State<'_, AppState>,
    account_id: String,
) -> CmdResult<MsaProfileInfo> {
    let token = msa_access_token(&state, &account_id).await?;
    let value = msa::delete_skin(&state.http, &token)
        .await
        .map_err(|err| err.to_string())?;
    msa_profile_from_value(&state.http, value).await
}

#[tauri::command]
pub async fn msa_set_cape(
    state: State<'_, AppState>,
    account_id: String,
    cape_id: Option<String>,
) -> CmdResult<MsaProfileInfo> {
    let token = msa_access_token(&state, &account_id).await?;
    let value = msa::set_cape(&state.http, &token, cape_id.as_deref())
        .await
        .map_err(|err| err.to_string())?;
    msa_profile_from_value(&state.http, value).await
}

#[tauri::command]
pub async fn msa_embedded_login(
    app: AppHandle,
    state: State<'_, AppState>,
) -> CmdResult<MsaPollResponse> {
    let request = msa::build_auth_request().map_err(|err| err.to_string())?;
    let auth_url =
        Url::parse(&request.url).map_err(|_| "无法生成 Microsoft 登录地址".to_string())?;
    if let Some(existing) = app.get_webview_window("msa-login") {
        let _ = existing.close();
    }
    let (tx, mut rx) = tokio::sync::mpsc::unbounded_channel::<Result<String, String>>();
    let navigation_tx = tx.clone();
    let expected_state = request.state.clone();
    let window = WebviewWindowBuilder::new(&app, "msa-login", WebviewUrl::External(auth_url))
        .title("Microsoft 登录 · CreeperCore")
        .inner_size(520.0, 700.0)
        .min_inner_size(420.0, 560.0)
        .center()
        .on_navigation(move |url| {
            if url.scheme() == "http" && url.host_str() == Some("localhost") {
                let result =
                    match msa::authorization_code_from_url(url.as_str(), &expected_state) {
                        Ok(Some(code)) => Ok(code),
                        Ok(None) => Err("Microsoft 回调没有授权码".to_string()),
                        Err(err) => Err(err.to_string()),
                    };
                let _ = navigation_tx.send(result);
                return false;
            }
            true
        })
        .build()
        .map_err(|err| format!("无法打开 Microsoft 登录窗口：{err}"))?;
    let close_tx = tx.clone();
    window.on_window_event(move |event| {
        if matches!(
            event,
            WindowEvent::CloseRequested { .. } | WindowEvent::Destroyed
        ) {
            let _ = close_tx.send(Err("Microsoft 登录窗口已关闭".to_string()));
        }
    });
    let code = match tokio::time::timeout(Duration::from_secs(300), rx.recv()).await {
        Ok(Some(Ok(code))) => code,
        Ok(Some(Err(err))) => {
            let _ = window.close();
            return Err(err);
        }
        Ok(None) => {
            let _ = window.close();
            return Err("Microsoft 登录窗口已关闭".to_string());
        }
        Err(_) => {
            let _ = window.close();
            return Err("Microsoft 登录超时，请重试".to_string());
        }
    };
    let _ = window.close();
    let identity = msa::login_with_authorization_code(
        &state.http,
        &code,
        &request.redirect_uri,
        &request.code_verifier,
    )
    .await
    .map_err(|err| err.to_string())?;
    save_msa_identity(&state, identity)
}

#[tauri::command]
pub async fn msa_refresh_account(
    state: State<'_, AppState>,
    account_id: String,
) -> CmdResult<MsaPollResponse> {
    let mut config = state.config();
    let index = config
        .accounts
        .iter()
        .position(|account| account.id == account_id)
        .ok_or_else(|| "账户不存在".to_string())?;
    let refresh = config.accounts[index]
        .refresh_token
        .clone()
        .filter(|value| !value.is_empty())
        .ok_or_else(|| "这个 Microsoft 账户没有 refresh token，请重新登录".to_string())?;
    let identity = msa::refresh_session(&state.http, &refresh)
        .await
        .map_err(|err| format!("Microsoft 登录刷新失败：{err}"))?;
    {
        let account = &mut config.accounts[index];
        account.username = identity.username.clone();
        account.uuid = identity.uuid.clone();
        account.access_token = Some(identity.access_token);
        account.refresh_token = Some(identity.refresh_token);
        account.expires_at = Some(identity.expires_at);
        account.xuid = identity.xuid.clone();
        account.last_used = Some(auth::now_iso());
    }
    state.save_config(&config).map_err(|err| err.to_string())?;
    Ok(MsaPollResponse {
        status: "complete".to_string(),
        config: Some(config.redacted()),
        skin_data_url: identity.skin_data_url,
    })
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct YggdrasilLoginResponse {
    /// "complete" | "choose_profile"
    pub status: String,
    pub server_url: String,
    pub server_name: String,
    pub config: Option<creeper_core::config::AppConfig>,
    pub skin_data_url: Option<String>,
    pub profiles: Vec<yggdrasil::YggdrasilProfile>,
}

#[tauri::command]
pub async fn yggdrasil_login(
    state: State<'_, AppState>,
    server_url: String,
    username: String,
    password: String,
    profile_id: Option<String>,
) -> CmdResult<YggdrasilLoginResponse> {
    let mut session = yggdrasil::authenticate(&state.http, &server_url, &username, &password, None)
        .await
        .map_err(|err| err.to_string())?;

    let chosen = if let Some(requested_id) = profile_id.as_deref().filter(|s| !s.is_empty()) {
        let compact = auth::compact_uuid(requested_id);
        let target = session
            .available_profiles
            .iter()
            .find(|p| auth::compact_uuid(&p.id).eq_ignore_ascii_case(&compact))
            .cloned()
            .ok_or_else(|| "所选角色不在该外置登录账户下".to_string())?;
        if session
            .selected_profile
            .as_ref()
            .map(|p| !auth::compact_uuid(&p.id).eq_ignore_ascii_case(&compact))
            .unwrap_or(true)
        {
            let refreshed = yggdrasil::refresh(
                &state.http,
                &session.api_url,
                &session.access_token,
                Some(&session.client_token),
                Some(&target),
            )
            .await
            .map_err(|err| err.to_string())?;
            session.access_token = refreshed.access_token;
            if !refreshed.client_token.is_empty() {
                session.client_token = refreshed.client_token;
            }
        }
        Some(target)
    } else {
        session.selected_profile.clone()
    };

    let Some(profile) = chosen else {
        if session.available_profiles.is_empty() {
            return Err("该外置登录账户下还没有创建 Minecraft 角色，请先前往皮肤站创建角色".to_string());
        }
        return Ok(YggdrasilLoginResponse {
            status: "choose_profile".to_string(),
            server_url: session.api_url,
            server_name: session.server_name,
            config: None,
            skin_data_url: None,
            profiles: session.available_profiles,
        });
    };

    let dashed_uuid = yggdrasil::format_dashed_uuid(&profile.id).map_err(|err| err.to_string())?;
    let skin_data_url =
        yggdrasil::fetch_profile_skin(&state.http, &session.api_url, &dashed_uuid).await;

    let mut config = state.config();
    let existing = config.accounts.iter().position(|account| {
        account.kind.eq_ignore_ascii_case("authlib")
            && account.uuid.eq_ignore_ascii_case(&dashed_uuid)
            && account
                .server_url
                .as_deref()
                .map(|url| url.eq_ignore_ascii_case(&session.api_url))
                .unwrap_or(false)
    });
    let now = auth::now_iso();
    let account_id = if let Some(index) = existing {
        let account = &mut config.accounts[index];
        account.username = profile.name.clone();
        account.access_token = Some(session.access_token);
        account.client_token = Some(session.client_token);
        account.server_url = Some(session.api_url.clone());
        account.server_name = Some(session.server_name.clone());
        account.last_used = Some(now);
        account.id.clone()
    } else {
        let id = uuid::Uuid::new_v4().to_string();
        config.accounts.push(AccountProfile {
            id: id.clone(),
            username: profile.name.clone(),
            uuid: dashed_uuid,
            kind: "authlib".to_string(),
            created_at: now.clone(),
            last_used: Some(now),
            access_token: Some(session.access_token),
            refresh_token: None,
            expires_at: None,
            xuid: None,
            server_url: Some(session.api_url.clone()),
            server_name: Some(session.server_name.clone()),
            client_token: Some(session.client_token),
        });
        id
    };
    config.active_account_id = Some(account_id);
    state.save_config(&config).map_err(|err| err.to_string())?;
    Ok(YggdrasilLoginResponse {
        status: "complete".to_string(),
        server_url: session.api_url,
        server_name: session.server_name,
        config: Some(config.redacted()),
        skin_data_url,
        profiles: Vec::new(),
    })
}

#[tauri::command]
pub async fn yggdrasil_refresh(
    state: State<'_, AppState>,
    account_id: String,
) -> CmdResult<MsaPollResponse> {
    let mut config = state.config();
    let index = config
        .accounts
        .iter()
        .position(|account| account.id == account_id)
        .ok_or_else(|| "账户不存在".to_string())?;
    if !config.accounts[index].kind.eq_ignore_ascii_case("authlib") {
        return Err("不是外置登录账户".to_string());
    }
    let server_url = config.accounts[index]
        .server_url
        .clone()
        .filter(|s| !s.is_empty())
        .ok_or_else(|| "缺少外置登录服务器地址，请重新登录".to_string())?;
    let access_token = config.accounts[index]
        .access_token
        .clone()
        .filter(|s| !s.is_empty())
        .ok_or_else(|| "外置登录令牌缺失，请重新登录".to_string())?;
    let client_token = config.accounts[index].client_token.clone();

    let refreshed = yggdrasil::refresh(
        &state.http,
        &server_url,
        &access_token,
        client_token.as_deref(),
        None,
    )
    .await
    .map_err(|err| format!("外置登录令牌刷新失败，请重新输入密码登录：{err}"))?;

    let uuid = config.accounts[index].uuid.clone();
    {
        let account = &mut config.accounts[index];
        account.access_token = Some(refreshed.access_token);
        if !refreshed.client_token.is_empty() {
            account.client_token = Some(refreshed.client_token);
        }
        if let Some(profile) = refreshed.selected_profile {
            account.username = profile.name;
        }
        account.last_used = Some(auth::now_iso());
    }
    state.save_config(&config).map_err(|err| err.to_string())?;
    let skin_data_url = yggdrasil::fetch_profile_skin(&state.http, &server_url, &uuid).await;
    Ok(MsaPollResponse {
        status: "complete".to_string(),
        config: Some(config.redacted()),
        skin_data_url,
    })
}
