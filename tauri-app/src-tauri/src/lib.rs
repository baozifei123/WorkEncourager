mod ai_tokens;

use ai_tokens::{AiPeriodSummary, AiTokenSnapshot};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, LogicalSize, Manager, PhysicalPosition, WebviewWindow, WindowEvent};
use tauri_plugin_dialog::DialogExt;

struct QuittingFlag(AtomicBool);

#[derive(Serialize)]
pub struct InputSample {
    pub now_ms: u64,
    pub idle_ms: u64,
    pub last_input_ms: u64,
    pub is_locked: bool,
}

#[derive(Serialize)]
pub struct WindowPos {
    pub x: i32,
    pub y: i32,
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

    if !target_main.exists() && !target_bak.exists() && (legacy_main.exists() || legacy_bak.exists()) {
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
    let _: serde_json::Value =
        serde_json::from_str(&text).map_err(|e| format!("JSON 校验失败: {e}"))?;
    Ok(text)
}

#[tauri::command]
fn get_last_input_sample() -> InputSample {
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

#[tauri::command]
fn load_ledger() -> LedgerReadResult {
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
                    error: Some(format!("主账本与备份均损坏，已停止写入保护原数据：{primary_err}")),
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

#[tauri::command]
fn save_ledger(content: String) -> Result<String, String> {
    let _: serde_json::Value =
        serde_json::from_str(&content).map_err(|e| format!("拒绝写入非法 JSON: {e}"))?;
    let dir = resolve_data_dir();
    fs::create_dir_all(&dir).map_err(|e| format!("无法创建账本目录: {e}"))?;

    let main_path = dir.join("workbank.json");
    let bak_path = dir.join("workbank.json.bak");
    let tmp_path = dir.join("workbank.json.tmp");

    fs::write(&tmp_path, content.as_bytes()).map_err(|e| format!("写入临时文件失败: {e}"))?;
    if main_path.exists() {
        let _ = fs::copy(&main_path, &bak_path);
    }
    fs::copy(&tmp_path, &main_path).map_err(|e| format!("覆盖主账本失败: {e}"))?;
    let _ = fs::remove_file(&tmp_path);

    Ok(main_path.to_string_lossy().to_string())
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
        // Add UTF-8 BOM for CSV so Excel opens Chinese cleanly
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
    if let Some(win) = app.get_webview_window("main") {
        if win.is_visible().unwrap_or(false) {
            let _ = win.hide();
        } else {
            let _ = win.unminimize();
            let _ = win.show();
            let _ = win.set_focus();
        }
    }
}

#[tauri::command]
fn show_main_window(app: AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
    }
}

#[tauri::command]
fn hide_main_window(app: AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.hide();
    }
}

#[tauri::command]
fn set_pet_visible(app: AppHandle, visible: bool) {
    if visible {
        restore_and_ensure_pet_onscreen(&app, false);
        let _ = app.emit("workbank:pet-visible", true);
    } else if let Some(win) = app.get_webview_window("pet") {
        let _ = win.hide();
        let _ = app.emit("workbank:pet-visible", false);
    }
}

#[tauri::command]
fn reset_pet_position(app: AppHandle) {
    restore_and_ensure_pet_onscreen(&app, true);
    let _ = app.emit("workbank:pet-visible", true);
}

#[tauri::command]
fn set_pet_always_on_top(app: AppHandle, on_top: bool) {
    if let Some(win) = app.get_webview_window("pet") {
        let _ = win.set_always_on_top(on_top);
    }
}

#[tauri::command]
fn set_main_always_on_top(app: AppHandle, on_top: bool) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.set_always_on_top(on_top);
    }
}

fn is_sentinel_coord(x: i32, y: i32) -> bool {
    x <= -16_000 || y <= -16_000
}

fn monitor_containing_rect(
    win: &WebviewWindow,
    x: i32,
    y: i32,
    w: i32,
    h: i32,
) -> Option<tauri::Monitor> {
    if is_sentinel_coord(x, y) {
        return None;
    }
    let monitors = win.available_monitors().ok()?;
    let cx = x.saturating_add(w / 2);
    let cy = y.saturating_add(h / 2);
    // 1. Prefer monitor containing window center
    for mon in &monitors {
        let area = mon.work_area();
        let left = area.position.x;
        let top = area.position.y;
        let right = left + area.size.width as i32;
        let bottom = top + area.size.height as i32;
        if cx >= left && cx < right && cy >= top && cy < bottom {
            return Some(mon.clone());
        }
    }
    // 2. Fallback: monitor with at least 48px overlap on both axes (e.g. edge-tucked pet)
    for mon in &monitors {
        let area = mon.work_area();
        let left = area.position.x;
        let top = area.position.y;
        let right = left + area.size.width as i32;
        let bottom = top + area.size.height as i32;
        let ox = (x + w).min(right) - x.max(left);
        let oy = (y + h).min(bottom) - y.max(top);
        if ox >= 48 && oy >= 48 {
            return Some(mon.clone());
        }
    }
    None
}

fn default_pet_home_position(win: &WebviewWindow, pet_w: i32, pet_h: i32) -> Option<PhysicalPosition<i32>> {
    let mon = win
        .primary_monitor()
        .ok()
        .flatten()
        .or_else(|| monitor_for_window(win))?;
    let area = mon.work_area();
    let margin = (18.0 * mon.scale_factor()).round() as i32;
    let x = (area.position.x + area.size.width as i32 - pet_w - margin)
        .max(area.position.x + margin);
    let y = (area.position.y + area.size.height as i32 - pet_h - margin)
        .max(area.position.y + margin);
    Some(PhysicalPosition::new(x, y))
}

fn restore_and_ensure_pet_onscreen(app: &AppHandle, force_home: bool) {
    let Some(win) = app.get_webview_window("pet") else {
        return;
    };
    let _ = win.unminimize();
    let _ = win.show();

    // Recover from Windows minimized bar size (e.g. 190x31) if corrupted
    if let Ok(sz) = win.outer_size() {
        if sz.width < 160 || sz.height < 180 {
            let _ = win.set_size(LogicalSize::new(224.0, 265.0));
        }
    }

    let size = win.outer_size().ok();
    let scale = monitor_for_window(&win)
        .map(|m| m.scale_factor())
        .unwrap_or(1.0);
    let pet_w = size
        .map(|s| s.width as i32)
        .unwrap_or((224.0 * scale).round() as i32);
    let pet_h = size
        .map(|s| s.height as i32)
        .unwrap_or((265.0 * scale).round() as i32);

    let needs_reset = force_home
        || match win.outer_position() {
            Ok(pos) => monitor_containing_rect(&win, pos.x, pos.y, pet_w, pet_h).is_none(),
            Err(_) => true,
        };

    if needs_reset {
        if let Some(home) = default_pet_home_position(&win, pet_w, pet_h) {
            let _ = win.set_position(home);
            let _ = app.emit("workbank:pet-action", format!("pet-moved:{},{}", home.x, home.y));
        }
    }
    let _ = win.emit("workbank:pet-restored", true);
}

#[tauri::command]
fn get_pet_position(app: AppHandle) -> Option<WindowPos> {
    let win = app.get_webview_window("pet")?;
    if win.is_minimized().unwrap_or(false) {
        return None;
    }
    let pos = win.outer_position().ok()?;
    let size = win.outer_size().ok()?;
    if is_sentinel_coord(pos.x, pos.y) || size.width < 120 || size.height < 120 {
        return None;
    }
    monitor_containing_rect(&win, pos.x, pos.y, size.width as i32, size.height as i32)?;
    Some(WindowPos { x: pos.x, y: pos.y })
}

fn monitor_for_window(win: &WebviewWindow) -> Option<tauri::Monitor> {
    win.current_monitor()
        .ok()
        .flatten()
        .or_else(|| win.primary_monitor().ok().flatten())
}

#[tauri::command]
fn position_pet_window(app: AppHandle, x: i32, y: i32) {
    let Some(win) = app.get_webview_window("pet") else {
        return;
    };
    if win.is_minimized().unwrap_or(false) {
        let _ = win.unminimize();
    }
    if let Ok(sz) = win.outer_size() {
        if sz.width < 160 || sz.height < 180 {
            let _ = win.set_size(LogicalSize::new(224.0, 265.0));
        }
    }
    let pet_size = win.outer_size().ok();
    let fallback_scale = monitor_for_window(&win)
        .map(|m| m.scale_factor())
        .unwrap_or(1.0);
    let pet_w = pet_size
        .map(|s| s.width as i32)
        .unwrap_or((224.0 * fallback_scale).round() as i32);
    let pet_h = pet_size
        .map(|s| s.height as i32)
        .unwrap_or((265.0 * fallback_scale).round() as i32);

    // Self-heal corrupted sentinel coordinates (e.g. -32000 from Win+D) back to primary monitor home
    if is_sentinel_coord(x, y) {
        if let Some(home) = default_pet_home_position(&win, pet_w, pet_h) {
            let _ = win.set_position(home);
            let _ = app.emit("workbank:pet-action", format!("pet-moved:{},{}", home.x, home.y));
        }
        return;
    }

    // Match the monitor containing (x, y) across all monitors (full multi-monitor support)
    let target_mon = monitor_containing_rect(&win, x, y, pet_w, pet_h)
        .or_else(|| win.primary_monitor().ok().flatten())
        .or_else(|| monitor_for_window(&win));

    let (clamped_x, clamped_y) = if let Some(mon) = target_mon {
        let area = mon.work_area();
        let min_x = area.position.x;
        let min_y = area.position.y;
        let max_x = (area.position.x + area.size.width as i32 - pet_w).max(min_x);
        let max_y = (area.position.y + area.size.height as i32 - pet_h).max(min_y);
        (x.clamp(min_x, max_x), y.clamp(min_y, max_y))
    } else {
        (x, y)
    };
    let _ = win.set_position(PhysicalPosition::new(clamped_x, clamped_y));
}

#[tauri::command]
fn snap_main_near_pet(app: AppHandle) {
    let (Some(main_win), Some(pet_win)) = (
        app.get_webview_window("main"),
        app.get_webview_window("pet"),
    ) else {
        return;
    };

    let (Ok(pet_pos), Ok(pet_size), Ok(main_size), Some(mon)) = (
        pet_win.outer_position(),
        pet_win.outer_size(),
        main_win.outer_size(),
        monitor_for_window(&pet_win),
    ) else {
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
    let pet_w = pet_size.width as i32;
    let pet_h = pet_size.height as i32;

    let mut left = pet_pos.x - panel_w - gap;
    let mut top = pet_pos.y + pet_h - panel_h;
    if left < work_left {
        let right = pet_pos.x + pet_w + gap;
        left = if right + panel_w <= work_right {
            right
        } else {
            work_left
        };
    }
    if left + panel_w > work_right {
        left = work_right - panel_w;
    }
    if left < work_left {
        left = work_left;
    }
    if top + panel_h > work_bottom {
        top = work_bottom - panel_h;
    }
    if top < work_top {
        top = work_top;
    }

    let _ = main_win.set_position(PhysicalPosition::new(left, top));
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

/// If auto-launch is enabled in HKCU Run but points to a stale executable path
/// (such as legacy `%LOCALAPPDATA%\上班鼓励器\work-encourager.exe`), point it to the current exe.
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
        // Never overwrite installed auto-launch path when running a debug dev binary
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
fn clear_custom_pet_image() -> Result<(), String> {
    let path = custom_pet_image_path();
    if path.exists() {
        fs::remove_file(&path).map_err(|e| format!("删除自定义图片失败: {e}"))?;
    }
    Ok(())
}

#[tauri::command]
fn set_pet_scale(app: AppHandle, scale: f64) {
    resize_pet_anchored(&app, scale, false);
}

#[tauri::command]
fn set_pet_expanded(app: AppHandle, expanded: bool, scale: f64) {
    resize_pet_anchored(&app, scale, expanded);
}

fn resize_pet_anchored(app: &AppHandle, scale: f64, expanded: bool) {
    let clamped = scale.clamp(0.75, 1.35);
    let Some(win) = app.get_webview_window("pet") else {
        return;
    };
    let old_pos = win.outer_position().ok();
    let old_size = win.outer_size().ok();

    let target_w = if expanded {
        (224.0 * clamped).max(264.0)
    } else {
        (224.0 * clamped).max(204.0)
    };
    let target_h = if expanded {
        265.0 * clamped + 128.0
    } else {
        265.0 * clamped
    };

    let _ = win.set_size(LogicalSize::new(target_w, target_h));

    if let (Some(op), Some(os), Ok(ns), Some(mon)) = (
        old_pos,
        old_size,
        win.outer_size(),
        monitor_for_window(&win),
    ) {
        let area = mon.work_area();
        let min_x = area.position.x;
        let min_y = area.position.y;
        let max_x = (area.position.x + area.size.width as i32 - ns.width as i32).max(min_x);
        let max_y = (area.position.y + area.size.height as i32 - ns.height as i32).max(min_y);

        // Anchor bottom & horizontal center so the whale's feet never jump
        let anchor_bottom = op.y + os.height as i32;
        let anchor_cx = op.x + (os.width as i32) / 2;
        let new_x = (anchor_cx - (ns.width as i32) / 2).clamp(min_x, max_x);
        let new_y = (anchor_bottom - ns.height as i32).clamp(min_y, max_y);
        let _ = win.set_position(PhysicalPosition::new(new_x, new_y));
    }
}

#[tauri::command]
fn check_pet_edge_dock(app: AppHandle) -> Option<String> {
    let win = app.get_webview_window("pet")?;
    let pos = win.outer_position().ok()?;
    let size = win.outer_size().ok()?;
    let mon = monitor_for_window(&win)?;
    let area = mon.work_area();
    let threshold = (28.0 * mon.scale_factor()).round() as i32;
    let left_edge = area.position.x;
    let right_edge = area.position.x + area.size.width as i32;

    if pos.x <= left_edge + threshold {
        Some("left".into())
    } else if pos.x + size.width as i32 >= right_edge - threshold {
        Some("right".into())
    } else {
        None
    }
}

#[tauri::command]
fn set_pet_edge_tucked(app: AppHandle, side: String, tucked: bool) {
    let Some(win) = app.get_webview_window("pet") else {
        return;
    };
    let (Ok(pos), Ok(size), Some(mon)) =
        (win.outer_position(), win.outer_size(), monitor_for_window(&win))
    else {
        return;
    };
    let area = mon.work_area();
    let peek = (68.0 * mon.scale_factor()).round() as i32;
    let left_edge = area.position.x;
    let right_edge = area.position.x + area.size.width as i32;
    let w = size.width as i32;

    let target_x = match (side.as_str(), tucked) {
        ("left", true) => left_edge - (w - peek).max(0),
        ("left", false) => left_edge,
        ("right", true) => right_edge - peek.min(w),
        ("right", false) => right_edge - w,
        _ => return,
    };
    let _ = win.set_position(PhysicalPosition::new(target_x, pos.y));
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
fn broadcast_pet_snapshot(app: AppHandle, payload: serde_json::Value) {
    let _ = app.emit("workbank:pet-snapshot", payload);
}

#[tauri::command]
fn trigger_action_from_pet(app: AppHandle, action: String) {
    let _ = app.emit("workbank:pet-action", action);
}

#[derive(Deserialize)]
pub struct PetMenuState {
    pub tracking: bool,
    pub skin: String,
    pub has_custom_skin: bool,
    pub theme: Option<String>,
    pub pet_scale: f64,
    pub mini_mode: String,
    pub pet_edge_hide: bool,
    pub sprint_active: bool,
    pub sprint_remaining: String,
}

#[tauri::command]
fn show_pet_context_menu(
    app: AppHandle,
    window: WebviewWindow,
    state: PetMenuState,
) -> Result<(), String> {
    let toggle_main = MenuItem::with_id(&app, "pet_toggle_main", "打开 / 收起工时面板", true, None::<&str>)
        .map_err(|e| e.to_string())?;
    let cycle_mask = MenuItem::with_id(&app, "pet_cycle_mask", "切换隐私遮罩（全遮 / 半隐 / 明文）", true, None::<&str>)
        .map_err(|e| e.to_string())?;
    let toggle_track = MenuItem::with_id(
        &app,
        "pet_toggle_tracking",
        if state.tracking { "暂停计时" } else { "开始计时" },
        true,
        None::<&str>,
    )
    .map_err(|e| e.to_string())?;

    // Sprint submenu
    let sprint_25 = MenuItem::with_id(&app, "pet_sprint_25", "专注冲刺 25 分钟", !state.sprint_active, None::<&str>)
        .map_err(|e| e.to_string())?;
    let sprint_45 = MenuItem::with_id(&app, "pet_sprint_45", "专注冲刺 45 分钟", !state.sprint_active, None::<&str>)
        .map_err(|e| e.to_string())?;
    let sprint_stop_label = if state.sprint_active && !state.sprint_remaining.is_empty() {
        format!("结束当前冲刺（余 {}）", state.sprint_remaining)
    } else {
        "结束当前冲刺".to_string()
    };
    let sprint_stop = MenuItem::with_id(&app, "pet_sprint_stop", &sprint_stop_label, state.sprint_active, None::<&str>)
        .map_err(|e| e.to_string())?;
    let sprint_sub = Submenu::with_items(&app, "专注冲刺", true, &[&sprint_25, &sprint_45, &sprint_stop])
        .map_err(|e| e.to_string())?;

    // Fun interaction submenu
    let fortune_item = MenuItem::with_id(&app, "pet_fortune", "抽今日好运签", true, None::<&str>)
        .map_err(|e| e.to_string())?;
    let feed_fish = MenuItem::with_id(&app, "pet_feed_fish", "投喂小鱼干", true, None::<&str>)
        .map_err(|e| e.to_string())?;
    let feed_coffee = MenuItem::with_id(&app, "pet_feed_coffee", "请小鲸喝冰美式", true, None::<&str>)
        .map_err(|e| e.to_string())?;
    let interact_sub = Submenu::with_items(&app, "互动一下", true, &[&fortune_item, &feed_fish, &feed_coffee])
        .map_err(|e| e.to_string())?;

    // Skin submenu
    let skin_default = CheckMenuItem::with_id(&app, "pet_skin_default", "默认小鲸", true, state.skin == "default", None::<&str>)
        .map_err(|e| e.to_string())?;
    let skin_warm = CheckMenuItem::with_id(&app, "pet_skin_warm-assistant", "暖色伪装", true, state.skin == "warm-assistant", None::<&str>)
        .map_err(|e| e.to_string())?;
    let skin_armored = CheckMenuItem::with_id(&app, "pet_skin_armored-whale", "紫翼伪装", true, state.skin == "armored-whale", None::<&str>)
        .map_err(|e| e.to_string())?;
    let skin_cyber = CheckMenuItem::with_id(&app, "pet_skin_cyber-whale", "星核机能", true, state.skin == "cyber-whale", None::<&str>)
        .map_err(|e| e.to_string())?;
    let skin_mecha = CheckMenuItem::with_id(&app, "pet_skin_mecha-whale", "重装机甲", true, state.skin == "mecha-whale", None::<&str>)
        .map_err(|e| e.to_string())?;
    let skin_custom = CheckMenuItem::with_id(
        &app,
        "pet_skin_custom",
        if state.has_custom_skin { "自定义图片" } else { "自定义图片（请先在设置导入）" },
        state.has_custom_skin,
        state.skin == "custom",
        None::<&str>,
    )
    .map_err(|e| e.to_string())?;
    let skin_sub = Submenu::with_items(
        &app,
        "切换皮肤",
        true,
        &[&skin_default, &skin_warm, &skin_armored, &skin_cyber, &skin_mecha, &skin_custom],
    )
    .map_err(|e| e.to_string())?;

    // Theme submenu
    let cur_theme = state.theme.as_deref().unwrap_or("deep");
    let theme_deep = CheckMenuItem::with_id(&app, "pet_theme_deep", "深海存折", true, cur_theme == "deep", None::<&str>)
        .map_err(|e| e.to_string())?;
    let theme_cream = CheckMenuItem::with_id(&app, "pet_theme_cream", "围裙纸", true, cur_theme == "cream", None::<&str>)
        .map_err(|e| e.to_string())?;
    let theme_glass = CheckMenuItem::with_id(&app, "pet_theme_glass", "海雾玻璃", true, cur_theme == "glass", None::<&str>)
        .map_err(|e| e.to_string())?;
    let theme_sub = Submenu::with_items(&app, "切换主题", true, &[&theme_deep, &theme_cream, &theme_glass])
        .map_err(|e| e.to_string())?;

    // Scale submenu
    let scale_80 = CheckMenuItem::with_id(&app, "pet_scale_0.8", "小巧（80%）", true, (state.pet_scale - 0.8).abs() < 0.05, None::<&str>)
        .map_err(|e| e.to_string())?;
    let scale_100 = CheckMenuItem::with_id(&app, "pet_scale_1", "标准（100%）", true, (state.pet_scale - 1.0).abs() < 0.05, None::<&str>)
        .map_err(|e| e.to_string())?;
    let scale_125 = CheckMenuItem::with_id(&app, "pet_scale_1.25", "大号（125%）", true, (state.pet_scale - 1.25).abs() < 0.05, None::<&str>)
        .map_err(|e| e.to_string())?;
    let scale_sub = Submenu::with_items(&app, "桌宠尺寸", true, &[&scale_80, &scale_100, &scale_125])
        .map_err(|e| e.to_string())?;

    // Mini bar mode submenu
    let mini_always = CheckMenuItem::with_id(&app, "pet_mini_always", "常显", true, state.mini_mode == "always", None::<&str>)
        .map_err(|e| e.to_string())?;
    let mini_hover = CheckMenuItem::with_id(&app, "pet_mini_hover", "仅悬停显示", true, state.mini_mode == "hover", None::<&str>)
        .map_err(|e| e.to_string())?;
    let mini_hidden = CheckMenuItem::with_id(&app, "pet_mini_hidden", "隐藏", true, state.mini_mode == "hidden", None::<&str>)
        .map_err(|e| e.to_string())?;
    let mini_sub = Submenu::with_items(&app, "迷你信息条", true, &[&mini_always, &mini_hover, &mini_hidden])
        .map_err(|e| e.to_string())?;

    let edge_hide = CheckMenuItem::with_id(&app, "pet_toggle_edge_hide", "贴边自动半藏", true, state.pet_edge_hide, None::<&str>)
        .map_err(|e| e.to_string())?;

    let sep1 = PredefinedMenuItem::separator(&app).map_err(|e| e.to_string())?;
    let sep2 = PredefinedMenuItem::separator(&app).map_err(|e| e.to_string())?;
    let open_dir_item = MenuItem::with_id(&app, "pet_open_dir", "打开账本目录", true, None::<&str>)
        .map_err(|e| e.to_string())?;
    let quit_item = MenuItem::with_id(&app, "pet_quit", "彻底退出鲸脉", true, None::<&str>)
        .map_err(|e| e.to_string())?;

    let menu = Menu::with_items(
        &app,
        &[
            &toggle_main,
            &cycle_mask,
            &toggle_track,
            &sep1,
            &interact_sub,
            &sprint_sub,
            &skin_sub,
            &theme_sub,
            &scale_sub,
            &mini_sub,
            &edge_hide,
            &sep2,
            &open_dir_item,
            &quit_item,
        ],
    )
    .map_err(|e| e.to_string())?;

    window.popup_menu(&menu).map_err(|e| e.to_string())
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
    app.exit(0);
}

fn should_start_hidden() -> bool {
    ensure_migrated_from_legacy();
    let dir = resolve_data_dir();
    let main_path = dir.join("workbank.json");
    let bak_path = dir.join("workbank.json.bak");
    let text = if main_path.exists() {
        read_json_file(&main_path).ok()
    } else if bak_path.exists() {
        read_json_file(&bak_path).ok()
    } else {
        // First-time launch with no saved ledger yet: show main panel so user can configure salary
        return false;
    };
    let Some(raw) = text else {
        return false;
    };
    let Ok(val) = serde_json::from_str::<serde_json::Value>(&raw) else {
        return false;
    };
    val.get("settings")
        .and_then(|s| s.get("startHidden"))
        .and_then(|v| v.as_bool())
        .unwrap_or(true)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            show_main_window(app.clone());
        }))
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            app.manage(QuittingFlag(AtomicBool::new(false)));
            ensure_migrated_from_legacy();
            repair_auto_launch_path_if_enabled();

            if !should_start_hidden() {
                show_main_window(app.handle().clone());
            }

            // Place pet window near bottom-right of primary monitor on first launch (DPI-aware)
            if let Some(pet) = app.get_webview_window("pet") {
                if let Some(mon) = monitor_for_window(&pet) {
                    let area = mon.work_area();
                    let scale = mon.scale_factor();
                    let pet_w = (224.0 * scale).round() as i32;
                    let pet_h = (265.0 * scale).round() as i32;
                    let margin = (18.0 * scale).round() as i32;
                    let x = (area.position.x + area.size.width as i32 - pet_w - margin)
                        .max(area.position.x + margin);
                    let y = (area.position.y + area.size.height as i32 - pet_h - margin)
                        .max(area.position.y + margin);
                    let _ = pet.set_position(PhysicalPosition::new(x, y));
                }
            }

            // Tray menu
            let open_item = MenuItem::with_id(app, "open", "打开鲸脉主面板", true, None::<&str>)?;
            let pet_item = MenuItem::with_id(app, "toggle_pet", "显示 / 隐藏桌面宠物", true, None::<&str>)?;
            let reset_pet_item = MenuItem::with_id(app, "reset_pet_pos", "召回桌宠到主屏（重置位置）", true, None::<&str>)?;
            let mask_item = MenuItem::with_id(app, "cycle_mask", "切换隐私遮罩", true, None::<&str>)?;
            let dir_item = MenuItem::with_id(app, "open_dir", "打开账本目录", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "彻底退出鲸脉", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&open_item, &pet_item, &reset_pet_item, &mask_item, &dir_item, &quit_item])?;

            if let Some(icon) = app.default_window_icon().cloned() {
                let _ = TrayIconBuilder::new()
                    .icon(icon)
                    .tooltip("鲸脉 · 工时与算力伴侣")
                    .menu(&menu)
                    .on_menu_event(|handle, event| match event.id.as_ref() {
                        "open" => show_main_window(handle.clone()),
                        "toggle_pet" => {
                            if let Some(pet) = handle.get_webview_window("pet") {
                                let showing = pet.is_visible().unwrap_or(false)
                                    && !pet.is_minimized().unwrap_or(false);
                                if showing {
                                    set_pet_visible(handle.clone(), false);
                                } else {
                                    set_pet_visible(handle.clone(), true);
                                }
                            }
                        }
                        "reset_pet_pos" => {
                            reset_pet_position(handle.clone());
                        }
                        "cycle_mask" => {
                            let _ = handle.emit("workbank:pet-action", "cycle-mask");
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
        .on_menu_event(|handle, event| {
            let id = event.id.as_ref();
            match id {
                "pet_toggle_main" => {
                    toggle_main_window(handle.clone());
                    snap_main_near_pet(handle.clone());
                }
                "pet_cycle_mask" => {
                    let _ = handle.emit("workbank:pet-action", "cycle-mask");
                }
                "pet_toggle_tracking" => {
                    let _ = handle.emit("workbank:pet-action", "toggle-tracking");
                }
                "pet_sprint_25" => {
                    let _ = handle.emit("workbank:pet-action", "start-sprint-25");
                }
                "pet_sprint_45" => {
                    let _ = handle.emit("workbank:pet-action", "start-sprint-45");
                }
                "pet_sprint_stop" => {
                    let _ = handle.emit("workbank:pet-action", "stop-sprint");
                }
                "pet_fortune" => {
                    let _ = handle.emit("workbank:pet-interact", "fortune");
                }
                "pet_feed_fish" => {
                    let _ = handle.emit("workbank:pet-interact", "feed-fish");
                }
                "pet_feed_coffee" => {
                    let _ = handle.emit("workbank:pet-interact", "feed-coffee");
                }
                "pet_toggle_edge_hide" => {
                    let _ = handle.emit("workbank:pet-action", "toggle-edge-hide");
                }
                "pet_open_dir" => {
                    let _ = open_data_dir();
                }
                "pet_quit" => quit_app(handle.clone()),
                _ => {
                    if let Some(skin) = id.strip_prefix("pet_skin_") {
                        let _ = handle.emit("workbank:pet-action", format!("set-skin:{skin}"));
                    } else if let Some(theme) = id.strip_prefix("pet_theme_") {
                        let _ = handle.emit("workbank:pet-action", format!("set-theme:{theme}"));
                    } else if let Some(scale) = id.strip_prefix("pet_scale_") {
                        let _ = handle.emit("workbank:pet-action", format!("set-scale:{scale}"));
                    } else if let Some(mode) = id.strip_prefix("pet_mini_") {
                        let _ = handle.emit("workbank:pet-action", format!("set-mini:{mode}"));
                    }
                }
            }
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
                        api.prevent_close();
                        let _ = window.hide();
                    }
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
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
            get_pet_position,
            position_pet_window,
            snap_main_near_pet,
            broadcast_pet_snapshot,
            trigger_action_from_pet,
            get_auto_launch,
            set_auto_launch,
            import_custom_pet_image,
            get_custom_pet_image,
            clear_custom_pet_image,
            set_pet_scale,
            set_pet_expanded,
            check_pet_edge_dock,
            set_pet_edge_tucked,
            pick_import_ledger_file,
            save_binary_file,
            show_pet_context_menu,
            get_default_cc_switch_db_path,
            pick_cc_switch_db_file,
            get_ai_token_snapshot,
            get_ai_token_period_summary,
            quit_app
        ])
        .build(tauri::generate_context!())
        .expect("error while building WorkEncourager");

    app.run(|_, _| {});
}

#[cfg(test)]
mod migration_tests {
    use super::*;

    #[test]
    fn migrates_legacy_ledger_once_without_overwriting_or_deleting_source() {
        let base = std::env::temp_dir().join(format!(
            "whalepulse_mig_test_{}",
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        let legacy = base.join("legacy");
        let target = base.join("target");
        fs::create_dir_all(&legacy).unwrap();
        fs::write(legacy.join("workbank.json"), r#"{"version":1,"days":{"2026-12-15":{"activeSeconds":100}}}"#).unwrap();
        fs::write(legacy.join("workbank.json.bak"), r#"{"version":1,"days":{}}"#).unwrap();
        fs::write(legacy.join("custom-character.png"), b"PNGDATA").unwrap();

        migrate_legacy_data_between(&legacy, &target);

        assert!(target.join("workbank.json").exists());
        assert!(target.join("workbank.json.bak").exists());
        assert!(target.join("custom-character.png").exists());
        // Legacy source stays untouched
        assert!(legacy.join("workbank.json").exists());

        // Subsequent launch must NEVER overwrite newer data in target
        fs::write(target.join("workbank.json"), r#"{"version":1,"days":{"2026-12-16":{"activeSeconds":999}}}"#).unwrap();
        migrate_legacy_data_between(&legacy, &target);
        let content = fs::read_to_string(target.join("workbank.json")).unwrap();
        assert!(content.contains("999"));

        let _ = fs::remove_dir_all(&base);
    }
}
