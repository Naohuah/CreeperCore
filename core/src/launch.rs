//! Launch-plan construction and crash triage.
//!
//! The launcher never shells out through `cmd`: the Java executable receives an
//! argument vector directly, which avoids Windows quoting bugs and classpath
//! injection through world or mod names.

use crate::model::*;
use crate::util;
use crate::version::{self, LibraryKind, Platform};
use anyhow::{bail, Context, Result};
use std::collections::HashMap;
use std::path::{Path, PathBuf};

pub fn build_launch_plan(
    root: &Path,
    version_id: &str,
    game_dir: &Path,
    account: &AccountProfile,
    settings: &LaunchSettings,
) -> Result<LaunchPlan> {
    let resolved = version::resolve_version(root, version_id)?;
    let platform = Platform::current();
    let mut warnings = Vec::new();

    // Java compatibility.
    let java_info = crate::java::validate_java_for_version(
        Path::new(&settings.java_path),
        resolved.java_major,
    )?;
    if let Some(required) = resolved.java_major {
        if java_info.major > required + 5 {
            warnings.push(format!(
                "Java {} 明显高于此版本所需的 Java {required}，模组可能出现兼容问题",
                java_info.major
            ));
        }
    }

    let classpath_entries = version::classpath_entries(root, &resolved, &platform);
    let mut missing = Vec::new();
    for entry in &classpath_entries {
        if !entry.exists() {
            missing.push(entry.clone());
        }
    }
    if !missing.is_empty() {
        let names = missing
            .iter()
            .take(4)
            .map(|path| {
                path.file_name()
                    .unwrap_or_default()
                    .to_string_lossy()
                    .to_string()
            })
            .collect::<Vec<_>>()
            .join("、");
        bail!(
            "缺少 {} 个运行文件（{}）。请使用「感知修复」补全核心。",
            missing.len(),
            names
        );
    }
    if classpath_entries.is_empty() {
        bail!("Classpath 为空，版本文件可能损坏");
    }

    let natives_dir = version::natives_directory(root, &resolved);
    prepare_natives(root, &resolved, &platform, &natives_dir)?;

    std::fs::create_dir_all(game_dir)
        .with_context(|| format!("无法创建游戏目录：{}", game_dir.display()))?;
    for folder in ["mods", "saves", "logs", "config", "resourcepacks"] {
        let _ = std::fs::create_dir_all(game_dir.join(folder));
    }

    let classpath_separator = if cfg!(windows) { ";" } else { ":" };
    let classpath = classpath_entries
        .iter()
        .map(|p| p.to_string_lossy().to_string())
        .collect::<Vec<_>>()
        .join(classpath_separator);
    let assets_root = version::assets_dir(root);
    let assets_index_name = resolved
        .asset_index
        .as_ref()
        .map(|a| a.id.clone())
        .or_else(|| resolved.assets_id.clone())
        .unwrap_or_else(|| "legacy".to_string());
    let game_assets = assets_root.join("virtual").join(&assets_index_name);
    let logging_path = resolved
        .logging
        .as_ref()
        .and_then(|l| l.client.as_ref())
        .and_then(|c| c.file.as_ref())
        .map(|file| {
            let id = file
                .id
                .clone()
                .or_else(|| file.sha1.clone())
                .unwrap_or_else(|| "client-log4j.xml".to_string());
            assets_root.join("log_configs").join(id)
        });
    if let Some(path) = &logging_path {
        if !path.exists() {
            warnings.push("日志配置缺失，游戏将使用默认日志设置".to_string());
        }
    }

    let mut features = HashMap::new();
    features.insert("is_demo_user".to_string(), settings.demo);
    features.insert(
        "has_custom_resolution".to_string(),
        settings.width > 0 && settings.height > 0,
    );
    features.insert("has_quick_plays_support".to_string(), false);
    features.insert("is_quick_play_singleplayer".to_string(), false);
    features.insert("is_quick_play_multiplayer".to_string(), false);
    features.insert("is_quick_play_realms".to_string(), false);

    let microsoft_account = account.kind.eq_ignore_ascii_case("msa");
    let authlib_account = account.kind.eq_ignore_ascii_case("authlib");
    let access_token = if microsoft_account {
        account
            .access_token
            .clone()
            .filter(|value| !value.is_empty())
            .ok_or_else(|| anyhow::anyhow!("Microsoft 登录已失效，请在玩家档案中重新登录"))?
    } else if authlib_account {
        account
            .access_token
            .clone()
            .filter(|value| !value.is_empty())
            .ok_or_else(|| anyhow::anyhow!("外置登录令牌已失效，请在账户管理中重新登录"))?
    } else {
        "0".to_string()
    };

    let mut placeholders: HashMap<String, String> = HashMap::new();
    placeholders.insert("auth_player_name".to_string(), account.username.clone());
    placeholders.insert(
        "auth_uuid".to_string(),
        crate::auth::compact_uuid(&account.uuid),
    );
    placeholders.insert("auth_access_token".to_string(), access_token);
    placeholders.insert("auth_session".to_string(), "0:0:0:0".to_string());
    placeholders.insert(
        "user_type".to_string(),
        if microsoft_account {
            "msa"
        } else if authlib_account {
            "mojang"
        } else {
            "legacy"
        }
        .to_string(),
    );
    placeholders.insert("user_properties".to_string(), "{}".to_string());
    placeholders.insert(
        "clientid".to_string(),
        if microsoft_account {
            crate::msa::CLIENT_ID.to_string()
        } else {
            String::new()
        },
    );
    placeholders.insert(
        "auth_xuid".to_string(),
        if microsoft_account {
            account.xuid.clone().unwrap_or_default()
        } else {
            String::new()
        },
    );
    placeholders.insert("version_name".to_string(), resolved.id.clone());
    placeholders.insert("version_type".to_string(), resolved.version_type.clone());
    placeholders.insert(
        "game_directory".to_string(),
        game_dir.to_string_lossy().to_string(),
    );
    placeholders.insert(
        "assets_root".to_string(),
        assets_root.to_string_lossy().to_string(),
    );
    placeholders.insert(
        "game_assets".to_string(),
        game_assets.to_string_lossy().to_string(),
    );
    placeholders.insert("assets_index_name".to_string(), assets_index_name);
    placeholders.insert(
        "natives_directory".to_string(),
        natives_dir.to_string_lossy().to_string(),
    );
    placeholders.insert("classpath".to_string(), classpath.clone());
    placeholders.insert(
        "classpath_separator".to_string(),
        classpath_separator.to_string(),
    );
    placeholders.insert(
        "library_directory".to_string(),
        version::libraries_dir(root).to_string_lossy().to_string(),
    );
    placeholders.insert("launcher_name".to_string(), LAUNCHER_NAME.to_string());
    placeholders.insert("launcher_version".to_string(), LAUNCHER_VERSION.to_string());
    placeholders.insert("resolution_width".to_string(), settings.width.to_string());
    placeholders.insert("resolution_height".to_string(), settings.height.to_string());
    placeholders.insert("quickPlayPath".to_string(), String::new());

    let mut game_arguments = if let Some(arguments) = &resolved.arguments {
        version::argument_values(&arguments.game, &platform, &features)
    } else {
        resolved
            .minecraft_arguments
            .as_deref()
            .map(version::split_game_args)
            .unwrap_or_default()
    };
    game_arguments = substitute_all(game_arguments, &placeholders);
    // Vanilla 26.3's version JSON omits --userType, but authlib needs it to
    // use the Microsoft profile service instead of the legacy session server.
    if !game_arguments.iter().any(|arg| arg == "--userType") {
        game_arguments.push("--userType".to_string());
        game_arguments.push(
            if microsoft_account {
                "msa"
            } else if authlib_account {
                "mojang"
            } else {
                "legacy"
            }
            .to_string(),
        );
    }
    if microsoft_account && !game_arguments.iter().any(|arg| arg == "--clientId") {
        game_arguments.push("--clientId".to_string());
        game_arguments.push(crate::msa::CLIENT_ID.to_string());
    }
    if microsoft_account
        && account.xuid.as_deref().map(|value| !value.is_empty()).unwrap_or(false)
        && !game_arguments.iter().any(|arg| arg == "--xuid")
    {
        game_arguments.push("--xuid".to_string());
        game_arguments.push(account.xuid.clone().unwrap_or_default());
    }
    if settings.width > 0
        && settings.height > 0
        && !game_arguments.iter().any(|arg| arg == "--width")
    {
        game_arguments.push("--width".to_string());
        game_arguments.push(settings.width.to_string());
        game_arguments.push("--height".to_string());
        game_arguments.push(settings.height.to_string());
    }
    if settings.fullscreen && !game_arguments.iter().any(|arg| arg == "--fullscreen") {
        game_arguments.push("--fullscreen".to_string());
    }
    if let Some(world) = settings.quick_play_world.as_deref() {
        game_arguments.push("--quickPlaySingleplayer".to_string());
        game_arguments.push(world.to_string());
    }
    game_arguments.extend(util::parse_user_args(&settings.extra_game_args));

    let mut jvm_arguments: Vec<String> = Vec::new();
    let memory = settings.memory_mb.clamp(MIN_MEMORY_MB, MAX_MEMORY_MB);
    jvm_arguments.push(format!("-Xms{memory}M"));
    jvm_arguments.push(format!("-Xmx{memory}M"));
    jvm_arguments.push("-Dfile.encoding=UTF-8".to_string());
    jvm_arguments.push("-XX:+UseG1GC".to_string());
    jvm_arguments.push("-XX:+ParallelRefProcEnabled".to_string());
    jvm_arguments.push("-XX:MaxGCPauseMillis=200".to_string());
    jvm_arguments.push(format!("-Dminecraft.launcher.brand={}", LAUNCHER_NAME));
    jvm_arguments.push(format!("-Dminecraft.launcher.version={}", LAUNCHER_VERSION));
    if authlib_account {
        if let (Some(jar), Some(server_url)) = (
            settings.authlib_injector_jar.as_deref().filter(|s| !s.is_empty()),
            account.server_url.as_deref().filter(|s| !s.is_empty()),
        ) {
            jvm_arguments.push(format!("-javaagent:{jar}={server_url}"));
            jvm_arguments.push("-Dauthlibinjector.side=client".to_string());
            if let Some(prefetched) = settings
                .authlib_prefetched_b64
                .as_deref()
                .filter(|s| !s.is_empty())
            {
                jvm_arguments.push(format!(
                    "-Dauthlibinjector.yggdrasil.prefetched={prefetched}"
                ));
            }
        }
    }
    jvm_arguments.extend(util::parse_user_args(&settings.jvm_args));

    if let Some(logging) = &resolved.logging {
        if let Some(log) = &logging.client {
            if let (Some(path), Some(file)) = (&logging_path, &log.file) {
                if path.exists() {
                    jvm_arguments.push(log.argument.replace("${path}", &path.to_string_lossy()));
                } else if !file.url.is_empty() {
                    // It will be downloaded by the repair flow; do not block launch.
                }
            }
        }
    }

    if let Some(arguments) = resolved.arguments.as_ref().filter(|a| !a.jvm.is_empty()) {
        let jvm = version::argument_values(&arguments.jvm, &platform, &features);
        jvm_arguments.extend(substitute_all(jvm, &placeholders));
    } else {
        jvm_arguments.push(format!(
            "-Djava.library.path={}",
            natives_dir.to_string_lossy()
        ));
        jvm_arguments.push("-cp".to_string());
        jvm_arguments.push(classpath);
    }
    if !jvm_arguments
        .iter()
        .any(|arg| arg.starts_with("-Djava.library.path="))
    {
        jvm_arguments.push(format!(
            "-Djava.library.path={}",
            natives_dir.to_string_lossy()
        ));
    }

    let memory_total = crate::system::total_memory_mb();
    if memory_total > 0 && memory as u64 > memory_total * 3 / 4 {
        warnings.push(format!(
            "已分配 {memory} MB 内存，超过物理内存的 75%（{memory_total} MB）"
        ));
    }

    let log_path = log_path_for(root, &resolved.id);
    if let Some(parent) = log_path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let mut args = jvm_arguments;
    args.push(resolved.main_class.clone());
    args.extend(game_arguments);

    Ok(LaunchPlan {
        version_id: resolved.id.clone(),
        game_dir: game_dir.to_string_lossy().to_string(),
        java_path: java_info.path.clone(),
        java_major: Some(java_info.major),
        required_java: resolved.java_major,
        program: java_info.path,
        args,
        log_path: log_path.to_string_lossy().to_string(),
        native_dir: natives_dir.to_string_lossy().to_string(),
        warnings,
        classpath_entries: classpath_entries.len(),
    })
}

pub fn log_path_for(root: &Path, version_id: &str) -> PathBuf {
    let stamp = chrono::Utc::now().format("%Y%m%d-%H%M%S%.3f");
    root.join(".creeper")
        .join("logs")
        .join(util::sanitize_component(version_id).unwrap_or_else(|| "version".to_string()))
        .join(format!("{stamp}.log"))
}

fn substitute_all(args: Vec<String>, placeholders: &HashMap<String, String>) -> Vec<String> {
    args.into_iter()
        .map(|arg| substitute(&arg, placeholders))
        .collect()
}

fn substitute(value: &str, placeholders: &HashMap<String, String>) -> String {
    let mut result = value.to_string();
    for (key, replacement) in placeholders {
        result = result.replace(&format!("${{{key}}}"), replacement);
    }
    result
}

fn prepare_natives(
    root: &Path,
    resolved: &ResolvedVersion,
    platform: &Platform,
    natives_dir: &Path,
) -> Result<()> {
    std::fs::create_dir_all(natives_dir)
        .with_context(|| format!("无法创建 natives 目录：{}", natives_dir.display()))?;
    for library in &resolved.libraries {
        for file in version::library_files(library, platform) {
            if file.kind != LibraryKind::Native {
                continue;
            }
            let jar = version::libraries_dir(root).join(&file.path);
            if !jar.exists() {
                bail!("缺少本地运行库：{}", jar.display());
            }
            extract_native_jar(&jar, natives_dir, &file.exclude)
                .with_context(|| format!("无法解压 native：{}", jar.display()))?;
        }
    }
    Ok(())
}

fn extract_native_jar(jar: &Path, target: &Path, excludes: &[String]) -> Result<()> {
    let file = std::fs::File::open(jar)?;
    let mut archive = zip::ZipArchive::new(file)?;
    for index in 0..archive.len() {
        let mut entry = archive.by_index(index)?;
        let name = entry.name().to_string();
        if entry.is_dir() || name.starts_with("META-INF/") {
            continue;
        }
        if excludes
            .iter()
            .any(|exclude| !exclude.is_empty() && name.starts_with(exclude))
        {
            continue;
        }
        let relative = Path::new(&name);
        if !util::is_safe_relative(relative) {
            continue;
        }
        let destination = target.join(relative);
        if let Some(parent) = destination.parent() {
            std::fs::create_dir_all(parent)?;
        }
        let mut output = std::fs::File::create(&destination)?;
        std::io::copy(&mut entry, &mut output)?;
    }
    Ok(())
}

pub use crate::crash::{analyze_crash, analyze_session_crash, CrashContext, InstalledModHint};

const MAX_LOG_TAIL_BYTES: u64 = 256 * 1024;

pub fn read_log_tail(path: &Path, max_lines: usize) -> Result<String> {
    use std::io::{Read, Seek, SeekFrom};

    if max_lines == 0 {
        return Ok(String::new());
    }
    let mut file = std::fs::File::open(path)
        .with_context(|| format!("无法读取日志：{}", path.display()))?;
    let len = file
        .metadata()
        .with_context(|| format!("无法读取日志信息：{}", path.display()))?
        .len();
    let truncated_head = len > MAX_LOG_TAIL_BYTES;
    if truncated_head {
        file.seek(SeekFrom::End(-(MAX_LOG_TAIL_BYTES as i64)))
            .with_context(|| format!("无法定位日志末尾：{}", path.display()))?;
    }
    let mut bytes = Vec::with_capacity(len.min(MAX_LOG_TAIL_BYTES) as usize);
    file.read_to_end(&mut bytes)
        .with_context(|| format!("无法读取日志：{}", path.display()))?;
    let mut slice = bytes.as_slice();
    if truncated_head {
        if let Some(pos) = slice.iter().position(|&b| b == b'\n') {
            slice = &slice[pos + 1..];
        }
    }
    let content = String::from_utf8_lossy(slice);
    let lines: Vec<&str> = content.lines().collect();
    let start = lines.len().saturating_sub(max_lines);
    Ok(lines[start..].join("\n"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_memory_crash() {
        let report = analyze_crash(
            "java.lang.OutOfMemoryError: Java heap space\nat net.minecraft...",
            Some(1),
            "latest.log",
            42,
        );
        assert_eq!(report.kind, "memory");
        assert!(!report.suggestions.is_empty());
    }

    #[test]
    fn detects_java_version_crash() {
        let report = analyze_crash(
            "java.lang.UnsupportedClassVersionError: net/minecraft/client/main/Main has been compiled by a more recent version",
            Some(1),
            "latest.log",
            0,
        );
        assert_eq!(report.kind, "java");
    }

    #[test]
    fn normal_exit_is_not_a_crash() {
        let report = analyze_crash("Stopping!", Some(0), "latest.log", 600);
        assert_eq!(report.level, "info");
        assert_eq!(report.kind, "unknown");
    }

    #[test]
    fn normal_opengl_startup_is_not_a_graphics_crash() {
        let log = "\
[Render thread/INFO]: Backend library: LWJGL version 3.4.1+2
[Render thread/INFO]: Using graphics backend OpenGL, using drivers: 3.3.0 NVIDIA 621.01
[Render thread/INFO]: Using graphics device: NVIDIA GeForce RTX 3050 Ti
[Render thread/INFO]: Sound engine started";
        let report = analyze_crash(log, Some(-1), "latest.log", 36);
        assert_ne!(report.kind, "graphics");
        assert_eq!(report.kind, "unknown");
    }

    #[test]
    fn graceful_shutdown_with_nonzero_exit_code_is_info() {
        let log = "\
[Render thread/INFO]: Stopping!
[Render thread/INFO]: Sound engine shut down";
        let report = analyze_crash(log, Some(-1073741819), "latest.log", 240);
        assert_eq!(report.level, "info");
        assert_eq!(report.kind, "closed");
    }

    #[test]
    fn real_crash_after_stopping_stays_error() {
        let log = "\
[Render thread/INFO]: Stopping!
---- Minecraft Crash Report ----
java.lang.OutOfMemoryError: Java heap space";
        let report = analyze_crash(log, Some(1), "latest.log", 240);
        assert_eq!(report.level, "error");
        assert_eq!(report.kind, "memory");
    }

    #[test]
    fn substitutes_multiple_placeholders() {
        let mut map = HashMap::new();
        map.insert("name".to_string(), "Steve".to_string());
        map.insert("dir".to_string(), "C:/game".to_string());
        assert_eq!(
            substitute("--username=${name} --dir ${dir}", &map),
            "--username=Steve --dir C:/game"
        );
    }

    #[test]
    fn read_log_tail_handles_large_files_with_bounded_read() {
        let temp = tempfile::tempdir().unwrap();
        let path = temp.path().join("huge.log");
        let mut payload = String::with_capacity(320 * 1024);
        for i in 0..8000 {
            payload.push_str(&format!(
                "[12:00:00] [Render thread/INFO]: line-{i:04}-0123456789abcdef\n"
            ));
        }
        assert!(payload.len() as u64 > MAX_LOG_TAIL_BYTES);
        std::fs::write(&path, payload).unwrap();

        let tail = read_log_tail(&path, 5).unwrap();
        let lines: Vec<&str> = tail.lines().collect();
        assert_eq!(lines.len(), 5);
        assert!(lines[0].contains("line-7995"));
        assert!(lines[4].contains("line-7999"));
    }

    #[test]
    fn pinpoints_mixin_culprit_mod_and_cause_chain() {
        let log = "\
[main/ERROR]: Mixin apply for mod iris failed iris.mixins.json:MixinWorldRenderer -> net.minecraft.client.render.WorldRenderer
org.spongepowered.asm.mixin.transformer.throwables.MixinApplyError: Mixin [iris.mixins.json:MixinWorldRenderer] from phase [DEFAULT] in config [iris.mixins.json] FAILED
Caused by: org.spongepowered.asm.mixin.injection.throwables.InvalidInjectionException: Critical injection failure in sodium.mixins.json";
        let report = analyze_crash(log, Some(1), "latest.log", 5);
        assert_eq!(report.kind, "mods");
        assert!(report.culprits.iter().any(|m| m == "iris"));
        assert!(report.culprits.iter().any(|m| m == "sodium"));
        assert!(!report.cause_chain.is_empty());
    }

    #[test]
    fn pinpoints_fabric_and_forge_mod_culprits() {
        let fabric_log = "\
net.fabricmc.loader.impl.FormattedException: Incompatible mods found!
Mod 'Lithium' (lithium) 0.12.7 requires version 1.20.4 of 'Minecraft'";
        let fabric_report = analyze_crash(fabric_log, Some(1), "latest.log", 2);
        assert_eq!(fabric_report.kind, "mods");
        assert!(fabric_report.culprits.iter().any(|m| m == "lithium"));

        let forge_log = "\
net.minecraftforge.fml.ModLoadingException: Create (create) encountered an error
Mod File: create-1.20.1-0.5.1.f.jar";
        let forge_report = analyze_crash(forge_log, Some(1), "latest.log", 4);
        assert_eq!(forge_report.kind, "mods");
        assert!(forge_report
            .culprits
            .iter()
            .any(|m| m.starts_with("create-1.20.1")));
    }
}
