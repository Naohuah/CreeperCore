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
    let access_token = if microsoft_account {
        account
            .access_token
            .clone()
            .filter(|value| !value.is_empty())
            .ok_or_else(|| anyhow::anyhow!("Microsoft 登录已失效，请在玩家档案中重新登录"))?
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
        if microsoft_account { "msa" } else { "legacy" }.to_string(),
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
        game_arguments.push(if microsoft_account { "msa" } else { "legacy" }.to_string());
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

    let has_modern_jvm = resolved
        .arguments
        .as_ref()
        .map(|a| !a.jvm.is_empty())
        .unwrap_or(false);
    if has_modern_jvm {
        let jvm = version::argument_values(
            &resolved.arguments.as_ref().unwrap().jvm,
            &platform,
            &features,
        );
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

fn extract_cause_chain(log: &str) -> Vec<String> {
    let mut chain = Vec::new();
    for line in log.lines() {
        let trimmed = line.trim();
        let lower = trimmed.to_ascii_lowercase();
        if lower.starts_with("caused by:")
            || lower.contains("exception in thread")
            || lower.contains("mixinapplyerror:")
            || lower.contains("invalidmixinexception:")
            || lower.contains("modresolutionexception:")
            || lower.contains("modloadingexception:")
        {
            let clean: String = trimmed.chars().take(220).collect();
            if !chain.contains(&clean) {
                chain.push(clean);
            }
            if chain.len() >= 6 {
                break;
            }
        }
    }
    chain
}

fn extract_culprit_mods(log: &str) -> Vec<String> {
    use regex::Regex;

    let mut found = Vec::new();
    let mut push = |raw: &str| {
        let candidate = raw
            .trim()
            .trim_matches(|c: char| matches!(c, '\'' | '"' | '`' | '(' | ')' | '[' | ']' | ',' | ':'));
        let lower = candidate.to_ascii_lowercase();
        if candidate.len() < 2
            || candidate.len() > 64
            || matches!(
                lower.as_str(),
                "minecraft"
                    | "java"
                    | "fabricloader"
                    | "fabric-loader"
                    | "fabric"
                    | "forge"
                    | "neoforge"
                    | "quilt_loader"
                    | "unknown"
                    | "client"
                    | "server"
            )
        {
            return;
        }
        if !found.iter().any(|existing: &String| existing.eq_ignore_ascii_case(candidate)) {
            found.push(candidate.to_string());
        }
    };

    // 1. Mixin attribution: `from mod sodium`, `in mod iris`, `mixins.sodium.json`, `sodium.mixins.json`
    if let Ok(re) = Regex::new(
        r"(?i)(?:from\s+mod|in\s+mod|mod\s+id:?|mod\s+file:)\s*['`\x22]?([a-z0-9_.-]+)['`\x22]?",
    ) {
        for cap in re.captures_iter(log) {
            if let Some(m) = cap.get(1) {
                let val = m.as_str().trim_end_matches(".jar");
                push(val);
            }
        }
    }
    if let Ok(re) = Regex::new(r"(?i)\b([a-z0-9_-]{2,40})\.mixins\.json\b") {
        for cap in re.captures_iter(log) {
            if let Some(m) = cap.get(1) {
                push(m.as_str());
            }
        }
    }
    if let Ok(re) = Regex::new(r"(?i)\bmixins\.([a-z0-9_-]{2,40})\.json\b") {
        for cap in re.captures_iter(log) {
            if let Some(m) = cap.get(1) {
                push(m.as_str());
            }
        }
    }
    // 2. Fabric resolution lines: `Mod 'Sodium' (sodium) 0.5.8 requires...`
    if let Ok(re) = Regex::new(r"(?i)Mod\s+'[^']+'\s+\(([a-z0-9_-]+)\)") {
        for cap in re.captures_iter(log) {
            if let Some(m) = cap.get(1) {
                push(m.as_str());
            }
        }
    }
    // 3. Forge/NeoForge failure: `Failure message: ... (modid)` or `Mod File: xxx.jar`
    if let Ok(re) = Regex::new(r"(?i)Mod\s+File:\s*(?:.+[\\/])?([a-z0-9_.+-]+)\.jar") {
        for cap in re.captures_iter(log) {
            if let Some(m) = cap.get(1) {
                push(m.as_str());
            }
        }
    }
    found.truncate(6);
    found
}

pub fn analyze_crash(
    log: &str,
    exit_code: Option<i32>,
    log_path: &str,
    play_time_secs: u64,
) -> CrashReport {
    let lower = log.to_ascii_lowercase();
    let cause_chain = extract_cause_chain(log);
    let culprits = extract_culprit_mods(log);
    let signal_line = cause_chain.first().cloned().or_else(|| {
        log.lines()
            .find(|line| {
                let l = line.to_ascii_lowercase();
                l.contains("exception") || l.contains("error:") || l.contains("caused by")
            })
            .map(|line| line.trim().chars().take(320).collect::<String>())
    });

    let mut report = CrashReport {
        level: if exit_code.unwrap_or(0) == 0 {
            "info".to_string()
        } else {
            "error".to_string()
        },
        kind: "unknown".to_string(),
        exit_code,
        title: "游戏已退出".to_string(),
        summary: "进程正常结束。".to_string(),
        suggestions: Vec::new(),
        log_path: log_path.to_string(),
        signal_line,
        play_time_secs,
        culprits: culprits.clone(),
        cause_chain,
    };

    if exit_code.unwrap_or(0) == 0 {
        return report;
    }

    // Many Windows GPU drivers / modded Fabric/Forge shutdown hooks exit with
    // -1 or 0xC0000005 after the player clicks the window close button and
    // Minecraft has already completed its clean shutdown ("Stopping!").
    let has_graceful_shutdown = lower.contains("stopping!")
        || lower.contains("stopping server")
        || lower.contains("saving worlds")
        || lower.contains("stopping worker threads")
        || lower.contains("sound engine shut down");
    let has_hard_crash = lower.contains("---- minecraft crash report ----")
        || lower.contains("outofmemoryerror")
        || lower.contains("java heap space")
        || lower.contains("hs_err_pid")
        || lower.contains("a fatal error has been detected")
        || lower.contains("exception in thread")
        || lower.contains("modresolutionexception")
        || lower.contains("mixinapplyerror")
        || lower.contains("modloadingexception")
        || lower.contains("incompatible mod set");
    if play_time_secs >= 10 && has_graceful_shutdown && !has_hard_crash {
        report.level = "info".to_string();
        report.kind = "closed".to_string();
        report.title = "游戏已退出".to_string();
        report.summary = "游戏窗口已关闭，世界与配置已完成收尾保存。".to_string();
        report.culprits.clear();
        return report;
    }

    if lower.contains("outofmemoryerror") || lower.contains("java heap space") {
        report.kind = "memory".to_string();
        report.title = "内存不足，JVM 堆空间耗尽".to_string();
        report.summary = "JVM 无法申请更多堆内存，游戏在加载或运行时崩溃。".to_string();
        report.suggestions = vec![
            "把内存调整到 4096–8192 MB 后重试".to_string(),
            "关闭占用较高的光影或大型高清资源包".to_string(),
            "确认使用的是 64 位 Java 运行时".to_string(),
        ];
        return report;
    }
    if lower.contains("unsupportedclassversionerror")
        || lower.contains("only recognizes class file versions")
    {
        report.kind = "java".to_string();
        report.title = "Java 版本过旧".to_string();
        report.summary = "游戏字节码需要更高版本的 Java 才能运行。".to_string();
        report.suggestions = vec![
            "在设置 → Java 中一键自动安装对应版本的托管 Java 运行时".to_string(),
            "查看版本要求的 Java 主版本（1.21+ 通常需要 Java 21）".to_string(),
        ];
        return report;
    }
    if lower.contains("mixinapplyerror")
        || lower.contains("invalidmixinexception")
        || lower.contains("mixintransformererror")
        || lower.contains("mixintargetalreadyloadedexception")
    {
        report.kind = "mods".to_string();
        report.title = "模组 Mixin 注入冲突".to_string();
        report.summary = if !culprits.is_empty() {
            format!(
                "检测到 Mixin 注入失败，疑似涉及模组：{}。",
                culprits.join("、")
            )
        } else {
            "某个模组的 Mixin 补丁与当前游戏版本或其他模组不兼容。".to_string()
        };
        report.suggestions = vec![
            if !culprits.is_empty() {
                format!("优先在模组页禁用或更新：{}", culprits.join("、"))
            } else {
                "在模组页禁用最近新增或更新的模组后重试".to_string()
            },
            "核对模组版本是否与当前 Minecraft 及加载器版本匹配".to_string(),
        ];
        return report;
    }
    if lower.contains("glfw error")
        || lower.contains("failed to create window")
        || lower.contains("failed to initialize glfw")
        || lower.contains("could not initialize glfw")
        || lower.contains("pixel format not accelerated")
        || lower.contains("openglexception")
        || lower.contains("no opengl context")
        || lower.contains("could not create opengl context")
        || lower.contains("failed to create opengl context")
    {
        report.kind = "graphics".to_string();
        report.title = "图形上下文初始化失败".to_string();
        report.summary = "OpenGL / 显卡驱动没有成功创建游戏窗口。".to_string();
        report.suggestions = vec![
            "更新显卡驱动，或在笔记本上切换到独立显卡".to_string(),
            "尝试关闭光影与 OptiFine 的快速渲染设置".to_string(),
            "远程桌面环境可能不支持 OpenGL，请在本机运行".to_string(),
        ];
        return report;
    }
    if lower.contains("missing or unsupported mandatory dependencies")
        || lower.contains("incompatible mod set")
        || lower.contains("incompatible mods found")
        || lower.contains("modresolutionexception")
        || lower.contains("modloadingexception")
        || lower.contains("duplicate mods")
        || lower.contains("formoderror")
    {
        report.kind = "mods".to_string();
        report.title = "模组加载或依赖冲突".to_string();
        report.summary = if !culprits.is_empty() {
            format!(
                "模组加载器在启动阶段终止，定位到相关模组：{}。",
                culprits.join("、")
            )
        } else {
            "模组加载器在游戏启动前终止了进程。".to_string()
        };
        report.suggestions = vec![
            if !culprits.is_empty() {
                format!("前往模组页检查并调整：{}", culprits.join("、"))
            } else {
                "在模组页查看缺失依赖和重复模组".to_string()
            },
            "确认所有模组都兼容当前游戏与加载器版本".to_string(),
        ];
        return report;
    }
    if lower.contains("could not find or load main class")
        || lower.contains("classnotfoundexception")
        || lower.contains("no such file")
    {
        report.kind = "files".to_string();
        report.title = "核心文件不完整".to_string();
        report.summary = "启动器找不到主类或关键运行库。".to_string();
        report.suggestions = vec![
            "回到首页运行「感知修复」重新校验核心文件".to_string(),
            "确认版本没有被杀毒软件隔离".to_string(),
        ];
        return report;
    }
    if lower.contains("accessdeniedexception") || lower.contains("permission denied") {
        report.kind = "files".to_string();
        report.title = "文件访问被拒绝".to_string();
        report.summary = "游戏无法写入存档、日志或配置目录。".to_string();
        report.suggestions = vec![
            "把游戏目录移到不受保护的路径，或以管理员身份运行".to_string(),
            "检查杀毒软件的“受控文件夹访问”是否拦截了 Java".to_string(),
        ];
        return report;
    }
    if lower.contains("failure to verify access token") || lower.contains("invalid session") {
        report.kind = "auth".to_string();
        report.title = "登录会话失效".to_string();
        report.summary = "离线或用旧令牌启动时，服务器拒绝了身份验证。".to_string();
        report.suggestions = vec![
            "单人游戏不受影响，多人游戏请等待在线登录功能".to_string(),
            "删除版本级会话缓存后重试".to_string(),
        ];
        return report;
    }
    report.title = "游戏异常退出".to_string();
    report.summary = format!(
        "游戏以退出码 {} 结束。已保留完整日志，方便继续定位。",
        exit_code.unwrap_or(-1)
    );
    report.suggestions = vec![
        "打开日志，搜索第一条 Exception 或 Caused by".to_string(),
        "关闭最近安装的模组或光影后重试".to_string(),
        "使用「感知」执行一次文件完整性检查".to_string(),
    ];
    report
}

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
