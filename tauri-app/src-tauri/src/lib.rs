mod ai_tokens;
mod engine;
#[cfg(target_os = "windows")]
mod native_pet;
#[cfg(target_os = "windows")]
mod pet_assets;

use ai_tokens::{AiPeriodSummary, AiTokenSnapshot};
use engine::{EngineFrontendState, WorkBankEngine};
#[cfg(target_os = "windows")]
use native_pet::{NativePetHandle, PetEvent};
use serde::Serialize;
use serde_json::Value;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{
    AppHandle, Emitter, Manager, PhysicalPosition, RunEvent, WebviewUrl, WebviewWindowBuilder,
    WindowEvent,
};
use tauri_plugin_dialog::DialogExt;

struct QuittingFlag(AtomicBool);

struct AppEngineState {
    engine: Arc<Mutex<WorkBankEngine>>,
    #[cfg(target_os = "windows")]
    pet: NativePetHandle,
}

#[derive(Serialize)]
pub struct InputSample {
    pub now_ms: u64,
    pub idle_ms: u64,
    pub last_input_ms: u64,
    pub is_locked: bool,
}

#[derive(Serialize)]
pub struct LedgerReadResult {
    pub path: String,
    pub content: Option<String>,
    pub from_backup: bool,
    pub error: Option<String>,
}

#[cfg(target_os = "windows")]
const AUTO_LAUNCH_REG_KEY: &str = r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run";
#[cfg(target_os = "windows")]
const AUTO_LAUNCH_VALUE_NAME: &str = "WorkEncourager";
#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

fn encode_base64(input: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(input.len().div_ceil(3) * 4);
    for chunk in input.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = if chunk.len() > 1 { chunk[1] as u32 } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] as u32 } else { 0 };
        let triple = (b0 << 16) | (b1 << 8) | b2;
        out.push(TABLE[((triple >> 18) & 0x3F) as usize] as char);
        out.push(TABLE[((triple >> 12) & 0x3F) as usize] as char);
        out.push(if chunk.len() > 1 {
            TABLE[((triple >> 6) & 0x3F) as usize] as char
        } else {
            '='
        });
        out.push(if chunk.len() > 2 {
            TABLE[(triple & 0x3F) as usize] as char
        } else {
            '='
        });
    }
    out
}

fn decode_base64(input: &str) -> Result<Vec<u8>, String> {
    fn val(b: u8) -> Option<u8> {
        match b {
            b'A'..=b'Z' => Some(b - b'A'),
            b'a'..=b'z' => Some(b - b'a' + 26),
            b'0'..=b'9' => Some(b - b'0' + 52),
            b'+' => Some(62),
            b'/' => Some(63),
            _ => None,
        }
    }
    let clean: Vec<u8> = input
        .bytes()
        .filter(|b| !b.is_ascii_whitespace())
        .collect();
    if clean.len() % 4 != 0 {
        return Err("Base64 长度无效".into());
    }
    let mut out = Vec::with_capacity(clean.len() / 4 * 3);
    for chunk in clean.chunks_exact(4) {
        let a = val(chunk[0]).ok_or_else(|| "Base64 字符无效".to_string())?;
        let b = val(chunk[1]).ok_or_else(|| "Base64 字符无效".to_string())?;
        out.push((a << 2) | (b >> 4));
        if chunk[2] != b'=' {
            let c = val(chunk[2]).ok_or_else(|| "Base64 字符无效".to_string())?;
            out.push((b << 4) | (c >> 2));
            if chunk[3] != b'=' {
                let d = val(chunk[3]).ok_or_else(|| "Base64 字符无效".to_string())?;
                out.push((c << 6) | d);
            }
        }
    }
    Ok(out)
}

fn detect_image_mime(bytes: &[u8], path: Option<&Path>) -> &'static str {
    if bytes.starts_with(&[0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]) {
        return "image/png";
    }
    if bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
        return "image/jpeg";
    }
    if bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        return "image/webp";
    }
    if let Some(ext) = path.and_then(|p| p.extension()).and_then(|e| e.to_str()) {
        if ext.eq_ignore_ascii_case("jpg") || ext.eq_ignore_ascii_case("jpeg") {
            return "image/jpeg";
        }
        if ext.eq_ignore_ascii_case("webp") {
            return "image/webp";
        }
    }
    "image/png"
}

fn custom_pet_image_path() -> PathBuf {
    resolve_data_dir().join("custom-character.png")
}

#[cfg(target_os = "windows")]
fn is_workstation_locked() -> bool {
    unsafe {
        use windows_sys::Win32::System::StationsAndDesktops::{CloseDesktop, OpenInputDesktop};
        const DESKTOP_SWITCHDESKTOP: u32 = 0x0100;
        let desk = OpenInputDesktop(0, 0, DESKTOP_SWITCHDESKTOP);
        if desk.is_null() {
            true
        } else {
            CloseDesktop(desk);
            false
        }
    }
}

#[cfg(not(target_os = "windows"))]
fn is_workstation_locked() -> bool {
    false
}

fn sample_os_input() -> InputSample {
    let now_ms = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);

    #[cfg(target_os = "windows")]
    let idle_ms: u64 = unsafe {
        use windows_sys::Win32::System::SystemInformation::GetTickCount;
        use windows_sys::Win32::UI::Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO};
        let mut info = LASTINPUTINFO {
            cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32,
            dwTime: 0,
        };
        if GetLastInputInfo(&mut info) != 0 {
            let now_tick = GetTickCount();
            now_tick.wrapping_sub(info.dwTime) as u64
        } else {
            0
        }
    };

    #[cfg(not(target_os = "windows"))]
    let idle_ms: u64 = 0;

    let is_locked = is_workstation_locked();

    InputSample {
        now_ms,
        idle_ms,
        last_input_ms: now_ms.saturating_sub(idle_ms),
        is_locked,
    }
}

fn resolve_data_dir() -> PathBuf {
    if let Ok(env_dir) = std::env::var("WORKENCOURAGER_DATA_DIR") {
        let trimmed = env_dir.trim();
        if !trimmed.is_empty() {
            return PathBuf::from(trimmed);
        }
    }
    if let Ok(local_app_data) = std::env::var("LOCALAPPDATA") {
        let trimmed = local_app_data.trim();
        if !trimmed.is_empty() {
            return PathBuf::from(trimmed).join("鲸脉").join("data");
        }
    }
    PathBuf::from(".whalepulse-data")
}

fn legacy_data_dir() -> Option<PathBuf> {
    if let Ok(env_dir) = std::env::var("WORKENCOURAGER_DATA_DIR") {
        if !env_dir.trim().is_empty() {
            return None;
        }
    }
    let local_app_data = std::env::var("LOCALAPPDATA").ok()?;
    let trimmed = local_app_data.trim();
    if trimmed.is_empty() {
        return None;
    }
    Some(PathBuf::from(trimmed).join("上班鼓励器"))
}

/// Non-destructively copy legacy ledger and custom pet sprite from `%LOCALAPPDATA%\上班鼓励器\`
/// into `%LOCALAPPDATA%\鲸脉\data\` on first launch after rebranding. Never overwrites existing files.
fn migrate_legacy_data_between(legacy_dir: &Path, target_dir: &Path) {
    if legacy_dir == target_dir || !legacy_dir.exists() {
        return;
    }
    let target_main = target_dir.join("workbank.json");
    let target_bak = target_dir.join("workbank.json.bak");
    let legacy_main = legacy_dir.join("workbank.json");
    let legacy_bak = legacy_dir.join("workbank.json.bak");

    if !target_main.exists() && !target_bak.exists() && (legacy_main.exists() || legacy_bak.exists())
    {
        if fs::create_dir_all(target_dir).is_ok() {
            if legacy_main.exists() {
                let _ = fs::copy(&legacy_main, &target_main);
            }
            if legacy_bak.exists() {
                let _ = fs::copy(&legacy_bak, &target_bak);
            }
        }
    }

    let target_img = target_dir.join("custom-character.png");
    let legacy_img = legacy_dir.join("custom-character.png");
    if !target_img.exists() && legacy_img.exists() {
        if fs::create_dir_all(target_dir).is_ok() {
            let _ = fs::copy(&legacy_img, &target_img);
        }
    }
}

fn ensure_migrated_from_legacy() {
    if let Some(legacy) = legacy_data_dir() {
        let target = resolve_data_dir();
        migrate_legacy_data_between(&legacy, &target);
    }
}

/// Decode bytes that may be UTF-16 LE (legacy HTA/PowerShell) or UTF-8 (with or without BOM).
fn decode_text_auto(bytes: &[u8]) -> Result<String, String> {
    if bytes.len() >= 2 && bytes[0] == 0xFF && bytes[1] == 0xFE {
        let payload = &bytes[2..];
        if payload.len() % 2 != 0 {
            return Err("UTF-16 LE 字节长度异常".into());
        }
        let u16s: Vec<u16> = payload
            .chunks_exact(2)
            .map(|c| u16::from_le_bytes([c[0], c[1]]))
            .collect();
        String::from_utf16(&u16s).map_err(|e| format!("UTF-16 LE 解码失败: {e}"))
    } else if bytes.len() >= 2 && bytes[0] == 0xFE && bytes[1] == 0xFF {
        let payload = &bytes[2..];
        if payload.len() % 2 != 0 {
            return Err("UTF-16 BE 字节长度异常".into());
        }
        let u16s: Vec<u16> = payload
            .chunks_exact(2)
            .map(|c| u16::from_be_bytes([c[0], c[1]]))
            .collect();
        String::from_utf16(&u16s).map_err(|e| format!("UTF-16 BE 解码失败: {e}"))
    } else if bytes.len() >= 3 && bytes[0] == 0xEF && bytes[1] == 0xBB && bytes[2] == 0xBF {
        String::from_utf8(bytes[3..].to_vec()).map_err(|e| format!("UTF-8 解码失败: {e}"))
    } else {
        String::from_utf8(bytes.to_vec()).map_err(|e| format!("UTF-8 解码失败: {e}"))
    }
}

fn read_json_file(path: &Path) -> Result<String, String> {
    let bytes = fs::read(path).map_err(|e| format!("读取失败: {e}"))?;
    let text = decode_text_auto(&bytes)?;
    let _: Value = serde_json::from_str(&text).map_err(|e| format!("JSON 校验失败: {e}"))?;
    Ok(text)
}

fn read_initial_ledger() -> LedgerReadResult {
    ensure_migrated_from_legacy();
    let dir = resolve_data_dir();
    let main_path = dir.join("workbank.json");
    let bak_path = dir.join("workbank.json.bak");

    if !main_path.exists() && !bak_path.exists() {
        return LedgerReadResult {
            path: main_path.to_string_lossy().to_string(),
            content: None,
            from_backup: false,
            error: None,
        };
    }

    if main_path.exists() {
        match read_json_file(&main_path) {
            Ok(content) => {
                return LedgerReadResult {
                    path: main_path.to_string_lossy().to_string(),
                    content: Some(content),
                    from_backup: false,
                    error: None,
                };
            }
            Err(primary_err) => {
                if bak_path.exists() {
                    if let Ok(content) = read_json_file(&bak_path) {
                        return LedgerReadResult {
                            path: main_path.to_string_lossy().to_string(),
                            content: Some(content),
                            from_backup: true,
                            error: None,
                        };
                    }
                }
                return LedgerReadResult {
                    path: main_path.to_string_lossy().to_string(),
                    content: None,
                    from_backup: false,
                    error: Some(format!(
                        "主账本与备份均损坏，已停止写入保护原数据：{primary_err}"
                    )),
                };
            }
        }
    }

    match read_json_file(&bak_path) {
        Ok(content) => LedgerReadResult {
            path: main_path.to_string_lossy().to_string(),
            content: Some(content),
            from_backup: true,
            error: None,
        },
        Err(err) => LedgerReadResult {
            path: main_path.to_string_lossy().to_string(),
            content: None,
            from_backup: false,
            error: Some(format!("备份账本不可读：{err}")),
        },
    }
}

/// Push current engine state to the native pet (always, zero IPC) and to MainPanel (ONLY if currently open!).
fn sync_views(app: &AppHandle) {
    let Some(state) = app.try_state::<AppEngineState>() else {
        return;
    };
    let main_open = app.get_webview_window("main").is_some();
    let (pet_state, frontend_opt) = {
        let Ok(eng) = state.engine.lock() else {
            return;
        };
        let ps = eng.pet_render_state();
        let fs = if main_open {
            Some(eng.frontend_state())
        } else {
            None
        };
        (ps, fs)
    };
    #[cfg(target_os = "windows")]
    state.pet.push_state(pet_state);
    #[cfg(not(target_os = "windows"))]
    let _ = pet_state;

    if let Some(fe) = frontend_opt {
        let _ = app.emit_to("main", "workbank:engine-state", fe);
    }
}

/* ── On-Demand Main Panel Lifecycle (Zero WebView2 RAM when closed!) ── */

fn position_main_near_pet(app: &AppHandle, main_win: &tauri::WebviewWindow) {
    #[cfg(target_os = "windows")]
    let pet_rect = app
        .try_state::<AppEngineState>()
        .and_then(|s| s.pet.get_rect());
    #[cfg(not(target_os = "windows"))]
    let pet_rect: Option<(i32, i32, i32, i32)> = None;

    let Some((pet_x, pet_y, pet_w, pet_h)) = pet_rect else {
        let _ = main_win.center();
        return;
    };
    let Ok(main_size) = main_win.outer_size() else {
        return;
    };
    let monitors = main_win.available_monitors().unwrap_or_default();
    let cx = pet_x + pet_w / 2;
    let cy = pet_y + pet_h / 2;
    let target_mon = monitors
        .into_iter()
        .find(|m| {
            let a = m.work_area();
            cx >= a.position.x
                && cx < a.position.x + a.size.width as i32
                && cy >= a.position.y
                && cy < a.position.y + a.size.height as i32
        })
        .or_else(|| main_win.primary_monitor().ok().flatten());

    let Some(mon) = target_mon else {
        let _ = main_win.center();
        return;
    };

    let area = mon.work_area();
    let work_left = area.position.x;
    let work_top = area.position.y;
    let work_right = work_left + area.size.width as i32;
    let work_bottom = work_top + area.size.height as i32;
    let gap = (12.0 * mon.scale_factor()).round() as i32;
    let panel_w = main_size.width as i32;
    let panel_h = main_size.height as i32;

    let mut left = pet_x - panel_w - gap;
    let mut top = pet_y + pet_h - panel_h;
    if left < work_left {
        let right = pet_x + pet_w + gap;
        left = if right + panel_w <= work_right {
            right
        } else {
            work_left
        };
    }
    left = left.clamp(work_left, (work_right - panel_w).max(work_left));
    top = top.clamp(work_top, (work_bottom - panel_h).max(work_top));
    let _ = main_win.set_position(PhysicalPosition::new(left, top));
}

fn open_or_focus_main_window(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
        position_main_near_pet(app, &win);
        return;
    }

    let always_on_top = app
        .try_state::<AppEngineState>()
        .and_then(|s| s.engine.lock().ok().map(|e| e.bank.settings.always_on_top))
        .unwrap_or(false);

    let builder = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html?view=main".into()))
        .title("鲸脉 · WhalePulse")
        .inner_size(496.0, 692.0)
        .min_inner_size(440.0, 580.0)
        .resizable(true)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .always_on_top(always_on_top)
        .visible(false);

    if let Ok(win) = builder.build() {
        position_main_near_pet(app, &win);
        let _ = win.show();
        let _ = win.set_focus();
    }
}

fn destroy_main_window(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.destroy();
    }
}

/* ── Tauri Commands ── */

#[tauri::command]
fn get_engine_state(app: AppHandle) -> Result<EngineFrontendState, String> {
    let state = app
        .try_state::<AppEngineState>()
        .ok_or_else(|| "引擎未就绪".to_string())?;
    let eng = state
        .engine
        .lock()
        .map_err(|_| "引擎锁不可用".to_string())?;
    Ok(eng.frontend_state())
}

#[tauri::command]
fn update_settings_patch(app: AppHandle, patch: Value) -> Result<EngineFrontendState, String> {
    let state = app
        .try_state::<AppEngineState>()
        .ok_or_else(|| "引擎未就绪".to_string())?;
    let (fe, main_on_top) = {
        let mut eng = state
            .engine
            .lock()
            .map_err(|_| "引擎锁不可用".to_string())?;
        eng.update_settings_patch(patch.clone())?;
        (
            eng.frontend_state(),
            patch.get("alwaysOnTop").and_then(|v| v.as_bool()),
        )
    };
    if let Some(on_top) = main_on_top {
        if let Some(win) = app.get_webview_window("main") {
            let _ = win.set_always_on_top(on_top);
        }
    }
    sync_views(&app);
    Ok(fe)
}

#[tauri::command]
fn engine_action(
    app: AppHandle,
    action: String,
    payload: Option<Value>,
) -> Result<EngineFrontendState, String> {
    let state = app
        .try_state::<AppEngineState>()
        .ok_or_else(|| "引擎未就绪".to_string())?;
    let should_open_main = action == "end-signoff";
    let fe = {
        let mut eng = state
            .engine
            .lock()
            .map_err(|_| "引擎锁不可用".to_string())?;
        eng.apply_action(&action, payload)?;
        eng.frontend_state()
    };
    if should_open_main {
        open_or_focus_main_window(&app);
    }
    sync_views(&app);
    Ok(fe)
}

#[tauri::command]
fn get_last_input_sample() -> InputSample {
    sample_os_input()
}

#[tauri::command]
fn load_ledger() -> LedgerReadResult {
    read_initial_ledger()
}

#[tauri::command]
fn save_ledger(content: String) -> Result<String, String> {
    let path = engine::save_ledger_atomic(&resolve_data_dir(), &content)?;
    Ok(path.to_string_lossy().to_string())
}

#[tauri::command]
fn get_data_dir() -> String {
    resolve_data_dir().to_string_lossy().to_string()
}

#[tauri::command]
fn open_data_dir() -> Result<(), String> {
    let dir = resolve_data_dir();
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    #[cfg(target_os = "windows")]
    {
        Command::new("explorer")
            .arg(&dir)
            .spawn()
            .map_err(|e| format!("无法打开目录: {e}"))?;
    }
    Ok(())
}

#[tauri::command]
fn export_text_file(
    app: AppHandle,
    default_name: String,
    filter_name: String,
    extension: String,
    content: String,
) -> Result<Option<String>, String> {
    let picked = app
        .dialog()
        .file()
        .set_file_name(&default_name)
        .add_filter(&filter_name, &[extension.as_str()])
        .blocking_save_file();
    if let Some(file_path) = picked {
        let path_str = file_path.to_string();
        let mut bytes = Vec::new();
        if extension.eq_ignore_ascii_case("csv") {
            bytes.extend_from_slice(&[0xEF, 0xBB, 0xBF]);
        }
        bytes.extend_from_slice(content.as_bytes());
        fs::write(&path_str, bytes).map_err(|e| format!("导出写入失败: {e}"))?;
        Ok(Some(path_str))
    } else {
        Ok(None)
    }
}

#[tauri::command]
fn toggle_main_window(app: AppHandle) {
    if app.get_webview_window("main").is_some() {
        destroy_main_window(&app);
    } else {
        open_or_focus_main_window(&app);
    }
}

#[tauri::command]
fn show_main_window(app: AppHandle) {
    open_or_focus_main_window(&app);
}

#[tauri::command]
fn hide_main_window(app: AppHandle) {
    destroy_main_window(&app);
}

#[tauri::command]
fn set_pet_visible(app: AppHandle, visible: bool) {
    if let Some(state) = app.try_state::<AppEngineState>() {
        if let Ok(mut eng) = state.engine.lock() {
            eng.pet_visible = visible;
        }
        #[cfg(target_os = "windows")]
        state.pet.set_visible(visible);
    }
    sync_views(&app);
}

#[tauri::command]
fn reset_pet_position(app: AppHandle) {
    if let Some(state) = app.try_state::<AppEngineState>() {
        if let Ok(mut eng) = state.engine.lock() {
            eng.pet_visible = true;
        }
        #[cfg(target_os = "windows")]
        state.pet.reset_position();
    }
    sync_views(&app);
}

#[tauri::command]
fn set_pet_always_on_top(app: AppHandle, on_top: bool) {
    if let Some(state) = app.try_state::<AppEngineState>() {
        if let Ok(mut eng) = state.engine.lock() {
            eng.bank.settings.pet_on_top = on_top;
        }
    }
    sync_views(&app);
}

#[tauri::command]
fn set_main_always_on_top(app: AppHandle, on_top: bool) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.set_always_on_top(on_top);
    }
}

#[tauri::command]
fn get_auto_launch() -> bool {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        Command::new("reg.exe")
            .args(["query", AUTO_LAUNCH_REG_KEY, "/v", AUTO_LAUNCH_VALUE_NAME])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .map(|out| out.status.success())
            .unwrap_or(false)
    }
    #[cfg(not(target_os = "windows"))]
    {
        false
    }
}

fn repair_auto_launch_path_if_enabled() {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        if !get_auto_launch() {
            return;
        }
        let Ok(exe) = std::env::current_exe() else {
            return;
        };
        let exe_str = exe.to_string_lossy();
        let lower = exe_str.to_lowercase();
        if lower.contains("\\target\\debug\\") || lower.contains("tauri-target-cache\\debug\\") {
            return;
        }
        let Ok(output) = Command::new("reg.exe")
            .args(["query", AUTO_LAUNCH_REG_KEY, "/v", AUTO_LAUNCH_VALUE_NAME])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
        else {
            return;
        };
        if !output.status.success() {
            return;
        }
        let stdout = String::from_utf8_lossy(&output.stdout);
        if !stdout.contains(exe_str.as_ref()) {
            let _ = set_auto_launch(true);
        }
    }
}

#[tauri::command]
fn set_auto_launch(enabled: bool) -> Result<bool, String> {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        if enabled {
            let exe = std::env::current_exe()
                .map_err(|e| format!("无法获取当前程序路径: {e}"))?;
            let value = format!("\"{}\"", exe.to_string_lossy());
            let output = Command::new("reg.exe")
                .args([
                    "add",
                    AUTO_LAUNCH_REG_KEY,
                    "/v",
                    AUTO_LAUNCH_VALUE_NAME,
                    "/t",
                    "REG_SZ",
                    "/d",
                    &value,
                    "/f",
                ])
                .creation_flags(CREATE_NO_WINDOW)
                .output()
                .map_err(|e| format!("设置开机自启失败: {e}"))?;
            if output.status.success() {
                Ok(true)
            } else {
                let err = String::from_utf8_lossy(&output.stderr).trim().to_string();
                Err(format!("写入注册表失败: {err}"))
            }
        } else {
            if !get_auto_launch() {
                return Ok(false);
            }
            let output = Command::new("reg.exe")
                .args([
                    "delete",
                    AUTO_LAUNCH_REG_KEY,
                    "/v",
                    AUTO_LAUNCH_VALUE_NAME,
                    "/f",
                ])
                .creation_flags(CREATE_NO_WINDOW)
                .output()
                .map_err(|e| format!("关闭开机自启失败: {e}"))?;
            if output.status.success() {
                Ok(false)
            } else {
                let err = String::from_utf8_lossy(&output.stderr).trim().to_string();
                Err(format!("删除注册表项失败: {err}"))
            }
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = enabled;
        Ok(false)
    }
}

#[tauri::command]
fn import_custom_pet_image(app: AppHandle) -> Result<Option<String>, String> {
    let picked = app
        .dialog()
        .file()
        .set_title("选择自定义桌宠图片")
        .add_filter("图片文件", &["png", "jpg", "jpeg", "webp"])
        .blocking_pick_file();
    let Some(file_path) = picked else {
        return Ok(None);
    };
    let src_path = file_path
        .into_path()
        .map_err(|e| format!("无效图片路径: {e}"))?;
    let bytes = fs::read(&src_path).map_err(|e| format!("读取图片失败: {e}"))?;
    let mime = detect_image_mime(&bytes, Some(&src_path));
    let dest = custom_pet_image_path();
    if let Some(parent) = dest.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("创建数据目录失败: {e}"))?;
    }
    fs::write(&dest, &bytes).map_err(|e| format!("保存自定义图片失败: {e}"))?;

    if let Some(state) = app.try_state::<AppEngineState>() {
        if let Ok(mut eng) = state.engine.lock() {
            eng.has_custom_skin = true;
            eng.bank.settings.pet_skin = "custom".into();
            eng.dirty = true;
            let _ = eng.flush_now();
        }
        #[cfg(target_os = "windows")]
        state.pet.reload_custom_image();
    }
    sync_views(&app);

    Ok(Some(format!("data:{mime};base64,{}", encode_base64(&bytes))))
}

#[tauri::command]
fn get_custom_pet_image() -> Option<String> {
    let path = custom_pet_image_path();
    let bytes = fs::read(&path).ok()?;
    if bytes.is_empty() {
        return None;
    }
    let mime = detect_image_mime(&bytes, Some(&path));
    Some(format!("data:{mime};base64,{}", encode_base64(&bytes)))
}

#[tauri::command]
fn clear_custom_pet_image(app: AppHandle) -> Result<(), String> {
    let path = custom_pet_image_path();
    if path.exists() {
        fs::remove_file(&path).map_err(|e| format!("删除自定义图片失败: {e}"))?;
    }
    if let Some(state) = app.try_state::<AppEngineState>() {
        if let Ok(mut eng) = state.engine.lock() {
            eng.has_custom_skin = false;
            if eng.bank.settings.pet_skin == "custom" {
                eng.bank.settings.pet_skin = "default".into();
                eng.dirty = true;
                let _ = eng.flush_now();
            }
        }
        #[cfg(target_os = "windows")]
        state.pet.reload_custom_image();
    }
    sync_views(&app);
    Ok(())
}

#[tauri::command]
fn pick_import_ledger_file(app: AppHandle) -> Result<Option<String>, String> {
    let picked = app
        .dialog()
        .file()
        .set_title("选择要导入的工时银行账本 (workbank.json)")
        .add_filter("JSON 账本文件", &["json"])
        .blocking_pick_file();
    let Some(file_path) = picked else {
        return Ok(None);
    };
    let path = file_path
        .into_path()
        .map_err(|e| format!("无效文件路径: {e}"))?;
    let text = read_json_file(&path)?;
    Ok(Some(text))
}

#[tauri::command]
fn save_binary_file(
    app: AppHandle,
    default_name: String,
    filter_name: String,
    extension: String,
    base64_data: String,
) -> Result<Option<String>, String> {
    let picked = app
        .dialog()
        .file()
        .set_file_name(&default_name)
        .add_filter(&filter_name, &[extension.as_str()])
        .blocking_save_file();
    let Some(file_path) = picked else {
        return Ok(None);
    };
    let path_str = file_path.to_string();
    let bytes = decode_base64(&base64_data)?;
    fs::write(&path_str, bytes).map_err(|e| format!("保存文件失败: {e}"))?;
    Ok(Some(path_str))
}

#[tauri::command]
fn get_default_cc_switch_db_path() -> String {
    ai_tokens::default_cc_switch_db_path()
        .to_string_lossy()
        .to_string()
}

#[tauri::command]
fn pick_cc_switch_db_file(app: AppHandle) -> Result<Option<String>, String> {
    let picked = app
        .dialog()
        .file()
        .set_title("选择 CC-Switch 数据库文件 (cc-switch.db)")
        .add_filter("SQLite 数据库", &["db", "sqlite", "sqlite3"])
        .blocking_pick_file();
    let Some(file_path) = picked else {
        return Ok(None);
    };
    let path = file_path
        .into_path()
        .map_err(|e| format!("无效文件路径: {e}"))?;
    Ok(Some(path.to_string_lossy().to_string()))
}

#[tauri::command]
async fn get_ai_token_snapshot(
    db_path: Option<String>,
    today_start_sec: Option<i64>,
    now_sec: Option<i64>,
) -> AiTokenSnapshot {
    tauri::async_runtime::spawn_blocking(move || {
        ai_tokens::load_ai_token_snapshot(db_path, today_start_sec, now_sec)
    })
    .await
    .unwrap_or_default()
}

#[tauri::command]
async fn get_ai_token_period_summary(
    db_path: Option<String>,
    start_date: String,
    end_date: String,
    start_ts: i64,
    end_ts: i64,
) -> AiPeriodSummary {
    tauri::async_runtime::spawn_blocking(move || {
        ai_tokens::load_ai_token_period_summary(db_path, start_date, end_date, start_ts, end_ts)
    })
    .await
    .unwrap_or_default()
}

#[tauri::command]
fn quit_app(app: AppHandle) {
    if let Some(flag) = app.try_state::<QuittingFlag>() {
        flag.0.store(true, Ordering::SeqCst);
    }
    if let Some(state) = app.try_state::<AppEngineState>() {
        if let Ok(mut eng) = state.engine.lock() {
            eng.flush_if_dirty();
        }
        #[cfg(target_os = "windows")]
        state.pet.shutdown();
    }
    app.exit(0);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            open_or_focus_main_window(app);
        }))
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            app.manage(QuittingFlag(AtomicBool::new(false)));
            ensure_migrated_from_legacy();
            repair_auto_launch_path_if_enabled();

            let data_dir = resolve_data_dir();
            let loaded = read_initial_ledger();
            let has_saved_ledger = loaded.content.is_some();
            let has_custom = custom_pet_image_path().exists();

            let engine = WorkBankEngine::init(
                data_dir,
                loaded.content,
                loaded.from_backup,
                loaded.error,
                has_custom,
            );
            let start_hidden = if has_saved_ledger {
                engine.bank.settings.start_hidden
            } else {
                false
            };
            let initial_pet_state = engine.pet_render_state();
            let engine_arc = Arc::new(Mutex::new(engine));

            #[cfg(target_os = "windows")]
            let pet_handle = {
                let handle_for_cb = app.handle().clone();
                let engine_for_cb = Arc::clone(&engine_arc);
                NativePetHandle::spawn(
                    initial_pet_state,
                    custom_pet_image_path(),
                    Arc::new(move |ev| match ev {
                        PetEvent::ToggleMain => {
                            let h = handle_for_cb.clone();
                            let _ = handle_for_cb.run_on_main_thread(move || {
                                toggle_main_window(h);
                            });
                        }
                        PetEvent::EngineAction(act) => {
                            let open_main = act == "end-signoff";
                            if let Ok(mut eng) = engine_for_cb.lock() {
                                let _ = eng.apply_action(&act, None);
                            }
                            let h = handle_for_cb.clone();
                            let _ = handle_for_cb.run_on_main_thread(move || {
                                if open_main {
                                    open_or_focus_main_window(&h);
                                }
                                sync_views(&h);
                            });
                        }
                        PetEvent::OpenDataDir => {
                            let _ = open_data_dir();
                        }
                        PetEvent::QuitApp => {
                            let h = handle_for_cb.clone();
                            let _ = handle_for_cb.run_on_main_thread(move || {
                                quit_app(h);
                            });
                        }
                        PetEvent::FlushBeforeShutdown => {
                            if let Ok(mut eng) = engine_for_cb.lock() {
                                eng.flush_if_dirty();
                            }
                        }
                    }),
                )
            };
            #[cfg(not(target_os = "windows"))]
            let _ = initial_pet_state;

            app.manage(AppEngineState {
                engine: Arc::clone(&engine_arc),
                #[cfg(target_os = "windows")]
                pet: pet_handle,
            });

            // 1-second authoritative Rust background daemon thread (zero WebView2 required!)
            {
                let bg_handle = app.handle().clone();
                let bg_engine = Arc::clone(&engine_arc);
                std::thread::Builder::new()
                    .name("whalepulse-daemon".into())
                    .spawn(move || {
                        loop {
                            std::thread::sleep(Duration::from_secs(1));
                            if bg_handle
                                .try_state::<QuittingFlag>()
                                .map(|f| f.0.load(Ordering::SeqCst))
                                .unwrap_or(false)
                            {
                                break;
                            }
                            let sample = sample_os_input();
                            if let Ok(mut eng) = bg_engine.lock() {
                                eng.tick_1s(sample.idle_ms, sample.is_locked);
                            }
                            sync_views(&bg_handle);
                        }
                    })
                    .expect("spawn whalepulse daemon thread");
            }

            if !start_hidden {
                open_or_focus_main_window(app.handle());
            }

            // System tray menu
            let open_item = MenuItem::with_id(app, "open", "打开鲸脉主面板", true, None::<&str>)?;
            let pet_item = MenuItem::with_id(app, "toggle_pet", "显示 / 隐藏桌面宠物", true, None::<&str>)?;
            let reset_pet_item = MenuItem::with_id(app, "reset_pet_pos", "召回桌宠到主屏（重置位置）", true, None::<&str>)?;
            let mask_item = MenuItem::with_id(app, "cycle_mask", "切换隐私遮罩", true, None::<&str>)?;
            let dir_item = MenuItem::with_id(app, "open_dir", "打开账本目录", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "彻底退出鲸脉", true, None::<&str>)?;
            let menu = Menu::with_items(
                app,
                &[
                    &open_item,
                    &pet_item,
                    &reset_pet_item,
                    &mask_item,
                    &dir_item,
                    &quit_item,
                ],
            )?;

            if let Some(icon) = app.default_window_icon().cloned() {
                let _ = TrayIconBuilder::new()
                    .icon(icon)
                    .tooltip("鲸脉 · 工时与算力伴侣")
                    .menu(&menu)
                    .on_menu_event(|handle, event| match event.id.as_ref() {
                        "open" => open_or_focus_main_window(handle),
                        "toggle_pet" => {
                            let cur_vis = handle
                                .try_state::<AppEngineState>()
                                .and_then(|s| s.engine.lock().ok().map(|e| e.pet_visible))
                                .unwrap_or(true);
                            set_pet_visible(handle.clone(), !cur_vis);
                        }
                        "reset_pet_pos" => reset_pet_position(handle.clone()),
                        "cycle_mask" => {
                            if let Some(state) = handle.try_state::<AppEngineState>() {
                                if let Ok(mut eng) = state.engine.lock() {
                                    let _ = eng.apply_action("cycle-mask", None);
                                }
                            }
                            sync_views(handle);
                        }
                        "open_dir" => {
                            let _ = open_data_dir();
                        }
                        "quit" => quit_app(handle.clone()),
                        _ => {}
                    })
                    .on_tray_icon_event(|tray, event| {
                        if let TrayIconEvent::Click {
                            button: MouseButton::Left,
                            button_state: MouseButtonState::Up,
                            ..
                        } = event
                        {
                            toggle_main_window(tray.app_handle().clone());
                        }
                    })
                    .build(app);
            }

            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() == "main" {
                if let WindowEvent::CloseRequested { api, .. } = event {
                    let quitting = window
                        .app_handle()
                        .try_state::<QuittingFlag>()
                        .map(|f| f.0.load(Ordering::SeqCst))
                        .unwrap_or(false);
                    if !quitting {
                        // Destroy main WebView2 renderer completely to reclaim 100% of WebView2 RAM!
                        api.prevent_close();
                        let _ = window.destroy();
                    }
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            get_engine_state,
            update_settings_patch,
            engine_action,
            get_last_input_sample,
            load_ledger,
            save_ledger,
            get_data_dir,
            open_data_dir,
            export_text_file,
            toggle_main_window,
            show_main_window,
            hide_main_window,
            set_pet_visible,
            reset_pet_position,
            set_pet_always_on_top,
            set_main_always_on_top,
            get_auto_launch,
            set_auto_launch,
            import_custom_pet_image,
            get_custom_pet_image,
            clear_custom_pet_image,
            pick_import_ledger_file,
            save_binary_file,
            get_default_cc_switch_db_path,
            pick_cc_switch_db_file,
            get_ai_token_snapshot,
            get_ai_token_period_summary,
            quit_app,
        ])
        .build(tauri::generate_context!())
        .expect("error while building WhalePulse tauri application");

    app.run(|handle, event| {
        if let RunEvent::ExitRequested { api, .. } = event {
            let quitting = handle
                .try_state::<QuittingFlag>()
                .map(|f| f.0.load(Ordering::SeqCst))
                .unwrap_or(false);
            if !quitting {
                // Keep daemon + native Win32 pet running with ZERO WebView2 windows open!
                api.prevent_exit();
            } else if let Some(state) = handle.try_state::<AppEngineState>() {
                if let Ok(mut eng) = state.engine.lock() {
                    eng.flush_if_dirty();
                }
                #[cfg(target_os = "windows")]
                state.pet.shutdown();
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    #[test]
    fn legacy_migration_copies_without_overwriting_existing_data() {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let base = std::env::temp_dir().join(format!("whalepulse_mig_{stamp}"));
        let legacy = base.join("上班鼓励器");
        let target = base.join("鲸脉").join("data");
        fs::create_dir_all(&legacy).unwrap();
        fs::write(legacy.join("workbank.json"), r#"{"version":1,"days":{"2026-12-01":{"activeSeconds":3600}}}"#).unwrap();
        fs::write(legacy.join("workbank.json.bak"), r#"{"version":1,"days":{}}"#).unwrap();
        fs::write(legacy.join("custom-character.png"), b"PNGDATA").unwrap();

        migrate_legacy_data_between(&legacy, &target);

        assert!(target.join("workbank.json").exists());
        assert!(target.join("workbank.json.bak").exists());
        assert!(target.join("custom-character.png").exists());
        assert!(legacy.join("workbank.json").exists());

        fs::write(target.join("workbank.json"), r#"{"version":1,"days":{"2026-12-15":{"activeSeconds":7200}}}"#).unwrap();
        migrate_legacy_data_between(&legacy, &target);
        let current = fs::read_to_string(target.join("workbank.json")).unwrap();
        assert!(current.contains("2026-12-15"));

        let _ = fs::remove_dir_all(&base);
    }
}
