//! Managed portable Java runtime provisioning via Adoptium Temurin API.
//!
//! Runtimes are extracted into `<game_root>/.creeper/runtimes/java-<major>/`
//! with SHA-256 verification so players never have to manually hunt down a JDK.

use crate::download::{CancelFlag, ProgressFn};
use crate::java;
use crate::model::{InstallProgress, JavaInfo};
use crate::util;
use anyhow::{anyhow, bail, Context, Result};
use futures_util::StreamExt;
use reqwest::Client;
use serde::Deserialize;
use sha2::{Digest, Sha256};
use std::io::Read;
use std::path::{Path, PathBuf};
use tokio::io::AsyncWriteExt;
use zip::ZipArchive;

const ADOPTIUM_API: &str = "https://api.adoptium.net/v3/assets/latest";

#[derive(Debug, Deserialize)]
struct AdoptiumAsset {
    binary: AdoptiumBinary,
    #[serde(default)]
    release_name: String,
}

#[derive(Debug, Deserialize)]
struct AdoptiumBinary {
    package: AdoptiumPackage,
}

#[derive(Debug, Deserialize)]
struct AdoptiumPackage {
    link: String,
    #[serde(default)]
    checksum: Option<String>,
    #[serde(default)]
    size: u64,
    #[serde(default)]
    name: String,
}

#[derive(Debug, Clone)]
pub struct ResolvedRuntimeAsset {
    pub url: String,
    pub sha256: Option<String>,
    pub size: u64,
    pub release_name: String,
    pub file_name: String,
}

pub fn runtimes_root(game_root: &Path) -> PathBuf {
    game_root.join(".creeper").join("runtimes")
}

fn current_os_arch() -> (&'static str, &'static str) {
    let os = if cfg!(windows) {
        "windows"
    } else if cfg!(target_os = "macos") {
        "mac"
    } else {
        "linux"
    };
    let arch = if cfg!(target_arch = "aarch64") {
        "aarch64"
    } else {
        "x64"
    };
    (os, arch)
}

fn parse_adoptium_assets(raw: &str) -> Result<ResolvedRuntimeAsset> {
    let assets: Vec<AdoptiumAsset> =
        serde_json::from_str(raw).context("Adoptium 运行时清单格式无效")?;
    let asset = assets
        .into_iter()
        .find(|item| {
            item.binary
                .package
                .name
                .to_ascii_lowercase()
                .ends_with(".zip")
                || item
                    .binary
                    .package
                    .link
                    .to_ascii_lowercase()
                    .ends_with(".zip")
        })
        .ok_or_else(|| anyhow!("未找到可用的 ZIP 格式 Java 运行时"))?;
    Ok(ResolvedRuntimeAsset {
        url: asset.binary.package.link,
        sha256: asset.binary.package.checksum,
        size: asset.binary.package.size,
        release_name: asset.release_name,
        file_name: asset.binary.package.name,
    })
}

async fn resolve_adoptium_asset(client: &Client, major: u32) -> Result<ResolvedRuntimeAsset> {
    let (os, arch) = current_os_arch();
    let mut last_err = None;
    for image_type in ["jre", "jdk"] {
        let url = format!(
            "{ADOPTIUM_API}/{major}/hotspot?architecture={arch}&image_type={image_type}&os={os}&vendor=eclipse"
        );
        match client
            .get(&url)
            .timeout(std::time::Duration::from_secs(25))
            .send()
            .await
        {
            Ok(resp) if resp.status().is_success() => {
                let text = resp.text().await.context("读取 Adoptium 响应失败")?;
                match parse_adoptium_assets(&text) {
                    Ok(asset) => return Ok(asset),
                    Err(err) => last_err = Some(err),
                }
            }
            Ok(resp) => {
                last_err = Some(anyhow!("Adoptium 返回 HTTP {}", resp.status()));
            }
            Err(err) => {
                last_err = Some(anyhow!("{err}"));
            }
        }
    }
    Err(last_err.unwrap_or_else(|| anyhow!("无法获取 Java {major} 下载地址")))
}

/// Download, SHA-256 verify, and extract a portable Adoptium Temurin runtime.
pub async fn install_managed_java(
    client: &Client,
    game_root: &Path,
    major: u32,
    task_id: &str,
    callback: ProgressFn,
    cancel: CancelFlag,
) -> Result<JavaInfo> {
    if !matches!(major, 8 | 11 | 17 | 21 | 25) {
        bail!("仅支持自动安装 Java 8 / 11 / 17 / 21 / 25（收到 Java {major}）");
    }
    cancel.check()?;
    (callback)(InstallProgress {
        task_id: task_id.to_string(),
        phase: "resolve".to_string(),
        label: format!("正在获取 Java {major} 下载源"),
        current: 0,
        total: 1,
        bytes_done: 0,
        bytes_total: 0,
        percent: 4.0,
        message: format!("查询 Eclipse Temurin Java {major}"),
    });

    let asset = resolve_adoptium_asset(client, major).await?;
    cancel.check()?;

    let root = runtimes_root(game_root);
    let target_dir = root.join(format!("java-{major}"));
    let archive_path = root.join(format!("java-{major}.zip.part"));
    tokio::fs::create_dir_all(&root).await?;

    // Stream download with resumable Range header if a partial file exists.
    let existing_len = tokio::fs::metadata(&archive_path)
        .await
        .map(|m| m.len())
        .unwrap_or(0);
    let mut request = client.get(&asset.url);
    if existing_len > 0 && (asset.size == 0 || existing_len < asset.size) {
        request = request.header(reqwest::header::RANGE, format!("bytes={existing_len}-"));
    }
    let response = request
        .timeout(std::time::Duration::from_secs(600))
        .send()
        .await
        .context("Java 运行时下载失败")?;
    let status = response.status();
    if !status.is_success() {
        bail!("Java 运行时下载返回 HTTP {status}");
    }
    let resumed = status == reqwest::StatusCode::PARTIAL_CONTENT && existing_len > 0;
    let total_bytes = if asset.size > 0 {
        asset.size
    } else if resumed {
        existing_len + response.content_length().unwrap_or(0)
    } else {
        response.content_length().unwrap_or(0)
    };

    let mut file = if resumed {
        tokio::fs::OpenOptions::new()
            .append(true)
            .open(&archive_path)
            .await?
    } else {
        tokio::fs::File::create(&archive_path).await?
    };
    let mut bytes_done = if resumed { existing_len } else { 0 };
    let mut last_emit = util::now_millis();
    let mut stream = response.bytes_stream();
    while let Some(chunk) = stream.next().await {
        if cancel.is_cancelled() {
            drop(file);
            bail!("{}", crate::download::CANCELLED);
        }
        let chunk = chunk.context("读取 Java 安装包数据流失败")?;
        file.write_all(&chunk).await?;
        bytes_done += chunk.len() as u64;
        let now = util::now_millis();
        if now.saturating_sub(last_emit) >= 140 {
            last_emit = now;
            let pct = if total_bytes > 0 {
                (bytes_done as f64 / total_bytes as f64 * 82.0).clamp(5.0, 86.0)
            } else {
                45.0
            };
            (callback)(InstallProgress {
                task_id: task_id.to_string(),
                phase: "download".to_string(),
                label: format!("正在下载 Java {major}"),
                current: (bytes_done / (1024 * 1024)) as usize,
                total: (total_bytes / (1024 * 1024)).max(1) as usize,
                bytes_done,
                bytes_total: total_bytes,
                percent: pct,
                message: format!("Eclipse Temurin {major} ({})", asset.release_name),
            });
        }
    }
    file.flush().await?;
    drop(file);

    cancel.check()?;
    (callback)(InstallProgress {
        task_id: task_id.to_string(),
        phase: "extract".to_string(),
        label: format!("正在校验并解压 Java {major}"),
        current: 1,
        total: 1,
        bytes_done: total_bytes,
        bytes_total: total_bytes,
        percent: 90.0,
        message: "正在校验 SHA-256 并解压运行时".to_string(),
    });

    let expected_sha = asset.sha256.clone();
    let archive_for_extract = archive_path.clone();
    let target_for_extract = target_dir.clone();
    let extracted_java = tokio::task::spawn_blocking(move || -> Result<JavaInfo> {
        if let Some(expected) = expected_sha.as_deref().filter(|s| s.len() == 64) {
            let mut reader = std::fs::File::open(&archive_for_extract)?;
            let mut hasher = Sha256::new();
            let mut buf = [0u8; 64 * 1024];
            loop {
                let n = reader.read(&mut buf)?;
                if n == 0 {
                    break;
                }
                hasher.update(&buf[..n]);
            }
            let actual = hex::encode(hasher.finalize());
            if !actual.eq_ignore_ascii_case(expected) {
                let _ = std::fs::remove_file(&archive_for_extract);
                bail!("Java {major} 安装包 SHA-256 校验失败，已自动清理损坏文件");
            }
        }

        let staging = target_for_extract.with_extension("staging");
        if staging.exists() {
            let _ = std::fs::remove_dir_all(&staging);
        }
        std::fs::create_dir_all(&staging)?;

        let zip_file = std::fs::File::open(&archive_for_extract)?;
        let mut archive = ZipArchive::new(zip_file).context("Java 归档无法解压")?;
        for i in 0..archive.len() {
            let mut entry = archive.by_index(i)?;
            let raw_name = entry.name().replace('\\', "/");
            // Strip the single top-level Temurin folder (e.g. `jdk-21.0.5+11-jre/`).
            let stripped = raw_name
                .split_once('/')
                .map(|(_, rest)| rest)
                .unwrap_or(&raw_name);
            if stripped.is_empty() {
                continue;
            }
            let rel = Path::new(stripped);
            if !util::is_safe_relative(rel) {
                continue;
            }
            let dest = staging.join(rel);
            if entry.is_dir() {
                std::fs::create_dir_all(&dest)?;
                continue;
            }
            if let Some(parent) = dest.parent() {
                std::fs::create_dir_all(parent)?;
            }
            let mut out = std::fs::File::create(&dest)?;
            std::io::copy(&mut entry, &mut out)?;
        }

        if target_for_extract.exists() {
            let _ = std::fs::remove_dir_all(&target_for_extract);
        }
        std::fs::rename(&staging, &target_for_extract)?;
        let _ = std::fs::remove_file(&archive_for_extract);

        let exe = java::java_path_from_root(&target_for_extract)
            .ok_or_else(|| anyhow!("解压完成但未找到 java.exe"))?;
        let mut info = java::inspect_java(&exe, "托管运行时")
            .ok_or_else(|| anyhow!("托管 Java 校验失败：{}", exe.display()))?;
        info.recommended = true;
        Ok(info)
    })
    .await??;

    (callback)(InstallProgress {
        task_id: task_id.to_string(),
        phase: "done".to_string(),
        label: format!("Java {major} 已就绪"),
        current: 1,
        total: 1,
        bytes_done: total_bytes,
        bytes_total: total_bytes,
        percent: 100.0,
        message: format!("{} ({})", extracted_java.vendor, extracted_java.version),
    });

    Ok(extracted_java)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_adoptium_zip_asset() {
        let sample = r#"[
          {
            "release_name": "jdk-21.0.5+11",
            "binary": {
              "package": {
                "link": "https://github.com/adoptium/temurin21-binaries/releases/download/jdk-21.0.5%2B11/OpenJDK21U-jre_x64_windows_hotspot_21.0.5_11.zip",
                "checksum": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
                "size": 45678901,
                "name": "OpenJDK21U-jre_x64_windows_hotspot_21.0.5_11.zip"
              }
            }
          }
        ]"#;
        let parsed = parse_adoptium_assets(sample).unwrap();
        assert_eq!(parsed.release_name, "jdk-21.0.5+11");
        assert_eq!(parsed.size, 45_678_901);
        assert!(parsed.url.ends_with(".zip"));
        assert_eq!(parsed.sha256.as_deref().map(str::len), Some(64));
    }
}
