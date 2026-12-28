use super::*;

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

#[derive(Debug, Deserialize)]
struct ProjectMeta {
    #[serde(default)]
    title: String,
    #[serde(default)]
    slug: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ModpackInstallResult {
    pub version_id: String,
    pub pack_name: String,
    pub minecraft_version: String,
    pub loader_version: String,
    pub files_installed: usize,
    pub files_skipped: usize,
    pub overrides: usize,
    pub warnings: Vec<String>,
}

fn safe_relative(raw: &str) -> Result<PathBuf> {
    let path = Path::new(raw);
    if path.as_os_str().is_empty() || path.is_absolute() {
        bail!("整合包包含无效文件路径");
    }
    let mut clean = PathBuf::new();
    for component in path.components() {
        match component {
            Component::Normal(part) => {
                let text = part.to_string_lossy();
                if text.is_empty() || text.contains(':') {
                    bail!("整合包包含不安全的文件路径");
                }
                clean.push(part);
            }
            Component::CurDir => {}
            _ => bail!("整合包包含目录穿越路径"),
        }
    }
    if clean.as_os_str().is_empty() {
        bail!("整合包包含空文件路径");
    }
    Ok(clean)
}

fn verify_hashes(bytes: &[u8], hashes: &HashMap<String, String>, name: &str) -> Result<()> {
    let sha1 = hashes.get("sha1");
    let sha512 = hashes.get("sha512");
    if sha1.is_none() && sha512.is_none() {
        bail!("{name} 缺少哈希，拒绝安装");
    }
    if let Some(expected) = sha1 {
        let actual = hex::encode(Sha1::digest(bytes));
        if !actual.eq_ignore_ascii_case(expected) {
            bail!("{name} SHA-1 校验失败");
        }
    }
    if let Some(expected) = sha512 {
        let actual = hex::encode(Sha512::digest(bytes));
        if !actual.eq_ignore_ascii_case(expected) {
            bail!("{name} SHA-512 校验失败");
        }
    }
    Ok(())
}

async fn fetch_project(
    client: &Client,
    source: ContentSource,
    project_id: &str,
) -> Result<ProjectMeta> {
    if !valid_project_ref(project_id) {
        bail!("Modrinth 项目 ID 无效");
    }
    let response = client
        .get(format!(
            "{}/project/{project_id}",
            source.api_base()
        ))
        .timeout(Duration::from_secs(20))
        .send()
        .await
        .context("无法读取整合包信息")?;
    response_json(response, "整合包信息读取失败").await
}

async fn download_bytes(
    client: &Client,
    url: &str,
    limit: u64,
    label: &str,
) -> Result<Vec<u8>> {
    let response = client
        .get(url)
        .timeout(Duration::from_secs(180))
        .send()
        .await
        .with_context(|| format!("下载{label}失败"))?;
    if !response.status().is_success() {
        bail!("下载{label}返回 HTTP {}", response.status());
    }
    if response.content_length().unwrap_or(0) > limit {
        bail!("{label}超过大小限制");
    }
    let bytes = response.bytes().await.context("文件读取失败")?;
    if bytes.len() as u64 > limit {
        bail!("{label}超过大小限制");
    }
    Ok(bytes.to_vec())
}

async fn download_pack_files(
    client: &Client,
    source: ContentSource,
    project_id: &str,
    game_version: &str,
    base_loader: &str,
) -> Result<(MrpackIndex, ProjectMeta, Vec<u8>)> {
    let meta = bounded(
        fetch_project(client, source, project_id),
        "整合包信息",
    )
    .await?;
    let normalized_loader = loader_category(base_loader)?;
    let versions = bounded(
        fetch_versions(client, source, project_id, game_version, normalized_loader),
        "整合包版本列表",
    )
    .await?;
    let pack_version = versions
        .into_iter()
        .next()
        .ok_or_else(|| {
            anyhow!("没有找到适用于 {normalized_loader} {game_version} 的整合包版本")
        })?;
    let file = pack_version
        .files
        .iter()
        .find(|file| file.primary)
        .or_else(|| pack_version.files.first())
        .ok_or_else(|| anyhow!("整合包版本没有可下载文件"))?;
    if file.size > 200 * 1024 * 1024 {
        bail!("整合包文件超过 200 MB");
    }
    let bytes = bounded_secs(
        download_bytes(client, &file.url, 200 * 1024 * 1024, "整合包"),
        180,
        "整合包下载",
    )
    .await?;
    if let Some(expected) = file.hashes.sha1.as_deref() {
        let actual = hex::encode(Sha1::digest(&bytes));
        if !actual.eq_ignore_ascii_case(expected) {
            bail!("整合包文件 SHA-1 校验失败");
        }
    }
    let mut archive = ZipArchive::new(Cursor::new(bytes.as_slice()))
        .context("整合包不是有效的 .mrpack ZIP")?;
    let mut index_text = String::new();
    archive
        .by_name("modrinth.index.json")
        .context("整合包缺少 modrinth.index.json")?
        .read_to_string(&mut index_text)
        .context("整合包索引读取失败")?;
    let index: MrpackIndex = serde_json::from_str(&index_text).context("整合包索引格式无效")?;
    if index.game != "minecraft" {
        bail!("整合包不是 Minecraft 整合包");
    }
    if index.format_version != 0 && index.format_version != 1 {
        bail!("不支持的整合包格式版本：{}", index.format_version);
    }
    if let Some(mc) = index.dependencies.get("minecraft") {
        if mc != game_version {
            bail!("整合包要求 Minecraft {mc}，当前基础版本是 {game_version}");
        }
    }
    // Validate that the modpack's declared loader matches the chosen base instance.
    let expected_loader = if index.dependencies.contains_key("fabric-loader") {
        Some("fabric")
    } else if index.dependencies.contains_key("quilt-loader") {
        Some("quilt")
    } else if index.dependencies.contains_key("neoforge") {
        Some("neoforge")
    } else if index.dependencies.contains_key("forge") {
        Some("forge")
    } else {
        None
    };
    if let Some(required_loader) = expected_loader {
        if !required_loader.eq_ignore_ascii_case(normalized_loader) {
            bail!(
                "该整合包需要 {required_loader} 加载器，当前所选基础实例为 {normalized_loader}"
            );
        }
    }
    Ok((index, meta, bytes))
}

#[allow(clippy::too_many_arguments)]
async fn install_mrpack(
    client: &Client,
    source: ContentSource,
    root: &Path,
    base_version_id: &str,
    base_loader: &str,
    base_game_version: &str,
    base_loader_version: &str,
    project_id: &str,
) -> Result<ModpackInstallResult> {
    let (index, meta, zip_bytes) =
        download_pack_files(client, source, project_id, base_game_version, base_loader).await?;
    let mut warnings = Vec::new();
    let dep_key = match base_loader.to_ascii_lowercase().as_str() {
        "fabric" => "fabric-loader",
        "quilt" => "quilt-loader",
        "neoforge" => "neoforge",
        "forge" => "forge",
        _ => "fabric-loader",
    };
    if let Some(loader) = index.dependencies.get(dep_key) {
        if !base_loader_version.is_empty() && loader != base_loader_version {
            warnings.push(format!(
                "整合包声明 {base_loader} {loader}，当前基础实例使用 {base_loader_version}，已沿用当前加载器"
            ));
        }
    }

    let slug = util::sanitize_component(if meta.slug.trim().is_empty() {
        &meta.title
    } else {
        &meta.slug
    })
    .unwrap_or_else(|| "pack".to_string());
    let mut new_id = format!("pack-{slug}");
    let mut suffix = 2;
    while version::version_json_path(root, &new_id).exists() {
        new_id = format!("pack-{slug}-{suffix}");
        suffix += 1;
    }
    let source = version::version_json_path(root, base_version_id);
    let source_text = tokio::fs::read_to_string(&source)
        .await
        .with_context(|| format!("无法读取基础加载器版本：{}", source.display()))?;
    let mut json: Value = serde_json::from_str(&source_text).context("基础版本配置格式无效")?;
    json["id"] = Value::String(new_id.clone());
    let version_dir = root.join("versions").join(&new_id);
    tokio::fs::create_dir_all(&version_dir).await?;
    util::write_json_atomic(&version_dir.join(format!("{new_id}.json")), &json).await?;
    let game_dir = version_dir.join("game");
    tokio::fs::create_dir_all(game_dir.join("mods")).await?;
    tokio::fs::create_dir_all(game_dir.join("config")).await?;

    let mut result = ModpackInstallResult {
        version_id: new_id.clone(),
        pack_name: if index.name.trim().is_empty() {
            meta.title.clone()
        } else {
            index.name.clone()
        },
        minecraft_version: base_game_version.to_string(),
        loader_version: base_loader_version.to_string(),
        files_installed: 0,
        files_skipped: 0,
        overrides: 0,
        warnings,
    };

    for file in &index.files {
        if file
            .env
            .get("client")
            .map(|value| value.eq_ignore_ascii_case("unsupported"))
            .unwrap_or(false)
        {
            result.files_skipped += 1;
            continue;
        }
        let relative = match safe_relative(&file.path) {
            Ok(path) => path,
            Err(err) => {
                result
                    .warnings
                    .push(format!("跳过不安全路径 {}：{err}", file.path));
                continue;
            }
        };
        let dest = game_dir.join(&relative);
        if tokio::fs::try_exists(&dest).await.unwrap_or(false) {
            if let Ok(existing) = tokio::fs::read(&dest).await {
                if verify_hashes(&existing, &file.hashes, &file.path).is_ok() {
                    result.files_skipped += 1;
                    continue;
                }
            }
            result
                .warnings
                .push(format!("{} 已存在但内容不同，已保留现有文件", file.path));
            continue;
        }
        if file.file_size > MAX_FILE_BYTES {
            result
                .warnings
                .push(format!("{} 超过大小限制，已跳过", file.path));
            continue;
        }
        let mut downloaded = None;
        for url in &file.downloads {
            match bounded_secs(
                download_bytes(client, url, MAX_FILE_BYTES, &file.path),
                180,
                "整合包文件下载",
            )
            .await
            {
                Ok(bytes) => {
                    downloaded = Some(bytes);
                    break;
                }
                Err(err) => result.warnings.push(format!("{} 下载失败：{err}", file.path)),
            }
        }
        let Some(bytes) = downloaded else {
            continue;
        };
        if file.file_size > 0 && bytes.len() as u64 != file.file_size {
            result
                .warnings
                .push(format!("{} 文件大小不匹配，已跳过", file.path));
            continue;
        }
        if let Err(err) = verify_hashes(&bytes, &file.hashes, &file.path) {
            result.warnings.push(format!("{err}，已跳过"));
            continue;
        }
        if let Some(parent) = dest.parent() {
            tokio::fs::create_dir_all(parent).await?;
        }
        let part = dest.with_file_name(format!(
            "{}.part",
            dest.file_name().and_then(|value| value.to_str()).unwrap_or("file")
        ));
        tokio::fs::write(&part, &bytes).await?;
        tokio::fs::rename(&part, &dest).await?;
        result.files_installed += 1;
    }

    let mut archive =
        ZipArchive::new(Cursor::new(zip_bytes.as_slice())).context("整合包 ZIP 读取失败")?;
    for index in 0..archive.len() {
        let mut entry = archive.by_index(index)?;
        let raw_name = entry.name().to_string();
        let relative = if let Some(rest) = raw_name.strip_prefix("overrides/") {
            rest
        } else if let Some(rest) = raw_name.strip_prefix("client-overrides/") {
            rest
        } else {
            continue;
        };
        if relative.is_empty() || entry.is_dir() {
            continue;
        }
        let path = match safe_relative(relative) {
            Ok(path) => path,
            Err(err) => {
                result
                    .warnings
                    .push(format!("跳过覆盖文件 {raw_name}：{err}"));
                continue;
            }
        };
        if entry.size() > 50 * 1024 * 1024 {
            result
                .warnings
                .push(format!("覆盖文件 {raw_name} 超过大小限制"));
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

    if result.files_installed == 0 && index.files.iter().any(|file| {
        !file
            .env
            .get("client")
            .map(|value| value.eq_ignore_ascii_case("unsupported"))
            .unwrap_or(false)
    }) {
        result
            .warnings
            .push("没有成功安装任何整合包文件，请检查网络和 Modrinth 状态".to_string());
    }
    Ok(result)
}

pub async fn install_latest_modpack(
    client: &Client,
    source: ContentSource,
    project_id: &str,
    base_version_id: &str,
    root: &Path,
) -> Result<ModpackInstallResult> {
    let versions = version::scan_versions(root).context("无法扫描已安装版本")?;
    let base = versions
        .iter()
        .find(|version| version.id == base_version_id)
        .ok_or_else(|| anyhow!("目标基础实例不存在"))?;
    let loader = base.loader.to_ascii_lowercase();
    if !matches!(loader.as_str(), "fabric" | "quilt" | "forge" | "neoforge") {
        bail!("整合包需要已安装加载器（Fabric / Quilt / Forge / NeoForge）的基础实例");
    }
    let game_version = base
        .inherits_from
        .clone()
        .unwrap_or_else(|| base.id.clone());
    let loader_version = base.loader_version.clone().unwrap_or_default();
    install_mrpack(
        client,
        source,
        root,
        base_version_id,
        &loader,
        &game_version,
        &loader_version,
        project_id,
    )
    .await
}

/// Reject absolute paths and path traversal for a mod file destination.
pub fn mods_directory(game_dir: &Path) -> PathBuf {
    game_dir.join("mods")
}

/// Look up installed jars by SHA-1 on Modrinth and return newer compatible
/// versions. This deliberately does not modify the mods directory.
pub async fn check_updates(
    client: &Client,
    source: ContentSource,
    mods_dir: &Path,
    game_version: &str,
    loader: &str,
) -> Result<Vec<ModUpdateInfo>> {
    let installed = crate::mods::list_mods(
        mods_dir
            .parent()
            .ok_or_else(|| anyhow!("模组目录无效"))?,
    )?;
    let mut by_hash: HashMap<String, crate::model::ModInfo> = HashMap::new();
    for item in installed {
        let path = Path::new(&item.path);
        if !path.is_file() {
            continue;
        }
        let bytes = match tokio::fs::read(path).await {
            Ok(bytes) if bytes.len() as u64 <= MAX_FILE_BYTES => bytes,
            _ => continue,
        };
        by_hash.insert(hex::encode(Sha1::digest(&bytes)), item);
    }
    if by_hash.is_empty() {
        return Ok(Vec::new());
    }

    let hashes: Vec<String> = by_hash.keys().cloned().collect();
    let mut current_versions: HashMap<String, ApiVersion> = HashMap::new();
    for chunk in hashes.chunks(100) {
        let response = client
            .post(format!("{}/version_files", source.api_base()))
            .json(&json!({
                "hashes": chunk,
                "algorithm": "sha1",
            }))
            .timeout(Duration::from_secs(25))
            .send()
            .await
            .context("无法检查模组更新")?;
        let page: HashMap<String, ApiVersion> =
            response_json(response, "模组更新检查失败").await?;
        current_versions.extend(page);
    }

    let candidates: Vec<(crate::model::ModInfo, ApiVersion)> = current_versions
        .into_iter()
        .filter_map(|(hash, version)| {
            by_hash
                .get(&hash)
                .cloned()
                .map(|info| (info, version))
        })
        .collect();

    let updates = futures_util::stream::iter(candidates.into_iter().map(
        |(info, current)| async move {
            let versions = fetch_versions(
                client,
                source,
                &current.project_id,
                game_version,
                loader,
            )
            .await
            .ok()?;
            let latest = versions.into_iter().next()?;
            if latest.id == current.id {
                return None;
            }
            Some(ModUpdateInfo {
                file_name: info.file_name,
                name: info.name,
                current_version: current.version_number,
                latest_version: latest.version_number,
                latest_version_id: latest.id,
                project_id: current.project_id,
            })
        },
    ))
    .buffer_unordered(4)
    .filter_map(|value| async move { value })
    .collect::<Vec<_>>()
    .await;

    let mut updates = updates;
    updates.sort_by_key(|update| update.name.to_lowercase());
    Ok(updates)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn maps_supported_loaders() {
        assert_eq!(loader_category("fabric").unwrap(), "fabric");
        assert_eq!(loader_category("NeoForge").unwrap(), "neoforge");
        assert!(loader_category("vanilla").is_err());
    }

    #[test]
    fn rejects_unsafe_mod_file_names() {
        assert!(safe_file_name("sodium.jar").is_ok());
        assert!(safe_file_name("../evil.jar").is_err());
        assert!(safe_file_name("folder/evil.jar").is_err());
    }

    #[test]
    fn parses_mrpack_index_and_rejects_unsafe_paths() {
        let index: MrpackIndex = serde_json::from_value(json!({
            "formatVersion": 1,
            "game": "minecraft",
            "versionId": "1.0.0",
            "name": "Test Pack",
            "files": [{
                "path": "mods/test.jar",
                "hashes": { "sha1": "abc" },
                "downloads": ["https://example.invalid/test.jar"],
                "fileSize": 3
            }],
            "dependencies": { "minecraft": "1.21.1", "fabric-loader": "0.16.9" }
        }))
        .unwrap();
        assert_eq!(index.format_version, 1);
        assert_eq!(index.dependencies.get("minecraft").map(String::as_str), Some("1.21.1"));
        assert_eq!(safe_relative(&index.files[0].path).unwrap(), PathBuf::from("mods/test.jar"));
        assert!(safe_relative("../escape.jar").is_err());
        assert!(safe_relative("C:/escape.jar").is_err());
    }
}

