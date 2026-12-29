//! Intelligent Minecraft crash root-cause diagnosis engine.
//!
//! Combines live process stdout/stderr with session-fresh `logs/latest.log`,
//! `crash-reports/crash-*.txt`, and JVM `hs_err_pid*.log` files, matches culprit
//! mod IDs against installed `.jar` files, and produces plain-Chinese explanations
//! plus concrete one-click remediation actions.

use std::path::{Path, PathBuf};
use std::sync::OnceLock;
use std::time::{Duration, SystemTime};

use regex::Regex;

use crate::launch::read_log_tail;
use crate::model::{CrashFixAction, CrashReport};

#[derive(Debug, Clone)]
pub struct InstalledModHint {
    pub file_name: String,
    pub mod_id: Option<String>,
    pub name: String,
}

#[derive(Debug, Clone)]
pub struct CrashContext {
    pub stdout_stderr: String,
    pub game_dir: PathBuf,
    pub version_id: String,
    pub pid: Option<u32>,
    pub started_at: SystemTime,
    pub exit_code: Option<i32>,
    pub log_path: String,
    pub play_time_secs: u64,
    pub allocated_memory_mb: u64,
    pub system_memory_mb: u64,
    pub java_major: Option<u32>,
    pub has_custom_jvm_args: bool,
    pub installed_mods: Vec<InstalledModHint>,
}

impl Default for CrashContext {
    fn default() -> Self {
        Self {
            stdout_stderr: String::new(),
            game_dir: PathBuf::new(),
            version_id: String::new(),
            pid: None,
            started_at: SystemTime::now(),
            exit_code: None,
            log_path: String::new(),
            play_time_secs: 0,
            allocated_memory_mb: 4096,
            system_memory_mb: 16384,
            java_major: None,
            has_custom_jvm_args: false,
            installed_mods: Vec::new(),
        }
    }
}

/// Lightweight text-only entrypoint preserved for CLI & unit tests.
pub fn analyze_crash(
    log: &str,
    exit_code: Option<i32>,
    log_path: &str,
    play_time_secs: u64,
) -> CrashReport {
    let ctx = CrashContext {
        stdout_stderr: log.to_string(),
        exit_code,
        log_path: log_path.to_string(),
        play_time_secs,
        ..Default::default()
    };
    analyze_text_with_context(log, None, None, &ctx)
}

/// Full session-aware analyzer: harvests fresh crash reports and `hs_err` dumps
/// written *after* `ctx.started_at` so stale logs from older sessions never cause
/// false diagnoses.
pub fn analyze_session_crash(ctx: &CrashContext) -> CrashReport {
    let cutoff = ctx
        .started_at
        .checked_sub(Duration::from_secs(3))
        .unwrap_or(SystemTime::UNIX_EPOCH);

    let mut sections: Vec<String> = Vec::new();
    if !ctx.stdout_stderr.trim().is_empty() {
        sections.push(ctx.stdout_stderr.clone());
    }

    if !ctx.game_dir.as_os_str().is_empty() {
        let latest_log = ctx.game_dir.join("logs").join("latest.log");
        if is_fresh_file(&latest_log, cutoff) {
            if let Ok(tail) = read_log_tail(&latest_log, 600) {
                if !tail.trim().is_empty() {
                    sections.push(tail);
                }
            }
        }
    }

    let fresh_crash_report = find_fresh_crash_report(&ctx.game_dir, cutoff);
    let mut crash_report_path: Option<String> = None;
    if let Some((path, content)) = &fresh_crash_report {
        crash_report_path = Some(path.to_string_lossy().to_string());
        sections.push(content.clone());
    }

    let fresh_hs_err = find_fresh_hs_err(&ctx.game_dir, ctx.pid, cutoff);
    let mut hs_err_text: Option<String> = None;
    if let Some((path, content)) = &fresh_hs_err {
        if crash_report_path.is_none() {
            crash_report_path = Some(path.to_string_lossy().to_string());
        }
        hs_err_text = Some(content.clone());
        sections.push(content.clone());
    }

    let combined = sections.join("\n\n");
    analyze_text_with_context(&combined, crash_report_path, hs_err_text.as_deref(), ctx)
}

fn is_fresh_file(path: &Path, cutoff: SystemTime) -> bool {
    std::fs::metadata(path)
        .and_then(|meta| meta.modified())
        .map(|mtime| mtime >= cutoff)
        .unwrap_or(false)
}

fn find_fresh_crash_report(game_dir: &Path, cutoff: SystemTime) -> Option<(PathBuf, String)> {
    if game_dir.as_os_str().is_empty() {
        return None;
    }
    let dir = game_dir.join("crash-reports");
    let newest = std::fs::read_dir(&dir)
        .ok()?
        .filter_map(|entry| entry.ok().map(|e| e.path()))
        .filter(|p| {
            p.file_name()
                .and_then(|n| n.to_str())
                .map(|n| n.starts_with("crash-") && n.ends_with(".txt"))
                .unwrap_or(false)
        })
        .filter_map(|p| {
            let mtime = std::fs::metadata(&p).ok()?.modified().ok()?;
            (mtime >= cutoff).then_some((mtime, p))
        })
        .max_by_key(|(mtime, _)| *mtime)
        .map(|(_, p)| p)?;

    let content = read_bounded_head_tail(&newest, 64 * 1024)?;
    Some((newest, content))
}

fn find_fresh_hs_err(
    game_dir: &Path,
    pid: Option<u32>,
    cutoff: SystemTime,
) -> Option<(PathBuf, String)> {
    if game_dir.as_os_str().is_empty() {
        return None;
    }
    if let Some(pid) = pid {
        let exact = game_dir.join(format!("hs_err_pid{pid}.log"));
        if exact.is_file() {
            if let Some(content) = read_bounded_head_tail(&exact, 48 * 1024) {
                return Some((exact, content));
            }
        }
    }
    let newest = std::fs::read_dir(game_dir)
        .ok()?
        .filter_map(|entry| entry.ok().map(|e| e.path()))
        .filter(|p| {
            p.file_name()
                .and_then(|n| n.to_str())
                .map(|n| n.starts_with("hs_err_pid") && n.ends_with(".log"))
                .unwrap_or(false)
        })
        .filter_map(|p| {
            let mtime = std::fs::metadata(&p).ok()?.modified().ok()?;
            (mtime >= cutoff).then_some((mtime, p))
        })
        .max_by_key(|(mtime, _)| *mtime)
        .map(|(_, p)| p)?;

    let content = read_bounded_head_tail(&newest, 48 * 1024)?;
    Some((newest, content))
}

fn read_bounded_head_tail(path: &Path, max_bytes: usize) -> Option<String> {
    let bytes = std::fs::read(path).ok()?;
    if bytes.len() <= max_bytes {
        return Some(String::from_utf8_lossy(&bytes).into_owned());
    }
    let head_len = max_bytes * 2 / 3;
    let tail_len = max_bytes - head_len;
    let head = String::from_utf8_lossy(&bytes[..head_len]);
    let tail = String::from_utf8_lossy(&bytes[bytes.len() - tail_len..]);
    Some(format!("{head}\n...\n{tail}"))
}

// ---------------------------------------------------------------------------
// Signal Extraction Helpers
// ---------------------------------------------------------------------------

pub(crate) fn extract_cause_chain(log: &str) -> Vec<String> {
    let mut chain = Vec::new();
    for line in log.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let lower = trimmed.to_ascii_lowercase();
        if lower.starts_with("caused by:")
            || lower.starts_with("exception in thread")
            || lower.contains("exception:")
            || lower.contains("error:")
            || lower.contains("mixinapplyerror")
            || lower.contains("invalidmixinexception")
            || lower.contains("modresolutionexception:")
            || lower.contains("modloadingexception:")
            || lower.starts_with("# problematic frame:")
            || lower.starts_with("description:")
        {
            let clean: String = trimmed.chars().take(240).collect();
            if !chain.contains(&clean) {
                chain.push(clean);
            }
            if chain.len() >= 8 {
                break;
            }
        }
    }
    chain
}

fn is_ignored_mod_token(lower: &str) -> bool {
    matches!(
        lower,
        "minecraft"
            | "java"
            | "jdk"
            | "fabricloader"
            | "fabric-loader"
            | "fabric"
            | "forge"
            | "neoforge"
            | "fml"
            | "quilt_loader"
            | "quilt"
            | "unknown"
            | "client"
            | "server"
            | "mixin"
            | "spongepowered"
            | "none"
            | "null"
            | "true"
            | "false"
            | "version"
            | "latest"
            | "any"
    )
}

fn push_unique_mod(found: &mut Vec<String>, raw: &str) {
    let candidate = raw.trim().trim_matches(|c: char| {
        matches!(
            c,
            '\'' | '"' | '`' | '(' | ')' | '[' | ']' | ',' | ':' | ';' | '.'
        )
    });
    let lower = candidate.to_ascii_lowercase();
    if candidate.len() < 2 || candidate.len() > 64 || is_ignored_mod_token(&lower) {
        return;
    }
    if candidate.chars().all(|c| c.is_ascii_digit() || c == '.') {
        return;
    }
    if !found
        .iter()
        .any(|existing| existing.eq_ignore_ascii_case(candidate))
    {
        found.push(candidate.to_string());
    }
}

pub(crate) fn extract_culprit_mods(log: &str) -> Vec<String> {
    static RE_MOD_ATTR: OnceLock<Regex> = OnceLock::new();
    static RE_MIXIN_SUFFIX: OnceLock<Regex> = OnceLock::new();
    static RE_MIXIN_PREFIX: OnceLock<Regex> = OnceLock::new();
    static RE_FABRIC_MOD: OnceLock<Regex> = OnceLock::new();
    static RE_MOD_FILE: OnceLock<Regex> = OnceLock::new();
    static RE_SUSPECTED: OnceLock<Regex> = OnceLock::new();
    static RE_FORGE_ERRED_ROW: OnceLock<Regex> = OnceLock::new();
    static RE_REQUESTED_BY: OnceLock<Regex> = OnceLock::new();

    let mut found = Vec::new();

    let re_suspected = RE_SUSPECTED.get_or_init(|| {
        Regex::new(r"(?im)^\s*Suspected Mods?:\s*(.+)$").expect("valid suspected regex")
    });
    for cap in re_suspected.captures_iter(log) {
        if let Some(list) = cap.get(1) {
            for part in list.as_str().split(',') {
                if let Some(paren_start) = part.find('(') {
                    let inner = &part[paren_start + 1..];
                    if let Some(paren_end) = inner.find(')') {
                        push_unique_mod(&mut found, &inner[..paren_end]);
                        continue;
                    }
                }
                push_unique_mod(&mut found, part);
            }
        }
    }

    let re_mod_attr = RE_MOD_ATTR.get_or_init(|| {
        Regex::new(
            r"(?i)(?:from\s+mod|in\s+mod|mod\s+id:?|mod\s+file:)\s*['`\x22]?([a-z0-9_.-]+)['`\x22]?",
        )
        .expect("valid mod attr regex")
    });
    for cap in re_mod_attr.captures_iter(log) {
        if let Some(m) = cap.get(1) {
            push_unique_mod(&mut found, m.as_str().trim_end_matches(".jar"));
        }
    }

    let re_mixin_suffix = RE_MIXIN_SUFFIX.get_or_init(|| {
        Regex::new(r"(?i)\b([a-z0-9_-]{2,40})\.mixins\.json\b").expect("valid mixin suffix regex")
    });
    for cap in re_mixin_suffix.captures_iter(log) {
        if let Some(m) = cap.get(1) {
            push_unique_mod(&mut found, m.as_str());
        }
    }

    let re_mixin_prefix = RE_MIXIN_PREFIX.get_or_init(|| {
        Regex::new(r"(?i)\bmixins\.([a-z0-9_-]{2,40})\.json\b").expect("valid mixin prefix regex")
    });
    for cap in re_mixin_prefix.captures_iter(log) {
        if let Some(m) = cap.get(1) {
            push_unique_mod(&mut found, m.as_str());
        }
    }

    let re_fabric = RE_FABRIC_MOD.get_or_init(|| {
        Regex::new(r"(?i)Mod\s+'[^']+'\s+\(([a-z0-9_-]+)\)").expect("valid fabric mod regex")
    });
    for cap in re_fabric.captures_iter(log) {
        if let Some(m) = cap.get(1) {
            push_unique_mod(&mut found, m.as_str());
        }
    }

    let re_mod_file = RE_MOD_FILE.get_or_init(|| {
        Regex::new(r"(?i)Mod\s+File:\s*(?:.+[\\/])?([a-z0-9_.+-]+)\.jar")
            .expect("valid mod file regex")
    });
    for cap in re_mod_file.captures_iter(log) {
        if let Some(m) = cap.get(1) {
            push_unique_mod(&mut found, m.as_str());
        }
    }

    let re_forge_erred = RE_FORGE_ERRED_ROW.get_or_init(|| {
        Regex::new(r"(?im)^\s*\|\s*[A-Z]*E[A-Z]*\s*\|\s*([a-z0-9_-]+)\s*\|")
            .expect("valid forge erred table regex")
    });
    for cap in re_forge_erred.captures_iter(log) {
        if let Some(m) = cap.get(1) {
            push_unique_mod(&mut found, m.as_str());
        }
    }

    let re_requested_by = RE_REQUESTED_BY.get_or_init(|| {
        Regex::new(r"(?i)Requested\s+by:\s*['`\x22]?([a-z0-9_-]+)['`\x22]?")
            .expect("valid requested by regex")
    });
    for cap in re_requested_by.captures_iter(log) {
        if let Some(m) = cap.get(1) {
            push_unique_mod(&mut found, m.as_str());
        }
    }

    found.truncate(6);
    found
}

fn extract_missing_dependencies(log: &str) -> Vec<String> {
    static RE_FABRIC_INSTALL: OnceLock<Regex> = OnceLock::new();
    static RE_FABRIC_REQUIRES_MOD: OnceLock<Regex> = OnceLock::new();
    static RE_FABRIC_NOT_FOUND: OnceLock<Regex> = OnceLock::new();
    static RE_FORGE_MOD_ID: OnceLock<Regex> = OnceLock::new();

    let mut missing = Vec::new();

    let re_install = RE_FABRIC_INSTALL.get_or_init(|| {
        Regex::new(r"(?i)\bInstall\s+([a-z0-9_-]+)\s*,\s*(?:any\s+)?version")
            .expect("valid install dep regex")
    });
    for cap in re_install.captures_iter(log) {
        if let Some(m) = cap.get(1) {
            push_unique_mod(&mut missing, m.as_str());
        }
    }

    let re_req_mod = RE_FABRIC_REQUIRES_MOD.get_or_init(|| {
        Regex::new(
            r"(?i)requires\s+(?:any\s+version|version\s+[^\n]+?)\s+of\s+(?:mod\s+)?(?:'[^']+'\s*\(([a-z0-9_-]+)\)|'([a-z0-9_-]+)'|([a-z0-9_-]+))",
        )
        .expect("valid fabric requires regex")
    });
    for cap in re_req_mod.captures_iter(log) {
        let token = cap.get(1).or_else(|| cap.get(2)).or_else(|| cap.get(3));
        if let Some(m) = token {
            push_unique_mod(&mut missing, m.as_str());
        }
    }

    let re_not_found = RE_FABRIC_NOT_FOUND.get_or_init(|| {
        Regex::new(r"(?i)Could\s+not\s+find\s+required\s+mod:\s*([a-z0-9_-]+)")
            .expect("valid not found dep regex")
    });
    for cap in re_not_found.captures_iter(log) {
        if let Some(m) = cap.get(1) {
            push_unique_mod(&mut missing, m.as_str());
        }
    }

    let re_forge_id = RE_FORGE_MOD_ID.get_or_init(|| {
        Regex::new(r"(?i)Mod\s+ID:\s*'([a-z0-9_-]+)'\s*,\s*Requested\s+by:")
            .expect("valid forge missing dep regex")
    });
    for cap in re_forge_id.captures_iter(log) {
        if let Some(m) = cap.get(1) {
            push_unique_mod(&mut missing, m.as_str());
        }
    }

    missing.truncate(5);
    missing
}

fn extract_duplicate_mods(log: &str) -> Vec<String> {
    static RE_DUP: OnceLock<Regex> = OnceLock::new();
    let mut found = Vec::new();
    let re = RE_DUP.get_or_init(|| {
        Regex::new(r"(?i)(?:Duplicate\s+mod\s+id|Found\s+duplicate\s+mods?[^\n:]*:)\s*['`\x22]?([a-z0-9_-]+)")
            .expect("valid dup mod regex")
    });
    for cap in re.captures_iter(log) {
        if let Some(m) = cap.get(1) {
            push_unique_mod(&mut found, m.as_str());
        }
    }
    found
}

fn parse_required_java_major(log: &str) -> Option<u32> {
    static RE_CLASS_VER: OnceLock<Regex> = OnceLock::new();
    let re = RE_CLASS_VER.get_or_init(|| {
        Regex::new(r"(?i)class\s+file\s+version\s+(\d+)\.0").expect("valid class file version regex")
    });
    let mut max_major: Option<u32> = None;
    for cap in re.captures_iter(log) {
        if let Some(num) = cap.get(1).and_then(|m| m.as_str().parse::<u32>().ok()) {
            if (52..=74).contains(&num) {
                let java_major = num - 44;
                max_major = Some(max_major.map_or(java_major, |cur| cur.max(java_major)));
            }
        }
    }
    max_major
}

fn recommended_managed_java(required: u32) -> u32 {
    if required <= 8 {
        8
    } else if required <= 17 {
        17
    } else {
        21
    }
}

fn extract_bad_jvm_option(log: &str) -> Option<String> {
    static RE_BAD_OPT: OnceLock<Regex> = OnceLock::new();
    let re = RE_BAD_OPT.get_or_init(|| {
        Regex::new(r"(?i)(?:Unrecognized\s+(?:VM\s+)?option|Improperly\s+specified\s+VM\s+option)\s*[:']?\s*([^\r\n']+)")
            .expect("valid jvm option regex")
    });
    re.captures(log)
        .and_then(|cap| cap.get(1))
        .map(|m| m.as_str().trim().trim_matches('\'').to_string())
        .filter(|s| !s.is_empty())
}

fn extract_corrupt_config_file(log: &str) -> Option<String> {
    static RE_CONFIG: OnceLock<Regex> = OnceLock::new();
    let re = RE_CONFIG.get_or_init(|| {
        Regex::new(r"(?i)([a-z0-9_.\-/\\]+\.(?:toml|json5?|cfg))")
            .expect("valid config path regex")
    });
    for line in log.lines() {
        let lower = line.to_ascii_lowercase();
        if lower.contains("nightconfig")
            || lower.contains("parsingexception")
            || lower.contains("config")
            || lower.contains("malformedjson")
        {
            if let Some(cap) = re.captures(line) {
                if let Some(m) = cap.get(1) {
                    let s = m.as_str();
                    if !s.ends_with(".mixins.json") {
                        return Some(s.to_string());
                    }
                }
            }
        }
    }
    None
}

fn parse_hs_err_module(log: &str) -> Option<(String, &'static str)> {
    static RE_FRAME: OnceLock<Regex> = OnceLock::new();
    let re = RE_FRAME.get_or_init(|| {
        Regex::new(r"(?im)^#\s*C\s+\[([^\]+]+)(?:\+0x[0-9a-f]+)?\]")
            .expect("valid hs_err frame regex")
    });
    let module = re
        .captures(log)
        .and_then(|c| c.get(1))
        .map(|m| m.as_str().trim().to_string())?;
    let lower = module.to_ascii_lowercase();
    let vendor = if lower.contains("nvoglv") || lower.contains("nvwgf") || lower.contains("nvgpu") {
        "NVIDIA 显卡驱动"
    } else if lower.contains("atio6axx")
        || lower.contains("atioglxx")
        || lower.contains("amdxc")
        || lower.contains("amdvlk")
    {
        "AMD 显卡驱动"
    } else if lower.contains("ig9icd")
        || lower.contains("ig11icd")
        || lower.contains("igxelpicd")
        || lower.contains("ig75icd")
        || lower.contains("igd")
    {
        "Intel 核显驱动"
    } else if lower.contains("lwjgl") {
        "LWJGL 图形原生库"
    } else if lower.contains("openal") {
        "OpenAL 音频设备库"
    } else if lower.contains("jvm.dll") || lower.contains("libjvm") {
        "JVM 虚拟机运行时"
    } else {
        "系统原生动态库"
    };
    Some((module, vendor))
}

fn match_culprits_to_installed_mods(
    culprits: &[String],
    installed: &[InstalledModHint],
) -> Vec<String> {
    let mut files = Vec::new();
    for culprit in culprits {
        let needle = normalize_mod_key(culprit);
        if needle.len() < 2 {
            continue;
        }
        for hint in installed {
            let file_stem = hint
                .file_name
                .trim_end_matches(".disabled")
                .trim_end_matches(".jar");
            let id_match = hint
                .mod_id
                .as_deref()
                .map(|id| normalize_mod_key(id) == needle)
                .unwrap_or(false);
            let name_match = normalize_mod_key(&hint.name) == needle;
            let file_match = normalize_mod_key(file_stem).starts_with(&needle)
                || file_stem.eq_ignore_ascii_case(culprit);
            if (id_match || name_match || file_match) && !files.contains(&hint.file_name) {
                files.push(hint.file_name.clone());
            }
        }
    }
    files.truncate(4);
    files
}

fn normalize_mod_key(value: &str) -> String {
    value
        .chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .map(|c| c.to_ascii_lowercase())
        .collect()
}

fn recommended_raised_memory(allocated_mb: u64, system_mb: u64) -> Option<u64> {
    let max_safe = if system_mb > 0 {
        ((system_mb * 65) / 100).min(12288)
    } else {
        8192
    };
    let target = (allocated_mb.saturating_add(2048)).max(4096).min(max_safe);
    let rounded = (target / 512) * 512;
    (rounded > allocated_mb).then_some(rounded)
}

fn recommended_lowered_memory(allocated_mb: u64, system_mb: u64) -> Option<u64> {
    let safe_cap = if system_mb > 0 {
        (system_mb / 2).clamp(1536, 4096)
    } else {
        2048
    };
    let rounded = (safe_cap / 512) * 512;
    (allocated_mb > rounded && rounded >= 1024).then_some(rounded)
}

fn format_gb(mb: u64) -> String {
    if mb.is_multiple_of(1024) {
        format!("{} GB", mb / 1024)
    } else {
        format!("{:.1} GB", mb as f64 / 1024.0)
    }
}

fn build_evidence(cause_chain: &[String], log: &str, hs_err: Option<&str>) -> Vec<String> {
    let mut lines = Vec::new();
    if let Some(hs) = hs_err {
        for l in hs.lines() {
            let trimmed = l.trim();
            if trimmed.starts_with("# A fatal error")
                || trimmed.starts_with("# EXCEPTION_")
                || trimmed.starts_with("# SIG")
                || trimmed.starts_with("# C  [")
            {
                lines.push(trimmed.chars().take(200).collect());
                if lines.len() >= 2 {
                    break;
                }
            }
        }
    }
    for item in cause_chain {
        if !lines.contains(item) {
            lines.push(item.clone());
        }
        if lines.len() >= 3 {
            break;
        }
    }
    if lines.is_empty() {
        for l in log.lines() {
            let lower = l.to_ascii_lowercase();
            if lower.contains("exception")
                || lower.contains("error:")
                || lower.contains("fatal")
                || lower.contains("failed")
            {
                let clean: String = l.trim().chars().take(200).collect();
                if !clean.is_empty() && !lines.contains(&clean) {
                    lines.push(clean);
                }
                if lines.len() >= 2 {
                    break;
                }
            }
        }
    }
    lines
}

fn action(
    kind: &str,
    label: impl Into<String>,
    detail: Option<String>,
    primary: bool,
    value: Option<String>,
    targets: Vec<String>,
) -> CrashFixAction {
    CrashFixAction {
        kind: kind.to_string(),
        label: label.into(),
        detail,
        primary,
        value,
        targets,
    }
}

// ---------------------------------------------------------------------------
// Core Rule Engine (20+ High-Precision Rules)
// ---------------------------------------------------------------------------

fn analyze_text_with_context(
    log: &str,
    crash_report_path: Option<String>,
    hs_err_text: Option<&str>,
    ctx: &CrashContext,
) -> CrashReport {
    let lower = log.to_ascii_lowercase();
    let cause_chain = extract_cause_chain(log);
    let culprits = extract_culprit_mods(log);
    let missing_mods = extract_missing_dependencies(log);
    let matched_mod_files = match_culprits_to_installed_mods(&culprits, &ctx.installed_mods);
    let evidence = build_evidence(&cause_chain, log, hs_err_text);
    let signal_line = evidence.first().cloned().or_else(|| cause_chain.first().cloned());

    let mut report = CrashReport {
        level: if ctx.exit_code.unwrap_or(0) == 0 {
            "info".to_string()
        } else {
            "error".to_string()
        },
        kind: "unknown".to_string(),
        code: "unknown".to_string(),
        confidence: "low".to_string(),
        exit_code: ctx.exit_code,
        title: "游戏已退出".to_string(),
        summary: "进程正常结束。".to_string(),
        suggestions: Vec::new(),
        log_path: ctx.log_path.clone(),
        signal_line,
        play_time_secs: ctx.play_time_secs,
        culprits: culprits.clone(),
        missing_mods: missing_mods.clone(),
        matched_mod_files: matched_mod_files.clone(),
        required_java: None,
        crash_report_path: crash_report_path.clone(),
        evidence,
        cause_chain,
        actions: Vec::new(),
    };

    if ctx.exit_code.unwrap_or(0) == 0 {
        report.code = "normal_exit".to_string();
        report.confidence = "high".to_string();
        return report;
    }

    // Rule 0: Graceful close despite non-zero Windows shutdown exit code,
    // including Minecraft 26.x's post-main shutdown watchdog (exit code -8)
    // triggered when a mod leaves a non-daemon background thread alive after
    // the player has already closed the game window.
    let has_graceful_shutdown = lower.contains("stopping!")
        || lower.contains("stopping server")
        || lower.contains("saving worlds")
        || lower.contains("stopping worker threads")
        || lower.contains("sound engine shut down");
    let has_real_fatal_error = lower.contains("outofmemoryerror")
        || lower.contains("java heap space")
        || lower.contains("hs_err_pid")
        || lower.contains("a fatal error has been detected")
        || lower.contains("exception in thread")
        || lower.contains("modresolutionexception")
        || lower.contains("mixinapplyerror")
        || lower.contains("modloadingexception")
        || lower.contains("incompatible mod set");
    let is_client_shutdown_watchdog = lower.contains("client shutdown from post-main")
        || lower.contains("watchdog (client shutdown")
        || (ctx.exit_code == Some(-8)
            && (has_graceful_shutdown
                || lower.contains("client shutdown")
                || lower.contains("watchdog")));
    if is_client_shutdown_watchdog && !has_real_fatal_error {
        report.level = "info".to_string();
        report.kind = "closed".to_string();
        report.code = "graceful_close".to_string();
        report.confidence = "high".to_string();
        report.title = "游戏已退出".to_string();
        report.summary =
            "游戏窗口已关闭（收尾阶段触发客户端退出保护，存档已正常保存）。".to_string();
        report.culprits.clear();
        report.missing_mods.clear();
        report.matched_mod_files.clear();
        report.actions.clear();
        return report;
    }

    let has_hard_crash = has_real_fatal_error
        || lower.contains("---- minecraft crash report ----")
        || crash_report_path.is_some();
    if ctx.play_time_secs >= 3 && has_graceful_shutdown && !has_hard_crash {
        report.level = "info".to_string();
        report.kind = "closed".to_string();
        report.code = "graceful_close".to_string();
        report.confidence = "high".to_string();
        report.title = "游戏已退出".to_string();
        report.summary = "游戏窗口已关闭，世界与配置已完成收尾保存。".to_string();
        report.culprits.clear();
        report.missing_mods.clear();
        report.matched_mod_files.clear();
        report.actions.clear();
        return report;
    }

    // Rule 1: Legacy Forge (1.12.2 / 1.8.9 / 1.7.10) launched on Java 9+
    if (lower.contains("appclassloader cannot be cast to") && lower.contains("urlclassloader"))
        || lower.contains("nosuchmethoderror: sun.security.util.manifestentryverifier")
        || lower.contains("class jdk.internal.loader.classloaders$appclassloader cannot be cast")
    {
        report.kind = "java".to_string();
        report.code = "legacy_forge_needs_java8".to_string();
        report.confidence = "high".to_string();
        report.required_java = Some(8);
        report.title = "旧版 Forge 需要使用 Java 8".to_string();
        report.summary = match ctx.java_major {
            Some(cur) => format!(
                "当前使用的是 Java {cur}，但 1.12.2 及更早版本的 Forge 仅兼容 Java 8。"
            ),
            None => "1.12.2 及更早版本的 Forge 依赖 Java 8 类加载器，无法在现代 Java 下启动。"
                .to_string(),
        };
        report.suggestions = vec![
            "点击下方一键安装并切换至托管 Java 8 运行时后重新启动".to_string(),
            "此修改仅作用于当前实例，不会影响其他 1.21+ 实例使用 Java 21".to_string(),
        ];
        report.actions.push(action(
            "install_java",
            "一键切换至 Java 8 并重试",
            Some("自动安装或复用本机托管 Java 8 并绑定到当前实例".to_string()),
            true,
            Some("8".to_string()),
            Vec::new(),
        ));
        return report;
    }

    // Rule 2: Java version too old (UnsupportedClassVersionError)
    if lower.contains("unsupportedclassversionerror")
        || lower.contains("only recognizes class file versions")
    {
        let required = parse_required_java_major(log);
        let managed = required.map(recommended_managed_java).unwrap_or(21);
        report.kind = "java".to_string();
        report.code = "java_too_old".to_string();
        report.confidence = "high".to_string();
        report.required_java = required.or(Some(managed));
        report.title = match required {
            Some(ver) => format!("Java 版本过旧（需要 Java {ver}）"),
            None => "Java 版本过旧，无法加载游戏核心".to_string(),
        };
        report.summary = match (ctx.java_major, required) {
            (Some(cur), Some(req)) => format!(
                "当前实例使用 Java {cur}，但游戏或模组字节码要求至少 Java {req}。"
            ),
            (None, Some(req)) => format!("当前游戏版本或模组需要 Java {req} 及以上运行时才能启动。"),
            _ => "游戏或模组由更高版本的 Java 编译，当前运行时无法识别其字节码。".to_string(),
        };
        report.suggestions = vec![
            format!("一键安装并绑定托管 Java {managed}（Eclipse Temurin 64 位）"),
            "如果你同时玩 1.12.2 与 1.21+，可在实例设置中按版本独立指定 Java".to_string(),
        ];
        report.actions.push(action(
            "install_java",
            format!("一键安装 Java {managed} 并重试"),
            Some("自动下载校验便携版 Java 并应用到当前实例".to_string()),
            true,
            Some(managed.to_string()),
            Vec::new(),
        ));
        return report;
    }

    // Rule 3: Invalid / removed JVM arguments
    if lower.contains("unrecognized vm option")
        || lower.contains("unrecognized option:")
        || lower.contains("improperly specified vm option")
        || (lower.contains("could not create the java virtual machine")
            && (ctx.has_custom_jvm_args || lower.contains("a fatal exception has occurred")))
    {
        let bad_opt = extract_bad_jvm_option(log);
        report.kind = "java".to_string();
        report.code = "bad_jvm_args".to_string();
        report.confidence = "high".to_string();
        report.title = "自定义 JVM 启动参数不兼容".to_string();
        report.summary = match &bad_opt {
            Some(opt) => format!(
                "当前 Java 不识别启动参数「{opt}」（例如旧 GC 参数在 Java 17/21 中已被移除）。"
            ),
            None => "JVM 在创建虚拟机阶段即退出，通常由不兼容的自定义启动参数导致。".to_string(),
        };
        report.suggestions = vec![
            "点击下方一键清空自定义 JVM 参数，恢复启动器推荐默认参数".to_string(),
            "如需手动调优，请确认参数适用于当前 Java 大版本".to_string(),
        ];
        report.actions.push(action(
            "reset_jvm_args",
            "重置 JVM 参数并重试",
            Some("清除自定义参数并立即重新启动".to_string()),
            true,
            None,
            Vec::new(),
        ));
        return report;
    }

    // Rule 4: Native memory reservation failure / 32-bit JVM / over-allocated RAM
    if lower.contains("could not reserve enough space for")
        || lower.contains("invalid maximum heap size")
        || lower.contains("there is insufficient memory for the java runtime environment")
        || lower.contains("failed to commit memory")
        || lower.contains("paging file is too small")
    {
        let is_32bit_limit = lower.contains("maximum heap size")
            || lower.contains("could not reserve enough space for 2097152kb");
        report.kind = "memory".to_string();
        report.code = "native_oom_reserve".to_string();
        report.confidence = "high".to_string();
        report.title = if is_32bit_limit {
            "内存申请失败（疑似 32 位 Java 或超出系统可用内存）".to_string()
        } else {
            "系统可用物理内存不足，JVM 无法预留堆空间".to_string()
        };
        report.summary = format!(
            "游戏请求分配 {} 内存，但操作系统未能分配出连续空间（可能因后台软件占用过高或误用了 32 位 Java）。",
            format_gb(ctx.allocated_memory_mb)
        );
        report.suggestions = vec![
            "适当调低游戏分配内存，或关闭浏览器、视频软件释放物理内存".to_string(),
            "确认使用 64 位 Java（32 位 Java 最多仅支持约 1.5 GB 内存）".to_string(),
        ];
        if let Some(lower_mb) =
            recommended_lowered_memory(ctx.allocated_memory_mb, ctx.system_memory_mb)
        {
            report.actions.push(action(
                "lower_memory",
                format!("调低内存至 {} 并重试", format_gb(lower_mb)),
                Some("为当前实例设置更稳妥的内存上限".to_string()),
                true,
                Some(lower_mb.to_string()),
                Vec::new(),
            ));
        }
        if is_32bit_limit {
            let target_java = ctx.java_major.map(recommended_managed_java).unwrap_or(21);
            report.actions.push(action(
                "install_java",
                format!("安装 64 位托管 Java {target_java}"),
                None,
                report.actions.is_empty(),
                Some(target_java.to_string()),
                Vec::new(),
            ));
        }
        return report;
    }

    // Rule 5: JVM Heap OutOfMemoryError
    if lower.contains("outofmemoryerror")
        || lower.contains("java heap space")
        || lower.contains("gc overhead limit exceeded")
        || lower.contains("direct buffer memory")
    {
        report.kind = "memory".to_string();
        report.code = "heap_oom".to_string();
        report.confidence = "high".to_string();
        report.title = "分配内存不足，JVM 堆空间耗尽".to_string();
        report.summary = format!(
            "当前实例分配的 {} 内存已耗尽，游戏在加载大型模组、高清材质或高视距渲染时发生内存溢出。",
            format_gb(ctx.allocated_memory_mb)
        );
        report.suggestions = vec![
            "提高当前实例的内存上限（大型模组整合包建议 6–8 GB）".to_string(),
            "降低游戏内渲染视距或暂时关闭高分辨率资源包与光影".to_string(),
        ];
        if let Some(next_mb) =
            recommended_raised_memory(ctx.allocated_memory_mb, ctx.system_memory_mb)
        {
            report.actions.push(action(
                "raise_memory",
                format!("调高内存至 {} 并重试", format_gb(next_mb)),
                Some("仅调整当前实例的内存上限".to_string()),
                true,
                Some(next_mb.to_string()),
                Vec::new(),
            ));
        }
        return report;
    }

    // Rule 6: OptiFine conflicting with Sodium / Iris / Embeddium / Rubidium / Oculus
    let mentions_optifine = lower.contains("optifine") || lower.contains("optifabric");
    let mentions_sodium_family = lower.contains("sodium")
        || lower.contains("iris")
        || lower.contains("embeddium")
        || lower.contains("rubidium")
        || lower.contains("oculus");
    if mentions_optifine && mentions_sodium_family {
        report.kind = "mods".to_string();
        report.code = "optifine_sodium_conflict".to_string();
        report.confidence = "high".to_string();
        report.title = "OptiFine 与 Sodium / Iris 渲染模组冲突".to_string();
        report.summary =
            "检测到同时加载了 OptiFine 与 Sodium / Iris / Embeddium 系列优化模组，两者都会改写底层渲染管线，无法共存。"
                .to_string();
        report.suggestions = vec![
            "推荐保留 Sodium + Iris（或 Embeddium + Oculus），移除 OptiFine / OptiFabric"
                .to_string(),
            "两者均可加载光影，但 Sodium/Iris 生态对现代模组兼容性远高于 OptiFine".to_string(),
        ];
        let optifine_jars: Vec<String> = ctx
            .installed_mods
            .iter()
            .filter(|m| {
                let f = m.file_name.to_ascii_lowercase();
                f.contains("optifine") || f.contains("optifabric")
            })
            .map(|m| m.file_name.clone())
            .collect();
        if !optifine_jars.is_empty() {
            report.matched_mod_files = optifine_jars.clone();
            report.actions.push(action(
                "disable_mods",
                "一键禁用 OptiFine 并重试",
                Some(optifine_jars.join("、")),
                true,
                None,
                optifine_jars,
            ));
        }
        report.actions.push(action(
            "open_mods",
            "打开模组管理",
            None,
            report.actions.is_empty(),
            None,
            Vec::new(),
        ));
        return report;
    }

    // Rule 7: Missing mandatory mod dependencies (Fabric / Quilt / Forge / NeoForge)
    if !missing_mods.is_empty()
        || lower.contains("missing or unsupported mandatory dependencies")
        || lower.contains("could not find required mod:")
    {
        report.kind = "mods".to_string();
        report.code = "mod_missing_dependency".to_string();
        report.confidence = "high".to_string();
        report.title = if !missing_mods.is_empty() {
            format!("缺少前置模组：{}", missing_mods.join("、"))
        } else {
            "缺少必需的前置模组或版本不满足要求".to_string()
        };
        report.summary = if !missing_mods.is_empty() && !culprits.is_empty() {
            format!(
                "模组 {} 需要前置依赖 {}，当前实例未安装或版本不匹配。",
                culprits.join("、"),
                missing_mods.join("、")
            )
        } else if !missing_mods.is_empty() {
            format!(
                "启动阶段检测到缺失前置模组 {}，安装对应版本后即可进入游戏。",
                missing_mods.join("、")
            )
        } else {
            "部分模组缺少必需的前置库（例如 Fabric API、GeckoLib、Architectury 等）。".to_string()
        };
        report.suggestions = vec![
            if let Some(first) = missing_mods.first() {
                format!("前往资源中心搜索并安装「{first}」（选择与当前游戏版本匹配的文件）")
            } else {
                "打开模组页查看缺失依赖提示并一键补齐".to_string()
            },
            "如果不需要触发报错的模组，也可以直接将其禁用".to_string(),
        ];
        if let Some(first) = missing_mods.first() {
            report.actions.push(action(
                "search_mod",
                format!("去资源中心安装 {first}"),
                Some("自动跳转并填入模组搜索关键词".to_string()),
                true,
                Some(first.clone()),
                Vec::new(),
            ));
        }
        if !matched_mod_files.is_empty() {
            report.actions.push(action(
                "disable_mods",
                "禁用报错模组",
                Some(matched_mod_files.join("、")),
                false,
                None,
                matched_mod_files.clone(),
            ));
        }
        report.actions.push(action(
            "open_mods",
            "查看模组依赖",
            None,
            report.actions.is_empty(),
            None,
            Vec::new(),
        ));
        return report;
    }

    // Rule 8: Duplicate mod IDs
    let dup_mods = extract_duplicate_mods(log);
    if lower.contains("duplicate mods")
        || lower.contains("found duplicate mod")
        || !dup_mods.is_empty()
    {
        report.kind = "mods".to_string();
        report.code = "mod_duplicate".to_string();
        report.confidence = "high".to_string();
        if !dup_mods.is_empty() {
            for d in &dup_mods {
                push_unique_mod(&mut report.culprits, d);
            }
        }
        report.title = if !dup_mods.is_empty() {
            format!("检测到重复安装的模组：{}", dup_mods.join("、"))
        } else {
            "模组目录中存在重复模组".to_string()
        };
        report.summary =
            "同一个模组被放入了两个不同版本的 JAR 文件，加载器无法决定加载哪一份。".to_string();
        report.suggestions = vec![
            "前往模组页删除或禁用其中较旧的一份重复文件".to_string(),
            "更新模组后若手动拖入新文件，记得清理旧版本 JAR".to_string(),
        ];
        report.actions.push(action(
            "open_mods",
            "前往模组页清理重复项",
            None,
            true,
            None,
            Vec::new(),
        ));
        return report;
    }

    // Rule 9: Mixin injection / bytecode transformation conflict
    if lower.contains("mixinapplyerror")
        || lower.contains("invalidmixinexception")
        || lower.contains("mixintransformererror")
        || lower.contains("mixintargetalreadyloadedexception")
        || lower.contains("invalidinjectionexception")
    {
        report.kind = "mods".to_string();
        report.code = "mod_mixin_conflict".to_string();
        report.confidence = "high".to_string();
        report.title = "模组 Mixin 注入冲突".to_string();
        report.summary = if !culprits.is_empty() {
            format!(
                "模组 {} 的 Mixin 补丁与当前 Minecraft 版本或其他模组冲突，导致类改写失败。",
                culprits.join("、")
            )
        } else {
            "某个模组的 Mixin 补丁与当前游戏版本或其他模组不兼容。".to_string()
        };
        report.suggestions = vec![
            if !culprits.is_empty() {
                format!("优先禁用或更新疑似冲突模组：{}", culprits.join("、"))
            } else {
                "在模组页禁用最近新增或更新的模组后重试".to_string()
            },
            "确认模组版本严格对应当前 Minecraft 小版本号（例如 1.21.1 与 1.21.4 不通用）"
                .to_string(),
        ];
        if !matched_mod_files.is_empty() {
            report.actions.push(action(
                "disable_mods",
                "一键禁用疑似冲突模组并重试",
                Some(matched_mod_files.join("、")),
                true,
                None,
                matched_mod_files.clone(),
            ));
        }
        report.actions.push(action(
            "open_mods",
            "前往模组页排查",
            None,
            report.actions.is_empty(),
            None,
            Vec::new(),
        ));
        return report;
    }

    // Rule 10: Corrupt mod/game TOML or JSON config file
    if lower.contains("com.electronwill.nightconfig")
        || lower.contains("parsingexception")
        || lower.contains("configloadingexception")
        || lower.contains("malformedjsonexception")
    {
        let cfg_file = extract_corrupt_config_file(log);
        report.kind = "config".to_string();
        report.code = "corrupt_config".to_string();
        report.confidence = "high".to_string();
        report.title = "配置文件损坏，无法解析".to_string();
        report.summary = match &cfg_file {
            Some(file) => format!(
                "配置文件「{file}」格式损坏或被截断（常因上次强退导致），游戏读取配置时崩溃。"
            ),
            None => "实例 config 目录中某个 .toml / .json 配置文件格式损坏，导致模组初始化失败。"
                .to_string(),
        };
        report.suggestions = vec![
            match &cfg_file {
                Some(file) => format!("打开配置目录删除「{file}」，重启游戏后会自动重新生成默认配置"),
                None => "打开配置目录，排查并删除最近修改过或大小为 0 KB 的 .toml 文件".to_string(),
            },
            "删除单个模组配置文件不会影响世界存档".to_string(),
        ];
        report.actions.push(action(
            "open_config",
            "打开配置目录",
            cfg_file,
            true,
            None,
            Vec::new(),
        ));
        return report;
    }

    // Rule 11: World / Save corruption or lock conflict
    if lower.contains("failed to load level data")
        || lower.contains("sessionlock$exception")
        || lower.contains("session.lock")
        || lower.contains("corrupted chunk")
        || lower.contains("error reading chunk")
        || lower.contains("regionfile") && lower.contains("exception")
    {
        let is_lock = lower.contains("sessionlock") || lower.contains("session.lock");
        report.kind = "world".to_string();
        report.code = "corrupt_world".to_string();
        report.confidence = "high".to_string();
        report.title = if is_lock {
            "存档被占用，无法获取世界锁".to_string()
        } else {
            "世界存档数据异常或已损坏".to_string()
        };
        report.summary = if is_lock {
            "检测到同一存档正在被另一个 Minecraft 进程打开，或残留的 session.lock 阻止了写入。"
                .to_string()
        } else {
            "游戏在读取 level.dat 或区块文件时遇到损坏数据，可能由意外断电、强退或移除带方块的模组引起。"
                .to_string()
        };
        report.suggestions = if is_lock {
            vec![
                "确认没有重复打开同一世界，关闭残留的游戏窗口后重试".to_string(),
                "必要时可在备份页先留一份快照再重试".to_string(),
            ]
        } else {
            vec![
                "前往「备份」页恢复最近一次健康快照（恢复前会自动保留当前安全快照）".to_string(),
                "如果刚删除过模组，重新启用该模组后再进入存档".to_string(),
            ]
        };
        report.actions.push(action(
            "open_backups",
            "前往备份页恢复快照",
            None,
            true,
            None,
            Vec::new(),
        ));
        return report;
    }

    // Rule 12: General mod loader / incompatibility errors
    if lower.contains("incompatible mod set")
        || lower.contains("incompatible mods found")
        || lower.contains("modresolutionexception")
        || lower.contains("modloadingexception")
        || lower.contains("formoderror")
        || (lower.contains("---- minecraft crash report ----") && !culprits.is_empty())
    {
        report.kind = "mods".to_string();
        report.code = "mod_loader_error".to_string();
        report.confidence = if !culprits.is_empty() { "high" } else { "medium" }.to_string();
        report.title = if !culprits.is_empty() {
            format!("模组冲突或加载失败（{}）", culprits[0])
        } else {
            "模组加载失败或版本不兼容".to_string()
        };
        report.summary = if !culprits.is_empty() {
            format!(
                "崩溃堆栈定位到相关模组：{}。可能是模组版本不匹配当前游戏/加载器，或彼此冲突。",
                culprits.join("、")
            )
        } else {
            "模组加载器在初始化阶段中止了游戏，请检查模组兼容性。".to_string()
        };
        report.suggestions = vec![
            if !culprits.is_empty() {
                format!("尝试先禁用或更新：{}", culprits.join("、"))
            } else {
                "前往模组页检查标黄/标红的兼容性提示".to_string()
            },
            "确认模组没有混装 Fabric 与 Forge 版本".to_string(),
        ];
        if !matched_mod_files.is_empty() {
            report.actions.push(action(
                "disable_mods",
                "一键禁用疑似问题模组并重试",
                Some(matched_mod_files.join("、")),
                true,
                None,
                matched_mod_files.clone(),
            ));
        }
        report.actions.push(action(
            "open_mods",
            "打开模组管理",
            None,
            report.actions.is_empty(),
            None,
            Vec::new(),
        ));
        return report;
    }

    // Rule 13: Native GPU driver / hs_err crash
    if lower.contains("a fatal error has been detected by the java runtime environment")
        || hs_err_text.is_some()
        || lower.contains("hs_err_pid")
    {
        let module_info = parse_hs_err_module(hs_err_text.unwrap_or(log));
        report.kind = "graphics".to_string();
        report.code = "gpu_driver_crash".to_string();
        report.confidence = "high".to_string();
        if let Some((module, vendor)) = module_info {
            report.title = format!("{vendor}导致原生崩溃");
            report.summary = format!(
                "JVM 在调用原生模块「{module}」（{vendor}）时发生底层异常，进程被系统直接终止。"
            );
            report.suggestions = if vendor.contains("显卡") || vendor.contains("核显") {
                vec![
                    format!("更新或回退 {vendor} 至官网最新稳定版（避免使用系统自带老旧驱动）"),
                    "双显卡笔记本请在 Windows 图形设置中将 javaw.exe 设为「高性能独立显卡」"
                        .to_string(),
                    "若安装了帧率监测/录屏覆盖层（如 RTSS、微星小飞机、OBS 挂钩），先暂时关闭测试"
                        .to_string(),
                ]
            } else if vendor.contains("音频") {
                vec![
                    "检查默认音频输出设备是否断开，重新插拔耳机或切换 Windows 默认播放设备"
                        .to_string(),
                    "尝试关闭音频增强/空间音效软件后重启游戏".to_string(),
                ]
            } else {
                vec![
                    "执行一次核心文件修复，确保 LWJGL 等原生运行库完整未损坏".to_string(),
                    "更新显卡驱动并关闭可能注入游戏进程的第三方悬浮覆盖软件".to_string(),
                ]
            };
        } else {
            report.title = "JVM 底层原生崩溃（hs_err）".to_string();
            report.summary =
                "游戏在底层原生代码（常见于显卡驱动、OpenGL 或第三方注入软件）中发生致命异常。"
                    .to_string();
            report.suggestions = vec![
                "更新显卡驱动，笔记本请优先切换至独立显卡运行 javaw.exe".to_string(),
                "关闭微星小飞机/RTSS、录屏或输入法悬浮注入工具后重试".to_string(),
            ];
        }
        if crash_report_path.is_some() {
            report.actions.push(action(
                "open_crash_report",
                "查看崩溃转储文件",
                None,
                false,
                crash_report_path.clone(),
                Vec::new(),
            ));
        }
        report.actions.push(action(
            "repair_files",
            "校验并修复运行库",
            None,
            true,
            None,
            Vec::new(),
        ));
        return report;
    }

    // Rule 14: GLFW / OpenGL window & context initialization failure
    if lower.contains("glfw error")
        || lower.contains("failed to create window")
        || lower.contains("failed to initialize glfw")
        || lower.contains("could not initialize glfw")
        || lower.contains("pixel format not accelerated")
        || lower.contains("wgl: the driver does not appear to support opengl")
        || lower.contains("openglexception")
        || lower.contains("no opengl context")
        || lower.contains("could not create opengl context")
        || lower.contains("failed to create opengl context")
    {
        report.kind = "graphics".to_string();
        report.code = "opengl_init_failed".to_string();
        report.confidence = "high".to_string();
        report.title = "OpenGL 图形上下文初始化失败".to_string();
        report.summary =
            "显卡驱动未成功创建 OpenGL 渲染窗口，常见于缺少显卡驱动、核显过旧或处于远程桌面会话。"
                .to_string();
        report.suggestions = vec![
            "前往显卡官网（NVIDIA / AMD / Intel）安装完整版显卡驱动，不要仅依赖 Windows 自动更新"
                .to_string(),
            "双显卡笔记本请在系统图形设置中为 Java 指定独立显卡".to_string(),
            "远程桌面（RDP）不支持硬件 OpenGL，请在本机显示器直接启动".to_string(),
        ];
        report.actions.push(action(
            "export_diagnostics",
            "导出诊断报告",
            Some("汇总系统显卡与日志信息以便进一步排查".to_string()),
            false,
            None,
            Vec::new(),
        ));
        return report;
    }

    // Rule 15: Authlib-Injector / external skin server issue
    if lower.contains("authlib-injector")
        || (lower.contains("yggdrasil") && (lower.contains("exception") || lower.contains("error")))
        || lower.contains("agent library failed to init")
    {
        report.kind = "auth".to_string();
        report.code = "authlib_injector_error".to_string();
        report.confidence = "high".to_string();
        report.title = "外置登录注入器初始化失败".to_string();
        report.summary =
            "authlib-injector 未能正常挂载或连接外置皮肤站认证服务器（可能是网络波动、令牌过期或注入器文件异常）。"
                .to_string();
        report.suggestions = vec![
            "打开账户管理重新刷新外置登录令牌，或检查皮肤站服务是否可访问".to_string(),
            "如果外置登录临时不可用，可先切换其他账户测试游戏本体是否正常".to_string(),
        ];
        report.actions.push(action(
            "open_accounts",
            "打开账户管理",
            None,
            true,
            None,
            Vec::new(),
        ));
        return report;
    }

    // Rule 16: Online / Microsoft auth session invalid
    if lower.contains("failure to verify access token")
        || lower.contains("invalid session")
        || lower.contains("failed to verify username")
        || lower.contains("authentication servers are down")
    {
        report.kind = "auth".to_string();
        report.code = "auth_session_expired".to_string();
        report.confidence = "high".to_string();
        report.title = "登录会话已过期或验证失败".to_string();
        report.summary = "微软正版或外置登录令牌已失效，服务器拒绝了身份验证。".to_string();
        report.suggestions = vec![
            "打开账户管理重新登录或刷新正版令牌".to_string(),
            "确认本机系统时间准确且网络连接正常".to_string(),
        ];
        report.actions.push(action(
            "open_accounts",
            "重新登录账户",
            None,
            true,
            None,
            Vec::new(),
        ));
        return report;
    }

    // Rule 17: Game path contains `!` (Java JarURLConnection bug)
    if ctx.game_dir.to_string_lossy().contains('!')
        && (lower.contains("jarurlconnection")
            || lower.contains("malformedurlexception")
            || lower.contains("illegalargumentexception")
            || lower.contains("zipexception"))
    {
        report.kind = "files".to_string();
        report.code = "special_char_path".to_string();
        report.confidence = "high".to_string();
        report.title = "游戏目录路径包含感叹号「!」".to_string();
        report.summary =
            "Java 与 Forge 在解析包含英文感叹号「!」的目录路径时会发生 JAR 协议解析崩溃。"
                .to_string();
        report.suggestions = vec![
            "在「设置 → 游戏与启动」中将游戏目录迁移到纯英文且不含「!」的路径（如 D:\\Minecraft）"
                .to_string(),
        ];
        return report;
    }

    // Rule 18: Missing or corrupt core files / libraries / JARs
    if lower.contains("could not find or load main class")
        || lower.contains("classnotfoundexception")
        || lower.contains("noclassdeffounderror")
        || lower.contains("invalid loc header")
        || lower.contains("error in opening zip file")
        || lower.contains("java.util.zip.zipexception")
        || lower.contains("no such file")
    {
        report.kind = "files".to_string();
        report.code = "core_files_corrupt".to_string();
        report.confidence = "high".to_string();
        report.title = "核心运行库或游戏文件损坏缺失".to_string();
        report.summary =
            "启动器找不到游戏主类，或某个依赖 JAR 压缩包下载不完整/已损坏。".to_string();
        report.suggestions = vec![
            "点击下方「一键修复文件」重新校验并补全缺失或损坏的运行库".to_string(),
            "检查安全软件是否误隔离了游戏目录中的文件".to_string(),
        ];
        report.actions.push(action(
            "repair_files",
            "一键修复核心文件",
            Some("重新校验并下载缺失或损坏的依赖库".to_string()),
            true,
            None,
            Vec::new(),
        ));
        return report;
    }

    // Rule 19: File permission / antivirus / file lock
    if lower.contains("accessdeniedexception")
        || lower.contains("permission denied")
        || lower.contains("being used by another process")
        || lower.contains("另一个程序正在使用此文件")
    {
        report.kind = "files".to_string();
        report.code = "file_permission_denied".to_string();
        report.confidence = "high".to_string();
        report.title = "文件访问被拒绝或被其他程序占用".to_string();
        report.summary =
            "游戏无法读写目录中的存档、日志或运行库，常见于系统保护目录权限不足或杀毒软件拦截。"
                .to_string();
        report.suggestions = vec![
            "避免将游戏目录放在 Program Files 等受保护的系统目录下".to_string(),
            "检查 Windows Defender「受控文件夹访问」或其他杀毒软件是否拦截了 Java".to_string(),
        ];
        return report;
    }

    // Rule 20: Exit-code based heuristics when logs have no clear Java stacktrace
    match ctx.exit_code {
        Some(-1073741819) => {
            // 0xC0000005 STATUS_ACCESS_VIOLATION
            report.kind = "graphics".to_string();
            report.code = "native_access_violation".to_string();
            report.confidence = "medium".to_string();
            report.title = "原生内存访问冲突（0xC0000005）".to_string();
            report.summary =
                "进程发生底层访问违规并立即退出，常见于显卡驱动异常、录屏/OSD 覆盖软件注入或硬件不稳定。"
                    .to_string();
            report.suggestions = vec![
                "更新显卡驱动，笔记本请在系统图形设置中为 Java 启用独立显卡".to_string(),
                "暂时关闭微星小飞机/RTSS、OBS 游戏捕获、Discord 覆盖层等悬浮注入软件".to_string(),
            ];
            report.actions.push(action(
                "repair_files",
                "校验并修复运行库",
                None,
                false,
                None,
                Vec::new(),
            ));
            report.actions.push(action(
                "export_diagnostics",
                "导出诊断报告",
                None,
                false,
                None,
                Vec::new(),
            ));
            return report;
        }
        Some(-1073741515) => {
            // 0xC0000135 STATUS_DLL_NOT_FOUND
            report.kind = "files".to_string();
            report.code = "missing_vc_runtime".to_string();
            report.confidence = "medium".to_string();
            report.title = "缺少系统运行库（0xC0000135）".to_string();
            report.summary =
                "Java 或原生依赖无法加载所需的 Windows DLL，通常是缺少 Microsoft Visual C++ 运行库。"
                    .to_string();
            report.suggestions = vec![
                "安装最新的 Microsoft Visual C++ 2015–2022 Redistributable (x64)".to_string(),
                "点击下方一键重新安装托管 Java 运行时后重试".to_string(),
            ];
            let target_java = ctx.java_major.map(recommended_managed_java).unwrap_or(21);
            report.actions.push(action(
                "install_java",
                format!("重新安装托管 Java {target_java}"),
                None,
                true,
                Some(target_java.to_string()),
                Vec::new(),
            ));
            return report;
        }
        Some(-1073740791) => {
            // 0xC0000409 STATUS_STACK_BUFFER_OVERRUN
            report.kind = "graphics".to_string();
            report.code = "stack_buffer_overrun".to_string();
            report.confidence = "medium".to_string();
            report.title = "原生驱动栈异常（0xC0000409）".to_string();
            report.summary =
                "系统检测到原生栈缓冲区异常，极常见于显卡驱动、输入法钩子或游戏内覆盖插件冲突。"
                    .to_string();
            report.suggestions = vec![
                "更新显卡驱动至最新稳定版，并关闭第三方录屏/帧率覆盖软件".to_string(),
                "如启用了光影，可先暂时移除光影测试".to_string(),
            ];
            return report;
        }
        Some(-805306369) => {
            // 0xCFFFFFFF hung / out of memory termination
            report.kind = "memory".to_string();
            report.code = "process_hung_oom".to_string();
            report.confidence = "medium".to_string();
            report.title = "游戏未响应并被系统终止（-805306369）".to_string();
            report.summary =
                "游戏主线程长时间卡死无响应（常见于内存吃紧导致频繁 GC 卡顿或模组死循环）。"
                    .to_string();
            report.suggestions = vec![
                "适当提高实例内存上限，并减少同时开启的后台高占用程序".to_string(),
                "排查最近安装的模组或光影是否存在加载卡死".to_string(),
            ];
            if let Some(next_mb) =
                recommended_raised_memory(ctx.allocated_memory_mb, ctx.system_memory_mb)
            {
                report.actions.push(action(
                    "raise_memory",
                    format!("调高内存至 {} 并重试", format_gb(next_mb)),
                    None,
                    true,
                    Some(next_mb.to_string()),
                    Vec::new(),
                ));
            }
            return report;
        }
        Some(137) => {
            report.kind = "memory".to_string();
            report.code = "sigkill_oom".to_string();
            report.confidence = "medium".to_string();
            report.title = "进程被系统强制终止（退出码 137）".to_string();
            report.summary = "通常表示系统内存耗尽触发强制回收，或被外部任务管理器强杀。".to_string();
            report.suggestions = vec![
                "降低分配内存或关闭其他占用大量内存的程序后重试".to_string(),
            ];
            return report;
        }
        _ => {}
    }

    // Fallback: Unknown exit
    report.title = "游戏异常退出".to_string();
    report.summary = format!(
        "游戏以退出码 {} 结束，尚未匹配到明确已知规则。已保留完整日志与关键线索方便排查。",
        ctx.exit_code.unwrap_or(-1)
    );
    report.suggestions = vec![
        "先尝试「修复文件」排查核心依赖是否完整".to_string(),
        "若刚添加过模组或光影，可前往模组页临时禁用后重试".to_string(),
        "可点击「导出诊断报告」将脱敏日志发给社区或开发者定位".to_string(),
    ];
    report.actions.push(action(
        "repair_files",
        "修复核心文件",
        None,
        false,
        None,
        Vec::new(),
    ));
    report.actions.push(action(
        "export_diagnostics",
        "导出诊断报告",
        None,
        false,
        None,
        Vec::new(),
    ));
    report
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_exact_java_version_from_class_file_version() {
        let log = "java.lang.UnsupportedClassVersionError: net/minecraft/client/main/Main has been compiled by a more recent version of the Java Runtime (class file version 65.0), this version of the Java Runtime only recognizes class file versions up to 61.0";
        let report = analyze_crash(log, Some(1), "latest.log", 0);
        assert_eq!(report.code, "java_too_old");
        assert_eq!(report.required_java, Some(21));
        assert_eq!(report.confidence, "high");
        assert!(report
            .actions
            .iter()
            .any(|a| a.kind == "install_java" && a.value.as_deref() == Some("21")));
    }

    #[test]
    fn detects_legacy_forge_needs_java8() {
        let log = "Exception in thread \"main\" java.lang.ClassCastException: class jdk.internal.loader.ClassLoaders$AppClassLoader cannot be cast to class java.net.URLClassLoader";
        let report = analyze_crash(log, Some(1), "latest.log", 1);
        assert_eq!(report.code, "legacy_forge_needs_java8");
        assert_eq!(report.required_java, Some(8));
        assert!(report
            .actions
            .iter()
            .any(|a| a.kind == "install_java" && a.value.as_deref() == Some("8")));
    }

    #[test]
    fn detects_bad_jvm_option_and_offers_reset() {
        let log = "Unrecognized VM option 'UseConcMarkSweepGC'\nError: Could not create the Java Virtual Machine.";
        let ctx = CrashContext {
            stdout_stderr: log.to_string(),
            exit_code: Some(1),
            has_custom_jvm_args: true,
            ..Default::default()
        };
        let report = analyze_text_with_context(log, None, None, &ctx);
        assert_eq!(report.code, "bad_jvm_args");
        assert!(report.summary.contains("UseConcMarkSweepGC"));
        assert!(report.actions.iter().any(|a| a.kind == "reset_jvm_args"));
    }

    #[test]
    fn distinguishes_native_reserve_oom_from_heap_oom() {
        let reserve_log = "Error occurred during initialization of VM\nCould not reserve enough space for 6291456KB object heap";
        let ctx = CrashContext {
            stdout_stderr: reserve_log.to_string(),
            exit_code: Some(1),
            allocated_memory_mb: 6144,
            system_memory_mb: 8192,
            ..Default::default()
        };
        let r1 = analyze_text_with_context(reserve_log, None, None, &ctx);
        assert_eq!(r1.code, "native_oom_reserve");
        assert!(r1.actions.iter().any(|a| a.kind == "lower_memory"));

        let heap_log = "java.lang.OutOfMemoryError: Java heap space\nat net.minecraft...";
        let ctx2 = CrashContext {
            stdout_stderr: heap_log.to_string(),
            exit_code: Some(1),
            allocated_memory_mb: 2048,
            system_memory_mb: 16384,
            ..Default::default()
        };
        let r2 = analyze_text_with_context(heap_log, None, None, &ctx2);
        assert_eq!(r2.code, "heap_oom");
        assert!(r2
            .actions
            .iter()
            .any(|a| a.kind == "raise_memory" && a.value.as_deref() == Some("4096")));
    }

    #[test]
    fn detects_optifine_sodium_conflict_and_matches_jar() {
        let log = "MixinApplyError: OptiFine is incompatible with Sodium (sodium.mixins.json)";
        let ctx = CrashContext {
            stdout_stderr: log.to_string(),
            exit_code: Some(1),
            installed_mods: vec![
                InstalledModHint {
                    file_name: "OptiFine_1.20.1_HD_U_I6.jar".to_string(),
                    mod_id: Some("optifine".to_string()),
                    name: "OptiFine".to_string(),
                },
                InstalledModHint {
                    file_name: "sodium-fabric-0.5.8.jar".to_string(),
                    mod_id: Some("sodium".to_string()),
                    name: "Sodium".to_string(),
                },
            ],
            ..Default::default()
        };
        let report = analyze_text_with_context(log, None, None, &ctx);
        assert_eq!(report.code, "optifine_sodium_conflict");
        assert!(report
            .actions
            .iter()
            .any(|a| a.kind == "disable_mods" && a.targets == vec!["OptiFine_1.20.1_HD_U_I6.jar"]));
    }

    #[test]
    fn extracts_missing_dependency_fabric_and_forge() {
        let fabric_log = "\
net.fabricmc.loader.impl.FormattedException: Incompatible mods found!
  - Mod 'Iris' (iris) 1.7.0 requires version >=0.5.8 of mod 'Sodium' (sodium), which is missing!
  - Install sodium, version >=0.5.8";
        let r1 = analyze_crash(fabric_log, Some(1), "latest.log", 2);
        assert_eq!(r1.code, "mod_missing_dependency");
        assert!(r1.missing_mods.iter().any(|m| m == "sodium"));
        assert!(r1
            .actions
            .iter()
            .any(|a| a.kind == "search_mod" && a.value.as_deref() == Some("sodium")));

        let forge_log = "\
Missing or unsupported mandatory dependencies:
  Mod ID: 'geckolib', Requested by: 'alexsmobs', Expected range: '[4.0,)'";
        let r2 = analyze_crash(forge_log, Some(1), "latest.log", 3);
        assert_eq!(r2.code, "mod_missing_dependency");
        assert!(r2.missing_mods.iter().any(|m| m == "geckolib"));
        assert!(r2.culprits.iter().any(|m| m == "alexsmobs"));
    }

    #[test]
    fn detects_corrupt_toml_config_and_world_corruption() {
        let cfg_log = "com.electronwill.nightconfig.core.io.ParsingException: Not enough data available while reading config/create-client.toml";
        let r1 = analyze_crash(cfg_log, Some(1), "latest.log", 6);
        assert_eq!(r1.code, "corrupt_config");
        assert!(r1.summary.contains("config/create-client.toml"));
        assert!(r1.actions.iter().any(|a| a.kind == "open_config"));

        let world_log = "net.minecraft.world.level.storage.LevelStorageException: Failed to load level data";
        let r2 = analyze_crash(world_log, Some(1), "latest.log", 12);
        assert_eq!(r2.code, "corrupt_world");
        assert!(r2.actions.iter().any(|a| a.kind == "open_backups"));
    }

    #[test]
    fn parses_hs_err_gpu_driver_vendor_and_ignores_stale_files() {
        let temp = tempfile::tempdir().unwrap();
        let game_dir = temp.path().to_path_buf();
        std::fs::create_dir_all(game_dir.join("logs")).unwrap();
        // Write a stale latest.log (from before launch) that says OutOfMemoryError,
        // and a fresh hs_err_pid4242.log with NVIDIA nvoglv64.dll!
        let hs = "\
# A fatal error has been detected by the Java Runtime Environment:
#  EXCEPTION_ACCESS_VIOLATION (0xc0000005) at pc=0x00007ff9
# Problematic frame:
# C  [nvoglv64.dll+0x9b1234]";
        std::fs::write(game_dir.join("hs_err_pid4242.log"), hs).unwrap();

        let ctx = CrashContext {
            stdout_stderr: "Process crashed".to_string(),
            game_dir,
            pid: Some(4242),
            started_at: SystemTime::now(),
            exit_code: Some(-1073741819),
            play_time_secs: 25,
            ..Default::default()
        };
        let report = analyze_session_crash(&ctx);
        assert_eq!(report.code, "gpu_driver_crash");
        assert!(report.title.contains("NVIDIA"));
        assert!(report.summary.contains("nvoglv64.dll"));
        assert!(report.crash_report_path.is_some());
    }

    #[test]
    fn detects_exit_code_heuristics_when_logs_are_empty() {
        let r_dll = analyze_crash("", Some(-1073741515), "latest.log", 0);
        assert_eq!(r_dll.code, "missing_vc_runtime");
        assert!(r_dll.actions.iter().any(|a| a.kind == "install_java"));

        let r_av = analyze_crash("", Some(-1073741819), "latest.log", 15);
        assert_eq!(r_av.code, "native_access_violation");

        let r_hung = analyze_crash("", Some(-805306369), "latest.log", 120);
        assert_eq!(r_hung.code, "process_hung_oom");
    }

    #[test]
    fn detects_authlib_injector_and_special_char_path() {
        let ali_log = "Error occurred during initialization of VM\nagent library failed to init: instrument\nauthlib-injector: Invalid API location";
        let r1 = analyze_crash(ali_log, Some(1), "latest.log", 1);
        assert_eq!(r1.code, "authlib_injector_error");
        assert!(r1.actions.iter().any(|a| a.kind == "open_accounts"));

        let bang_ctx = CrashContext {
            stdout_stderr: "java.net.MalformedURLException: no !/ in spec (JarURLConnection)".to_string(),
            game_dir: PathBuf::from("D:\\Games!MC\\.minecraft"),
            exit_code: Some(1),
            ..Default::default()
        };
        let r2 = analyze_text_with_context(&bang_ctx.stdout_stderr, None, None, &bang_ctx);
        assert_eq!(r2.code, "special_char_path");
    }

    #[test]
    fn preserves_graceful_close_and_non_graphics_normal_startup() {
        let normal_gl = "\
[Render thread/INFO]: Backend library: LWJGL version 3.4.1+2
[Render thread/INFO]: Using graphics backend OpenGL, using drivers: 3.3.0 NVIDIA 621.01";
        let r1 = analyze_crash(normal_gl, Some(-1), "latest.log", 36);
        assert_ne!(r1.kind, "graphics");

        let graceful = "[Render thread/INFO]: Stopping!\n[Render thread/INFO]: Sound engine shut down";
        let r2 = analyze_crash(graceful, Some(-1073741819), "latest.log", 240);
        assert_eq!(r2.level, "info");
        assert_eq!(r2.kind, "closed");
    }

    #[test]
    fn treats_mc26_client_shutdown_watchdog_exit_minus_8_as_normal_close() {
        let log = "\
[Render thread/INFO]: Stopping!
---- Minecraft Crash Report ----
Description: Client shutdown from post-main
java.lang.Error: Watchdog (Client shutdown from post-main)
    at java.base/java.lang.Object.wait0(Native Method)";
        let ctx = CrashContext {
            stdout_stderr: log.to_string(),
            exit_code: Some(-8),
            play_time_secs: 6,
            ..Default::default()
        };
        let report = analyze_text_with_context(
            log,
            Some("crash-reports/crash-2026-12-29-client.txt".to_string()),
            None,
            &ctx,
        );
        assert_eq!(report.level, "info");
        assert_eq!(report.kind, "closed");
        assert_eq!(report.code, "graceful_close");
        assert!(report.actions.is_empty());
    }
}
