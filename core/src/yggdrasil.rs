//! Yggdrasil / Authlib-Injector external authentication (LittleSkin, Blessing Skin, etc.).
//!
//! Follows the Authlib-Injector API Location Indication (ALI) specification:
//! 1. Resolves `X-Authlib-Injector-API-Location` when a user pastes a skin-site root URL.
//! 2. Authenticates / validates / refreshes via standard Yggdrasil endpoints.
//! 3. Downloads and SHA-256 verifies `authlib-injector.jar` (BMCLAPI mirror with official fallback).
//! 4. Prefetches root metadata as base64 for `-Dauthlibinjector.yggdrasil.prefetched`.

use crate::download::DownloadSource;
use anyhow::{anyhow, bail, Context, Result};
use base64::{engine::general_purpose::STANDARD, Engine as _};
use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::path::{Path, PathBuf};
use std::time::Duration;
use uuid::Uuid;

pub const PRESET_LITTLESKIN_API: &str = "https://littleskin.cn/api/yggdrasil";
const AUTHLIB_LATEST_BMCLAPI: &str =
    "https://bmclapi2.bangbang93.com/mirrors/authlib-injector/artifact/latest.json";
const AUTHLIB_LATEST_OFFICIAL: &str =
    "https://authlib-injector.yushi.moe/artifact/latest.json";

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct YggdrasilProfile {
    pub id: String,
    pub name: String,
}

#[derive(Debug, Clone)]
pub struct ResolvedServer {
    pub api_url: String,
    pub server_name: String,
    pub metadata_b64: String,
}

#[derive(Debug, Clone)]
pub struct YggdrasilSession {
    pub api_url: String,
    pub server_name: String,
    pub access_token: String,
    pub client_token: String,
    pub selected_profile: Option<YggdrasilProfile>,
    pub available_profiles: Vec<YggdrasilProfile>,
}

/// Normalize a user-supplied Yggdrasil / Blessing Skin URL.
pub fn normalize_api_url(input: &str) -> Result<String> {
    let trimmed = input.trim();
    if trimmed.is_empty() {
        bail!("请输入外置登录服务器地址");
    }
    let with_scheme = if trimmed.starts_with("http://") || trimmed.starts_with("https://") {
        trimmed.to_string()
    } else {
        format!("https://{trimmed}")
    };
    let parsed = reqwest::Url::parse(&with_scheme).context("外置登录地址格式无效")?;
    let host = parsed.host_str().ok_or_else(|| anyhow!("外置登录地址缺少主机名"))?;
    if parsed.scheme() == "http" && host != "localhost" && host != "127.0.0.1" {
        bail!("除本机调试地址外，外置登录服务器必须使用 HTTPS");
    }
    Ok(parsed.to_string().trim_end_matches('/').to_string())
}

/// Format a 32-hex compact Yggdrasil UUID into standard dashed UUID format.
pub fn format_dashed_uuid(raw: &str) -> Result<String> {
    let cleaned = raw.trim().replace('-', "");
    if cleaned.len() != 32 || !cleaned.chars().all(|c| c.is_ascii_hexdigit()) {
        bail!("无效的角色 UUID：{raw}");
    }
    let lower = cleaned.to_ascii_lowercase();
    Ok(format!(
        "{}-{}-{}-{}-{}",
        &lower[0..8],
        &lower[8..12],
        &lower[12..16],
        &lower[16..20],
        &lower[20..32]
    ))
}

fn resolve_ali_location(base_url: &str, location: &str) -> Result<String> {
    let base = reqwest::Url::parse(base_url).context("无法解析原始地址")?;
    let joined = base.join(location.trim()).context("无法解析 ALI 重定向地址")?;
    normalize_api_url(joined.as_str())
}

/// Discover the canonical Yggdrasil API root following the ALI specification.
pub async fn resolve_server(client: &Client, raw_url: &str) -> Result<ResolvedServer> {
    let initial = normalize_api_url(raw_url)?;
    let first = client
        .get(&initial)
        .timeout(Duration::from_secs(15))
        .send()
        .await
        .with_context(|| format!("无法连接外置登录服务器：{initial}"))?;

    let ali_header = first
        .headers()
        .get("x-authlib-injector-api-location")
        .and_then(|v| v.to_str().ok())
        .map(str::to_string);

    let (api_url, body) = if let Some(location) = ali_header {
        let resolved_url = resolve_ali_location(&initial, &location)?;
        if resolved_url.eq_ignore_ascii_case(&initial) && first.status().is_success() {
            let text = first.text().await.context("无法读取 Yggdrasil 元数据")?;
            (resolved_url, text)
        } else {
            let resp = client
                .get(&resolved_url)
                .timeout(Duration::from_secs(15))
                .send()
                .await
                .with_context(|| format!("无法连接 Yggdrasil API：{resolved_url}"))?;
            if !resp.status().is_success() {
                bail!("Yggdrasil API 返回 HTTP {}", resp.status());
            }
            let text = resp.text().await.context("无法读取 Yggdrasil 元数据")?;
            (resolved_url, text)
        }
    } else {
        if !first.status().is_success() {
            bail!("外置登录服务器返回 HTTP {}", first.status());
        }
        let text = first.text().await.context("无法读取服务器响应")?;
        (initial, text)
    };

    let meta_json: Value =
        serde_json::from_str(&body).context("服务器未返回有效的 Yggdrasil 元数据 JSON")?;
    let server_name = meta_json
        .pointer("/meta/serverName")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
        .unwrap_or_else(|| {
            reqwest::Url::parse(&api_url)
                .ok()
                .and_then(|u| u.host_str().map(str::to_string))
                .unwrap_or_else(|| "外置皮肤站".to_string())
        });
    let metadata_b64 = STANDARD.encode(body.as_bytes());
    Ok(ResolvedServer {
        api_url,
        server_name,
        metadata_b64,
    })
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct YggdrasilErrorBody {
    error: Option<String>,
    error_message: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct AuthPayload {
    access_token: String,
    client_token: Option<String>,
    #[serde(default)]
    selected_profile: Option<YggdrasilProfile>,
    #[serde(default)]
    available_profiles: Vec<YggdrasilProfile>,
}

async fn parse_yggdrasil_error(response: reqwest::Response, fallback: &str) -> anyhow::Error {
    let status = response.status();
    let text = response.text().await.unwrap_or_default();
    if let Ok(err) = serde_json::from_str::<YggdrasilErrorBody>(&text) {
        if let Some(msg) = err.error_message.filter(|s| !s.trim().is_empty()) {
            return anyhow!("{msg}");
        }
        if let Some(code) = err.error.filter(|s| !s.trim().is_empty()) {
            return anyhow!("{fallback}（{code}）");
        }
    }
    anyhow!("{fallback}（HTTP {status}）")
}

/// Authenticate against a Yggdrasil server using email/username + password.
/// Passwords are never persisted by CreeperCore.
pub async fn authenticate(
    client: &Client,
    raw_url: &str,
    username: &str,
    password: &str,
    existing_client_token: Option<&str>,
) -> Result<YggdrasilSession> {
    let username = username.trim();
    if username.is_empty() || password.is_empty() {
        bail!("请输入外置登录账号和密码");
    }
    let server = resolve_server(client, raw_url).await?;
    let client_token = existing_client_token
        .filter(|s| !s.is_empty())
        .map(str::to_string)
        .unwrap_or_else(|| Uuid::new_v4().simple().to_string());

    let response = client
        .post(format!("{}/authserver/authenticate", server.api_url))
        .json(&json!({
            "agent": { "name": "Minecraft", "version": 1 },
            "username": username,
            "password": password,
            "clientToken": client_token,
            "requestUser": false,
        }))
        .timeout(Duration::from_secs(20))
        .send()
        .await
        .context("无法连接外置登录认证接口")?;

    if !response.status().is_success() {
        return Err(parse_yggdrasil_error(response, "外置登录认证失败").await);
    }

    let payload: AuthPayload = response
        .json()
        .await
        .context("无法解析外置登录认证响应")?;
    let selected = payload.selected_profile.or_else(|| {
        if payload.available_profiles.len() == 1 {
            payload.available_profiles.first().cloned()
        } else {
            None
        }
    });

    Ok(YggdrasilSession {
        api_url: server.api_url,
        server_name: server.server_name,
        access_token: payload.access_token,
        client_token: payload.client_token.unwrap_or(client_token),
        selected_profile: selected,
        available_profiles: payload.available_profiles,
    })
}

/// Bind a specific role when the Yggdrasil account owns multiple profiles, or refresh a token.
pub async fn refresh(
    client: &Client,
    api_url: &str,
    access_token: &str,
    client_token: Option<&str>,
    selected_profile: Option<&YggdrasilProfile>,
) -> Result<YggdrasilSession> {
    let normalized = normalize_api_url(api_url)?;
    let mut body = json!({
        "accessToken": access_token,
        "requestUser": false,
    });
    if let Some(ct) = client_token.filter(|s| !s.is_empty()) {
        body["clientToken"] = json!(ct);
    }
    if let Some(profile) = selected_profile {
        body["selectedProfile"] = json!({
            "id": profile.id.replace('-', ""),
            "name": profile.name,
        });
    }

    let response = client
        .post(format!("{normalized}/authserver/refresh"))
        .json(&body)
        .timeout(Duration::from_secs(20))
        .send()
        .await
        .context("无法连接外置登录刷新接口")?;

    if !response.status().is_success() {
        return Err(parse_yggdrasil_error(response, "刷新外置登录令牌失败").await);
    }
    let payload: AuthPayload = response.json().await.context("无法解析令牌刷新响应")?;
    Ok(YggdrasilSession {
        api_url: normalized,
        server_name: String::new(),
        access_token: payload.access_token,
        client_token: payload
            .client_token
            .or_else(|| client_token.map(str::to_string))
            .unwrap_or_default(),
        selected_profile: payload.selected_profile.or_else(|| selected_profile.cloned()),
        available_profiles: payload.available_profiles,
    })
}

/// Check whether a stored Yggdrasil token is still accepted by the server.
pub async fn validate(
    client: &Client,
    api_url: &str,
    access_token: &str,
    client_token: Option<&str>,
) -> Result<bool> {
    let normalized = normalize_api_url(api_url)?;
    let mut body = json!({ "accessToken": access_token });
    if let Some(ct) = client_token.filter(|s| !s.is_empty()) {
        body["clientToken"] = json!(ct);
    }
    let response = client
        .post(format!("{normalized}/authserver/validate"))
        .json(&body)
        .timeout(Duration::from_secs(12))
        .send()
        .await
        .context("无法校验外置登录令牌")?;
    Ok(response.status().as_u16() == 204 || response.status().is_success())
}

/// Extract the skin texture URL from a base64-encoded Yggdrasil `textures` property.
pub fn extract_skin_url_from_textures(b64_value: &str) -> Option<String> {
    let decoded = STANDARD.decode(b64_value.trim()).ok()?;
    let json: Value = serde_json::from_slice(&decoded).ok()?;
    json.pointer("/textures/SKIN/url")
        .and_then(|v| v.as_str())
        .map(str::to_string)
}

/// Fetch a Yggdrasil profile's skin image as a PNG data URL (best-effort).
pub async fn fetch_profile_skin(
    client: &Client,
    api_url: &str,
    uuid: &str,
) -> Option<String> {
    let normalized = normalize_api_url(api_url).ok()?;
    let compact = crate::auth::compact_uuid(uuid);
    let resp = client
        .get(format!(
            "{normalized}/sessionserver/session/minecraft/profile/{compact}"
        ))
        .timeout(Duration::from_secs(12))
        .send()
        .await
        .ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let profile: Value = resp.json().await.ok()?;
    let b64 = profile
        .get("properties")
        .and_then(|v| v.as_array())
        .and_then(|props| {
            props.iter().find(|p| {
                p.get("name")
                    .and_then(|n| n.as_str())
                    .map(|s| s == "textures")
                    .unwrap_or(false)
            })
        })
        .and_then(|p| p.get("value"))
        .and_then(|v| v.as_str())?;
    let skin_url = extract_skin_url_from_textures(b64)?;
    crate::msa::download_texture(client, &skin_url).await
}

/// Prefetch API root JSON encoded as base64 for `-Dauthlibinjector.yggdrasil.prefetched`.
pub async fn prefetch_metadata_b64(client: &Client, api_url: &str) -> Result<String> {
    let server = resolve_server(client, api_url).await?;
    Ok(server.metadata_b64)
}

#[derive(Debug, Deserialize)]
struct AuthlibArtifactMeta {
    download_url: String,
    #[serde(default)]
    checksums: std::collections::HashMap<String, String>,
}

/// Ensure `authlib-injector.jar` is present and SHA-256 verified in `<root>/.creeper/cache/`.
pub async fn ensure_authlib_injector(
    client: &Client,
    root: &Path,
    source: DownloadSource,
) -> Result<PathBuf> {
    let cache_dir = root.join(".creeper").join("cache");
    let jar_path = cache_dir.join("authlib-injector.jar");
    if jar_path.is_file() {
        if let Ok(meta) = std::fs::metadata(&jar_path) {
            if meta.len() > 64 * 1024 {
                return Ok(jar_path);
            }
        }
    }

    let endpoints = match source {
        DownloadSource::BmclApi => [AUTHLIB_LATEST_BMCLAPI, AUTHLIB_LATEST_OFFICIAL],
        DownloadSource::Official => [AUTHLIB_LATEST_OFFICIAL, AUTHLIB_LATEST_BMCLAPI],
    };

    let mut last_error = anyhow!("无法获取 authlib-injector 元数据");
    let mut meta: Option<AuthlibArtifactMeta> = None;
    for endpoint in endpoints {
        match client
            .get(endpoint)
            .timeout(Duration::from_secs(15))
            .send()
            .await
        {
            Ok(resp) if resp.status().is_success() => {
                if let Ok(parsed) = resp.json::<AuthlibArtifactMeta>().await {
                    meta = Some(parsed);
                    break;
                }
            }
            Ok(resp) => last_error = anyhow!("获取 authlib-injector 失败（HTTP {}）", resp.status()),
            Err(err) => last_error = anyhow!("获取 authlib-injector 失败：{err}"),
        }
    }
    let meta = meta.ok_or(last_error)?;
    let resp = client
        .get(&meta.download_url)
        .timeout(Duration::from_secs(60))
        .send()
        .await
        .context("下载 authlib-injector.jar 失败")?;
    if !resp.status().is_success() {
        bail!("下载 authlib-injector.jar 返回 HTTP {}", resp.status());
    }
    let bytes = resp.bytes().await.context("读取 authlib-injector.jar 失败")?;
    if bytes.len() < 32 * 1024 {
        bail!("下载的 authlib-injector.jar 文件异常过小");
    }
    if let Some(expected_sha256) = meta.checksums.get("sha256") {
        let actual = hex::encode(Sha256::digest(&bytes));
        if !actual.eq_ignore_ascii_case(expected_sha256) {
            bail!("authlib-injector.jar SHA-256 校验失败，已中止安装");
        }
    }

    tokio::fs::create_dir_all(&cache_dir).await?;
    let part = cache_dir.join("authlib-injector.jar.part");
    tokio::fs::write(&part, &bytes).await?;
    tokio::fs::rename(&part, &jar_path).await?;
    Ok(jar_path)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_yggdrasil_urls_and_enforces_https() {
        assert_eq!(
            normalize_api_url("littleskin.cn/api/yggdrasil/").unwrap(),
            "https://littleskin.cn/api/yggdrasil"
        );
        assert_eq!(
            normalize_api_url("https://skin.example.com/api/yggdrasil///").unwrap(),
            "https://skin.example.com/api/yggdrasil"
        );
        assert!(normalize_api_url("http://localhost:8080/api/yggdrasil").is_ok());
        assert!(normalize_api_url("http://insecure.example.com/api/yggdrasil").is_err());
        assert!(normalize_api_url("   ").is_err());
    }

    #[test]
    fn resolves_relative_ali_headers() {
        assert_eq!(
            resolve_ali_location("https://littleskin.cn/", "/api/yggdrasil/").unwrap(),
            "https://littleskin.cn/api/yggdrasil"
        );
        assert_eq!(
            resolve_ali_location("https://example.com/skin", "https://auth.example.com/ygg").unwrap(),
            "https://auth.example.com/ygg"
        );
    }

    #[test]
    fn formats_compact_uuids_and_extracts_skin_url() {
        assert_eq!(
            format_dashed_uuid("069a79f444e94726a5befca90e38aaf5").unwrap(),
            "069a79f4-44e9-4726-a5be-fca90e38aaf5"
        );
        assert!(format_dashed_uuid("not-a-uuid").is_err());

        let payload = STANDARD.encode(
            r#"{"textures":{"SKIN":{"url":"https://littleskin.cn/textures/abc"}}}"#,
        );
        assert_eq!(
            extract_skin_url_from_textures(&payload).as_deref(),
            Some("https://littleskin.cn/textures/abc")
        );
    }

    #[tokio::test]
    #[ignore = "hits live littleskin.cn and authlib-injector mirror over network"]
    async fn live_littleskin_ali_and_authlib_injector_download() {
        let client = crate::download::default_client().unwrap();
        let resolved = resolve_server(&client, "https://littleskin.cn").await.unwrap();
        assert_eq!(resolved.api_url, PRESET_LITTLESKIN_API);
        assert_eq!(resolved.server_name, "LittleSkin");
        assert!(!resolved.metadata_b64.is_empty());

        let temp = tempfile::tempdir().unwrap();
        let jar = ensure_authlib_injector(&client, temp.path(), DownloadSource::BmclApi)
            .await
            .unwrap();
        assert!(jar.is_file());
        assert!(std::fs::metadata(&jar).unwrap().len() > 100_000);

        let update = crate::updater::check_latest_release(&client).await.unwrap();
        assert!(!update.latest_version.is_empty());
        assert!(!update.release_url.is_empty());
    }
}
