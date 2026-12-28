use super::*;

#[derive(Debug, Clone, Deserialize)]
pub(super) struct AssetObject {
    pub(super) hash: String,
    pub(super) size: u64,
}

#[derive(Debug, Clone, Deserialize, Default)]
pub(super) struct AssetIndex {
    #[serde(default)]
    pub(super) objects: HashMap<String, AssetObject>,
    #[serde(default, rename = "virtual")]
    pub(super) r#virtual: bool,
    #[serde(default)]
    pub(super) map_to_resources: bool,
}

pub fn assets_index_path(root: &Path, id: &str) -> PathBuf {
    root.join("assets")
        .join("indexes")
        .join(format!("{id}.json"))
}

pub(super) fn asset_object_path(root: &Path, hash: &str) -> PathBuf {
    root.join("assets")
        .join("objects")
        .join(&hash[..2])
        .join(hash)
}

pub(super) async fn asset_object_ok(path: &Path, expected_size: u64) -> bool {
    tokio::fs::metadata(path)
        .await
        .map(|m| m.is_file() && m.len() == expected_size)
        .unwrap_or(false)
}

pub(super) async fn ensure_asset_index(
    client: &reqwest::Client,
    root: &Path,
    index_ref: &AssetIndexRef,
    options: &DownloadOptions,
    task_id: &str,
    callback: ProgressFn,
    cancel: CancelFlag,
) -> Result<AssetIndex> {
    let path = assets_index_path(root, &index_ref.id);
    if path.exists() {
        if let Ok(raw) = tokio::fs::read(&path).await {
            if let Ok(index) = serde_json::from_slice::<AssetIndex>(&raw) {
                if index_ref
                    .sha1
                    .as_deref()
                    .map(|expected| {
                        expected.len() != 40
                            || hex::encode(Sha1::digest(&raw)).eq_ignore_ascii_case(expected)
                    })
                    .unwrap_or(true)
                {
                    return Ok(index);
                }
            }
        }
    }
    let bytes = fetch_bytes(client, options.source, &index_ref.url, &cancel).await?;
    if let Some(expected) = index_ref.sha1.as_deref().filter(|s| s.len() == 40) {
        if !hex::encode(Sha1::digest(&bytes)).eq_ignore_ascii_case(expected) {
            bail!("资源索引校验失败");
        }
    }
    let index: AssetIndex = serde_json::from_slice(&bytes).context("资源索引格式无效")?;
    if let Some(parent) = path.parent() {
        tokio::fs::create_dir_all(parent).await?;
    }
    tokio::fs::write(&path, &bytes).await?;
    let _ = callback;
    let _ = task_id;
    Ok(index)
}

pub(super) async fn materialize_legacy_assets(root: &Path, id: &str, index: &AssetIndex) -> Result<()> {
    let base = if index.map_to_resources {
        root.join("resources")
    } else {
        root.join("assets").join("virtual").join(id)
    };
    for (name, object) in &index.objects {
        let source = asset_object_path(root, &object.hash);
        if !source.exists() {
            continue;
        }
        let target = base.join(name);
        if let Some(parent) = target.parent() {
            tokio::fs::create_dir_all(parent).await?;
        }
        if target.exists() {
            continue;
        }
        if tokio::fs::hard_link(&source, &target).await.is_err() {
            let _ = tokio::fs::copy(&source, &target).await;
        }
    }
    Ok(())
}

/// Install Fabric Loader (latest stable) for an already-installed game version.
pub async fn install_fabric(
    client: &reqwest::Client,
    root: &Path,
    game_version: &str,
    options: &DownloadOptions,
    task_id: &str,
    callback: ProgressFn,
    cancel: CancelFlag,
) -> Result<FabricInstallResult> {
    install_fabric_version(client, root, game_version, None, options, task_id, callback, cancel)
        .await
}

#[allow(clippy::too_many_arguments)]
pub async fn install_fabric_version(
    client: &reqwest::Client,
    root: &Path,
    game_version: &str,
    preferred_loader: Option<&str>,
    options: &DownloadOptions,
    task_id: &str,
    callback: ProgressFn,
    cancel: CancelFlag,
) -> Result<FabricInstallResult> {
    let started = Instant::now();
    if !version::version_json_path(root, game_version).exists() {
        let report = install_version(
            client,
            root,
            game_version,
            options,
            task_id,
            callback.clone(),
            cancel.clone(),
        )
        .await?;
        let _ = report;
    }
    let loader = match preferred_loader.map(str::trim).filter(|v| !v.is_empty()) {
        Some(v) => v.to_string(),
        None => {
            let loaders = fetch_fabric_loaders(client, game_version, options.source)
                .await
                .context("无法获取 Fabric 加载器版本")?;
            loaders
                .iter()
                .find(|l| l.stable)
                .or_else(|| loaders.first())
                .ok_or_else(|| anyhow!("没有可用的 Fabric 加载器"))?
                .version
                .clone()
        }
    };
    let (fabric_id, profile) =
        fetch_fabric_profile(client, game_version, &loader, options.source).await?;
    if !profile
        .inherits_from
        .as_deref()
        .map(|parent| version::version_json_path(root, parent).exists())
        .unwrap_or(false)
    {
        bail!("Fabric 配置的父版本尚未安装");
    }
    let path = version::version_json_path(root, &fabric_id);
    util::write_json_atomic(&path, &profile).await?;
    let resolved = version::resolve_version(root, &fabric_id)?;
    (callback)(InstallProgress {
        task_id: task_id.to_string(),
        phase: "libraries".to_string(),
        label: "正在安装 Fabric".to_string(),
        current: 0,
        total: 1,
        bytes_done: 0,
        bytes_total: 0,
        percent: 0.0,
        message: format!("加载器 {loader}"),
    });
    let (downloaded, reused, bytes) = sync_resolved_files(
        client,
        root,
        &resolved,
        options,
        task_id,
        callback.clone(),
        cancel.clone(),
        started,
    )
    .await?;
    (callback)(InstallProgress {
        task_id: task_id.to_string(),
        phase: "done".to_string(),
        label: "Fabric 安装完成".to_string(),
        current: 1,
        total: 1,
        bytes_done: bytes,
        bytes_total: bytes,
        percent: 100.0,
        message: format!("{fabric_id} 已就绪"),
    });
    Ok(FabricInstallResult {
        version_id: fabric_id,
        game_version: game_version.to_string(),
        loader_version: loader,
        report: InstallReport {
            version_id: game_version.to_string(),
            files_downloaded: downloaded,
            files_reused: reused,
            bytes_downloaded: bytes,
            elapsed_ms: started.elapsed().as_millis() as u64,
        },
    })
}

/// Install Quilt Loader natively for a Minecraft version.
#[allow(clippy::too_many_arguments)]
pub async fn install_quilt_version(
    client: &reqwest::Client,
    root: &Path,
    game_version: &str,
    preferred_loader: Option<&str>,
    options: &DownloadOptions,
    task_id: &str,
    callback: ProgressFn,
    cancel: CancelFlag,
) -> Result<FabricInstallResult> {
    let started = Instant::now();
    if !version::version_json_path(root, game_version).exists() {
        let _ = install_version(
            client,
            root,
            game_version,
            options,
            task_id,
            callback.clone(),
            cancel.clone(),
        )
        .await?;
    }
    let loader = match preferred_loader.map(str::trim).filter(|v| !v.is_empty()) {
        Some(v) => v.to_string(),
        None => {
            let loaders = fetch_quilt_loaders(client, game_version, options.source)
                .await
                .context("无法获取 Quilt 加载器版本")?;
            loaders
                .iter()
                .find(|l| l.stable)
                .or_else(|| loaders.first())
                .ok_or_else(|| anyhow!("没有可用的 Quilt 加载器"))?
                .version
                .clone()
        }
    };
    let (quilt_id, profile) =
        fetch_quilt_profile(client, game_version, &loader, options.source).await?;
    let path = version::version_json_path(root, &quilt_id);
    util::write_json_atomic(&path, &profile).await?;
    let resolved = version::resolve_version(root, &quilt_id)?;
    (callback)(InstallProgress {
        task_id: task_id.to_string(),
        phase: "libraries".to_string(),
        label: "正在安装 Quilt".to_string(),
        current: 0,
        total: 1,
        bytes_done: 0,
        bytes_total: 0,
        percent: 0.0,
        message: format!("Quilt {loader}"),
    });
    let (downloaded, reused, bytes) = sync_resolved_files(
        client,
        root,
        &resolved,
        options,
        task_id,
        callback.clone(),
        cancel.clone(),
        started,
    )
    .await?;
    (callback)(InstallProgress {
        task_id: task_id.to_string(),
        phase: "done".to_string(),
        label: "Quilt 安装完成".to_string(),
        current: 1,
        total: 1,
        bytes_done: bytes,
        bytes_total: bytes,
        percent: 100.0,
        message: format!("{quilt_id} 已就绪"),
    });
    Ok(FabricInstallResult {
        version_id: quilt_id,
        game_version: game_version.to_string(),
        loader_version: loader,
        report: InstallReport {
            version_id: game_version.to_string(),
            files_downloaded: downloaded,
            files_reused: reused,
            bytes_downloaded: bytes,
            elapsed_ms: started.elapsed().as_millis() as u64,
        },
    })
}

pub async fn read_remote_manifest_cached(
    client: &reqwest::Client,
    root: &Path,
    source: DownloadSource,
) -> Result<VersionManifest> {
    let cache = root
        .join(".creeper")
        .join("cache")
        .join("version_manifest.json");
    if let Ok(meta) = tokio::fs::metadata(&cache).await {
        if let Ok(modified) = meta.modified() {
            let age = modified.elapsed().unwrap_or_default();
            if age.as_secs() < 1800 {
                if let Ok(raw) = tokio::fs::read(&cache).await {
                    if let Ok(manifest) = serde_json::from_slice(&raw) {
                        return Ok(manifest);
                    }
                }
            }
        }
    }
    let manifest = fetch_manifest(client, source).await?;
    if let Some(parent) = cache.parent() {
        let _ = tokio::fs::create_dir_all(parent).await;
    }
    if let Ok(bytes) = serde_json::to_vec_pretty(&manifest) {
        let _ = tokio::fs::write(&cache, bytes).await;
    }
    Ok(manifest)
}

/// Install a loader variant while returning the resolved profile for the UI.
pub fn download_source_from_config(value: &str) -> DownloadSource {
    DownloadSource::parse(value)
}

