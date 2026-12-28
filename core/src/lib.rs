//! Creeper Core — an independent Minecraft launcher engine.
//!
//! The crate contains no GUI code. The Tauri shell in `src-tauri` is a thin
//! adapter over these APIs, and `creeper-cli` is a headless harness used by the
//! test suite and for integration debugging.

pub mod auth;
pub mod backups;
pub mod config;
pub mod crash;
pub mod diagnose;
pub mod download;
pub mod java;
pub mod java_runtime;
pub mod launch;
pub mod loader_install;
pub mod model;
pub mod modpack;
pub mod modrinth;
pub mod msa;
pub mod mods;
pub mod offline_skin;
pub mod secret;
pub mod system;
pub mod updater;
pub mod util;
pub mod version;
pub mod yggdrasil;

pub use model::*;

/// Ensure the standard Minecraft folder layout exists under a game root.
pub fn ensure_game_layout(root: &std::path::Path) -> anyhow::Result<()> {
    for dir in [
        "versions",
        "libraries",
        "assets",
        "assets/indexes",
        "assets/objects",
        ".creeper",
        ".creeper/cache",
        ".creeper/logs",
        ".creeper/backups",
        ".creeper/runtimes",
    ] {
        std::fs::create_dir_all(root.join(dir))?;
    }
    Ok(())
}
