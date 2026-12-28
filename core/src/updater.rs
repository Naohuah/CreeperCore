//! Release update checker against GitHub Releases using semver comparison.

use crate::model::LAUNCHER_VERSION;
use anyhow::{anyhow, Context, Result};
use reqwest::Client;
use semver::Version;
use serde::{Deserialize, Serialize};
use std::time::Duration;

const GITHUB_LATEST_RELEASE_API: &str =
    "https://api.github.com/repos/Naohuah/CreeperCore/releases/latest";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppUpdateInfo {
    pub current_version: String,
    pub latest_version: String,
    pub has_update: bool,
    pub release_url: String,
    pub release_notes: String,
    pub published_at: Option<String>,
}

#[derive(Debug, Deserialize)]
struct GithubRelease {
    tag_name: String,
    html_url: String,
    #[serde(default)]
    body: Option<String>,
    #[serde(default)]
    published_at: Option<String>,
}

/// Strip leading `v`/`V` and parse semver safely.
pub fn parse_version(raw: &str) -> Option<Version> {
    let trimmed = raw.trim().trim_start_matches(['v', 'V']);
    Version::parse(trimmed).ok()
}

/// Returns true iff `latest` is strictly newer than `current` according to SemVer.
pub fn is_newer_version(current: &str, latest: &str) -> bool {
    match (parse_version(current), parse_version(latest)) {
        (Some(cur), Some(lat)) => lat > cur,
        _ => false,
    }
}

/// Query GitHub Releases for the latest stable CreeperCore release.
pub async fn check_latest_release(client: &Client) -> Result<AppUpdateInfo> {
    let response = client
        .get(GITHUB_LATEST_RELEASE_API)
        .header("Accept", "application/vnd.github+json")
        .timeout(Duration::from_secs(15))
        .send()
        .await
        .context("无法连接 GitHub Releases 检查更新")?;

    if !response.status().is_success() {
        return Err(anyhow!("检查更新失败（HTTP {}）", response.status()));
    }
    let release: GithubRelease = response.json().await.context("无法解析版本更新信息")?;
    let latest_clean = release
        .tag_name
        .trim()
        .trim_start_matches(['v', 'V'])
        .to_string();
    let has_update = is_newer_version(LAUNCHER_VERSION, &latest_clean);
    Ok(AppUpdateInfo {
        current_version: LAUNCHER_VERSION.to_string(),
        latest_version: latest_clean,
        has_update,
        release_url: release.html_url,
        release_notes: release.body.unwrap_or_default().trim().to_string(),
        published_at: release.published_at,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn compares_semver_versions_accurately() {
        assert!(is_newer_version("0.2.0", "v0.2.1"));
        assert!(is_newer_version("0.1.9", "0.2.0"));
        assert!(is_newer_version("0.2.0", "1.0.0"));
        assert!(!is_newer_version("0.2.0", "0.2.0"));
        assert!(!is_newer_version("0.2.0", "v0.1.9"));
        assert!(!is_newer_version("0.2.0", "0.2.0-beta.1"));
        assert!(!is_newer_version("0.2.0", "invalid"));
    }
}
