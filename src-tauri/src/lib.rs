use serde::{Deserialize, Serialize};
use skyhook_depot::patcher::{
    download_launcher_update, fetch_channel_pointer, make_http_client,
    uninstall_optional_depot as depot_uninstall_optional,
};
use skyhook_depot::{
    check_for_updates, install_or_update, SyncOptions, SyncResult, UpdateCheckResult,
    DEFAULT_CDN_URL,
};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::{Child, Command};
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc, Mutex,
};
use tauri::{Emitter, State};

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const HIGH_PRIORITY_CLASS: u32 = 0x0000_0080;
#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DedicatedSettings {
    pub server_name: String,
    pub description: String,
    pub map: String,
    pub playlist: String,
    pub max_players: u32,
    pub visibility: String, // "offline" | "unlisted" | "public"
    pub auto_restart: bool,
    pub ansi_color: bool,
    pub extra_args: String,
}

impl Default for DedicatedSettings {
    fn default() -> Self {
        Self {
            server_name: "Skyhook Dedicated Server".to_string(),
            description: "Season 3 Classic · Routed via Steam SDR".to_string(),
            map: "mp_rr_olympus".to_string(),
            playlist: "survival_dev".to_string(),
            max_players: 60,
            visibility: "public".to_string(),
            auto_restart: true,
            ansi_color: true,
            extra_args: String::new(),
        }
    }
}

fn default_update_channel() -> String {
    "live".to_string()
}

fn default_cdn_url() -> String {
    DEFAULT_CDN_URL.to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UnlockedChannel {
    pub name: String,
    pub password: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LauncherSettings {
    pub game_dir: String,
    #[serde(default = "default_update_channel")]
    pub update_channel: String, // "live" | "beta" | private branch name
    #[serde(default)]
    pub channel_password: String,
    #[serde(default)]
    pub unlocked_channels: Vec<UnlockedChannel>,
    #[serde(default = "default_cdn_url")]
    pub cdn_url: String,
    #[serde(default)]
    pub enabled_optional_depots: Vec<String>,
    pub launch_mode: String, // "gamesdk" | "client" | "range" | "dedicated"
    pub accent: String,      // "violet" | "crimson" | "mono" | "amber" | "cyan"
    pub window_mode: String, // "fullscreen" | "borderless" | "windowed"
    pub resolution: String,  // "Native" | "1920x1080" | "2560x1440" | "3440x1440" | "1280x720"
    pub fps_cap: u32,
    pub skip_intro: bool,
    pub high_priority: bool,
    pub show_fps: bool,
    pub show_pos: bool,
    #[serde(default)]
    pub external_console: bool,
    pub dev_mode: bool,
    pub dev_sdk: bool,
    pub multiple_instances: bool,
    pub offline_mode: bool,
    pub auto_load_map: bool,
    pub boot_map: String,
    pub boot_playlist: String,
    pub extra_args: String,
    pub dedicated: DedicatedSettings,
}

impl Default for LauncherSettings {
    fn default() -> Self {
        Self {
            game_dir: detect_default_game_dir(),
            update_channel: default_update_channel(),
            channel_password: String::new(),
            unlocked_channels: Vec::new(),
            cdn_url: default_cdn_url(),
            enabled_optional_depots: Vec::new(),
            launch_mode: "gamesdk".to_string(),
            accent: "violet".to_string(),
            window_mode: "borderless".to_string(),
            resolution: "1920x1080".to_string(),
            fps_cap: 144,
            skip_intro: true,
            high_priority: false,
            show_fps: false,
            show_pos: false,
            external_console: false,
            dev_mode: false,
            dev_sdk: false,
            multiple_instances: false,
            offline_mode: false,
            auto_load_map: false,
            boot_map: "mp_rr_olympus".to_string(),
            boot_playlist: "survival_dev".to_string(),
            extra_args: String::new(),
            dedicated: DedicatedSettings::default(),
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GameValidation {
    pub valid: bool,
    pub has_r5apex: bool,
    pub has_r5apex_ds: bool,
    pub has_gamesdk: bool,
    pub has_client_dll: bool,
    pub has_dedicated_dll: bool,
    pub has_steam_api: bool,
    pub installed_maps: Vec<String>,
    pub playlists: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProcessStatus {
    pub game_running: bool,
    pub game_pid: Option<u32>,
    pub server_running: bool,
    pub server_pid: Option<u32>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SteamUserInfo {
    pub detected: bool,
    pub persona_name: String,
    pub steam_id: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SqcResult {
    pub ok: bool,
    pub exit_code: i32,
    pub output: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionLogSummary {
    pub found: bool,
    pub folder: String,
    pub summary: String,
}

struct SyncController {
    cancel_flag: Arc<AtomicBool>,
    busy: AtomicBool,
}

impl Default for SyncController {
    fn default() -> Self {
        Self {
            cancel_flag: Arc::new(AtomicBool::new(false)),
            busy: AtomicBool::new(false),
        }
    }
}

struct ManagedProcesses {
    game_child: Mutex<Option<Child>>,
    server_child: Mutex<Option<Child>>,
    server_stop_flag: Arc<AtomicBool>,
}

impl Default for ManagedProcesses {
    fn default() -> Self {
        Self {
            game_child: Mutex::new(None),
            server_child: Mutex::new(None),
            server_stop_flag: Arc::new(AtomicBool::new(false)),
        }
    }
}

fn exe_game_dir() -> Option<PathBuf> {
    let exe = std::env::current_exe().ok()?;
    let dir = exe.parent()?;
    if dir.join("r5apex.exe").exists() {
        Some(dir.to_path_buf())
    } else {
        None
    }
}

fn detect_default_game_dir() -> String {
    // 1. Always prefer the directory launcher.exe lives in when colocated with r5apex.exe
    if let Some(dir) = exe_game_dir() {
        return dir.to_string_lossy().to_string();
    }
    // 2. Fallback for dev builds running from src-tauri/target
    for candidate in [
        r"F:\ApexSeason3\game",
        r"C:\Skyhook\game",
        r"C:\ApexSeason3\game",
    ] {
        if Path::new(candidate).join("r5apex.exe").exists() {
            return candidate.to_string();
        }
    }
    r"F:\ApexSeason3\game".to_string()
}

fn settings_file_path() -> PathBuf {
    // Keep launcher settings portable inside the game directory when colocated with r5apex.exe
    if let Some(dir) = exe_game_dir() {
        return dir.join("platform").join("cfg").join("launcher.json");
    }
    let base = dirs::config_dir().unwrap_or_else(|| PathBuf::from("."));
    base.join("ProjectSkyhook").join("launcher.json")
}

fn split_args(input: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut cur = String::new();
    let mut in_quotes = false;
    let mut quote_char = '"';

    for ch in input.chars() {
        if in_quotes {
            if ch == quote_char {
                in_quotes = false;
            } else {
                cur.push(ch);
            }
        } else if ch == '"' || ch == '\'' {
            in_quotes = true;
            quote_char = ch;
        } else if ch.is_whitespace() {
            if !cur.is_empty() {
                out.push(std::mem::take(&mut cur));
            }
        } else {
            cur.push(ch);
        }
    }
    if !cur.is_empty() {
        out.push(cur);
    }
    out
}

fn read_startup_cfg_args(game_dir: &Path, cfg_name: &str) -> Vec<String> {
    let cfg_path = game_dir
        .join("platform")
        .join("cfg")
        .join("system")
        .join(cfg_name);
    let Ok(content) = fs::read_to_string(cfg_path) else {
        return vec![
            "-fnf".into(),
            "-showdevmenu".into(),
            "-playlistfile".into(),
            "playlists_r5_patch.txt".into(),
        ];
    };
    let mut args = Vec::new();
    for line in content.lines() {
        let trimmed = line.split("//").next().unwrap_or("").trim();
        if trimmed.is_empty() {
            continue;
        }
        args.extend(split_args(trimmed));
    }
    args
}

fn build_game_args(settings: &LauncherSettings) -> (String, Vec<String>) {
    let game_dir = Path::new(&settings.game_dir);
    let is_dedi = settings.launch_mode == "dedicated";
    let exe_name = if is_dedi {
        "r5apex_ds.exe"
    } else {
        "r5apex.exe"
    };

    let cfg_name = match (settings.launch_mode.as_str(), settings.dev_mode) {
        ("dedicated", true) => "startup_dedi_dev.cfg",
        ("dedicated", false) => "startup_dedi_retail.cfg",
        ("client", true) => "startup_client_dev.cfg",
        ("client", false) => "startup_client_retail.cfg",
        (_, true) => "startup_dev.cfg",
        (_, false) => "startup_retail.cfg",
    };

    let mut args = read_startup_cfg_args(game_dir, cfg_name);

    // Tell gamesdk.dll we launched via Skyhook Launcher so it does NOT auto-append startup_default.cfg
    // (which contains -wconsole and forces an external console window to pop up!).
    if !args.iter().any(|a| a.eq_ignore_ascii_case("-launcher")) {
        args.insert(0, "-launcher".into());
    }

    // Strip any -wconsole / -noconsole from the startup cfg so the launcher's External Console toggle wins
    args.retain(|a| !a.eq_ignore_ascii_case("-wconsole") && !a.eq_ignore_ascii_case("-noconsole"));

    // Ensure -noserverdll for client-only even if startup cfg was customized
    if settings.launch_mode == "client" && !args.iter().any(|a| a.eq_ignore_ascii_case("-noserverdll"))
    {
        args.push("-noserverdll".into());
    }

    if !is_dedi {
        match settings.window_mode.as_str() {
            "borderless" => {
                args.push("-windowed".into());
                args.push("-noborder".into());
            }
            "windowed" => {
                args.push("-windowed".into());
            }
            _ => {
                args.push("-fullscreen".into());
            }
        }

        if settings.resolution != "Native" {
            if let Some((w, h)) = settings.resolution.split_once('x') {
                args.push("-w".into());
                args.push(w.to_string());
                args.push("-h".into());
                args.push(h.to_string());
            }
        }

        if settings.skip_intro && !args.iter().any(|a| a == "-novid") {
            args.push("-novid".into());
        }
        if settings.fps_cap > 0 {
            args.push("+fps_max".into());
            args.push(settings.fps_cap.to_string());
        }
        if settings.show_fps {
            args.push("+cl_showfps".into());
            args.push("1".into());
        }
        if settings.show_pos {
            args.push("+cl_showpos".into());
            args.push("1".into());
        }
    }

    if settings.external_console {
        args.push("-wconsole".into());
    } else {
        args.push("-noconsole".into());
    }

    if settings.high_priority {
        args.push("-high".into());
    }
    if settings.dev_mode && !args.iter().any(|a| a == "-dev") {
        args.push("-dev".into());
    }
    if settings.dev_sdk && !args.iter().any(|a| a == "-devsdk") {
        args.push("-devsdk".into());
    }
    if settings.multiple_instances && !args.iter().any(|a| a == "-multiple") {
        args.push("-multiple".into());
    }
    if settings.offline_mode {
        args.push("-offline".into());
    }

    if settings.launch_mode == "range" {
        args.extend([
            "+mp_gamemode".into(),
            "survival".into(),
            "+launchplaylist".into(),
            "survival_firingrange".into(),
            "+map".into(),
            "mp_rr_canyonlands_staging".into(),
        ]);
    } else if settings.auto_load_map && !is_dedi {
        args.extend([
            "+mp_gamemode".into(),
            "survival".into(),
            "+launchplaylist".into(),
            settings.boot_playlist.clone(),
            "+map".into(),
            settings.boot_map.clone(),
        ]);
    } else if is_dedi {
        return build_dedicated_args(settings);
    }

    if !settings.extra_args.trim().is_empty() {
        args.extend(split_args(&settings.extra_args));
    }

    (exe_name.to_string(), args)
}

fn build_dedicated_args(settings: &LauncherSettings) -> (String, Vec<String>) {
    let game_dir = Path::new(&settings.game_dir);
    let ds = &settings.dedicated;
    let mut args = read_startup_cfg_args(game_dir, "startup_dedi_retail.cfg");
    if !args.iter().any(|a| a.eq_ignore_ascii_case("-launcher")) {
        args.insert(0, "-launcher".into());
    }

    if ds.ansi_color && !args.iter().any(|a| a == "-ansicolor") {
        args.push("-ansicolor".into());
    }
    if !ds.server_name.trim().is_empty() {
        args.push("+hostname".into());
        args.push(ds.server_name.clone());
    }
    if !ds.description.trim().is_empty() {
        args.push("+hostdesc".into());
        args.push(ds.description.clone());
    }
    let vis_val = match ds.visibility.as_str() {
        "offline" => "0",
        "unlisted" => "1",
        _ => "2",
    };
    args.push("+pylon_host_visibility".into());
    args.push(vis_val.into());
    args.push("+mp_gamemode".into());
    args.push("survival".into());
    args.push("+launchplaylist".into());
    args.push(ds.playlist.clone());
    args.push("+map".into());
    args.push(ds.map.clone());

    if !ds.extra_args.trim().is_empty() {
        args.extend(split_args(&ds.extra_args));
    }

    ("r5apex_ds.exe".to_string(), args)
}

fn format_cli_preview(exe: &str, args: &[String]) -> String {
    let mut parts = vec![exe.to_string()];
    for a in args {
        if a.contains(' ') {
            parts.push(format!("\"{}\"", a));
        } else {
            parts.push(a.clone());
        }
    }
    parts.join(" ")
}

#[tauri::command]
fn load_settings() -> LauncherSettings {
    let path = settings_file_path();
    if let Ok(raw) = fs::read_to_string(&path) {
        if let Ok(mut parsed) = serde_json::from_str::<LauncherSettings>(&raw) {
            // If launcher.exe lives directly in the game folder, always bind to that folder
            // so moving/copying the game folder stays 100% portable.
            if let Some(local_dir) = exe_game_dir() {
                parsed.game_dir = local_dir.to_string_lossy().to_string();
            }
            return parsed;
        }
    }
    LauncherSettings::default()
}

#[tauri::command]
fn save_settings(settings: LauncherSettings) -> Result<(), String> {
    let path = settings_file_path();
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let json = serde_json::to_string_pretty(&settings).map_err(|e| e.to_string())?;
    fs::write(&path, json).map_err(|e| e.to_string())
}

#[tauri::command]
fn validate_game_dir(game_dir: String) -> GameValidation {
    let root = Path::new(&game_dir);
    let has_r5apex = root.join("r5apex.exe").exists();
    let has_r5apex_ds = root.join("r5apex_ds.exe").exists();
    let has_gamesdk = root.join("gamesdk.dll").exists();
    let has_client_dll = root.join("bin").join("x64_retail").join("client.dll").exists();
    let has_dedicated_dll = root.join("dedicated.dll").exists();
    let has_steam_api = root.join("steam_api64.dll").exists();

    let mut installed_maps = Vec::new();
    let levels_dir = root.join("platform").join("scripts").join("levels");
    if let Ok(entries) = fs::read_dir(levels_dir) {
        for entry in entries.flatten() {
            let p = entry.path();
            if p.extension().and_then(|e| e.to_str()) == Some("rson") {
                if let Some(stem) = p.file_stem().and_then(|s| s.to_str()) {
                    if stem.starts_with("mp_") && stem != "mp_lobby" {
                        installed_maps.push(stem.to_string());
                    }
                }
            }
        }
    }
    installed_maps.sort();
    if installed_maps.is_empty() {
        installed_maps = vec![
            "mp_rr_olympus".into(),
            "mp_rr_desertlands_mu2".into(),
            "mp_rr_canyonlands_mu1".into(),
            "mp_rr_canyonlands_staging".into(),
        ];
    }

    let playlists = vec![
        "survival_dev".into(),
        "survival_duos".into(),
        "survival_solos".into(),
        "custom_tdm".into(),
        "custom_ctf".into(),
        "survival_firingrange".into(),
    ];

    GameValidation {
        valid: has_r5apex && has_gamesdk,
        has_r5apex,
        has_r5apex_ds,
        has_gamesdk,
        has_client_dll,
        has_dedicated_dll,
        has_steam_api,
        installed_maps,
        playlists,
    }
}

#[tauri::command]
fn preview_command(settings: LauncherSettings, dedicated: bool) -> String {
    let (exe, args) = if dedicated {
        build_dedicated_args(&settings)
    } else {
        build_game_args(&settings)
    };
    format_cli_preview(&exe, &args)
}

#[tauri::command]
fn launch_game(settings: LauncherSettings, procs: State<'_, ManagedProcesses>) -> Result<u32, String> {
    let _ = save_settings(settings.clone());

    let root = Path::new(&settings.game_dir);
    let (exe_name, args) = build_game_args(&settings);
    let exe_path = root.join(&exe_name);
    if !exe_path.exists() {
        return Err(format!("Executable not found: {}", exe_path.display()));
    }

    let mut cmd = Command::new(&exe_path);
    cmd.current_dir(root).args(&args);

    #[cfg(target_os = "windows")]
    if settings.high_priority {
        cmd.creation_flags(HIGH_PRIORITY_CLASS);
    }

    let child = cmd
        .spawn()
        .map_err(|e| format!("Failed to launch {}: {}", exe_name, e))?;
    let pid = child.id();

    let mut guard = procs.game_child.lock().map_err(|_| "Lock poisoned")?;
    *guard = Some(child);
    Ok(pid)
}

#[tauri::command]
fn stop_game(procs: State<'_, ManagedProcesses>) -> Result<(), String> {
    let mut guard = procs.game_child.lock().map_err(|_| "Lock poisoned")?;
    if let Some(mut child) = guard.take() {
        let _ = child.kill();
        let _ = child.wait();
    }
    Ok(())
}

#[tauri::command]
fn launch_dedicated_server(
    settings: LauncherSettings,
    procs: State<'_, ManagedProcesses>,
) -> Result<u32, String> {
    let _ = save_settings(settings.clone());
    procs.server_stop_flag.store(false, Ordering::SeqCst);

    let root = Path::new(&settings.game_dir);
    let (exe_name, args) = build_dedicated_args(&settings);
    let exe_path = root.join(&exe_name);
    if !exe_path.exists() {
        return Err(format!("Dedicated executable not found: {}", exe_path.display()));
    }

    let child = Command::new(&exe_path)
        .current_dir(root)
        .args(&args)
        .spawn()
        .map_err(|e| format!("Failed to start {}: {}", exe_name, e))?;
    let pid = child.id();

    let mut guard = procs.server_child.lock().map_err(|_| "Lock poisoned")?;
    *guard = Some(child);
    Ok(pid)
}

#[tauri::command]
fn stop_dedicated_server(procs: State<'_, ManagedProcesses>) -> Result<(), String> {
    procs.server_stop_flag.store(true, Ordering::SeqCst);
    let mut guard = procs.server_child.lock().map_err(|_| "Lock poisoned")?;
    if let Some(mut child) = guard.take() {
        let _ = child.kill();
        let _ = child.wait();
    }
    Ok(())
}

#[tauri::command]
fn get_process_status(procs: State<'_, ManagedProcesses>) -> ProcessStatus {
    let mut game_running = false;
    let mut game_pid = None;
    if let Ok(mut guard) = procs.game_child.lock() {
        if let Some(child) = guard.as_mut() {
            match child.try_wait() {
                Ok(None) => {
                    game_running = true;
                    game_pid = Some(child.id());
                }
                _ => {
                    *guard = None;
                }
            }
        }
    }

    let mut server_running = false;
    let mut server_pid = None;
    if let Ok(mut guard) = procs.server_child.lock() {
        if let Some(child) = guard.as_mut() {
            match child.try_wait() {
                Ok(None) => {
                    server_running = true;
                    server_pid = Some(child.id());
                }
                _ => {
                    *guard = None;
                }
            }
        }
    }

    ProcessStatus {
        game_running,
        game_pid,
        server_running,
        server_pid,
    }
}

#[tauri::command]
fn open_folder(path: String) -> Result<(), String> {
    let target = Path::new(&path);
    if !target.exists() {
        return Err(format!("Path does not exist: {}", path));
    }
    #[cfg(target_os = "windows")]
    {
        Command::new("explorer")
            .arg(target)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
fn get_steam_info() -> SteamUserInfo {
    #[cfg(target_os = "windows")]
    {
        use winreg::enums::HKEY_CURRENT_USER;
        use winreg::RegKey;

        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        if let Ok(steam_key) = hkcu.open_subkey(r"Software\Valve\Steam") {
            let persona: String = steam_key
                .get_value("LastGameNameUsed")
                .or_else(|_| steam_key.get_value("AutoLoginUser"))
                .unwrap_or_default();

            let mut steam_id = String::new();
            let mut best_name = persona;

            // Try reading SteamID64 & PersonaName from config/loginusers.vdf
            if let Ok(steam_path) = steam_key.get_value::<String, _>("SteamPath") {
                let vdf_path = Path::new(&steam_path).join("config").join("loginusers.vdf");
                if let Ok(vdf) = fs::read_to_string(vdf_path) {
                    let mut cur_id = String::new();
                    let mut cur_name = String::new();
                    let mut most_recent = false;
                    for line in vdf.lines() {
                        let t = line.trim();
                        if t.starts_with('"') && !t.contains('\t') && t.ends_with('"') {
                            let inner = t.trim_matches('"');
                            if inner.len() == 17 && inner.chars().all(|c| c.is_ascii_digit()) {
                                cur_id = inner.to_string();
                                cur_name.clear();
                                most_recent = false;
                            }
                        } else if t.contains("\"PersonaName\"") {
                            if let Some(val) = t.split('"').nth(3) {
                                cur_name = val.to_string();
                            }
                        } else if t.contains("\"MostRecent\"") && t.contains("\"1\"") {
                            most_recent = true;
                        } else if t == "}" && most_recent && !cur_id.is_empty() {
                            steam_id = cur_id.clone();
                            if !cur_name.is_empty() {
                                best_name = cur_name.clone();
                            }
                            break;
                        }
                    }
                }
            }

            if !best_name.is_empty() || !steam_id.is_empty() {
                return SteamUserInfo {
                    detected: true,
                    persona_name: if best_name.is_empty() {
                        "Steam Player".to_string()
                    } else {
                        best_name
                    },
                    steam_id,
                };
            }
        }
    }

    SteamUserInfo {
        detected: false,
        persona_name: "Steam Offline".to_string(),
        steam_id: String::new(),
    }
}

#[tauri::command]
fn get_latest_session_log(game_dir: String) -> SessionLogSummary {
    let logs_root = Path::new(&game_dir).join("platform").join("logs");
    let Ok(entries) = fs::read_dir(&logs_root) else {
        return SessionLogSummary {
            found: false,
            folder: String::new(),
            summary: "No session logs found yet.".to_string(),
        };
    };

    let mut dirs_vec: Vec<(std::time::SystemTime, PathBuf)> = entries
        .flatten()
        .filter_map(|e| {
            let p = e.path();
            if p.is_dir() {
                let m = e.metadata().ok()?.modified().ok()?;
                Some((m, p))
            } else {
                None
            }
        })
        .collect();
    dirs_vec.sort_by(|a, b| b.0.cmp(&a.0));

    let Some((_, latest)) = dirs_vec.first() else {
        return SessionLogSummary {
            found: false,
            folder: String::new(),
            summary: "No session logs found yet.".to_string(),
        };
    };

    let mut lines = Vec::new();
    let msg_log = latest.join("message.log");
    if let Ok(txt) = fs::read_to_string(&msg_log) {
        let relevant: Vec<&str> = txt
            .lines()
            .filter(|l| {
                l.contains("SIGNONSTATE_FULL")
                    || l.contains("Script compiler finished")
                    || l.contains("SteamAPI")
                    || l.contains("SCRIPT ERROR")
                    || l.contains("Dumped ")
            })
            .collect();
        for l in relevant.iter().rev().take(8).rev() {
            lines.push((*l).to_string());
        }
    }
    let err_log = latest.join("error.log");
    if let Ok(txt) = fs::read_to_string(&err_log) {
        let trimmed = txt.trim();
        if !trimmed.is_empty() {
            lines.push("--- error.log ---".to_string());
            for l in trimmed.lines().take(6) {
                lines.push(l.to_string());
            }
        }
    }

    if lines.is_empty() {
        lines.push("Session log exists (no notable warnings or errors).".to_string());
    }

    SessionLogSummary {
        found: true,
        folder: latest.to_string_lossy().to_string(),
        summary: lines.join("\n"),
    }
}

#[tauri::command]
fn run_sqc_check(game_dir: String) -> Result<SqcResult, String> {
    let root = Path::new(&game_dir);
    let platform = root.join("platform");

    // Locate skyhook-sqc.exe near game_dir or sibling repo
    let mut candidates = vec![
        root.join("skyhook-sqc.exe"),
        root.parent()
            .unwrap_or(root)
            .join("skyhook-sqc")
            .join("bin")
            .join("skyhook-sqc.exe"),
        PathBuf::from(r"F:\ApexSeason3\skyhook-sqc\bin\skyhook-sqc.exe"),
    ];
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            candidates.insert(0, dir.join("skyhook-sqc.exe"));
        }
    }

    let Some(sqc_exe) = candidates.into_iter().find(|p| p.exists()) else {
        return Err("skyhook-sqc.exe not found (build F:\\ApexSeason3\\skyhook-sqc first)".into());
    };

    let mut cmd = Command::new(&sqc_exe);
    cmd.args([
        "--platform",
        &platform.to_string_lossy(),
        "--stats",
        "--max-errors",
        "25",
    ]);
    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let out = cmd
        .output()
        .map_err(|e| format!("Failed to execute skyhook-sqc: {}", e))?;
    let mut combined = String::from_utf8_lossy(&out.stdout).to_string();
    let stderr = String::from_utf8_lossy(&out.stderr);
    if !stderr.trim().is_empty() {
        combined.push_str("\n");
        combined.push_str(&stderr);
    }

    Ok(SqcResult {
        ok: out.status.success(),
        exit_code: out.status.code().unwrap_or(-1),
        output: combined.trim().to_string(),
    })
}

#[tauri::command]
async fn check_updates(
    game_dir: String,
    cdn_url: String,
    channel: String,
    channel_password: String,
    enabled_optional_depots: Vec<String>,
) -> UpdateCheckResult {
    let cur_exe = std::env::current_exe().ok();
    let pw_opt = if channel_password.trim().is_empty() {
        None
    } else {
        Some(channel_password.as_str())
    };
    check_for_updates(
        Path::new(&game_dir),
        &cdn_url,
        &channel,
        pw_opt,
        cur_exe.as_deref(),
        &enabled_optional_depots,
    )
    .await
}

#[tauri::command]
async fn unlock_private_channel(
    cdn_url: String,
    channel: String,
    password: String,
) -> Result<String, String> {
    let ch = channel.trim();
    let pw = password.trim();
    if ch.is_empty() || pw.is_empty() {
        return Err("Enter both a branch name and access code.".into());
    }
    let client = make_http_client().map_err(|e| e.to_string())?;
    let ptr = fetch_channel_pointer(&client, &cdn_url, ch, Some(pw))
        .await
        .map_err(|_| "Invalid branch name or access code (channel not found).".to_string())?;
    Ok(ptr.build_id)
}

#[tauri::command]
async fn sync_game(
    app: tauri::AppHandle,
    game_dir: String,
    cdn_url: String,
    channel: String,
    channel_password: String,
    enabled_optional_depots: Vec<String>,
    force_verify: bool,
    ctrl: State<'_, SyncController>,
) -> Result<SyncResult, String> {
    if ctrl
        .busy
        .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
        .is_err()
    {
        return Err("An install or verification is already in progress.".into());
    }
    ctrl.cancel_flag.store(false, Ordering::SeqCst);

    let opts = SyncOptions {
        cdn_url,
        channel,
        channel_password,
        depots: Vec::new(),
        enabled_optional_depots,
        force_verify,
    };
    let cancel = ctrl.cancel_flag.clone();
    let app_handle = app.clone();
    let res = install_or_update(Path::new(&game_dir), &opts, cancel, move |evt| {
        let _ = app_handle.emit("depot-progress", &evt);
    })
    .await;

    ctrl.busy.store(false, Ordering::SeqCst);
    res.map_err(|e| format!("{:#}", e))
}

#[tauri::command]
fn uninstall_optional_depot(game_dir: String, depot: String) -> Result<usize, String> {
    depot_uninstall_optional(Path::new(&game_dir), &depot).map_err(|e| format!("{:#}", e))
}

#[tauri::command]
fn cancel_sync(ctrl: State<'_, SyncController>) {
    ctrl.cancel_flag.store(true, Ordering::SeqCst);
}

#[tauri::command]
async fn self_update_launcher(
    app: tauri::AppHandle,
    cdn_url: String,
    channel: String,
    channel_password: String,
) -> Result<(), String> {
    let cur_exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let dir = cur_exe
        .parent()
        .ok_or_else(|| "Cannot resolve launcher directory".to_string())?;
    let new_exe = dir.join("launcher.exe.new");
    let old_exe = dir.join("launcher.exe.old");
    let pw_opt = if channel_password.trim().is_empty() {
        None
    } else {
        Some(channel_password.as_str())
    };

    let downloaded = download_launcher_update(&cdn_url, &channel, pw_opt, &new_exe)
        .await
        .map_err(|e| format!("{:#}", e))?;
    if downloaded.is_none() {
        return Err("No launcher depot found on this channel.".into());
    }

    let _ = fs::remove_file(&old_exe);
    fs::rename(&cur_exe, &old_exe)
        .map_err(|e| format!("Failed to stage old launcher: {}", e))?;
    if let Err(e) = fs::rename(&new_exe, &cur_exe) {
        let _ = fs::rename(&old_exe, &cur_exe);
        return Err(format!("Failed to activate new launcher: {}", e));
    }

    let _ = Command::new(&cur_exe).current_dir(dir).spawn();
    app.exit(0);
    Ok(())
}

fn cleanup_old_launcher_binary() {
    if let Ok(cur_exe) = std::env::current_exe() {
        if let Some(dir) = cur_exe.parent() {
            let old = dir.join("launcher.exe.old");
            if old.exists() {
                let _ = fs::remove_file(old);
            }
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    cleanup_old_launcher_binary();

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(ManagedProcesses::default())
        .manage(SyncController::default())
        .invoke_handler(tauri::generate_handler![
            load_settings,
            save_settings,
            validate_game_dir,
            preview_command,
            launch_game,
            stop_game,
            launch_dedicated_server,
            stop_dedicated_server,
            get_process_status,
            open_folder,
            get_steam_info,
            get_latest_session_log,
            run_sqc_check,
            check_updates,
            unlock_private_channel,
            sync_game,
            cancel_sync,
            self_update_launcher,
            uninstall_optional_depot,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Skyhook Launcher");
}
