//! Forge and NeoForge client installers with dual-source failover, selectable
//! versions, silent Windows execution, and real cancellation support.

use crate::download::{CancelFlag, DownloadSource};
use crate::model::LoaderVersionItem;
use crate::{util, version};
use anyhow::{anyhow, bail, Context, Result};
use reqwest::Client;
use serde::Deserialize;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::time::Duration;
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::Command;

const FORGE_API_BMCL: &str = "https://bmclapi2.bangbang93.com/forge";
const FORGE_DOWNLOAD_BMCL: &str = "https://bmclapi2.bangbang93.com/forge/download";
const FORGE_MAVEN_OFFICIAL: &str =
    "https://maven.minecraftforge.net/net/minecraftforge/forge";
const FORGE_PROMOTIONS_OFFICIAL: &str =
    "https://files.minecraftforge.net/net/minecraftforge/forge/promotions_slim.json";

const NEOFORGE_MAVEN_BMCL: &str =
    "https://bmclapi2.bangbang93.com/maven/net/neoforged/neoforge";
const NEOFORGE_MAVEN_OFFICIAL: &str =
    "https://maven.neoforged.net/releases/net/neoforged/neoforge";

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Debug, Clone)]
pub struct LoaderInstallResult {
    pub version_id: String,
    pub loader: String,
    pub installer_version: String,
    pub output_tail: String,
}

#[derive(Debug, Deserialize)]
struct ForgeEntry {
    version: String,
}

#[derive(Debug, Deserialize)]
struct ForgePromotions {
    #[serde(default)]
    promos: std::collections::HashMap<String, String>,
}

fn version_rank(value: &str) -> Vec<u64> {
    value
        .split(['.', '-', '+'])
        .map(|part| part.parse::<u64>().unwrap_or(0))
        .collect()
}

fn is_prerelease(value: &str) -> bool {
    let lower = value.to_ascii_lowercase();
    lower.contains("beta") || lower.contains("alpha") || lower.contains("-pre")
}

fn latest_version(values: impl IntoIterator<Item = String>) -> Option<String> {
    values
        .into_iter()
        .filter(|value| !is_prerelease(value))
        .max_by(|a, b| version_rank(a).cmp(&version_rank(b)))
}

pub fn neoforge_prefix(minecraft: &str) -> String {
    // NeoForge used the Forge 47.x line for 1.20.1, then switched to a
    // Minecraft-derived version prefix (1.21.1 -> 21.1, 26.2 -> 26.2).
    if minecraft == "1.20.1" {
        "47.1.".to_string()
    } else {
        format!("{}.", minecraft.strip_prefix("1.").unwrap_or(minecraft))
    }
}

fn parse_neoforge_versions(xml: &str) -> Vec<String> {
    let mut result = Vec::new();
    let mut rest = xml;
    while let Some(start) = rest.find("<version>") {
        rest = &rest[start + "<version>".len()..];
        let Some(end) = rest.find("</version>") else {
            break;
        };
        result.push(rest[..end].trim().to_string());
        rest = &rest[end + "</version>".len()..];
    }
    result
}

async fn download_installer(
    client: &Client,
    urls: &[String],
    cache_path: &Path,
    cancel: &CancelFlag,
) -> Result<PathBuf> {
    if tokio::fs::try_exists(cache_path).await.unwrap_or(false)
        && tokio::fs::metadata(cache_path)
            .await
            .map(|meta| meta.len() > 1_000_000)
            .unwrap_or(false)
    {
        return Ok(cache_path.to_path_buf());
    }
    let mut last_error = None;
    for url in urls {
        cancel.check()?;
        let response = match client
            .get(url)
            .timeout(Duration::from_secs(300))
            .send()
            .await
        {
            Ok(resp) if resp.status().is_success() => resp,
            Ok(resp) => {
                last_error = Some(anyhow!("HTTP {}：{url}", resp.status()));
                continue;
            }
            Err(err) => {
                last_error = Some(anyhow!("{err}"));
                continue;
            }
        };
        let bytes = match response.bytes().await {
            Ok(b) if b.len() >= 1_000_000 => b,
            Ok(_) => {
                last_error = Some(anyhow!("加载器安装器文件不完整"));
                continue;
            }
            Err(err) => {
                last_error = Some(anyhow!("{err}"));
                continue;
            }
        };
        if let Some(parent) = cache_path.parent() {
            tokio::fs::create_dir_all(parent).await?;
        }
        let part = cache_path.with_extension("jar.part");
        tokio::fs::write(&part, &bytes).await?;
        if tokio::fs::try_exists(cache_path).await.unwrap_or(false) {
            let _ = tokio::fs::remove_file(cache_path).await;
        }
        tokio::fs::rename(&part, cache_path).await?;
        return Ok(cache_path.to_path_buf());
    }
    Err(last_error.unwrap_or_else(|| anyhow!("加载器安装器下载失败")))
}

async fn forge_versions_bmcl(client: &Client, minecraft: &str) -> Result<Vec<String>> {
    let response = client
        .get(format!("{FORGE_API_BMCL}/minecraft/{minecraft}"))
        .timeout(Duration::from_secs(20))
        .send()
        .await
        .context("无法获取 Forge 版本列表")?;
    if !response.status().is_success() {
        bail!("Forge 版本列表返回 HTTP {}", response.status());
    }
    let entries: Vec<ForgeEntry> = response.json().await.context("Forge 版本列表格式无效")?;
    Ok(entries.into_iter().map(|entry| entry.version).collect())
}

async fn forge_versions_official(client: &Client, minecraft: &str) -> Result<Vec<String>> {
    let response = client
        .get(FORGE_PROMOTIONS_OFFICIAL)
        .timeout(Duration::from_secs(20))
        .send()
        .await
        .context("无法获取官方 Forge 推荐版本")?;
    if !response.status().is_success() {
        bail!("官方 Forge 列表返回 HTTP {}", response.status());
    }
    let promos: ForgePromotions = response.json().await.context("官方 Forge 数据无效")?;
    let mut versions = Vec::new();
    for suffix in ["recommended", "latest"] {
        if let Some(ver) = promos.promos.get(&format!("{minecraft}-{suffix}")) {
            if !versions.contains(ver) {
                versions.push(ver.clone());
            }
        }
    }
    Ok(versions)
}

pub async fn list_forge_versions(
    client: &Client,
    minecraft: &str,
    source: DownloadSource,
) -> Result<Vec<LoaderVersionItem>> {
    let raw = if source == DownloadSource::BmclApi {
        match forge_versions_bmcl(client, minecraft).await {
            Ok(v) if !v.is_empty() => v,
            _ => forge_versions_official(client, minecraft).await?,
        }
    } else {
        match forge_versions_official(client, minecraft).await {
            Ok(v) if !v.is_empty() => v,
            _ => forge_versions_bmcl(client, minecraft).await?,
        }
    };
    let mut versions = raw;
    versions.sort_by_key(|v| std::cmp::Reverse(version_rank(v)));
    versions.dedup();
    Ok(versions
        .into_iter()
        .enumerate()
        .map(|(idx, version)| LoaderVersionItem {
            stable: !is_prerelease(&version),
            recommended: idx == 0,
            version,
        })
        .collect())
}

pub async fn list_neoforge_versions(
    client: &Client,
    minecraft: &str,
    source: DownloadSource,
) -> Result<Vec<LoaderVersionItem>> {
    let bases = if source == DownloadSource::BmclApi {
        [NEOFORGE_MAVEN_BMCL, NEOFORGE_MAVEN_OFFICIAL]
    } else {
        [NEOFORGE_MAVEN_OFFICIAL, NEOFORGE_MAVEN_BMCL]
    };
    let mut last_err = None;
    let prefix = neoforge_prefix(minecraft);
    for base in bases {
        match client
            .get(format!("{base}/maven-metadata.xml"))
            .timeout(Duration::from_secs(25))
            .send()
            .await
        {
            Ok(resp) if resp.status().is_success() => {
                if let Ok(xml) = resp.text().await {
                    let mut list: Vec<String> = parse_neoforge_versions(&xml)
                        .into_iter()
                        .filter(|v| v.starts_with(&prefix))
                        .collect();
                    list.sort_by_key(|v| std::cmp::Reverse(version_rank(v)));
                    list.dedup();
                    let best_stable = list.iter().position(|v| !is_prerelease(v)).unwrap_or(0);
                    return Ok(list
                        .into_iter()
                        .enumerate()
                        .map(|(idx, version)| LoaderVersionItem {
                            stable: !is_prerelease(&version),
                            recommended: idx == best_stable,
                            version,
                        })
                        .collect());
                }
            }
            Ok(resp) => last_err = Some(anyhow!("NeoForge 列表返回 HTTP {}", resp.status())),
            Err(err) => last_err = Some(anyhow!("{err}")),
        }
    }
    Err(last_err.unwrap_or_else(|| anyhow!("无法获取 NeoForge 版本列表")))
}

fn ensure_launcher_profiles(root: &Path) -> Result<()> {
    let path = root.join("launcher_profiles.json");
    if path.exists() {
        return Ok(());
    }
    let profile = serde_json::json!({
        "profiles": {
            "creeper-core": {
                "name": "CreeperCore",
                "type": "custom",
                "created": "2026-10-30T00:00:00.000Z",
                "lastUsed": "2026-10-30T00:00:00.000Z"
            }
        },
        "settings": {},
        "version": 3
    });
    util::write_json_atomic_sync(&path, &profile).context("无法创建 launcher_profiles.json")
}

async fn run_installer(
    java: &Path,
    installer: &Path,
    root: &Path,
    label: &str,
    cancel: &CancelFlag,
) -> Result<String> {
    ensure_launcher_profiles(root)?;
    let mut cmd = Command::new(java);
    #[cfg(windows)]
    {
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd.arg("-jar")
        .arg(installer)
        .arg("--installClient")
        .arg(root)
        .current_dir(root)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    let mut child = cmd
        .spawn()
        .with_context(|| format!("无法启动 {label} 安装器"))?;

    let stdout = child.stdout.take();
    let stderr = child.stderr.take();
    let lines = std::sync::Arc::new(tokio::sync::Mutex::new(std::collections::VecDeque::<String>::new()));

    let pump = |reader_opt: Option<tokio::process::ChildStdout>,
                lines: std::sync::Arc<tokio::sync::Mutex<std::collections::VecDeque<String>>>| {
        reader_opt.map(|pipe| {
            tokio::spawn(async move {
                let mut reader = BufReader::new(pipe).lines();
                while let Ok(Some(line)) = reader.next_line().await {
                    let mut guard = lines.lock().await;
                    guard.push_back(line);
                    while guard.len() > 30 {
                        guard.pop_front();
                    }
                }
            })
        })
    };
    let pump_err = |reader_opt: Option<tokio::process::ChildStderr>,
                    lines: std::sync::Arc<tokio::sync::Mutex<std::collections::VecDeque<String>>>| {
        reader_opt.map(|pipe| {
            tokio::spawn(async move {
                let mut reader = BufReader::new(pipe).lines();
                while let Ok(Some(line)) = reader.next_line().await {
                    let mut guard = lines.lock().await;
                    guard.push_back(line);
                    while guard.len() > 30 {
                        guard.pop_front();
                    }
                }
            })
        })
    };

    let out_task = pump(stdout, lines.clone());
    let err_task = pump_err(stderr, lines.clone());

    let deadline = tokio::time::Instant::now() + Duration::from_secs(900);
    let status = loop {
        if cancel.is_cancelled() {
            let _ = child.kill().await;
            bail!("{}", crate::download::CANCELLED);
        }
        if tokio::time::Instant::now() >= deadline {
            let _ = child.kill().await;
            bail!("{label} 安装器运行超时（15 分钟）");
        }
        match child.try_wait()? {
            Some(status) => break status,
            None => tokio::time::sleep(Duration::from_millis(120)).await,
        }
    };

    if let Some(mut h) = out_task {
        if tokio::time::timeout(Duration::from_millis(500), &mut h)
            .await
            .is_err()
        {
            h.abort();
        }
    }
    if let Some(mut h) = err_task {
        if tokio::time::timeout(Duration::from_millis(500), &mut h)
            .await
            .is_err()
        {
            h.abort();
        }
    }

    let tail = {
        let guard = lines.lock().await;
        guard.iter().cloned().collect::<Vec<_>>().join("\n")
    };
    if !status.success() {
        bail!("{label} 安装器退出失败：{tail}");
    }
    Ok(tail)
}

fn find_installed_version(root: &Path, loader: &str, minecraft: &str) -> Result<String> {
    let summaries = version::scan_versions(root).context("无法扫描安装后的版本")?;
    summaries
        .into_iter()
        .filter(|item| item.loader.eq_ignore_ascii_case(loader))
        .filter(|item| item.inherits_from.as_deref() == Some(minecraft) || item.id.ends_with(minecraft))
        .max_by_key(|item| item.last_modified)
        .map(|item| item.id)
        .ok_or_else(|| anyhow!("{loader} 安装器没有生成可识别的版本配置"))
}

pub async fn install_forge(
    client: &Client,
    root: &Path,
    minecraft: &str,
    java: &Path,
    source: DownloadSource,
    preferred_version: Option<&str>,
    cancel: CancelFlag,
) -> Result<LoaderInstallResult> {
    let forge = match preferred_version.map(str::trim).filter(|v| !v.is_empty()) {
        Some(v) => v.to_string(),
        None => {
            let versions = list_forge_versions(client, minecraft, source).await?;
            latest_version(versions.into_iter().map(|v| v.version))
                .ok_or_else(|| anyhow!("Forge 没有适用于 Minecraft {minecraft} 的版本"))?
        }
    };
    let cache = root
        .join(".creeper")
        .join("loaders")
        .join(format!("forge-{minecraft}-{forge}-installer.jar"));
    let bmcl_url = format!(
        "{FORGE_DOWNLOAD_BMCL}?mcversion={minecraft}&version={forge}&category=installer&format=jar"
    );
    let official_url = format!(
        "{FORGE_MAVEN_OFFICIAL}/{minecraft}-{forge}/forge-{minecraft}-{forge}-installer.jar"
    );
    let urls = if source == DownloadSource::BmclApi {
        vec![bmcl_url, official_url]
    } else {
        vec![official_url, bmcl_url]
    };
    let installer = download_installer(client, &urls, &cache, &cancel).await?;
    let output = run_installer(java, &installer, root, "Forge", &cancel).await?;
    let version_id = find_installed_version(root, "forge", minecraft)?;
    Ok(LoaderInstallResult {
        version_id,
        loader: "forge".to_string(),
        installer_version: forge,
        output_tail: output,
    })
}

pub async fn install_neoforge(
    client: &Client,
    root: &Path,
    minecraft: &str,
    java: &Path,
    source: DownloadSource,
    preferred_version: Option<&str>,
    cancel: CancelFlag,
) -> Result<LoaderInstallResult> {
    let neoforge = match preferred_version.map(str::trim).filter(|v| !v.is_empty()) {
        Some(v) => v.to_string(),
        None => {
            let versions = list_neoforge_versions(client, minecraft, source).await?;
            latest_version(versions.into_iter().map(|v| v.version))
                .ok_or_else(|| anyhow!("NeoForge 没有适用于 Minecraft {minecraft} 的版本"))?
        }
    };
    let cache = root
        .join(".creeper")
        .join("loaders")
        .join(format!("neoforge-{neoforge}-installer.jar"));
    let bmcl_url = format!("{NEOFORGE_MAVEN_BMCL}/{neoforge}/neoforge-{neoforge}-installer.jar");
    let official_url =
        format!("{NEOFORGE_MAVEN_OFFICIAL}/{neoforge}/neoforge-{neoforge}-installer.jar");
    let urls = if source == DownloadSource::BmclApi {
        vec![bmcl_url, official_url]
    } else {
        vec![official_url, bmcl_url]
    };
    let installer = download_installer(client, &urls, &cache, &cancel).await?;
    let output = run_installer(java, &installer, root, "NeoForge", &cancel).await?;
    let version_id = find_installed_version(root, "neoforge", minecraft)?;
    Ok(LoaderInstallResult {
        version_id,
        loader: "neoforge".to_string(),
        installer_version: neoforge,
        output_tail: output,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn compares_numeric_loader_versions() {
        assert!(version_rank("52.1.20") > version_rank("52.1.9"));
        assert!(version_rank("21.1.265") > version_rank("21.1.99"));
        assert!(is_prerelease("21.1.265-beta"));
        assert!(!is_prerelease("21.1.265"));
    }

    #[test]
    fn maps_neoforge_prefixes() {
        assert_eq!(neoforge_prefix("1.20.1"), "47.1.");
        assert_eq!(neoforge_prefix("1.21.1"), "21.1.");
        assert_eq!(neoforge_prefix("26.2"), "26.2.");
    }

    #[test]
    fn parses_neoforge_metadata() {
        let versions = parse_neoforge_versions(
            "<metadata><versioning><versions><version>21.1.1</version><version>21.1.2</version></versions></versioning></metadata>",
        );
        assert_eq!(versions, vec!["21.1.1", "21.1.2"]);
    }
}
