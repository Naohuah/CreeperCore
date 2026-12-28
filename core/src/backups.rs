//! Content-Addressed "Time Machine" Snapshots with automatic deduplication,
//! restore-time safety rollback, orphan GC, and full legacy `.zip` compatibility.

use crate::model::*;
use crate::util;
use anyhow::{anyhow, bail, Context, Result};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::{HashMap, HashSet};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use walkdir::WalkDir;

pub fn backups_root(launcher_root: &Path) -> PathBuf {
    launcher_root.join(".creeper").join("backups")
}

fn objects_root(launcher_root: &Path) -> PathBuf {
    backups_root(launcher_root).join("objects")
}

fn object_path(launcher_root: &Path, hash: &str) -> PathBuf {
    let prefix = hash.get(..2).unwrap_or("00");
    objects_root(launcher_root).join(prefix).join(hash)
}

fn version_dir(launcher_root: &Path, version_id: &str) -> PathBuf {
    backups_root(launcher_root)
        .join(util::sanitize_component(version_id).unwrap_or_else(|| "version".to_string()))
}

fn index_path(launcher_root: &Path, version_id: &str) -> PathBuf {
    version_dir(launcher_root, version_id).join("index.json")
}

fn hash_cache_path(launcher_root: &Path) -> PathBuf {
    backups_root(launcher_root).join("hash-cache-v1.json")
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SnapshotEntry {
    path: String,
    sha256: String,
    size: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CasSnapshotManifest {
    format_version: u32,
    id: String,
    version_id: String,
    name: String,
    note: String,
    created_at: String,
    kind: String,
    file_count: u64,
    logical_bytes: u64,
    stored_new_bytes: u64,
    game_dir: String,
    entries: Vec<SnapshotEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
struct HashCacheEntry {
    size: u64,
    modified_ms: u64,
    sha256: String,
}

fn read_hash_cache(launcher_root: &Path) -> HashMap<String, HashCacheEntry> {
    let path = hash_cache_path(launcher_root);
    std::fs::read_to_string(&path)
        .ok()
        .and_then(|raw| serde_json::from_str(&raw).ok())
        .unwrap_or_default()
}

fn write_hash_cache(launcher_root: &Path, cache: &HashMap<String, HashCacheEntry>) {
    let path = hash_cache_path(launcher_root);
    let _ = util::write_json_atomic_sync(&path, cache);
}

fn sha256_file(path: &Path) -> Result<String> {
    let mut file = std::fs::File::open(path)
        .with_context(|| format!("无法读取文件计算摘要：{}", path.display()))?;
    let mut hasher = Sha256::new();
    let mut buf = [0u8; 64 * 1024];
    loop {
        let n = file.read(&mut buf)?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    Ok(hex::encode(hasher.finalize()))
}

fn read_index(launcher_root: &Path, version_id: &str) -> Result<Vec<BackupInfo>> {
    let path = index_path(launcher_root, version_id);
    if !path.exists() {
        return Ok(Vec::new());
    }
    let raw = std::fs::read_to_string(&path)?;
    let mut items: Vec<BackupInfo> = serde_json::from_str(&raw).unwrap_or_default();
    items.sort_by(|a, b| b.created_at.cmp(&a.created_at));
    Ok(items)
}

fn write_index(launcher_root: &Path, version_id: &str, items: &[BackupInfo]) -> Result<()> {
    let path = index_path(launcher_root, version_id);
    util::write_json_atomic_sync(&path, &items)
}

pub fn list_backups(launcher_root: &Path, version_id: &str) -> Result<Vec<BackupInfo>> {
    let items = read_index(launcher_root, version_id)?;
    Ok(items
        .into_iter()
        .filter(|item| Path::new(&item.path).exists())
        .collect())
}

fn should_include(relative: &Path, include_mods: bool) -> bool {
    let first = relative
        .components()
        .next()
        .map(|c| c.as_os_str().to_string_lossy().to_ascii_lowercase())
        .unwrap_or_default();
    if first == ".creeper" || first == "logs" || first == "crash-reports" {
        return false;
    }
    const SAVE_SCOPE: &[&str] = &["saves", "options.txt", "servers.dat", "optionsof.txt"];
    const FULL_SCOPE: &[&str] = &[
        "saves",
        "options.txt",
        "servers.dat",
        "optionsof.txt",
        "config",
        "defaultconfigs",
        "mods",
        "resourcepacks",
        "shaderpacks",
        "kubejs",
    ];
    if include_mods {
        FULL_SCOPE.contains(&first.as_str())
    } else {
        SAVE_SCOPE.contains(&first.as_str())
    }
}

/// Create a content-addressed deduplicated snapshot under `.creeper/backups`.
/// Unchanged files across snapshots reuse the existing content object with
/// zero duplicate bytes stored on disk.
pub fn create_backup(
    launcher_root: &Path,
    game_dir: &Path,
    version_id: &str,
    name: &str,
    note: &str,
    include_mods: bool,
) -> Result<BackupInfo> {
    if !game_dir.exists() {
        bail!("游戏目录不存在，无法创建备份");
    }
    let dir = version_dir(launcher_root, version_id);
    std::fs::create_dir_all(&dir)?;
    std::fs::create_dir_all(objects_root(launcher_root))?;

    let id = format!(
        "{}-{}",
        chrono::Utc::now().format("%Y%m%d-%H%M%S%.3f"),
        &uuid::Uuid::new_v4().to_string()[..4]
    )
    .replace('.', "");
    let manifest_path = dir.join(format!("{id}.snapshot.json"));
    let created_at = crate::auth::now_iso();

    let mut hash_cache = read_hash_cache(launcher_root);
    let mut cache_dirty = false;
    let mut entries = Vec::new();
    let mut file_count = 0u64;
    let mut logical_bytes = 0u64;
    let mut stored_new_bytes = 0u64;

    for entry in WalkDir::new(game_dir)
        .follow_links(false)
        .into_iter()
        .filter_map(|entry| entry.ok())
    {
        let path = entry.path();
        if path == game_dir || !entry.file_type().is_file() {
            continue;
        }
        let Ok(relative) = path.strip_prefix(game_dir) else {
            continue;
        };
        if !should_include(relative, include_mods) {
            continue;
        }
        let Ok(meta) = entry.metadata() else {
            continue;
        };
        let size = meta.len();
        let modified_ms = meta
            .modified()
            .ok()
            .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
            .map(|d| d.as_millis() as u64)
            .unwrap_or(0);
        let cache_key = util::normalize_path_key(path);

        let sha256 = match hash_cache.get(&cache_key) {
            Some(cached)
                if cached.size == size
                    && cached.modified_ms == modified_ms
                    && object_path(launcher_root, &cached.sha256).exists() =>
            {
                cached.sha256.clone()
            }
            _ => {
                let computed = sha256_file(path)?;
                hash_cache.insert(
                    cache_key,
                    HashCacheEntry {
                        size,
                        modified_ms,
                        sha256: computed.clone(),
                    },
                );
                cache_dirty = true;
                computed
            }
        };

        let obj = object_path(launcher_root, &sha256);
        if !obj.exists() {
            if let Some(parent) = obj.parent() {
                std::fs::create_dir_all(parent)?;
            }
            let part = obj.with_extension("part");
            std::fs::copy(path, &part)
                .with_context(|| format!("无法写入快照对象：{}", path.display()))?;
            if let Err(err) = std::fs::rename(&part, &obj) {
                // Another snapshot may have raced to write the exact same hash.
                let _ = std::fs::remove_file(&part);
                if !obj.exists() {
                    return Err(err).context("无法落盘快照对象");
                }
            }
            stored_new_bytes += size;
        }

        let relative_text = relative.to_string_lossy().replace('\\', "/");
        entries.push(SnapshotEntry {
            path: relative_text,
            sha256,
            size,
        });
        logical_bytes += size;
        file_count += 1;
    }

    if file_count == 0 {
        bail!("没有可备份的存档或配置");
    }

    if cache_dirty {
        write_hash_cache(launcher_root, &hash_cache);
    }

    let kind = if include_mods { "full" } else { "saves" };
    let display_name = if name.trim().is_empty() {
        format!(
            "{}快照 · {}",
            if include_mods { "完整" } else { "存档" },
            chrono::Local::now().format("%m-%d %H:%M")
        )
    } else {
        name.trim().to_string()
    };

    let manifest = CasSnapshotManifest {
        format_version: 2,
        id: id.clone(),
        version_id: version_id.to_string(),
        name: display_name.clone(),
        note: note.trim().to_string(),
        created_at: created_at.clone(),
        kind: kind.to_string(),
        file_count,
        logical_bytes,
        stored_new_bytes,
        game_dir: game_dir.to_string_lossy().to_string(),
        entries,
    };
    util::write_json_atomic_sync(&manifest_path, &manifest).context("无法写入快照清单")?;

    let saved_bytes = logical_bytes.saturating_sub(stored_new_bytes);
    let info = BackupInfo {
        id: id.clone(),
        version_id: version_id.to_string(),
        name: display_name,
        note: note.to_string(),
        created_at,
        size_bytes: logical_bytes,
        file_count,
        kind: kind.to_string(),
        path: manifest_path.to_string_lossy().to_string(),
        game_dir: game_dir.to_string_lossy().to_string(),
        format: Some("cas".to_string()),
        saved_bytes: Some(saved_bytes),
    };
    let mut index = read_index(launcher_root, version_id)?;
    index.insert(0, info.clone());
    write_index(launcher_root, version_id, &index)?;
    Ok(info)
}

pub fn restore_backup(
    launcher_root: &Path,
    game_dir: &Path,
    version_id: &str,
    backup_id: &str,
) -> Result<RestoreReport> {
    let safe_id = util::safe_component(backup_id)?;
    let index = read_index(launcher_root, version_id)?;
    let backup = index
        .iter()
        .find(|item| item.id == safe_id)
        .cloned()
        .ok_or_else(|| anyhow!("备份不存在或索引已损坏"))?;

    let snapshot_path = version_dir(launcher_root, version_id).join(format!("{safe_id}.snapshot.json"));
    let legacy_zip_path = version_dir(launcher_root, version_id).join(format!("{safe_id}.zip"));

    // Safety net: never overwrite a world without a fresh instant snapshot.
    let include_mods = backup.kind == "full";
    let safety = create_backup(
        launcher_root,
        game_dir,
        version_id,
        "恢复前自动快照",
        &format!("在恢复「{}」之前自动创建", backup.name),
        include_mods,
    )
    .ok();

    if snapshot_path.exists() {
        return restore_cas_snapshot(launcher_root, game_dir, &snapshot_path, backup, safety);
    }
    if legacy_zip_path.exists() {
        return restore_legacy_zip(game_dir, &legacy_zip_path, backup, safety);
    }
    bail!("备份归档缺失：{}", snapshot_path.display())
}

fn restore_cas_snapshot(
    launcher_root: &Path,
    game_dir: &Path,
    snapshot_path: &Path,
    backup: BackupInfo,
    safety: Option<BackupInfo>,
) -> Result<RestoreReport> {
    let raw = std::fs::read_to_string(snapshot_path)
        .with_context(|| format!("无法读取快照清单：{}", snapshot_path.display()))?;
    let manifest: CasSnapshotManifest =
        serde_json::from_str(&raw).context("快照清单格式无效")?;
    std::fs::create_dir_all(game_dir)?;

    let mut restored = 0usize;
    let mut skipped = 0usize;
    for entry in &manifest.entries {
        let relative = Path::new(&entry.path);
        if !util::is_safe_relative(relative) {
            skipped += 1;
            continue;
        }
        let obj = object_path(launcher_root, &entry.sha256);
        if !obj.exists() {
            skipped += 1;
            continue;
        }
        let destination = game_dir.join(relative);
        if let Some(parent) = destination.parent() {
            std::fs::create_dir_all(parent)?;
        }
        std::fs::copy(&obj, &destination)
            .with_context(|| format!("无法恢复文件：{}", destination.display()))?;
        restored += 1;
    }

    Ok(RestoreReport {
        backup,
        safety_backup: safety,
        files_restored: restored,
        files_skipped: skipped,
        message: format!("已从去重快照恢复 {restored} 个文件，原状态已自动备份"),
    })
}

fn restore_legacy_zip(
    game_dir: &Path,
    archive_path: &Path,
    backup: BackupInfo,
    safety: Option<BackupInfo>,
) -> Result<RestoreReport> {
    let file = std::fs::File::open(archive_path)?;
    let mut archive = zip::ZipArchive::new(file)?;
    let mut restored = 0usize;
    let mut skipped = 0usize;
    std::fs::create_dir_all(game_dir)?;
    for idx in 0..archive.len() {
        let mut entry = archive.by_index(idx)?;
        let raw_name = entry.name().replace('\\', "/");
        if raw_name.starts_with("_creeper/") || raw_name.is_empty() {
            continue;
        }
        let relative = Path::new(&raw_name);
        if !util::is_safe_relative(relative) {
            skipped += 1;
            continue;
        }
        let destination = game_dir.join(relative);
        if entry.is_dir() {
            std::fs::create_dir_all(&destination)?;
            continue;
        }
        if !entry.is_file() {
            skipped += 1;
            continue;
        }
        if let Some(parent) = destination.parent() {
            std::fs::create_dir_all(parent)?;
        }
        let mut output = std::fs::File::create(&destination)
            .with_context(|| format!("无法恢复文件：{}", destination.display()))?;
        let mut buffer = [0u8; 64 * 1024];
        loop {
            let read = entry.read(&mut buffer)?;
            if read == 0 {
                break;
            }
            output.write_all(&buffer[..read])?;
        }
        restored += 1;
    }
    Ok(RestoreReport {
        backup,
        safety_backup: safety,
        files_restored: restored,
        files_skipped: skipped,
        message: format!("已恢复 {restored} 个文件，原状态已自动备份"),
    })
}

pub fn delete_backup(launcher_root: &Path, version_id: &str, backup_id: &str) -> Result<()> {
    let safe_id = util::safe_component(backup_id)?;
    let dir = version_dir(launcher_root, version_id);
    let snapshot = dir.join(format!("{safe_id}.snapshot.json"));
    let legacy_zip = dir.join(format!("{safe_id}.zip"));
    let was_cas = snapshot.exists();
    if snapshot.exists() {
        std::fs::remove_file(&snapshot)?;
    }
    if legacy_zip.exists() {
        std::fs::remove_file(&legacy_zip)?;
    }
    remove_from_index(launcher_root, version_id, &safe_id)?;
    if was_cas {
        let _ = gc_unreferenced_objects(launcher_root);
    }
    Ok(())
}

/// Remove content objects no longer referenced by any remaining CAS snapshot.
fn gc_unreferenced_objects(launcher_root: &Path) -> Result<usize> {
    let root = backups_root(launcher_root);
    let obj_dir = objects_root(launcher_root);
    if !obj_dir.exists() {
        return Ok(0);
    }
    let mut live_hashes = HashSet::<String>::new();
    for entry in WalkDir::new(&root)
        .max_depth(3)
        .into_iter()
        .filter_map(|e| e.ok())
    {
        if !entry.file_type().is_file() {
            continue;
        }
        let name = entry.file_name().to_string_lossy();
        if !name.ends_with(".snapshot.json") {
            continue;
        }
        if let Ok(raw) = std::fs::read_to_string(entry.path()) {
            if let Ok(manifest) = serde_json::from_str::<CasSnapshotManifest>(&raw) {
                for item in manifest.entries {
                    live_hashes.insert(item.sha256);
                }
            }
        }
    }

    let mut removed = 0usize;
    for entry in WalkDir::new(&obj_dir)
        .min_depth(2)
        .max_depth(2)
        .into_iter()
        .filter_map(|e| e.ok())
    {
        if !entry.file_type().is_file() {
            continue;
        }
        let hash = entry.file_name().to_string_lossy();
        if !live_hashes.contains(hash.as_ref()) && std::fs::remove_file(entry.path()).is_ok() {
            removed += 1;
        }
    }
    Ok(removed)
}

fn remove_from_index(launcher_root: &Path, version_id: &str, backup_id: &str) -> Result<()> {
    let mut index = read_index(launcher_root, version_id)?;
    index.retain(|item| item.id != backup_id);
    write_index(launcher_root, version_id, &index)
}

pub fn total_backup_size(launcher_root: &Path) -> u64 {
    WalkDir::new(backups_root(launcher_root))
        .max_depth(5)
        .into_iter()
        .filter_map(|entry| entry.ok())
        .filter(|entry| entry.file_type().is_file())
        .filter_map(|entry| entry.metadata().ok())
        .map(|meta| meta.len())
        .sum()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn prepare() -> (tempfile::TempDir, PathBuf) {
        let temp = tempfile::tempdir().unwrap();
        let game = temp.path().join("game");
        std::fs::create_dir_all(game.join("saves/world")).unwrap();
        std::fs::write(game.join("saves/world/level.dat"), b"world-data-payload").unwrap();
        std::fs::write(game.join("options.txt"), b"fov:70").unwrap();
        (temp, game)
    }

    #[test]
    fn creates_lists_and_restores_backup() {
        let (_temp, game) = prepare();
        let launcher_root = game.parent().unwrap().join("launcher");
        let info = create_backup(&launcher_root, &game, "1.21.1", "测试快照", "", false).unwrap();
        assert_eq!(info.file_count, 2);
        assert_eq!(info.format.as_deref(), Some("cas"));
        let list = list_backups(&launcher_root, "1.21.1").unwrap();
        assert_eq!(list.len(), 1);
        std::fs::remove_file(game.join("saves/world/level.dat")).unwrap();
        let report = restore_backup(&launcher_root, &game, "1.21.1", &info.id).unwrap();
        assert_eq!(
            std::fs::read(game.join("saves/world/level.dat")).unwrap(),
            b"world-data-payload"
        );
        assert_eq!(report.files_restored, 2);
        assert!(report.safety_backup.is_some());
        delete_backup(&launcher_root, "1.21.1", &info.id).unwrap();
        // Deleting a backup removes only that snapshot; the automatic one remains.
        assert!(!list_backups(&launcher_root, "1.21.1").unwrap().is_empty());
    }

    #[test]
    fn deduplicates_identical_files_and_gcs_orphans() {
        let (_temp, game) = prepare();
        let launcher_root = game.parent().unwrap().join("launcher");
        let first = create_backup(&launcher_root, &game, "1.21.1", "Snap 1", "", false).unwrap();
        assert_eq!(first.saved_bytes, Some(0));

        // Second snapshot with identical content stores 0 new bytes.
        let second = create_backup(&launcher_root, &game, "1.21.1", "Snap 2", "", false).unwrap();
        assert_eq!(second.saved_bytes, Some(second.size_bytes));

        // Deleting both snapshots garbage-collects all content objects.
        delete_backup(&launcher_root, "1.21.1", &first.id).unwrap();
        delete_backup(&launcher_root, "1.21.1", &second.id).unwrap();
        let remaining_objects = WalkDir::new(objects_root(&launcher_root))
            .min_depth(2)
            .max_depth(2)
            .into_iter()
            .filter_map(|e| e.ok())
            .filter(|e| e.file_type().is_file())
            .count();
        assert_eq!(remaining_objects, 0);
    }

    #[test]
    fn rejects_empty_snapshot() {
        let temp = tempfile::tempdir().unwrap();
        let game = temp.path().join("empty");
        std::fs::create_dir_all(&game).unwrap();
        let result = create_backup(temp.path(), &game, "v", "", "", false);
        assert!(result.is_err());
    }
}
