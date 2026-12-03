use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, WindowEvent};
use tauri_plugin_dialog::DialogExt;

struct QuittingFlag(AtomicBool);

#[derive(Serialize)]
pub struct InputSample {
    pub now_ms: u64,
    pub idle_ms: u64,
    pub last_input_ms: u64,
}

#[derive(Serialize)]
pub struct LedgerReadResult {
    pub path: String,
    pub content: Option<String>,
    pub from_backup: bool,
    pub error: Option<String>,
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
            return PathBuf::from(trimmed).join("上班鼓励器");
        }
    }
    PathBuf::from(".workencourager")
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

    InputSample {
        now_ms,
        idle_ms,
        last_input_ms: now_ms.saturating_sub(idle_ms),
    }
}

#[tauri::command]
fn load_ledger() -> LedgerReadResult {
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
fn set_pet_visible(app: AppHandle, visible: bool) {
    if let Some(win) = app.get_webview_window("pet") {
        if visible {
            let _ = win.show();
        } else {
            let _ = win.hide();
        }
    }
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

#[tauri::command]
fn position_pet_window(app: AppHandle, x: i32, y: i32) {
    if let Some(win) = app.get_webview_window("pet") {
        let _ = win.set_position(PhysicalPosition::new(x, y));
    }
}

#[tauri::command]
fn broadcast_pet_snapshot(app: AppHandle, payload: serde_json::Value) {
    let _ = app.emit("workbank:pet-snapshot", payload);
}

#[tauri::command]
fn trigger_action_from_pet(app: AppHandle, action: String) {
    let _ = app.emit("workbank:pet-action", action);
}

#[tauri::command]
fn quit_app(app: AppHandle) {
    if let Some(flag) = app.try_state::<QuittingFlag>() {
        flag.0.store(true, Ordering::SeqCst);
    }
    app.exit(0);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            app.manage(QuittingFlag(AtomicBool::new(false)));

            // Place pet window near bottom-right of primary monitor on first launch
            if let Some(pet) = app.get_webview_window("pet") {
                if let Ok(Some(mon)) = pet.primary_monitor() {
                    let size = mon.size();
                    let x = (size.width as i32 - 230).max(40);
                    let y = (size.height as i32 - 290).max(40);
                    let _ = pet.set_position(PhysicalPosition::new(x, y));
                }
            }

            // Tray menu
            let open_item = MenuItem::with_id(app, "open", "打开工时银行面板", true, None::<&str>)?;
            let pet_item = MenuItem::with_id(app, "toggle_pet", "显示 / 隐藏桌面宠物", true, None::<&str>)?;
            let mask_item = MenuItem::with_id(app, "cycle_mask", "切换隐私遮罩", true, None::<&str>)?;
            let dir_item = MenuItem::with_id(app, "open_dir", "打开账本目录", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "彻底退出上班鼓励器", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&open_item, &pet_item, &mask_item, &dir_item, &quit_item])?;

            if let Some(icon) = app.default_window_icon().cloned() {
                let _ = TrayIconBuilder::new()
                    .icon(icon)
                    .tooltip("上班鼓励器 · 工时银行")
                    .menu(&menu)
                    .on_menu_event(|handle, event| match event.id.as_ref() {
                        "open" => show_main_window(handle.clone()),
                        "toggle_pet" => {
                            if let Some(pet) = handle.get_webview_window("pet") {
                                if pet.is_visible().unwrap_or(false) {
                                    let _ = pet.hide();
                                } else {
                                    let _ = pet.show();
                                }
                            }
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
            set_pet_visible,
            set_pet_always_on_top,
            set_main_always_on_top,
            position_pet_window,
            broadcast_pet_snapshot,
            trigger_action_from_pet,
            quit_app
        ])
        .build(tauri::generate_context!())
        .expect("error while building WorkEncourager");

    app.run(|_, _| {});
}
