//! Local `.mrpack` modpack import and instance export.
//!
//! - `import_local_mrpack`: reads a local Modrinth `.mrpack` archive, matches or
//!   installs its Minecraft + loader base profile, concurrently fetches declared
//!   files with SHA-1 / SHA-512 verification, and safely extracts `overrides/`
//!   and `client-overrides/` into an isolated instance.
//! - `export_instance_mrpack`: packages an installed instance's loader metadata,
//!   mods, config, resourcepacks, shaderpacks, and `options.txt` into a standard
//!   shareable `.mrpack` archive (excluding personal worlds and logs).

use crate::download::{self, CancelFlag, DownloadOptions, DownloadSource};
use crate::modrinth::ModpackInstallResult;
use crate::{util, version};
use anyhow::{anyhow, bail, Context, Result};
use futures_util::StreamExt;
use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha1::{Digest, Sha1};
use sha2::Sha512;
use std::collections::HashMap;
use std::fs::File;
use std::io::{Cursor, Read, Write};
use std::path::{Component, Path, PathBuf};
use std::time::Duration;
use walkdir::WalkDir;
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipArchive, ZipWriter};

const MAX_MRPACK_BYTES: u64 = 512 * 1024 * 1024;
const MAX_SINGLE_FILE_BYTES: u64 = 200 * 1024 * 1024;
const MAX_OVERRIDE_BYTES: u64 = 64 * 1024 * 1024;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModpackExportResult {
    pub output_path: String,
    pub pack_name: String,
    pub file_count: usize,
    pub total_bytes: u64,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct MrpackIndex {
    #[serde(default)]
    format_version: u32,
    #[serde(default)]
    game: String,
    #[serde(default)]
    name: String,
    #[serde(default)]
    files: Vec<MrpackFile>,
    #[serde(default)]
    dependencies: HashMap<String, String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct MrpackFile {
    path: String,
    #[serde(default)]
    hashes: HashMap<String, String>,
    #[serde(default)]
    env: HashMap<String, String>,
    #[serde(default)]
    downloads: Vec<String>,
    #[serde(default)]
    file_size: u64,
}

fn safe_relative(raw: &str) -> Result<PathBuf> {
    let normalized = raw.replace('\\', "/");
    let path = Path::new(&normalized);
    if path.is_absolute() {
        bail!("禁止绝对路径：{raw}");
    }
    let mut clean = PathBuf::new();
    for component in path.components() {
        match component {
            Component::Normal(part) => clean.push(part),
            Component::CurDir => {}
            Component::ParentDir | Component::RootDir | Component::Prefix(_) => {
                bail!("禁止路径穿越：{raw}");
            }
        }
    }
    if clean.as_os_str().is_empty() {
        bail!("路径为空");
    }
    Ok(clean)
}

fn verify_hashes(bytes: &[u8], hashes: &HashMap<String, String>, label: &str) -> Result<()> {
    if let Some(expected) = hashes.get("sha512").filter(|v| !v.is_empty()) {
        let actual = hex::encode(Sha512::digest(bytes));
        if !actual.eq_ignore_ascii_case(expected) {
            bail!("{label} SHA-512 校验失败");
        }
    }
    if let Some(expected) = hashes.get("sha1").filter(|v| !v.is_empty()) {
        let actual = hex::encode(Sha1::digest(bytes));
        if !actual.eq_ignore_ascii_case(expected) {
            bail!("{label} SHA-1 校验失败");
        }
    }
    Ok(())
}

fn detect_loader(deps: &HashMap<String, String>) -> (&'static str, String) {
    if let Some(v) = deps.get("fabric-loader") {
        ("fabric", v.clone())
    } else if let Some(v) = deps.get("quilt-loader") {
        ("quilt", v.clone())
    } else if let Some(v) = deps.get("neoforge") {
        ("neoforge", v.clone())
    } else if let Some(v) = deps.get("forge") {
        ("forge", v.clone())
    } else {
        ("vanilla", String::new())
    }
}

async fn download_bounded(client: &Client, url: &str, label: &str) -> Result<Vec<u8>> {
    let response = client
        .get(url)
        .timeout(Duration::from_secs(120))
        .send()
        .await
        .with_context(|| format!("下载 {label} 失败"))?;
    if !response.status().is_success() {
        bail!("下载 {label} 返回 HTTP {}", response.status());
    }
    if let Some(len) = response.content_length() {
        if len > MAX_SINGLE_FILE_BYTES {
            bail!("{label} 超过大小限制");
        }
    }
    let mut bytes = Vec::new();
    let mut stream = response.bytes_stream();
    while let Some(chunk) = stream.next().await {
        let chunk = chunk.with_context(|| format!("读取 {label} 数据流失败"))?;
        if bytes.len() as u64 + chunk.len() as u64 > MAX_SINGLE_FILE_BYTES {
            bail!("{label} 超过大小限制");
        }
        bytes.extend_from_slice(&chunk);
    }
    Ok(bytes)
}

/// Import a local `.mrpack` archive into a new isolated Minecraft instance.
pub async fn import_local_mrpack(
    client: &Client,
    root: &Path,
    mrpack_path: &Path,
    download_source: DownloadSource,
    custom_name: Option<&str>,
) -> Result<ModpackInstallResult> {
    if !mrpack_path.is_file() {
        bail!("找不到指定的整合包文件：{}", mrpack_path.display());
    }
    let file_len = tokio::fs::metadata(mrpack_path)
        .await
        .context("无法读取整合包文件信息")?
        .len();
    if file_len > MAX_MRPACK_BYTES {
        bail!("整合包文件超过 512 MB 限制");
    }
    let zip_bytes = tokio::fs::read(mrpack_path)
        .await
        .with_context(|| format!("无法读取整合包：{}", mrpack_path.display()))?;

    let index: MrpackIndex = {
        let mut archive = ZipArchive::new(Cursor::new(zip_bytes.as_slice()))
            .context("文件不是有效的 .mrpack 压缩包")?;
        let mut index_text = String::new();
        archive
            .by_name("modrinth.index.json")
            .context("整合包缺少 modrinth.index.json（当前支持标准 .mrpack 格式）")?
            .read_to_string(&mut index_text)
            .context("无法读取 modrinth.index.json")?;
        serde_json::from_str(&index_text).context("modrinth.index.json 格式无效")?
    };

    if index.game != "minecraft" {
        bail!("整合包不是 Minecraft 整合包");
    }
    if index.format_version != 0 && index.format_version != 1 {
        bail!("不支持的 .mrpack 格式版本：{}", index.format_version);
    }
    let mc_version = index
        .dependencies
        .get("minecraft")
        .cloned()
        .filter(|v| !v.trim().is_empty())
        .ok_or_else(|| anyhow!("整合包缺少 minecraft 版本声明"))?;
    let (loader, loader_version) = detect_loader(&index.dependencies);

    let mut warnings = Vec::new();
    let versions = version::scan_versions(root).unwrap_or_default();
    let matched_base = versions.iter().find(|item| {
        let item_mc = item.inherits_from.as_deref().unwrap_or(&item.id);
        item_mc == mc_version && item.loader.eq_ignore_ascii_case(loader)
    });

    let base_version_id = if let Some(base) = matched_base {
        if !loader_version.is_empty()
            && base
                .loader_version
                .as_deref()
                .map(|v| v != loader_version)
                .unwrap_or(false)
        {
            warnings.push(format!(
                "整合包声明 {loader} {loader_version}，已复用本机已安装的 {}，如遇兼容问题可重新安装对应加载器版本",
                base.id
            ));
        }
        base.id.clone()
    } else {
        let options = DownloadOptions {
            source: download_source,
            concurrency: 12,
            include_assets: true,
        };
        let cancel = CancelFlag::new();
        match loader {
            "vanilla" => {
                download::install_version(
                    client,
                    root,
                    &mc_version,
                    &options,
                    "mrpack-base",
                    download::noop_progress(),
                    cancel,
                )
                .await?;
                mc_version.clone()
            }
            "fabric" => {
                let res = download::install_fabric_version(
                    client,
                    root,
                    &mc_version,
                    (!loader_version.is_empty()).then_some(loader_version.as_str()),
                    &options,
                    "mrpack-base",
                    download::noop_progress(),
                    cancel,
                )
                .await?;
                res.version_id
            }
            "quilt" => {
                let res = download::install_quilt_version(
                    client,
                    root,
                    &mc_version,
                    (!loader_version.is_empty()).then_some(loader_version.as_str()),
                    &options,
                    "mrpack-base",
                    download::noop_progress(),
                    cancel,
                )
                .await?;
                res.version_id
            }
            "forge" | "neoforge" => {
                if !version::version_json_path(root, &mc_version).exists() {
                    download::install_version(
                        client,
                        root,
                        &mc_version,
                        &options,
                        "mrpack-base",
                        download::noop_progress(),
                        cancel.clone(),
                    )
                    .await?;
                }
                let root_for_java = root.to_path_buf();
                let javas = tokio::task::spawn_blocking(move || {
                    crate::java::discover_java(&root_for_java, None)
                })
                .await
                .context("扫描本机 Java 失败")?;
                let installer_java = javas
                    .iter()
                    .find(|j| j.major == 21)
                    .or_else(|| javas.iter().find(|j| j.major == 17))
                    .or_else(|| javas.iter().find(|j| j.major >= 17))
                    .map(|j| PathBuf::from(&j.path))
                    .ok_or_else(|| {
                        anyhow!(
                            "整合包需要自动安装 {loader} {loader_version}，但未找到 Java 17+，请先在「设置 → Java」一键安装托管运行时"
                        )
                    })?;
                let preferred = (!loader_version.is_empty()).then_some(loader_version.as_str());
                let res = if loader == "forge" {
                    crate::loader_install::install_forge(
                        client,
                        root,
                        &mc_version,
                        &installer_java,
                        download_source,
                        preferred,
                        cancel,
                    )
                    .await?
                } else {
                    crate::loader_install::install_neoforge(
                        client,
                        root,
                        &mc_version,
                        &installer_java,
                        download_source,
                        preferred,
                        cancel,
                    )
                    .await?
                };
                res.version_id
            }
            other => {
                bail!("暂不支持 {other} 加载器的本地整合包自动安装");
            }
        }
    };

    let raw_name = custom_name
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .or_else(|| {
            let trimmed = index.name.trim();
            (!trimmed.is_empty()).then_some(trimmed)
        })
        .or_else(|| mrpack_path.file_stem().and_then(|s| s.to_str()))
        .unwrap_or("modpack");
    let slug = util::sanitize_component(raw_name).unwrap_or_else(|| "pack".to_string());
    let mut new_id = format!("pack-{slug}");
    let mut suffix = 2u32;
    while version::version_json_path(root, &new_id).exists() {
        new_id = format!("pack-{slug}-{suffix}");
        suffix += 1;
    }

    let source_json_path = version::version_json_path(root, &base_version_id);
    let source_text = tokio::fs::read_to_string(&source_json_path)
        .await
        .with_context(|| format!("无法读取基础版本配置：{}", source_json_path.display()))?;
    let mut profile_json: Value =
        serde_json::from_str(&source_text).context("基础版本 JSON 无效")?;
    profile_json["id"] = Value::String(new_id.clone());
    // Copy jar reference when basing off a vanilla profile without inheritsFrom.
    if profile_json.get("inheritsFrom").is_none() && profile_json.get("jar").is_none() {
        profile_json["jar"] = Value::String(base_version_id.clone());
    }

    let version_dir = root.join("versions").join(&new_id);
    tokio::fs::create_dir_all(&version_dir).await?;
    util::write_json_atomic(&version_dir.join(format!("{new_id}.json")), &profile_json).await?;
    let game_dir = version_dir.join("game");
    tokio::fs::create_dir_all(game_dir.join("mods")).await?;
    tokio::fs::create_dir_all(game_dir.join("config")).await?;

    let mut result = ModpackInstallResult {
        version_id: new_id,
        pack_name: raw_name.to_string(),
        minecraft_version: mc_version,
        loader_version,
        files_installed: 0,
        files_skipped: 0,
        overrides: 0,
        warnings,
    };

    // Fetch manifest files concurrently (bounded to 6 connections).
    let file_tasks = index.files.into_iter().map(|file| {
        let client = client.clone();
        let game_dir = game_dir.clone();
        async move {
            if file
                .env
                .get("client")
                .map(|v| v.eq_ignore_ascii_case("unsupported"))
                .unwrap_or(false)
            {
                return (0usize, 1usize, None::<String>);
            }
            let relative = match safe_relative(&file.path) {
                Ok(path) => path,
                Err(err) => return (0, 0, Some(format!("跳过不安全路径 {}：{err}", file.path))),
            };
            let dest = game_dir.join(&relative);
            if file.file_size > MAX_SINGLE_FILE_BYTES {
                return (0, 0, Some(format!("{} 超过大小限制，已跳过", file.path)));
            }
            let mut downloaded = None;
            let mut last_err = None;
            for url in &file.downloads {
                match download_bounded(&client, url, &file.path).await {
                    Ok(bytes) => {
                        downloaded = Some(bytes);
                        break;
                    }
                    Err(err) => last_err = Some(err.to_string()),
                }
            }
            let Some(bytes) = downloaded else {
                return (
                    0,
                    0,
                    Some(format!(
                        "{} 下载失败：{}",
                        file.path,
                        last_err.unwrap_or_else(|| "无可用下载地址".to_string())
                    )),
                );
            };
            if file.file_size > 0 && bytes.len() as u64 != file.file_size {
                return (0, 0, Some(format!("{} 文件大小不匹配，已跳过", file.path)));
            }
            if let Err(err) = verify_hashes(&bytes, &file.hashes, &file.path) {
                return (0, 0, Some(format!("{err}，已跳过")));
            }
            if let Some(parent) = dest.parent() {
                if let Err(err) = tokio::fs::create_dir_all(parent).await {
                    return (0, 0, Some(format!("创建目录失败：{err}")));
                }
            }
            let part = dest.with_file_name(format!(
                "{}.part",
                dest.file_name().and_then(|s| s.to_str()).unwrap_or("file")
            ));
            if let Err(err) = tokio::fs::write(&part, &bytes).await {
                return (0, 0, Some(format!("写入 {} 失败：{err}", file.path)));
            }
            if let Err(err) = tokio::fs::rename(&part, &dest).await {
                let _ = tokio::fs::remove_file(&part).await;
                return (0, 0, Some(format!("保存 {} 失败：{err}", file.path)));
            }
            (1, 0, None)
        }
    });

    let outcomes = futures_util::stream::iter(file_tasks)
        .buffer_unordered(6)
        .collect::<Vec<_>>()
        .await;
    for (installed, skipped, warn) in outcomes {
        result.files_installed += installed;
        result.files_skipped += skipped;
        if let Some(w) = warn {
            result.warnings.push(w);
        }
    }

    // Extract overrides/ and client-overrides/ safely.
    let mut archive =
        ZipArchive::new(Cursor::new(zip_bytes.as_slice())).context("整合包 ZIP 读取失败")?;
    for i in 0..archive.len() {
        let mut entry = archive.by_index(i)?;
        let raw_entry_name = entry.name().to_string();
        let relative = if let Some(rest) = raw_entry_name.strip_prefix("overrides/") {
            rest
        } else if let Some(rest) = raw_entry_name.strip_prefix("client-overrides/") {
            rest
        } else {
            continue;
        };
        if relative.is_empty() || entry.is_dir() {
            continue;
        }
        let path = match safe_relative(relative) {
            Ok(p) => p,
            Err(err) => {
                result
                    .warnings
                    .push(format!("跳过不安全覆盖文件 {raw_entry_name}：{err}"));
                continue;
            }
        };
        if entry.size() > MAX_OVERRIDE_BYTES {
            result
                .warnings
                .push(format!("覆盖文件 {raw_entry_name} 超过大小限制，已跳过"));
            continue;
        }
        let mut bytes = Vec::new();
        entry.read_to_end(&mut bytes)?;
        let dest = game_dir.join(path);
        if let Some(parent) = dest.parent() {
            std::fs::create_dir_all(parent)?;
        }
        std::fs::write(&dest, bytes)?;
        result.overrides += 1;
    }

    Ok(result)
}

/// Export an installed instance into a shareable standard `.mrpack` archive.
/// Includes `mods/`, `config/`, `resourcepacks/`, `shaderpacks/`, and `options.txt`;
/// deliberately excludes `saves/`, `logs/`, and `crash-reports/`.
pub fn export_instance_mrpack(
    root: &Path,
    version_id: &str,
    game_dir: &Path,
    output_path: &Path,
    pack_name: Option<&str>,
    pack_version: Option<&str>,
) -> Result<ModpackExportResult> {
    let versions = version::scan_versions(root).context("无法扫描本地版本")?;
    let summary = versions
        .iter()
        .find(|v| v.id == version_id)
        .ok_or_else(|| anyhow!("找不到要导出的实例：{version_id}"))?;

    let mc_version = summary
        .inherits_from
        .clone()
        .unwrap_or_else(|| summary.id.clone());
    let mut dependencies = serde_json::Map::new();
    dependencies.insert("minecraft".to_string(), Value::String(mc_version));
    let loader_lower = summary.loader.to_ascii_lowercase();
    if let Some(lv) = summary
        .loader_version
        .as_deref()
        .filter(|s| !s.trim().is_empty())
    {
        let key = match loader_lower.as_str() {
            "fabric" => Some("fabric-loader"),
            "quilt" => Some("quilt-loader"),
            "neoforge" => Some("neoforge"),
            "forge" => Some("forge"),
            _ => None,
        };
        if let Some(dep_key) = key {
            dependencies.insert(dep_key.to_string(), Value::String(lv.to_string()));
        }
    }

    let final_name = pack_name
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(&summary.display_name)
        .to_string();
    let final_version = pack_version
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("1.0.0")
        .to_string();

    if let Some(parent) = output_path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let part_path = output_path.with_extension("mrpack.part");
    let file = File::create(&part_path)
        .with_context(|| format!("无法创建导出文件：{}", part_path.display()))?;
    let mut zip = ZipWriter::new(file);
    let options = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);

    let index_json = json!({
        "formatVersion": 1,
        "game": "minecraft",
        "versionId": final_version,
        "name": final_name,
        "summary": format!("由 CreeperCore 导出的实例整合包（{}）", summary.id),
        "files": [],
        "dependencies": dependencies,
    });
    zip.start_file("modrinth.index.json", options)?;
    zip.write_all(serde_json::to_string_pretty(&index_json)?.as_bytes())?;

    let mut file_count = 0usize;
    let mut total_bytes = 0u64;

    let include_dirs = ["mods", "config", "resourcepacks", "shaderpacks"];
    for folder in include_dirs {
        let dir = game_dir.join(folder);
        if !dir.is_dir() {
            continue;
        }
        for entry in WalkDir::new(&dir).into_iter().filter_map(|e| e.ok()) {
            let path = entry.path();
            if !path.is_file() {
                continue;
            }
            // Skip temporary partial downloads and disabled mods.
            if let Some(name) = path.file_name().and_then(|s| s.to_str()) {
                if name.ends_with(".part") || name.ends_with(".tmp") {
                    continue;
                }
            }
            let rel = path
                .strip_prefix(game_dir)
                .with_context(|| format!("无法计算相对路径：{}", path.display()))?;
            let rel_posix = rel.to_string_lossy().replace('\\', "/");
            let entry_name = format!("overrides/{rel_posix}");
            let bytes = std::fs::read(path)
                .with_context(|| format!("无法读取文件：{}", path.display()))?;
            total_bytes += bytes.len() as u64;
            file_count += 1;
            zip.start_file(&entry_name, options)?;
            zip.write_all(&bytes)?;
        }
    }

    let options_txt = game_dir.join("options.txt");
    if options_txt.is_file() {
        let bytes = std::fs::read(&options_txt)?;
        total_bytes += bytes.len() as u64;
        file_count += 1;
        zip.start_file("overrides/options.txt", options)?;
        zip.write_all(&bytes)?;
    }

    zip.finish()?;
    if output_path.exists() {
        let _ = std::fs::remove_file(output_path);
    }
    std::fs::rename(&part_path, output_path)
        .with_context(|| format!("无法写入导出文件：{}", output_path.display()))?;

    Ok(ModpackExportResult {
        output_path: output_path.to_string_lossy().to_string(),
        pack_name: final_name,
        file_count,
        total_bytes,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn round_trips_export_and_import_local_mrpack() {
        let temp = tempfile::tempdir().unwrap();
        let root = temp.path();
        let ver_dir = root.join("versions").join("1.21.1");
        let game_dir = ver_dir.join("game");
        std::fs::create_dir_all(game_dir.join("mods")).unwrap();
        std::fs::create_dir_all(game_dir.join("config")).unwrap();
        std::fs::create_dir_all(game_dir.join("saves").join("MyWorld")).unwrap();

        std::fs::write(
            ver_dir.join("1.21.1.json"),
            serde_json::to_string(&json!({
                "id": "1.21.1",
                "type": "release",
                "mainClass": "net.minecraft.client.main.Main",
                "libraries": []
            }))
            .unwrap(),
        )
        .unwrap();
        std::fs::write(ver_dir.join("1.21.1.jar"), b"fake-jar").unwrap();
        std::fs::write(game_dir.join("mods").join("demo.jar"), b"mod-bytes").unwrap();
        std::fs::write(game_dir.join("config").join("demo.toml"), b"key = true").unwrap();
        std::fs::write(game_dir.join("saves").join("MyWorld").join("level.dat"), b"secret").unwrap();

        let mrpack = root.join("exported.mrpack");
        let exported = export_instance_mrpack(
            root,
            "1.21.1",
            &game_dir,
            &mrpack,
            Some("My Custom Pack"),
            Some("1.0.0"),
        )
        .unwrap();
        assert_eq!(exported.file_count, 2);
        assert!(mrpack.is_file());

        let client = Client::new();
        let imported = import_local_mrpack(
            &client,
            root,
            &mrpack,
            DownloadSource::Official,
            Some("Imported Pack"),
        )
        .await
        .unwrap();
        assert_eq!(imported.minecraft_version, "1.21.1");
        assert_eq!(imported.overrides, 2);

        let imported_game = root.join("versions").join(&imported.version_id).join("game");
        assert_eq!(
            std::fs::read(imported_game.join("mods").join("demo.jar")).unwrap(),
            b"mod-bytes"
        );
        assert_eq!(
            std::fs::read(imported_game.join("config").join("demo.toml")).unwrap(),
            b"key = true"
        );
        // Personal saves must never be leaked into exported packs.
        assert!(!imported_game.join("saves").join("MyWorld").exists());
    }

    #[test]
    fn rejects_zip_slip_paths_in_modpack() {
        assert!(safe_relative("../evil.jar").is_err());
        assert!(safe_relative("mods/../../evil.jar").is_err());
        assert!(safe_relative("/etc/passwd").is_err());
        assert_eq!(
            safe_relative("config\\sodium.json").unwrap(),
            PathBuf::from("config/sodium.json")
        );
    }
}
