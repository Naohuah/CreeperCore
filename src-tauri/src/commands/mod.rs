//! Domain-organized Tauri IPC command adapters.
//!
//! Each submodule is a thin adapter translating UI invocations into
//! `creeper-core` engine calls and `AppState` / `TaskManager` updates.

pub mod account;
pub mod backups;
pub mod bootstrap;
pub mod content;
pub mod install;
pub mod instances;
pub mod launch;

use creeper_core::model::{JavaInfo, VersionSummary};
use creeper_core::{java, modrinth, version};
use std::path::{Path, PathBuf};

pub type CmdResult<T> = std::result::Result<T, String>;

pub use account::*;
pub use backups::*;
pub use bootstrap::*;
pub use content::*;
pub use install::*;
pub use instances::*;
pub use launch::*;

pub(crate) fn game_dir_for(config: &creeper_core::config::AppConfig, version_id: &str) -> PathBuf {
    config.game_dir_for(version_id)
}

pub(crate) fn selected_version(
    config: &creeper_core::config::AppConfig,
    versions: &[VersionSummary],
) -> Option<String> {
    if let Some(id) = &config.selected_version {
        if versions.iter().any(|item| &item.id == id) {
            return Some(id.clone());
        }
    }
    versions
        .iter()
        .find(|item| item.has_client)
        .or_else(|| versions.first())
        .map(|item| item.id.clone())
}

pub(crate) fn java_required(root: &Path, version_id: Option<&str>) -> Option<u32> {
    version_id.and_then(|id| {
        version::resolve_version(root, id)
            .ok()
            .and_then(|resolved| resolved.java_major)
    })
}

pub(crate) fn choose_java(
    config: &creeper_core::config::AppConfig,
    versions: &[JavaInfo],
    version_id: Option<&str>,
    required: Option<u32>,
) -> Option<JavaInfo> {
    if let Some(version_id) = version_id {
        if let Some(configured) = config.java_for(version_id) {
            let key = creeper_core::util::normalize_path_key(Path::new(&configured));
            if let Some(found) = versions
                .iter()
                .find(|item| creeper_core::util::normalize_path_key(Path::new(&item.path)) == key)
            {
                return Some(found.clone());
            }
        }
    } else if let Some(configured) = &config.java_path {
        let key = creeper_core::util::normalize_path_key(Path::new(configured));
        if let Some(found) = versions
            .iter()
            .find(|item| creeper_core::util::normalize_path_key(Path::new(&item.path)) == key)
        {
            return Some(found.clone());
        }
    }
    java::select_best(versions, required)
}

pub(crate) fn mark_recommended(javas: &mut [JavaInfo], selected: &Option<JavaInfo>) {
    if let Some(selected) = selected {
        for item in javas {
            item.recommended = item.path.eq_ignore_ascii_case(&selected.path);
        }
    }
}

pub(crate) fn pick_installer_java(javas: &[JavaInfo]) -> Option<PathBuf> {
    let modern = |major: u32| {
        javas
            .iter()
            .find(|java| java.major == major)
            .map(|java| PathBuf::from(&java.path))
    };
    modern(21)
        .or_else(|| modern(17))
        .or_else(|| {
            javas
                .iter()
                .filter(|java| java.major >= 17)
                .max_by_key(|java| java.major)
                .map(|java| PathBuf::from(&java.path))
        })
        .or_else(|| {
            javas
                .iter()
                .max_by_key(|java| java.major)
                .map(|java| PathBuf::from(&java.path))
        })
}

pub(crate) fn community_source(config: &creeper_core::config::AppConfig) -> modrinth::ContentSource {
    modrinth::ContentSource::parse(&config.community_source)
}
