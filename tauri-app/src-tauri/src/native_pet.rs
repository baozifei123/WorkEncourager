#![cfg(target_os = "windows")]

use crate::engine::{
    bank_draw_fortune, FortuneSlip, PetRenderState, ENCOURAGEMENT_QUOTES, HEADPAT_QUOTES,
    RAPID_POKE_QUOTES,
};
use crate::pet_assets::builtin_sprite_webp;
use std::collections::{HashMap, VecDeque};
use std::path::PathBuf;
use std::sync::atomic::{AtomicIsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Instant, SystemTime, UNIX_EPOCH};
use windows::core::{w, PCWSTR};
use windows_numerics::{Matrix3x2, Vector2};
use windows::Win32::Foundation::{COLORREF, HWND, LPARAM, LRESULT, POINT, RECT, SIZE, WPARAM};
use windows::Win32::Graphics::Direct2D::Common::{
    D2D1_ALPHA_MODE_PREMULTIPLIED, D2D1_COLOR_F, D2D1_GRADIENT_STOP, D2D1_PIXEL_FORMAT,
    D2D_RECT_F, D2D_SIZE_U,
};
use windows::Win32::Graphics::Direct2D::{
    D2D1CreateFactory, ID2D1Bitmap, ID2D1DCRenderTarget, ID2D1Factory,
    D2D1_ANTIALIAS_MODE_PER_PRIMITIVE, D2D1_BITMAP_INTERPOLATION_MODE_LINEAR,
    D2D1_BITMAP_PROPERTIES, D2D1_DRAW_TEXT_OPTIONS_ENABLE_COLOR_FONT, D2D1_ELLIPSE,
    D2D1_FACTORY_TYPE_SINGLE_THREADED, D2D1_FEATURE_LEVEL_DEFAULT,
    D2D1_LINEAR_GRADIENT_BRUSH_PROPERTIES, D2D1_RADIAL_GRADIENT_BRUSH_PROPERTIES,
    D2D1_RENDER_TARGET_PROPERTIES, D2D1_RENDER_TARGET_TYPE_SOFTWARE,
    D2D1_RENDER_TARGET_USAGE_NONE, D2D1_ROUNDED_RECT, D2D1_TEXT_ANTIALIAS_MODE_GRAYSCALE,
};
use windows::Win32::Graphics::DirectWrite::{
    DWriteCreateFactory, IDWriteFactory, IDWriteTextFormat, DWRITE_FACTORY_TYPE_SHARED,
    DWRITE_FONT_STRETCH_NORMAL, DWRITE_FONT_STYLE_NORMAL, DWRITE_FONT_WEIGHT_BOLD,
    DWRITE_FONT_WEIGHT_NORMAL, DWRITE_FONT_WEIGHT_SEMI_BOLD, DWRITE_PARAGRAPH_ALIGNMENT_CENTER,
    DWRITE_PARAGRAPH_ALIGNMENT_NEAR, DWRITE_TEXT_ALIGNMENT_CENTER, DWRITE_TEXT_ALIGNMENT_LEADING,
    DWRITE_TEXT_ALIGNMENT_TRAILING, DWRITE_WORD_WRAPPING_WRAP,
};
use windows::Win32::Graphics::Dxgi::Common::DXGI_FORMAT_B8G8R8A8_UNORM;
use windows::Win32::Graphics::Gdi::{
    CreateCompatibleDC, CreateDIBSection, DeleteDC, DeleteObject, GetMonitorInfoW,
    MonitorFromPoint, MonitorFromRect, SelectObject, AC_SRC_ALPHA, AC_SRC_OVER, BITMAPINFO,
    BITMAPINFOHEADER, BI_RGB, BLENDFUNCTION, DIB_RGB_COLORS, HBITMAP, HDC, HGDIOBJ, MONITORINFO,
    MONITOR_DEFAULTTOPRIMARY, MONITOR_DEFAULTTONEAREST,
};
use windows::Win32::System::Com::{CoInitializeEx, CoUninitialize, COINIT_APARTMENTTHREADED};
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::UI::Controls::WM_MOUSELEAVE;
use windows::Win32::UI::HiDpi::GetDpiForWindow;
use windows::Win32::UI::Input::KeyboardAndMouse::{
    GetDoubleClickTime, ReleaseCapture, SetCapture, TrackMouseEvent, TME_LEAVE, TRACKMOUSEEVENT,
};
use windows::Win32::UI::WindowsAndMessaging::{
    AppendMenuW, CreatePopupMenu, CreateWindowExW, DefWindowProcW, DestroyMenu, DestroyWindow,
    DispatchMessageW, GetCursorPos, GetMessageW, GetWindowLongPtrW,
    GetWindowRect, KillTimer, LoadCursorW, PostMessageW, PostQuitMessage, RegisterClassExW,
    SetForegroundWindow, SetTimer, SetWindowLongPtrW, SetWindowPos, ShowWindow, TrackPopupMenuEx,
    TranslateMessage, UpdateLayeredWindow, CS_DBLCLKS, GWLP_USERDATA, HWND_NOTOPMOST, HWND_TOPMOST,
    IDC_ARROW, MF_CHECKED, MF_GRAYED, MF_POPUP, MF_SEPARATOR, MF_STRING, MSG, SWP_NOACTIVATE,
    SWP_NOMOVE, SWP_NOSIZE, SW_HIDE, SW_SHOWNOACTIVATE, TPM_RETURNCMD, TPM_RIGHTBUTTON, ULW_ALPHA,
    WM_APP, WM_CLOSE, WM_DESTROY, WM_DISPLAYCHANGE, WM_DPICHANGED, WM_ENDSESSION, WM_LBUTTONDBLCLK,
    WM_LBUTTONDOWN, WM_LBUTTONUP, WM_MOUSEMOVE, WM_POWERBROADCAST, WM_QUERYENDSESSION,
    WM_RBUTTONUP, WM_TIMER, WNDCLASSEXW, WS_EX_LAYERED, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW,
    WS_EX_TOPMOST, WS_POPUP,
};

const PBT_APMRESUMESUSPEND: usize = 0x0007;
const PBT_APMRESUMEAUTOMATIC: usize = 0x0012;

const WM_APP_STATE_UPDATED: u32 = WM_APP + 1;
const WM_APP_RESET_POS: u32 = WM_APP + 2;
const WM_APP_RELOAD_CUSTOM: u32 = WM_APP + 3;
const WM_APP_INTERACT: u32 = WM_APP + 4;
const WM_APP_SET_VISIBLE: u32 = WM_APP + 5;

const TIMER_ANIM_ID: usize = 1;
const TIMER_SINGLE_CLICK_ID: usize = 2;

const INTERACT_FORTUNE: usize = 1;
const INTERACT_FEED_FISH: usize = 2;
const INTERACT_FEED_COFFEE: usize = 3;

// Context menu command IDs
const CMD_TOGGLE_MAIN: u32 = 1001;
const CMD_CYCLE_MASK: u32 = 1002;
const CMD_TOGGLE_TRACKING: u32 = 1003;
const CMD_FORTUNE: u32 = 1010;
const CMD_FEED_FISH: u32 = 1011;
const CMD_FEED_COFFEE: u32 = 1012;
const CMD_SPRINT_25: u32 = 1020;
const CMD_SPRINT_45: u32 = 1021;
const CMD_SPRINT_STOP: u32 = 1022;
const CMD_SKIN_DEFAULT: u32 = 1030;
const CMD_SKIN_WARM: u32 = 1031;
const CMD_SKIN_ARMORED: u32 = 1032;
const CMD_SKIN_CYBER: u32 = 1033;
const CMD_SKIN_MECHA: u32 = 1034;
const CMD_SKIN_CUSTOM: u32 = 1035;
const CMD_THEME_DEEP: u32 = 1040;
const CMD_THEME_CREAM: u32 = 1041;
const CMD_THEME_GLASS: u32 = 1042;
const CMD_SCALE_80: u32 = 1050;
const CMD_SCALE_100: u32 = 1051;
const CMD_SCALE_125: u32 = 1052;
const CMD_MINI_ALWAYS: u32 = 1060;
const CMD_MINI_HOVER: u32 = 1061;
const CMD_MINI_HIDDEN: u32 = 1062;
const CMD_POSE_AUTO: u32 = 1100;
const CMD_POSE_WORKING: u32 = 1101;
const CMD_POSE_CHILL: u32 = 1102;
const CMD_POSE_COFFEE: u32 = 1103;
const CMD_POSE_NIGHT: u32 = 1104;
const CMD_POSE_NAP: u32 = 1105;
const CMD_POSE_SNACK: u32 = 1106;
const CMD_POSE_CHARACTER: u32 = 1107;
const CMD_POSE_CELEBRATE: u32 = 1108;
const CMD_POSE_FIGHT: u32 = 1109;
const CMD_TOGGLE_EDGE_HIDE: u32 = 1070;
const CMD_RESET_POS: u32 = 1071;
const CMD_OPEN_DIR: u32 = 1080;
const CMD_QUIT: u32 = 1099;

pub enum PetEvent {
    ToggleMain,
    EngineAction(String),
    OpenDataDir,
    QuitApp,
    FlushBeforeShutdown,
}

type PetCallback = Arc<dyn Fn(PetEvent) + Send + Sync + 'static>;

#[derive(Clone)]
pub struct NativePetHandle {
    hwnd_raw: Arc<AtomicIsize>,
    shared_state: Arc<Mutex<PetRenderState>>,
}

impl NativePetHandle {
    pub fn spawn(
        initial_state: PetRenderState,
        custom_image_path: PathBuf,
        callback: PetCallback,
    ) -> Self {
        let hwnd_raw = Arc::new(AtomicIsize::new(0));
        let shared_state = Arc::new(Mutex::new(initial_state));

        let hwnd_clone = Arc::clone(&hwnd_raw);
        let state_clone = Arc::clone(&shared_state);

        std::thread::Builder::new()
            .name("whalepulse-native-pet".into())
            .spawn(move || {
                run_pet_thread(hwnd_clone, state_clone, custom_image_path, callback);
            })
            .expect("spawn native pet thread");

        Self {
            hwnd_raw,
            shared_state,
        }
    }

    fn hwnd(&self) -> Option<HWND> {
        let raw = self.hwnd_raw.load(Ordering::SeqCst);
        if raw == 0 {
            None
        } else {
            Some(HWND(raw as *mut core::ffi::c_void))
        }
    }

    pub fn push_state(&self, state: PetRenderState) {
        if let Ok(mut guard) = self.shared_state.lock() {
            *guard = state;
        }
        if let Some(hwnd) = self.hwnd() {
            unsafe {
                let _ = PostMessageW(Some(hwnd), WM_APP_STATE_UPDATED, WPARAM(0), LPARAM(0));
            }
        }
    }

    pub fn set_visible(&self, visible: bool) {
        if let Ok(mut guard) = self.shared_state.lock() {
            guard.visible = visible;
        }
        if let Some(hwnd) = self.hwnd() {
            unsafe {
                let _ = PostMessageW(
                    Some(hwnd),
                    WM_APP_SET_VISIBLE,
                    WPARAM(if visible { 1 } else { 0 }),
                    LPARAM(0),
                );
            }
        }
    }

    pub fn reset_position(&self) {
        if let Ok(mut guard) = self.shared_state.lock() {
            guard.visible = true;
        }
        if let Some(hwnd) = self.hwnd() {
            unsafe {
                let _ = PostMessageW(Some(hwnd), WM_APP_RESET_POS, WPARAM(0), LPARAM(0));
            }
        }
    }

    pub fn reload_custom_image(&self) {
        if let Some(hwnd) = self.hwnd() {
            unsafe {
                let _ = PostMessageW(Some(hwnd), WM_APP_RELOAD_CUSTOM, WPARAM(0), LPARAM(0));
            }
        }
    }

    #[allow(dead_code)]
    pub fn trigger_interact(&self, kind: &str) {
        let code = match kind {
            "fortune" => INTERACT_FORTUNE,
            "feed-fish" => INTERACT_FEED_FISH,
            "feed-coffee" => INTERACT_FEED_COFFEE,
            _ => return,
        };
        if let Some(hwnd) = self.hwnd() {
            unsafe {
                let _ = PostMessageW(Some(hwnd), WM_APP_INTERACT, WPARAM(code), LPARAM(0));
            }
        }
    }

    pub fn get_rect(&self) -> Option<(i32, i32, i32, i32)> {
        let hwnd = self.hwnd()?;
        let mut rect = RECT::default();
        unsafe {
            if GetWindowRect(hwnd, &mut rect).is_ok() {
                Some((
                    rect.left,
                    rect.top,
                    rect.right - rect.left,
                    rect.bottom - rect.top,
                ))
            } else {
                None
            }
        }
    }

    pub fn shutdown(&self) {
        if let Some(hwnd) = self.hwnd() {
            unsafe {
                let _ = PostMessageW(Some(hwnd), WM_CLOSE, WPARAM(0), LPARAM(0));
            }
        }
    }
}

/* ── Internal Direct2D Pet Window Implementation ── */

#[derive(Clone, Copy, PartialEq, Eq)]
enum OverlayLayout {
    None,
    BubbleShort,
    BubbleTall,
    Card,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum HitAction {
    ReminderPrimary,
    ReminderSecondary,
    FortuneRedraw,
    FortuneClose,
    DismissBubble,
    QuickFortune,
    QuickFeed,
    PillLeft,
    PillRight,
    WhaleBody,
}

struct HitRegion {
    rect: D2D_RECT_F,
    action: HitAction,
}

struct Particle {
    text: String,
    x: f32,
    y: f32,
    vx: f32,
    vy: f32,
    age: f32,
    life: f32,
    size: f32,
}

struct DibSurface {
    hdc: HDC,
    bitmap: HBITMAP,
    old_obj: HGDIOBJ,
    _width: i32,
    _height: i32,
}

impl DibSurface {
    fn new(width: i32, height: i32) -> Option<Self> {
        unsafe {
            let hdc = CreateCompatibleDC(None);
            if hdc.is_invalid() {
                return None;
            }
            let bmi = BITMAPINFO {
                bmiHeader: BITMAPINFOHEADER {
                    biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                    biWidth: width,
                    biHeight: -height, // top-down DIB
                    biPlanes: 1,
                    biBitCount: 32,
                    biCompression: BI_RGB.0,
                    ..Default::default()
                },
                ..Default::default()
            };
            let mut bits: *mut core::ffi::c_void = std::ptr::null_mut();
            let bitmap =
                CreateDIBSection(Some(hdc), &bmi, DIB_RGB_COLORS, &mut bits, None, 0).ok()?;
            let old_obj = SelectObject(hdc, HGDIOBJ(bitmap.0));
            Some(Self {
                hdc,
                bitmap,
                old_obj,
                _width: width,
                _height: height,
            })
        }
    }
}

impl Drop for DibSurface {
    fn drop(&mut self) {
        unsafe {
            SelectObject(self.hdc, self.old_obj);
            let _ = DeleteObject(HGDIOBJ(self.bitmap.0));
            let _ = DeleteDC(self.hdc);
        }
    }
}

struct CachedSprite {
    bitmap: ID2D1Bitmap,
    width: u32,
    height: u32,
}

struct ThemePalette {
    card_bg: D2D1_COLOR_F,
    card_border: D2D1_COLOR_F,
    pill_bg: D2D1_COLOR_F,
    pill_border: D2D1_COLOR_F,
    text_main: D2D1_COLOR_F,
    text_sub: D2D1_COLOR_F,
    text_accent: D2D1_COLOR_F,
    btn_bg: D2D1_COLOR_F,
    btn_primary_bg: D2D1_COLOR_F,
    btn_primary_text: D2D1_COLOR_F,
}

fn rgba(r: u8, g: u8, b: u8, a: f32) -> D2D1_COLOR_F {
    D2D1_COLOR_F {
        r: r as f32 / 255.0,
        g: g as f32 / 255.0,
        b: b as f32 / 255.0,
        a,
    }
}

fn palette_for_theme(theme: &str) -> ThemePalette {
    match theme {
        "cream" => ThemePalette {
            card_bg: rgba(252, 249, 242, 0.96),
            card_border: rgba(180, 148, 102, 0.48),
            pill_bg: rgba(252, 248, 240, 0.95),
            pill_border: rgba(180, 148, 102, 0.45),
            text_main: rgba(45, 36, 26, 1.0),
            text_sub: rgba(114, 96, 76, 1.0),
            text_accent: rgba(186, 118, 20, 1.0),
            btn_bg: rgba(235, 226, 210, 0.95),
            btn_primary_bg: rgba(217, 132, 32, 0.95),
            btn_primary_text: rgba(255, 255, 255, 1.0),
        },
        "glass" => ThemePalette {
            card_bg: rgba(20, 34, 54, 0.84),
            card_border: rgba(148, 197, 255, 0.36),
            pill_bg: rgba(18, 32, 52, 0.84),
            pill_border: rgba(148, 197, 255, 0.36),
            text_main: rgba(242, 248, 255, 1.0),
            text_sub: rgba(182, 204, 228, 1.0),
            text_accent: rgba(56, 211, 242, 1.0),
            btn_bg: rgba(44, 68, 98, 0.82),
            btn_primary_bg: rgba(14, 165, 233, 0.92),
            btn_primary_text: rgba(255, 255, 255, 1.0),
        },
        _ => ThemePalette {
            // deep
            card_bg: rgba(14, 23, 38, 0.95),
            card_border: rgba(71, 98, 134, 0.55),
            pill_bg: rgba(12, 21, 35, 0.94),
            pill_border: rgba(71, 98, 134, 0.52),
            text_main: rgba(241, 245, 249, 1.0),
            text_sub: rgba(148, 163, 184, 1.0),
            text_accent: rgba(56, 189, 248, 1.0),
            btn_bg: rgba(30, 41, 59, 0.94),
            btn_primary_bg: rgba(14, 165, 233, 0.94),
            btn_primary_text: rgba(255, 255, 255, 1.0),
        },
    }
}

fn glow_colors(glow: &str, theme: &str, overtime: bool) -> (D2D1_COLOR_F, D2D1_COLOR_F) {
    match glow {
        "aurora" => {
            if theme == "cream" {
                (rgba(29, 115, 86, 1.0), rgba(59, 145, 168, 1.0))
            } else {
                (rgba(16, 185, 129, 1.0), rgba(103, 232, 249, 1.0))
            }
        }
        "nebula" => {
            if theme == "cream" {
                (rgba(78, 72, 156, 1.0), rgba(173, 77, 133, 1.0))
            } else {
                (rgba(129, 140, 248, 1.0), rgba(232, 121, 249, 1.0))
            }
        }
        "crimson" => {
            if theme == "cream" {
                (rgba(205, 118, 32, 1.0), rgba(181, 55, 43, 1.0))
            } else {
                (rgba(251, 191, 36, 1.0), rgba(244, 63, 94, 1.0))
            }
        }
        _ => match (theme, overtime) {
            // 围裙纸：温润琥珀金 → 印泥朱红（加班：朱红 → 鎏金）
            ("cream", false) => (rgba(217, 149, 54, 1.0), rgba(200, 75, 49, 1.0)),
            ("cream", true) => (rgba(181, 55, 43, 1.0), rgba(224, 164, 88, 1.0)),
            // 海雾玻璃：冰川青 → 极光碧（加班：霞紫 → 珊瑚粉）
            ("glass", false) => (rgba(56, 211, 242, 1.0), rgba(52, 211, 153, 1.0)),
            ("glass", true) => (rgba(167, 139, 250, 1.0), rgba(251, 113, 133, 1.0)),
            // 深海存折：深海蓝 → 香槟金（加班：暖琥珀 → 珊瑚红）
            (_, false) => (rgba(56, 189, 248, 1.0), rgba(234, 182, 101, 1.0)),
            (_, true) => (rgba(245, 158, 11, 1.0), rgba(251, 113, 133, 1.0)),
        },
    }
}

struct PetWindowCtx {
    hwnd: HWND,
    shared_state: Arc<Mutex<PetRenderState>>,
    state: PetRenderState,
    custom_image_path: PathBuf,
    callback: PetCallback,

    _d2d_factory: ID2D1Factory,
    rt: ID2D1DCRenderTarget,
    _dwrite: IDWriteFactory,
    fmt_title: IDWriteTextFormat,
    fmt_body: IDWriteTextFormat,
    fmt_small: IDWriteTextFormat,
    fmt_pill_money: IDWriteTextFormat,
    fmt_pill_sub: IDWriteTextFormat,
    fmt_emoji: IDWriteTextFormat,

    dib: Option<DibSurface>,
    sprite_cache: HashMap<String, CachedSprite>,
    sprite_lru: VecDeque<String>,

    // Window layout & position (physical px)
    win_x: i32,
    win_y: i32,
    win_w: i32,
    win_h: i32,
    dpi_scale: f32,
    overlay_layout: OverlayLayout,
    last_scale: f64,
    last_on_top: bool,

    // Animation & physics state
    last_frame: Instant,
    timer_interval_ms: u32,
    phase: f32,
    hovered: bool,
    tracking_mouse_leave: bool,
    hover_t: f32,
    mouse_log_x: f32,
    mouse_log_y: f32,

    // Pose cross-fade, armor transform bloom & milestone progress shimmer sweep
    curr_sprite_key: String,
    prev_sprite_key: Option<String>,
    fade_t: f32,
    last_skin_id: String,
    morph_t: f32, // 0..1 when transforming between skins
    bar_sweep_t: f32, // 0..1 one-shot shimmer sweep on 25/50/75/100% milestone
    last_bar_quartile: u32,
    last_bar_overtime: bool,

    // Natural eye blink
    next_blink_at: Instant,
    blink_until: Option<Instant>,

    // Spring-damper drag tilt & headpat jelly squash
    tilt_deg: f32,
    tilt_vel: f32,
    squash: f32, // >0 widens & squashes, <0 tall & stretches
    squash_vel: f32,

    // Dragging & clicks
    dragging: bool,
    drag_moved: bool,
    drag_start_cursor: POINT,
    drag_start_win: (i32, i32),
    last_cursor_x: i32,
    pending_single_tap: Option<(f32, f32)>,
    tap_times: VecDeque<Instant>,
    quote_idx: usize,

    // Edge tucking
    edge_side: Option<&'static str>, // Some("left") | Some("right")
    edge_tucked: bool,
    edge_slide_target_x: Option<f32>,
    edge_slide_cur_x: f32,

    // Local transient interaction state
    local_bubble: Option<(String, Instant)>,
    dismissed_state_bubble: Option<String>,
    local_pose_override: Option<(String, Instant)>,
    fortune_card: Option<FortuneSlip>,
    particles: Vec<Particle>,
    last_milestone_seq: u64,
    last_level_seq: u64,
    last_ai_milestone_seq: u64,
    last_ai_overheat_seq: u64,
    last_exp_whole: u64,

    hit_regions: Vec<HitRegion>,
}

fn make_text_format(
    dwrite: &IDWriteFactory,
    size: f32,
    bold: bool,
    semi: bool,
    center_h: bool,
    right_h: bool,
    center_v: bool,
) -> IDWriteTextFormat {
    unsafe {
        let weight = if bold {
            DWRITE_FONT_WEIGHT_BOLD
        } else if semi {
            DWRITE_FONT_WEIGHT_SEMI_BOLD
        } else {
            DWRITE_FONT_WEIGHT_NORMAL
        };
        let fmt = dwrite
            .CreateTextFormat(
                w!("Microsoft YaHei UI"),
                None,
                weight,
                DWRITE_FONT_STYLE_NORMAL,
                DWRITE_FONT_STRETCH_NORMAL,
                size,
                w!("zh-CN"),
            )
            .unwrap();
        let _ = fmt.SetWordWrapping(DWRITE_WORD_WRAPPING_WRAP);
        let h_align = if center_h {
            DWRITE_TEXT_ALIGNMENT_CENTER
        } else if right_h {
            DWRITE_TEXT_ALIGNMENT_TRAILING
        } else {
            DWRITE_TEXT_ALIGNMENT_LEADING
        };
        let _ = fmt.SetTextAlignment(h_align);
        let _ = fmt.SetParagraphAlignment(if center_v {
            DWRITE_PARAGRAPH_ALIGNMENT_CENTER
        } else {
            DWRITE_PARAGRAPH_ALIGNMENT_NEAR
        });
        fmt
    }
}

fn monitor_work_area_for_point(pt: POINT) -> RECT {
    unsafe {
        let hmon = MonitorFromPoint(pt, MONITOR_DEFAULTTONEAREST);
        let mut mi = MONITORINFO {
            cbSize: std::mem::size_of::<MONITORINFO>() as u32,
            ..Default::default()
        };
        if GetMonitorInfoW(hmon, &mut mi).as_bool() {
            mi.rcWork
        } else {
            RECT {
                left: 0,
                top: 0,
                right: 1920,
                bottom: 1040,
            }
        }
    }
}

fn monitor_work_area_for_rect(rect: &RECT) -> Option<RECT> {
    if rect.left <= -16_000 || rect.top <= -16_000 {
        return None;
    }
    unsafe {
        let hmon = MonitorFromRect(rect, MONITOR_DEFAULTTONEAREST);
        let mut mi = MONITORINFO {
            cbSize: std::mem::size_of::<MONITORINFO>() as u32,
            ..Default::default()
        };
        if GetMonitorInfoW(hmon, &mut mi).as_bool() {
            let w = mi.rcWork;
            let ox = rect.right.min(w.right) - rect.left.max(w.left);
            let oy = rect.bottom.min(w.bottom) - rect.top.max(w.top);
            if ox >= 48 && oy >= 48 {
                return Some(w);
            }
        }
    }
    None
}

fn primary_work_area() -> RECT {
    unsafe {
        let hmon = MonitorFromPoint(POINT { x: 0, y: 0 }, MONITOR_DEFAULTTOPRIMARY);
        let mut mi = MONITORINFO {
            cbSize: std::mem::size_of::<MONITORINFO>() as u32,
            ..Default::default()
        };
        if GetMonitorInfoW(hmon, &mut mi).as_bool() {
            mi.rcWork
        } else {
            RECT {
                left: 0,
                top: 0,
                right: 1920,
                bottom: 1040,
            }
        }
    }
}

impl PetWindowCtx {
    fn new(
        hwnd: HWND,
        shared_state: Arc<Mutex<PetRenderState>>,
        custom_image_path: PathBuf,
        callback: PetCallback,
    ) -> Result<Self, String> {
        let state = shared_state.lock().unwrap().clone();
        let dpi = unsafe { GetDpiForWindow(hwnd) };
        let dpi_scale = if dpi >= 72 { dpi as f32 / 96.0 } else { 1.0 };

        let d2d_factory: ID2D1Factory = unsafe {
            D2D1CreateFactory(D2D1_FACTORY_TYPE_SINGLE_THREADED, None)
                .map_err(|e| format!("D2D1CreateFactory failed: {e}"))?
        };
        let rt_props = D2D1_RENDER_TARGET_PROPERTIES {
            r#type: D2D1_RENDER_TARGET_TYPE_SOFTWARE,
            pixelFormat: D2D1_PIXEL_FORMAT {
                format: DXGI_FORMAT_B8G8R8A8_UNORM,
                alphaMode: D2D1_ALPHA_MODE_PREMULTIPLIED,
            },
            dpiX: 96.0,
            dpiY: 96.0,
            usage: D2D1_RENDER_TARGET_USAGE_NONE,
            minLevel: D2D1_FEATURE_LEVEL_DEFAULT,
        };
        let rt: ID2D1DCRenderTarget = unsafe {
            d2d_factory
                .CreateDCRenderTarget(&rt_props)
                .map_err(|e| format!("CreateDCRenderTarget failed: {e}"))?
        };
        unsafe {
            rt.SetTextAntialiasMode(D2D1_TEXT_ANTIALIAS_MODE_GRAYSCALE);
        }

        let dwrite: IDWriteFactory = unsafe {
            DWriteCreateFactory(DWRITE_FACTORY_TYPE_SHARED)
                .map_err(|e| format!("DWriteCreateFactory failed: {e}"))?
        };

        let fmt_title = make_text_format(&dwrite, 12.5, true, false, false, false, false);
        let fmt_body = make_text_format(&dwrite, 11.2, false, false, false, false, false);
        let fmt_small = make_text_format(&dwrite, 10.2, false, true, true, false, true);
        let fmt_pill_money = make_text_format(&dwrite, 11.5, true, false, false, false, true);
        let fmt_pill_sub = make_text_format(&dwrite, 10.5, false, true, false, true, true);
        let fmt_emoji = make_text_format(&dwrite, 15.0, false, false, true, false, true);

        let scale = state.pet_scale.clamp(0.75, 1.35);
        let (log_w, log_h) = Self::logical_dimensions(scale, OverlayLayout::None);
        let win_w = (log_w * dpi_scale).round() as i32;
        let win_h = (log_h * dpi_scale).round() as i32;

        // Compute initial position (honor saved pet_x/pet_y if valid & on-screen, else primary bottom-right)
        let (win_x, win_y) = Self::resolve_initial_pos(&state, win_w, win_h, dpi_scale);

        let curr_key = format!("{}:{}", state.skin, state.pose);
        let last_skin_id = state.skin.clone();
        let last_milestone_seq = state.milestone_seq;
        let last_level_seq = state.level_up_event.as_ref().map(|e| e.seq).unwrap_or(0);
        let last_ai_milestone_seq = state.ai_milestone_event.as_ref().map(|e| e.seq).unwrap_or(0);
        let last_ai_overheat_seq = state.ai_overheat_event.as_ref().map(|e| e.seq).unwrap_or(0);
        let last_exp_whole = state.exp_whole_count;
        let last_on_top = state.on_top;
        let init_bar_pct = if state.overtime {
            state.level_progress.min(100)
        } else {
            state.progress.min(100)
        };
        let last_bar_quartile = init_bar_pct / 25;
        let last_bar_overtime = state.overtime;

        let mut ctx = Self {
            hwnd,
            shared_state,
            state,
            custom_image_path,
            callback,
            _d2d_factory: d2d_factory,
            rt,
            _dwrite: dwrite,
            fmt_title,
            fmt_body,
            fmt_small,
            fmt_pill_money,
            fmt_pill_sub,
            fmt_emoji,
            dib: DibSurface::new(win_w, win_h),
            sprite_cache: HashMap::new(),
            sprite_lru: VecDeque::new(),
            win_x,
            win_y,
            win_w,
            win_h,
            dpi_scale,
            overlay_layout: OverlayLayout::None,
            last_scale: scale,
            last_on_top,
            last_frame: Instant::now(),
            timer_interval_ms: 0,
            phase: 0.0,
            hovered: false,
            tracking_mouse_leave: false,
            hover_t: 0.0,
            mouse_log_x: 0.0,
            mouse_log_y: 0.0,
            curr_sprite_key: curr_key,
            prev_sprite_key: None,
            fade_t: 1.0,
            last_skin_id,
            morph_t: 1.0,
            bar_sweep_t: 1.0,
            last_bar_quartile,
            last_bar_overtime,
            next_blink_at: Instant::now() + std::time::Duration::from_secs(5),
            blink_until: None,
            tilt_deg: 0.0,
            tilt_vel: 0.0,
            squash: 0.0,
            squash_vel: 0.0,
            dragging: false,
            drag_moved: false,
            drag_start_cursor: POINT { x: 0, y: 0 },
            drag_start_win: (win_x, win_y),
            last_cursor_x: 0,
            pending_single_tap: None,
            tap_times: VecDeque::new(),
            quote_idx: 0,
            edge_side: None,
            edge_tucked: false,
            edge_slide_target_x: None,
            edge_slide_cur_x: win_x as f32,
            local_bubble: None,
            dismissed_state_bubble: None,
            local_pose_override: None,
            fortune_card: None,
            particles: Vec::new(),
            last_milestone_seq,
            last_level_seq,
            last_ai_milestone_seq,
            last_ai_overheat_seq,
            last_exp_whole,
            hit_regions: Vec::new(),
        };

        ctx.apply_topmost();
        ctx.render_and_present();
        if ctx.state.visible {
            unsafe {
                let _ = ShowWindow(hwnd, SW_SHOWNOACTIVATE);
            }
        }
        ctx.update_timer_pacing();
        Ok(ctx)
    }

    fn logical_dimensions(scale: f64, layout: OverlayLayout) -> (f32, f32) {
        let s = scale.clamp(0.75, 1.35) as f32;
        let base_h = 238.0 * s;
        match layout {
            OverlayLayout::None => ((184.0 * s).max(162.0), base_h),
            OverlayLayout::BubbleShort => ((240.0 * s).max(236.0), base_h + 46.0),
            OverlayLayout::BubbleTall => ((240.0 * s).max(256.0), base_h + 62.0),
            OverlayLayout::Card => ((240.0 * s).max(284.0), base_h + 122.0),
        }
    }

    fn resolve_initial_pos(
        state: &PetRenderState,
        win_w: i32,
        win_h: i32,
        dpi_scale: f32,
    ) -> (i32, i32) {
        if let (Some(x), Some(y)) = (state.pet_x, state.pet_y) {
            if x > -16_000 && y > -16_000 {
                let r = RECT {
                    left: x,
                    top: y,
                    right: x + win_w,
                    bottom: y + win_h,
                };
                if let Some(work) = monitor_work_area_for_rect(&r) {
                    let cx = x.clamp(work.left, (work.right - win_w).max(work.left));
                    let cy = y.clamp(work.top, (work.bottom - win_h).max(work.top));
                    return (cx, cy);
                }
            }
        }
        Self::primary_home_pos(win_w, win_h, dpi_scale)
    }

    fn primary_home_pos(win_w: i32, win_h: i32, dpi_scale: f32) -> (i32, i32) {
        let work = primary_work_area();
        let margin = (18.0 * dpi_scale).round() as i32;
        let x = (work.right - win_w - margin).max(work.left + margin);
        let y = (work.bottom - win_h - margin).max(work.top + margin);
        (x, y)
    }

    fn active_bubble_text(&self, now: Instant) -> Option<String> {
        if let Some((txt, until)) = &self.local_bubble {
            if *until > now && !txt.is_empty() {
                return Some(txt.clone());
            }
        }
        if !self.state.bubble.is_empty()
            && self.dismissed_state_bubble.as_deref() != Some(self.state.bubble.as_str())
        {
            return Some(self.state.bubble.clone());
        }
        None
    }

    fn desired_overlay_layout(&self) -> OverlayLayout {
        if self.state.pet_reminder.is_some()
            || self.fortune_card.is_some()
            || (self.hovered && !self.dragging)
        {
            return OverlayLayout::Card;
        }
        if let Some(txt) = self.active_bubble_text(Instant::now()) {
            return if txt.chars().count() > 16 {
                OverlayLayout::BubbleTall
            } else {
                OverlayLayout::BubbleShort
            };
        }
        OverlayLayout::None
    }

    fn sync_window_size_if_needed(&mut self) {
        let want_layout = self.desired_overlay_layout();
        let want_scale = self.state.pet_scale.clamp(0.75, 1.35);
        let dpi = unsafe { GetDpiForWindow(self.hwnd) };
        let new_dpi_scale = if dpi >= 72 { dpi as f32 / 96.0 } else { 1.0 };

        if want_layout == self.overlay_layout
            && (want_scale - self.last_scale).abs() < 0.01
            && (new_dpi_scale - self.dpi_scale).abs() < 0.01
        {
            return;
        }

        let (log_w, log_h) = Self::logical_dimensions(want_scale, want_layout);
        let new_w = (log_w * new_dpi_scale).round() as i32;
        let new_h = (log_h * new_dpi_scale).round() as i32;

        // Anchor bottom-center so whale feet never jump!
        let anchor_cx = self.win_x + self.win_w / 2;
        let anchor_bottom = self.win_y + self.win_h;

        let cur_rect = RECT {
            left: self.win_x,
            top: self.win_y,
            right: self.win_x + self.win_w,
            bottom: self.win_y + self.win_h,
        };
        let work = monitor_work_area_for_rect(&cur_rect).unwrap_or_else(primary_work_area);

        let mut new_x = anchor_cx - new_w / 2;
        let mut new_y = anchor_bottom - new_h;
        if !self.edge_tucked {
            new_x = new_x.clamp(work.left, (work.right - new_w).max(work.left));
        }
        new_y = new_y.clamp(work.top, (work.bottom - new_h).max(work.top));

        self.overlay_layout = want_layout;
        self.last_scale = want_scale;
        self.dpi_scale = new_dpi_scale;
        self.win_x = new_x;
        self.win_y = new_y;
        self.win_w = new_w;
        self.win_h = new_h;
        self.edge_slide_cur_x = new_x as f32;
        self.dib = DibSurface::new(new_w, new_h);
    }

    /// Rebuilds the layered DIB surface and re-anchors cleanly when moving across mixed-DPI monitors
    /// or when the user changes Windows display scaling live.
    fn handle_dpi_changed(&mut self, new_dpi: u32, suggested: Option<RECT>) {
        let new_dpi_scale = if new_dpi >= 72 {
            new_dpi as f32 / 96.0
        } else {
            1.0
        };
        let (log_w, log_h) = Self::logical_dimensions(self.last_scale, self.overlay_layout);
        let new_w = (log_w * new_dpi_scale).round() as i32;
        let new_h = (log_h * new_dpi_scale).round() as i32;

        let (mut new_x, mut new_y) = if let Some(s) = suggested {
            let s_cx = (s.left + s.right) / 2;
            (s_cx - new_w / 2, s.bottom - new_h)
        } else {
            let anchor_cx = self.win_x + self.win_w / 2;
            let anchor_bottom = self.win_y + self.win_h;
            (anchor_cx - new_w / 2, anchor_bottom - new_h)
        };

        let probe = RECT {
            left: new_x,
            top: new_y,
            right: new_x + new_w,
            bottom: new_y + new_h,
        };
        let work = monitor_work_area_for_rect(&probe).unwrap_or_else(primary_work_area);
        if !self.edge_tucked {
            new_x = new_x.clamp(work.left, (work.right - new_w).max(work.left));
        }
        new_y = new_y.clamp(work.top, (work.bottom - new_h).max(work.top));

        self.dpi_scale = new_dpi_scale;
        self.win_x = new_x;
        self.win_y = new_y;
        self.win_w = new_w;
        self.win_h = new_h;
        self.edge_slide_cur_x = new_x as f32;
        self.edge_slide_target_x = None;
        self.dib = DibSurface::new(new_w, new_h);
        self.render_and_present();
    }

    /// Self-heals pet bounds and DPI whenever monitors are plugged/unplugged or resolution changes.
    fn handle_display_change(&mut self) {
        let dpi = unsafe { GetDpiForWindow(self.hwnd) };
        let new_dpi_scale = if dpi >= 72 { dpi as f32 / 96.0 } else { 1.0 };
        if (new_dpi_scale - self.dpi_scale).abs() >= 0.01 {
            let (log_w, log_h) = Self::logical_dimensions(self.last_scale, self.overlay_layout);
            self.dpi_scale = new_dpi_scale;
            self.win_w = (log_w * new_dpi_scale).round() as i32;
            self.win_h = (log_h * new_dpi_scale).round() as i32;
            self.dib = DibSurface::new(self.win_w, self.win_h);
        }

        let cur_rect = RECT {
            left: self.win_x,
            top: self.win_y,
            right: self.win_x + self.win_w,
            bottom: self.win_y + self.win_h,
        };
        let work = monitor_work_area_for_rect(&cur_rect).unwrap_or_else(primary_work_area);
        let clamped_x = self
            .win_x
            .clamp(work.left, (work.right - self.win_w).max(work.left));
        let clamped_y = self
            .win_y
            .clamp(work.top, (work.bottom - self.win_h).max(work.top));
        let moved = clamped_x != self.win_x || clamped_y != self.win_y;

        if moved || self.edge_tucked {
            self.edge_tucked = false;
            self.edge_side = None;
            self.win_x = clamped_x;
            self.win_y = clamped_y;
            self.edge_slide_cur_x = clamped_x as f32;
            self.edge_slide_target_x = None;
        }
        self.apply_topmost();
        self.render_and_present();
        if moved && self.win_x > -16_000 && self.win_y > -16_000 {
            (self.callback)(PetEvent::EngineAction(format!(
                "pet-moved:{},{}",
                self.win_x, self.win_y
            )));
        }
    }

    /// Resets animation clocks & spring velocities on Windows sleep/hibernate resume to prevent dt spikes.
    fn handle_power_resume(&mut self) {
        self.last_frame = Instant::now();
        self.tilt_deg = 0.0;
        self.tilt_vel = 0.0;
        self.squash = 0.0;
        self.squash_vel = 0.0;
        self.edge_slide_target_x = None;
        self.handle_display_change();
        self.update_timer_pacing();
    }

    fn apply_topmost(&mut self) {
        let insert_after = if self.state.on_top {
            HWND_TOPMOST
        } else {
            HWND_NOTOPMOST
        };
        unsafe {
            let _ = SetWindowPos(
                self.hwnd,
                Some(insert_after),
                0,
                0,
                0,
                0,
                SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE,
            );
        }
        self.last_on_top = self.state.on_top;
    }

    fn effective_sprite_key(&self, now: Instant) -> String {
        let pose = if let Some((p, until)) = &self.local_pose_override {
            if *until > now {
                p.as_str()
            } else {
                self.state.pose.as_str()
            }
        } else if self.blink_until.map(|u| u > now).unwrap_or(false)
            && matches!(self.state.pose.as_str(), "working" | "character")
            && self.state.skin != "custom"
        {
            "blink"
        } else {
            self.state.pose.as_str()
        };
        format!("{}:{}", self.state.skin, pose)
    }

    fn on_state_updated(&mut self) {
        let next = self.shared_state.lock().unwrap().clone();
        if self.dismissed_state_bubble.as_deref() != Some(next.bubble.as_str()) {
            self.dismissed_state_bubble = None;
        }

        // Detect milestone / level-up / AI events & spawn joyful particles!
        if next.milestone_seq > self.last_milestone_seq {
            self.last_milestone_seq = next.milestone_seq;
            self.spawn_particles(&["✨", "🎉", "🌟"]);
            self.squash_vel += 5.0;
        }
        if let Some(lu) = &next.level_up_event {
            if lu.seq > self.last_level_seq {
                self.last_level_seq = lu.seq;
                self.spawn_particles(&["👑", "✨", "⚡"]);
                self.local_bubble = Some((
                    format!("升到 Lv.{} {} 啦！", lu.level, lu.title),
                    Instant::now() + std::time::Duration::from_secs(5),
                ));
                self.squash_vel += 6.0;
                if next.motion {
                    self.bar_sweep_t = 0.0;
                }
            }
        }
        // One-shot calm shimmer sweep when crossing 25/50/75/100% or switching into overtime
        {
            let next_bar_pct = if next.overtime {
                next.level_progress.min(100)
            } else {
                next.progress.min(100)
            };
            let next_quartile = next_bar_pct / 25;
            if next.motion
                && ((!self.last_bar_overtime && next.overtime)
                    || (next.overtime == self.last_bar_overtime
                        && next_quartile > self.last_bar_quartile))
            {
                self.bar_sweep_t = 0.0;
            }
            self.last_bar_quartile = next_quartile;
            self.last_bar_overtime = next.overtime;
        }
        if let Some(am) = &next.ai_milestone_event {
            if am.seq > self.last_ai_milestone_seq {
                self.last_ai_milestone_seq = am.seq;
                self.spawn_particles(&["🔥", "⚡", "🚀"]);
                self.local_bubble = Some((
                    am.label.clone(),
                    Instant::now() + std::time::Duration::from_secs(5),
                ));
            }
        }
        if let Some(ao) = &next.ai_overheat_event {
            if ao.seq > self.last_ai_overheat_seq {
                self.last_ai_overheat_seq = ao.seq;
                self.spawn_particles(&["🔥", "💦"]);
                self.local_bubble = Some((
                    ao.text.clone(),
                    Instant::now() + std::time::Duration::from_secs(5),
                ));
            }
        }
        if next.exp_whole_count > self.last_exp_whole && self.last_exp_whole > 0 {
            self.spawn_particles(&["+1 EXP"]);
        }
        self.last_exp_whole = next.exp_whole_count;

        // Detect skin switch (e.g. auto-armor transform) for 380ms radial bloom!
        if next.skin != self.last_skin_id {
            self.last_skin_id = next.skin.clone();
            self.morph_t = 0.0;
            self.squash_vel += 4.5;
            if next.skin == "cyber-whale" || next.skin == "mecha-whale" {
                self.spawn_particles(&["⚡", "✨"]);
            }
        }

        let vis_changed = next.visible != self.state.visible;
        let on_top_changed = next.on_top != self.last_on_top;
        self.state = next;

        if on_top_changed {
            self.apply_topmost();
        }
        if vis_changed {
            unsafe {
                let _ = ShowWindow(
                    self.hwnd,
                    if self.state.visible {
                        SW_SHOWNOACTIVATE
                    } else {
                        SW_HIDE
                    },
                );
            }
        }

        if !self.state.pet_edge_hide && self.edge_tucked {
            self.untuck_from_edge();
        }

        self.check_sprite_transition();
        self.sync_window_size_if_needed();
        self.render_and_present();
        self.update_timer_pacing();
    }

    fn check_sprite_transition(&mut self) {
        let now = Instant::now();
        let next_key = self.effective_sprite_key(now);
        if next_key != self.curr_sprite_key {
            self.prev_sprite_key = Some(self.curr_sprite_key.clone());
            self.curr_sprite_key = next_key;
            self.fade_t = 0.0;
        }
    }

    fn spawn_particles(&mut self, labels: &[&str]) {
        let log_w = self.win_w as f32 / self.dpi_scale;
        let log_h = self.win_h as f32 / self.dpi_scale;
        let cx = log_w * 0.5;
        let base_y = log_h - 140.0 * self.last_scale as f32;
        let n = labels.len();
        for (i, label) in labels.iter().enumerate() {
            if self.particles.len() >= 18 {
                self.particles.remove(0);
            }
            let spread = if n > 1 {
                (i as f32 / (n as f32 - 1.0) - 0.5) * 68.0
            } else {
                0.0
            };
            self.particles.push(Particle {
                text: (*label).to_string(),
                x: cx + spread,
                y: base_y - (i as f32) * 8.0,
                vx: spread * 0.35,
                vy: -42.0 - (i as f32) * 6.0,
                age: 0.0,
                life: 1.25,
                size: if label.len() > 4 { 11.5 } else { 15.0 },
            });
        }
    }

    fn get_or_load_sprite(&mut self, key: &str) -> Option<(ID2D1Bitmap, u32, u32)> {
        if let Some(cached) = self.sprite_cache.get(key) {
            return Some((cached.bitmap.clone(), cached.width, cached.height));
        }
        let (skin, pose) = key.split_once(':').unwrap_or(("default", "character"));
        let decoded = if skin == "custom" {
            std::fs::read(&self.custom_image_path)
                .ok()
                .and_then(|b| image::load_from_memory(&b).ok())
                .or_else(|| image::load_from_memory(builtin_sprite_webp("default", pose)).ok())?
        } else {
            image::load_from_memory(builtin_sprite_webp(skin, pose)).ok()?
        };

        // Built-in sprites are pre-sized at 270x360; cap custom user images to 270x360 for fast CPU blitting & low RAM
        let decoded = if decoded.width() > 270 || decoded.height() > 360 {
            decoded.resize(270, 360, image::imageops::FilterType::Triangle)
        } else {
            decoded
        };
        let rgba_img = decoded.to_rgba8();
        let (w, h) = rgba_img.dimensions();
        // Convert straight RGBA -> premultiplied BGRA for Direct2D
        let mut bgra = Vec::with_capacity((w * h * 4) as usize);
        for px in rgba_img.pixels() {
            let a = px[3] as u32;
            let r = (px[0] as u32 * a + 127) / 255;
            let g = (px[1] as u32 * a + 127) / 255;
            let b = (px[2] as u32 * a + 127) / 255;
            bgra.push(b as u8);
            bgra.push(g as u8);
            bgra.push(r as u8);
            bgra.push(a as u8);
        }

        let props = D2D1_BITMAP_PROPERTIES {
            pixelFormat: D2D1_PIXEL_FORMAT {
                format: DXGI_FORMAT_B8G8R8A8_UNORM,
                alphaMode: D2D1_ALPHA_MODE_PREMULTIPLIED,
            },
            dpiX: 96.0,
            dpiY: 96.0,
        };
        let bitmap = unsafe {
            self.rt
                .CreateBitmap(
                    D2D_SIZE_U {
                        width: w,
                        height: h,
                    },
                    Some(bgra.as_ptr() as *const core::ffi::c_void),
                    w * 4,
                    &props,
                )
                .ok()?
        };

        // Keep LRU capped at 6 decoded sprites (~1.8MB peak at 240x320)
        if self.sprite_cache.len() >= 6 {
            if let Some(old_k) = self.sprite_lru.pop_front() {
                self.sprite_cache.remove(&old_k);
            }
        }
        self.sprite_lru.push_back(key.to_string());
        self.sprite_cache.insert(
            key.to_string(),
            CachedSprite {
                bitmap: bitmap.clone(),
                width: w,
                height: h,
            },
        );
        Some((bitmap, w, h))
    }

    fn reload_custom_image(&mut self) {
        self.sprite_cache.retain(|k, _| !k.starts_with("custom:"));
        self.sprite_lru.retain(|k| !k.starts_with("custom:"));
        self.render_and_present();
    }

    fn needs_high_fps(&self, now: Instant) -> bool {
        let hover_target = if self.hovered { 1.0 } else { 0.0 };
        self.dragging
            || self.fade_t < 1.0
            || self.morph_t < 1.0
            || self.bar_sweep_t < 1.0
            || !self.particles.is_empty()
            || self.tilt_deg.abs() > 0.08
            || self.tilt_vel.abs() > 0.08
            || self.squash.abs() > 0.002
            || self.squash_vel.abs() > 0.002
            || (self.hover_t - hover_target).abs() > 0.01
            || self.edge_slide_target_x.is_some()
            || self.blink_until.map(|u| u > now).unwrap_or(false)
    }

    fn has_expiring_override(&self, now: Instant) -> bool {
        self.local_bubble.as_ref().map(|(_, u)| *u > now).unwrap_or(false)
            || self
                .local_pose_override
                .as_ref()
                .map(|(_, u)| *u > now)
                .unwrap_or(false)
    }

    fn needs_calm_breathing(&self) -> bool {
        self.state.visible
            && self.state.motion
            && self.state.tracking
            && !self.state.locked
            && (self.state.active || self.state.ai_heat_level == "overheat")
    }

    fn update_timer_pacing(&mut self) {
        let now = Instant::now();
        let desired_ms = if !self.state.visible {
            0
        } else if self.needs_high_fps(now) {
            16 // ~60fps silky spring-damper, cross-fade, armor bloom, particles & edge-slide
        } else if self.has_expiring_override(now) {
            250 // check expiry of static bubble/pose without wasting CPU
        } else if self.needs_calm_breathing() {
            // Subtle organic calm breathing + natural blink check at 1.25Hz (~0.3% CPU!)
            // Instant jump to 60fps on hover, drag, tap, pose transition, or particles.
            800
        } else {
            0 // 0.00% CPU when paused / idle / locked / !motion!
        };

        if desired_ms != self.timer_interval_ms {
            unsafe {
                if desired_ms == 0 {
                    let _ = KillTimer(Some(self.hwnd), TIMER_ANIM_ID);
                } else {
                    SetTimer(Some(self.hwnd), TIMER_ANIM_ID, desired_ms, None);
                }
            }
            self.timer_interval_ms = desired_ms;
            if desired_ms > 0 {
                self.last_frame = Instant::now();
            }
        }
    }

    fn step_animation(&mut self) {
        let now = Instant::now();
        let dt = now
            .duration_since(self.last_frame)
            .as_secs_f32()
            .clamp(0.001, 0.85);
        self.last_frame = now;

        // Clear expired local overrides
        if self.local_bubble.as_ref().map(|(_, u)| *u <= now).unwrap_or(false) {
            self.local_bubble = None;
        }
        if self
            .local_pose_override
            .as_ref()
            .map(|(_, u)| *u <= now)
            .unwrap_or(false)
        {
            self.local_pose_override = None;
        }

        // Natural occasional blink
        if self.state.motion && self.state.active && !self.dragging {
            if let Some(until) = self.blink_until {
                if now >= until {
                    self.blink_until = None;
                }
            } else if now >= self.next_blink_at {
                self.blink_until = Some(now + std::time::Duration::from_millis(145));
                let jitter = ((now.elapsed().subsec_nanos() % 3000) + 4200) as u64;
                self.next_blink_at = now + std::time::Duration::from_millis(jitter);
            }
        }

        self.check_sprite_transition();

        // Gentle breathing phase
        if self.state.motion && !self.state.locked {
            let speed = match self.state.ai_heat_level.as_str() {
                "overheat" => 4.2,
                "sprint" => 3.2,
                _ => 2.1,
            };
            self.phase = (self.phase + dt * speed) % (std::f32::consts::TAU);
        }

        // Cross-fade (180ms)
        if self.fade_t < 1.0 {
            self.fade_t = (self.fade_t + dt / 0.18).min(1.0);
            if self.fade_t >= 1.0 {
                self.prev_sprite_key = None;
            }
        }

        // Armor transform bloom (380ms)
        if self.morph_t < 1.0 {
            self.morph_t = (self.morph_t + dt / 0.38).min(1.0);
        }

        // One-shot milestone progress shimmer sweep (850ms)
        if self.bar_sweep_t < 1.0 {
            self.bar_sweep_t = (self.bar_sweep_t + dt / 0.85).min(1.0);
        }

        // Hover fade
        let hover_target = if self.hovered { 1.0 } else { 0.0 };
        self.hover_t += (hover_target - self.hover_t) * (dt * 12.0).min(1.0);
        if (self.hover_t - hover_target).abs() < 0.005 {
            self.hover_t = hover_target;
        }

        // Spring-damper tilt
        if !self.dragging {
            let k = 140.0;
            let c = 15.0;
            let acc = -k * self.tilt_deg - c * self.tilt_vel;
            self.tilt_vel += acc * dt;
            self.tilt_deg += self.tilt_vel * dt;
            if self.tilt_deg.abs() < 0.05 && self.tilt_vel.abs() < 0.05 {
                self.tilt_deg = 0.0;
                self.tilt_vel = 0.0;
            }
        }

        // Spring-damper jelly squash
        {
            let k = 180.0;
            let c = 13.0;
            let acc = -k * self.squash - c * self.squash_vel;
            self.squash_vel += acc * dt;
            self.squash += self.squash_vel * dt;
            if self.squash.abs() < 0.001 && self.squash_vel.abs() < 0.001 {
                self.squash = 0.0;
                self.squash_vel = 0.0;
            }
        }

        // Smooth edge-tuck horizontal slide
        if let Some(target_x) = self.edge_slide_target_x {
            let diff = target_x - self.edge_slide_cur_x;
            if diff.abs() < 1.0 {
                self.edge_slide_cur_x = target_x;
                self.win_x = target_x.round() as i32;
                self.edge_slide_target_x = None;
            } else {
                self.edge_slide_cur_x += diff * (dt * 14.0).min(1.0);
                self.win_x = self.edge_slide_cur_x.round() as i32;
            }
        }

        // Floating particles
        for p in &mut self.particles {
            p.age += dt;
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            p.vy *= 0.96;
        }
        self.particles.retain(|p| p.age < p.life);

        self.sync_window_size_if_needed();
        self.render_and_present();
        self.update_timer_pacing();
    }

    fn render_and_present(&mut self) {
        if !self.state.visible {
            return;
        }
        if self.dib.is_none() {
            self.dib = DibSurface::new(self.win_w, self.win_h);
        }
        let Some(dib_hdc) = self.dib.as_ref().map(|d| d.hdc) else {
            return;
        };

        let curr_key = self.curr_sprite_key.clone();
        let prev_key = self.prev_sprite_key.clone();
        let curr_sprite = self.get_or_load_sprite(&curr_key);
        let prev_sprite = prev_key.as_deref().and_then(|k| self.get_or_load_sprite(k));

        let bind_rect = RECT {
            left: 0,
            top: 0,
            right: self.win_w,
            bottom: self.win_h,
        };
        let log_w = self.win_w as f32 / self.dpi_scale;
        let log_h = self.win_h as f32 / self.dpi_scale;
        let scale = self.last_scale as f32;
        let palette = palette_for_theme(&self.state.theme);

        self.hit_regions.clear();

        unsafe {
            if self.rt.BindDC(dib_hdc, &bind_rect).is_err() {
                return;
            }
            self.rt.BeginDraw();
            let scale_mtx = Matrix3x2 {
                M11: self.dpi_scale,
                M12: 0.0,
                M21: 0.0,
                M22: self.dpi_scale,
                M31: 0.0,
                M32: 0.0,
            };
            self.rt.SetTransform(&scale_mtx);
            self.rt.Clear(Some(&D2D1_COLOR_F {
                r: 0.0,
                g: 0.0,
                b: 0.0,
                a: 0.0,
            }));

            // Bottom-anchored geometry
            let mini_visible = match self.state.mini_mode.as_str() {
                "always" => true,
                "hover" => self.hover_t > 0.02,
                _ => false,
            };
            let pill_h = 30.0_f32;
            let pill_y = log_h - pill_h - 6.0;
            let whale_bottom = if mini_visible { pill_y - 4.0 } else { log_h - 10.0 };
            let whale_h = 186.0 * scale;
            let whale_w = whale_h * 0.75; // 450x600 aspect ratio
            let whale_cx = log_w * 0.5;
            let whale_top = whale_bottom - whale_h;

            // 1. Subtle grounded shadow ellipse
            if let Ok(shadow_brush) = self.rt.CreateSolidColorBrush(&rgba(0, 0, 0, 0.22), None) {
                self.rt.FillEllipse(
                    &D2D1_ELLIPSE {
                        point: Vector2 {
                            X: whale_cx,
                            Y: whale_bottom - 3.0,
                        },
                        radiusX: whale_w * 0.34,
                        radiusY: 5.5 * scale,
                    },
                    &shadow_brush,
                );
            }

            // 2. Overheat / Armor Transform Aura Ring
            if self.state.ai_heat_level == "overheat" && self.state.ai_pet_reaction {
                let pulse = 0.5 + 0.5 * (self.phase * 1.4).sin();
                let stops = [
                    D2D1_GRADIENT_STOP {
                        position: 0.0,
                        color: rgba(249, 115, 22, 0.24 + 0.10 * pulse),
                    },
                    D2D1_GRADIENT_STOP {
                        position: 0.65,
                        color: rgba(244, 63, 94, 0.12),
                    },
                    D2D1_GRADIENT_STOP {
                        position: 1.0,
                        color: rgba(244, 63, 94, 0.0),
                    },
                ];
                if let Ok(stop_col) = self.rt.CreateGradientStopCollection(
                    &stops,
                    windows::Win32::Graphics::Direct2D::D2D1_GAMMA_2_2,
                    windows::Win32::Graphics::Direct2D::D2D1_EXTEND_MODE_CLAMP,
                ) {
                    let r = whale_w * 0.62;
                    let rg_props = D2D1_RADIAL_GRADIENT_BRUSH_PROPERTIES {
                        center: Vector2 {
                            X: whale_cx,
                            Y: whale_top + whale_h * 0.52,
                        },
                        gradientOriginOffset: Vector2 { X: 0.0, Y: 0.0 },
                        radiusX: r,
                        radiusY: r,
                    };
                    if let Ok(rg) = self
                        .rt
                        .CreateRadialGradientBrush(&rg_props, None, &stop_col)
                    {
                        self.rt.FillEllipse(
                            &D2D1_ELLIPSE {
                                point: rg_props.center,
                                radiusX: r,
                                radiusY: r,
                            },
                            &rg,
                        );
                    }
                }
            }

            if self.morph_t < 1.0 {
                let ring_alpha = (1.0 - self.morph_t) * 0.85;
                let ring_r = whale_w * (0.28 + 0.58 * self.morph_t);
                let ring_color = if self.state.skin == "mecha-whale" {
                    rgba(251, 146, 60, ring_alpha)
                } else {
                    rgba(56, 211, 242, ring_alpha)
                };
                if let Ok(rb) = self.rt.CreateSolidColorBrush(&ring_color, None) {
                    self.rt.DrawEllipse(
                        &D2D1_ELLIPSE {
                            point: Vector2 {
                                X: whale_cx,
                                Y: whale_top + whale_h * 0.52,
                            },
                            radiusX: ring_r,
                            radiusY: ring_r,
                        },
                        &rb,
                        2.5 * (1.0 - self.morph_t * 0.6),
                        None,
                    );
                }
            }

            // 3. Draw Whale Sprite with breathing, drag tilt, headpat squash & 180ms cross-fade!
            let breath_y = if self.state.motion && !self.state.locked && self.state.tracking {
                self.phase.sin() * 2.4 * scale
            } else {
                0.0
            };
            let sx = (1.0 + self.squash * 0.14).clamp(0.82, 1.22);
            let sy = (1.0 - self.squash * 0.12).clamp(0.82, 1.22);
            let rad = self.tilt_deg.to_radians();
            let cos_r = rad.cos();
            let sin_r = rad.sin();
            let pivot_x = whale_cx;
            let pivot_y = whale_bottom - 6.0;

            // Compose: scale_dpi * Translate(pivot) * Rotate(rad) * Scale(sx, sy) * Translate(-pivot)
            let a = sx * cos_r;
            let b = sx * sin_r;
            let c = -sy * sin_r;
            let d = sy * cos_r;
            let tx = pivot_x - (a * pivot_x + c * pivot_y);
            let ty = pivot_y + breath_y - (b * pivot_x + d * pivot_y);
            let sprite_mtx = Matrix3x2 {
                M11: a * self.dpi_scale,
                M12: b * self.dpi_scale,
                M21: c * self.dpi_scale,
                M22: d * self.dpi_scale,
                M31: tx * self.dpi_scale,
                M32: ty * self.dpi_scale,
            };
            self.rt.SetTransform(&sprite_mtx);

            let sprite_rect = D2D_RECT_F {
                left: whale_cx - whale_w * 0.5,
                top: whale_top,
                right: whale_cx + whale_w * 0.5,
                bottom: whale_bottom,
            };

            if let (Some((prev_bmp, _, _)), true) = (&prev_sprite, self.fade_t < 1.0) {
                self.rt.DrawBitmap(
                    prev_bmp,
                    Some(&sprite_rect),
                    1.0 - self.fade_t,
                    D2D1_BITMAP_INTERPOLATION_MODE_LINEAR,
                    None,
                );
            }
            if let Some((curr_bmp, _, _)) = &curr_sprite {
                self.rt.DrawBitmap(
                    curr_bmp,
                    Some(&sprite_rect),
                    self.fade_t.clamp(0.0, 1.0),
                    D2D1_BITMAP_INTERPOLATION_MODE_LINEAR,
                    None,
                );
            }

            // Restore standard DPI transform
            self.rt.SetTransform(&scale_mtx);

            self.hit_regions.push(HitRegion {
                rect: D2D_RECT_F {
                    left: whale_cx - whale_w * 0.44,
                    top: whale_top + 6.0,
                    right: whale_cx + whale_w * 0.44,
                    bottom: whale_bottom,
                },
                action: HitAction::WhaleBody,
            });

            // 4. Hover Quick Action Buttons (🎲 Fortune & 🐟 Feed)
            if self.hover_t > 0.05 && !self.dragging {
                let btn_sz = 26.0_f32;
                let bx = (whale_cx + whale_w * 0.42).min(log_w - btn_sz - 6.0);
                let by1 = whale_top + whale_h * 0.24;
                let by2 = by1 + btn_sz + 7.0;

                self.draw_quick_circle_btn(
                    bx,
                    by1,
                    btn_sz,
                    "🎲",
                    &palette,
                    self.hover_t,
                    HitAction::QuickFortune,
                );
                self.draw_quick_circle_btn(
                    bx,
                    by2,
                    btn_sz,
                    "🐟",
                    &palette,
                    self.hover_t,
                    HitAction::QuickFeed,
                );
            }

            // 5. Mini Info Pill (decoupled from overlay width so hovering never stretches the pill!)
            if mini_visible {
                let pill_alpha = if self.state.mini_mode == "hover" {
                    self.hover_t
                } else {
                    1.0
                };
                let pill_w = (164.0 * scale).clamp(138.0, 194.0).min(log_w - 14.0);
                let pill_x = (log_w - pill_w) * 0.5;
                self.draw_mini_pill(pill_x, pill_y, pill_w, pill_h, &palette, pill_alpha);
            }

            // 6. Top Overlay Stack (mutually exclusive: Reminder > Fortune > Hover Summary > Speech Bubble)
            let overlay_bottom = whale_top - 4.0;
            let now = Instant::now();
            if let Some(rem) = self.state.pet_reminder.clone() {
                self.draw_reminder_card(&rem, log_w, overlay_bottom, &palette);
            } else if let Some(slip) = self.fortune_card.clone() {
                self.draw_fortune_card(&slip, log_w, overlay_bottom, &palette);
            } else if self.hover_t > 0.08 && !self.dragging {
                self.draw_hover_summary_card(log_w, overlay_bottom, &palette, self.hover_t);
            } else if let Some(bubble_txt) = self.active_bubble_text(now) {
                self.draw_speech_bubble(&bubble_txt, log_w, overlay_bottom, &palette);
            }

            // 7. Floating Particles
            for p in &self.particles {
                let alpha = (1.0 - (p.age / p.life)).clamp(0.0, 1.0);
                if let Ok(br) = self.rt.CreateSolidColorBrush(&rgba(255, 226, 120, alpha), None) {
                    let wide: Vec<u16> = p.text.encode_utf16().collect();
                    let rect = D2D_RECT_F {
                        left: p.x - 42.0,
                        top: p.y - 12.0,
                        right: p.x + 42.0,
                        bottom: p.y + 14.0,
                    };
                    let fmt = if p.size > 13.0 {
                        &self.fmt_emoji
                    } else {
                        &self.fmt_small
                    };
                    self.rt.DrawText(
                        &wide,
                        fmt,
                        &rect,
                        &br,
                        D2D1_DRAW_TEXT_OPTIONS_ENABLE_COLOR_FONT,
                        windows::Win32::Graphics::DirectWrite::DWRITE_MEASURING_MODE_NATURAL,
                    );
                }
            }

            let _ = self.rt.EndDraw(None, None);

            // Present via UpdateLayeredWindow (hardware per-pixel alpha click-through!)
            let pt_dst = POINT {
                x: self.win_x,
                y: self.win_y,
            };
            let size = SIZE {
                cx: self.win_w,
                cy: self.win_h,
            };
            let pt_src = POINT { x: 0, y: 0 };
            let blend = BLENDFUNCTION {
                BlendOp: AC_SRC_OVER as u8,
                BlendFlags: 0,
                SourceConstantAlpha: 255,
                AlphaFormat: AC_SRC_ALPHA as u8,
            };
            let _ = UpdateLayeredWindow(
                self.hwnd,
                None,
                Some(&pt_dst),
                Some(&size),
                Some(dib_hdc),
                Some(&pt_src),
                COLORREF(0),
                Some(&blend),
                ULW_ALPHA,
            );
        }
    }

    unsafe fn draw_quick_circle_btn(
        &mut self,
        x: f32,
        y: f32,
        sz: f32,
        emoji: &str,
        palette: &ThemePalette,
        alpha: f32,
        action: HitAction,
    ) {
        let rect = D2D_RECT_F {
            left: x,
            top: y,
            right: x + sz,
            bottom: y + sz,
        };
        let is_hot = self.point_in_rect(self.mouse_log_x, self.mouse_log_y, rect);
        let mut bg = if is_hot {
            palette.btn_primary_bg
        } else {
            palette.card_bg
        };
        bg.a *= alpha;
        let mut border = palette.card_border;
        border.a *= alpha;

        let ell = D2D1_ELLIPSE {
            point: Vector2 {
                X: x + sz * 0.5,
                Y: y + sz * 0.5,
            },
            radiusX: sz * 0.5,
            radiusY: sz * 0.5,
        };
        if let Ok(br) = self.rt.CreateSolidColorBrush(&bg, None) {
            self.rt.FillEllipse(&ell, &br);
        }
        if let Ok(br) = self.rt.CreateSolidColorBrush(&border, None) {
            self.rt.DrawEllipse(&ell, &br, 1.0, None);
        }
        let mut txt_c = palette.text_main;
        txt_c.a *= alpha;
        if let Ok(br) = self.rt.CreateSolidColorBrush(&txt_c, None) {
            let wide: Vec<u16> = emoji.encode_utf16().collect();
            self.rt.DrawText(
                &wide,
                &self.fmt_emoji,
                &rect,
                &br,
                D2D1_DRAW_TEXT_OPTIONS_ENABLE_COLOR_FONT,
                windows::Win32::Graphics::DirectWrite::DWRITE_MEASURING_MODE_NATURAL,
            );
        }
        self.hit_regions.push(HitRegion { rect, action });
    }

    unsafe fn draw_mini_pill(
        &mut self,
        x: f32,
        y: f32,
        w: f32,
        h: f32,
        palette: &ThemePalette,
        alpha: f32,
    ) {
        let rect = D2D_RECT_F {
            left: x,
            top: y,
            right: x + w,
            bottom: y + h,
        };
        let rr = D2D1_ROUNDED_RECT {
            rect,
            radiusX: 11.0,
            radiusY: 11.0,
        };
        let mut bg = palette.pill_bg;
        bg.a *= alpha;
        let border = if self.state.ai_heat_level == "overheat" && self.state.ai_pet_reaction {
            rgba(251, 146, 60, 0.85 * alpha)
        } else if self.state.ai_heat_level == "sprint" && self.state.ai_pet_reaction {
            rgba(56, 211, 242, 0.78 * alpha)
        } else {
            let mut b = palette.pill_border;
            b.a *= alpha;
            b
        };

        if let Ok(br) = self.rt.CreateSolidColorBrush(&bg, None) {
            self.rt.FillRoundedRectangle(&rr, &br);
        }

        // Compute progress target: today's planned hours before 100%, seamless career level-up EXP progress in overtime
        let is_light = self.state.theme == "cream";
        let bar_pct = if self.state.overtime {
            self.state.level_progress.min(100)
        } else {
            self.state.progress.min(100)
        };
        let frac = if self.state.overtime {
            (bar_pct as f32 / 100.0).max(0.03)
        } else {
            bar_pct as f32 / 100.0
        };
        let fill_w = (w * frac).clamp(0.0, w);
        let bar_active = self.state.tracking && !self.state.locked;
        let active_mul = if bar_active { 1.0_f32 } else { 0.58_f32 };
        let (c0_raw, c1_raw) =
            glow_colors(&self.state.progress_glow, &self.state.theme, self.state.overtime);

        let rail_inset_x = 8.0_f32;
        let rail_x = x + rail_inset_x;
        let rail_w = (w - rail_inset_x * 2.0).max(40.0);
        let rail_h = 3.5_f32;
        let rail_bottom = y + h - 3.5;
        let rail_top = rail_bottom - rail_h;
        let rail_r = rail_h * 0.5;
        let rail_rr = D2D1_ROUNDED_RECT {
            rect: D2D_RECT_F {
                left: rail_x,
                top: rail_top,
                right: rail_x + rail_w,
                bottom: rail_bottom,
            },
            radiusX: rail_r,
            radiusY: rail_r,
        };
        let rail_fill_w = (rail_w * frac).clamp(0.0, rail_w);

        // 1. Soft liquid water-film background fill (zero offscreen layer allocation via axis clip + rounded rect!)
        if fill_w > 1.0 {
            let low_a = if is_light { 0.05 } else { 0.07 } * alpha * active_mul;
            let high_a = if is_light { 0.15 } else { 0.19 } * alpha * active_mul;
            let mut lc0 = c0_raw;
            lc0.a = low_a;
            let mut lc1 = c1_raw;
            lc1.a = high_a;
            let stops = [
                D2D1_GRADIENT_STOP {
                    position: 0.0,
                    color: lc0,
                },
                D2D1_GRADIENT_STOP {
                    position: 1.0,
                    color: lc1,
                },
            ];
            if let Ok(sc) = self.rt.CreateGradientStopCollection(
                &stops,
                windows::Win32::Graphics::Direct2D::D2D1_GAMMA_2_2,
                windows::Win32::Graphics::Direct2D::D2D1_EXTEND_MODE_CLAMP,
            ) {
                let lg_props = D2D1_LINEAR_GRADIENT_BRUSH_PROPERTIES {
                    startPoint: Vector2 { X: x, Y: y },
                    endPoint: Vector2 {
                        X: x + fill_w.max(12.0),
                        Y: y,
                    },
                };
                if let Ok(lg) = self.rt.CreateLinearGradientBrush(&lg_props, None, &sc) {
                    let clip = D2D_RECT_F {
                        left: x,
                        top: y,
                        right: x + fill_w,
                        bottom: y + h,
                    };
                    self.rt
                        .PushAxisAlignedClip(&clip, D2D1_ANTIALIAS_MODE_PER_PRIMITIVE);
                    self.rt.FillRoundedRectangle(&rr, &lg);
                    self.rt.PopAxisAlignedClip();
                }
            }

            // Delicate 1px vertical liquid-surface highlight at the leading edge (fades out at top & bottom)
            if fill_w > 10.0 && fill_w < w - 10.0 {
                let edge_x = x + fill_w - 0.5;
                let mut e_zero = c1_raw;
                e_zero.a = 0.0;
                let e_mid = if is_light {
                    D2D1_COLOR_F {
                        r: c1_raw.r,
                        g: c1_raw.g,
                        b: c1_raw.b,
                        a: 0.34 * alpha * active_mul,
                    }
                } else {
                    D2D1_COLOR_F {
                        r: (c1_raw.r + 0.35).min(1.0),
                        g: (c1_raw.g + 0.35).min(1.0),
                        b: (c1_raw.b + 0.35).min(1.0),
                        a: 0.40 * alpha * active_mul,
                    }
                };
                let e_stops = [
                    D2D1_GRADIENT_STOP {
                        position: 0.0,
                        color: e_zero,
                    },
                    D2D1_GRADIENT_STOP {
                        position: 0.5,
                        color: e_mid,
                    },
                    D2D1_GRADIENT_STOP {
                        position: 1.0,
                        color: e_zero,
                    },
                ];
                if let Ok(sc) = self.rt.CreateGradientStopCollection(
                    &e_stops,
                    windows::Win32::Graphics::Direct2D::D2D1_GAMMA_2_2,
                    windows::Win32::Graphics::Direct2D::D2D1_EXTEND_MODE_CLAMP,
                ) {
                    let lg_props = D2D1_LINEAR_GRADIENT_BRUSH_PROPERTIES {
                        startPoint: Vector2 {
                            X: edge_x,
                            Y: y + 2.5,
                        },
                        endPoint: Vector2 {
                            X: edge_x,
                            Y: rail_top - 1.0,
                        },
                    };
                    if let Ok(lg) = self.rt.CreateLinearGradientBrush(&lg_props, None, &sc) {
                        self.rt.FillRectangle(
                            &D2D_RECT_F {
                                left: edge_x - 0.5,
                                top: y + 2.5,
                                right: edge_x + 0.5,
                                bottom: rail_top - 1.0,
                            },
                            &lg,
                        );
                    }
                }
            }
        }

        // 2. Crisp 8px-inset rounded 3.5px stadium trough + gradient bar + milestone ticks + soft head bloom
        {
            let trough_c = if is_light {
                rgba(120, 92, 62, 0.20 * alpha)
            } else {
                rgba(2, 6, 23, 0.48 * alpha)
            };
            if let Ok(tr_br) = self.rt.CreateSolidColorBrush(&trough_c, None) {
                self.rt.FillRoundedRectangle(&rail_rr, &tr_br);
            }

            // Subtle inset rim around the recessed stadium trough
            let rim_c = if is_light {
                rgba(104, 78, 50, 0.16 * alpha)
            } else {
                rgba(255, 255, 255, 0.08 * alpha)
            };
            if let Ok(rim_br) = self.rt.CreateSolidColorBrush(&rim_c, None) {
                self.rt.DrawRoundedRectangle(&rail_rr, &rim_br, 0.6, None);
            }

            // Filled stadium bar with smooth rounded caps at both ends
            if rail_fill_w > 1.0 {
                let mut bc0 = c0_raw;
                let mut bc1 = c1_raw;
                bc0.a = alpha * (if bar_active { 1.0 } else { 0.62 });
                bc1.a = alpha * (if bar_active { 1.0 } else { 0.62 });
                let stops = [
                    D2D1_GRADIENT_STOP {
                        position: 0.0,
                        color: bc0,
                    },
                    D2D1_GRADIENT_STOP {
                        position: 1.0,
                        color: bc1,
                    },
                ];
                if let Ok(sc) = self.rt.CreateGradientStopCollection(
                    &stops,
                    windows::Win32::Graphics::Direct2D::D2D1_GAMMA_2_2,
                    windows::Win32::Graphics::Direct2D::D2D1_EXTEND_MODE_CLAMP,
                ) {
                    let lg_props = D2D1_LINEAR_GRADIENT_BRUSH_PROPERTIES {
                        startPoint: Vector2 {
                            X: rail_x,
                            Y: rail_top,
                        },
                        endPoint: Vector2 {
                            X: rail_x + rail_w,
                            Y: rail_top,
                        },
                    };
                    if let Ok(lg) = self.rt.CreateLinearGradientBrush(&lg_props, None, &sc) {
                        let filled_w = rail_fill_w.max(rail_h).min(rail_w);
                        let filled_rr = D2D1_ROUNDED_RECT {
                            rect: D2D_RECT_F {
                                left: rail_x,
                                top: rail_top,
                                right: rail_x + filled_w,
                                bottom: rail_bottom,
                            },
                            radiusX: rail_r,
                            radiusY: rail_r,
                        };
                        self.rt.FillRoundedRectangle(&filled_rr, &lg);

                        // One-shot calm shimmer sweep on 25/50/75/100% milestone or level-up
                        if self.bar_sweep_t < 1.0 {
                            let sweep_cx = rail_x - 20.0 + (filled_w + 40.0) * self.bar_sweep_t;
                            let sw_stops = [
                                D2D1_GRADIENT_STOP {
                                    position: 0.0,
                                    color: rgba(255, 255, 255, 0.0),
                                },
                                D2D1_GRADIENT_STOP {
                                    position: 0.5,
                                    color: rgba(255, 255, 255, 0.72 * alpha),
                                },
                                D2D1_GRADIENT_STOP {
                                    position: 1.0,
                                    color: rgba(255, 255, 255, 0.0),
                                },
                            ];
                            if let Ok(sw_sc) = self.rt.CreateGradientStopCollection(
                                &sw_stops,
                                windows::Win32::Graphics::Direct2D::D2D1_GAMMA_2_2,
                                windows::Win32::Graphics::Direct2D::D2D1_EXTEND_MODE_CLAMP,
                            ) {
                                let sw_props = D2D1_LINEAR_GRADIENT_BRUSH_PROPERTIES {
                                    startPoint: Vector2 {
                                        X: sweep_cx - 18.0,
                                        Y: rail_top,
                                    },
                                    endPoint: Vector2 {
                                        X: sweep_cx + 18.0,
                                        Y: rail_top,
                                    },
                                };
                                if let Ok(sw_lg) =
                                    self.rt.CreateLinearGradientBrush(&sw_props, None, &sw_sc)
                                {
                                    let sw_clip = D2D_RECT_F {
                                        left: rail_x,
                                        top: rail_top,
                                        right: rail_x + filled_w,
                                        bottom: rail_bottom,
                                    };
                                    self.rt.PushAxisAlignedClip(
                                        &sw_clip,
                                        D2D1_ANTIALIAS_MODE_PER_PRIMITIVE,
                                    );
                                    self.rt.FillRoundedRectangle(&filled_rr, &sw_lg);
                                    self.rt.PopAxisAlignedClip();
                                }
                            }
                        }
                    }
                }
            }

            // Soft radial bloom glow at the leading progress head
            if rail_fill_w > 3.5 && rail_fill_w < rail_w - 2.0 && bar_active {
                let head_x = rail_x + rail_fill_w;
                let head_y = rail_top + rail_h * 0.5;
                let h_center = if is_light {
                    D2D1_COLOR_F {
                        r: 1.0,
                        g: 0.98,
                        b: 0.92,
                        a: 0.80 * alpha,
                    }
                } else {
                    D2D1_COLOR_F {
                        r: 1.0,
                        g: 1.0,
                        b: 1.0,
                        a: 0.85 * alpha,
                    }
                };
                let mut h_mid = c1_raw;
                h_mid.a = 0.45 * alpha;
                let mut h_edge = c1_raw;
                h_edge.a = 0.0;
                let h_stops = [
                    D2D1_GRADIENT_STOP {
                        position: 0.0,
                        color: h_center,
                    },
                    D2D1_GRADIENT_STOP {
                        position: 0.45,
                        color: h_mid,
                    },
                    D2D1_GRADIENT_STOP {
                        position: 1.0,
                        color: h_edge,
                    },
                ];
                if let Ok(h_sc) = self.rt.CreateGradientStopCollection(
                    &h_stops,
                    windows::Win32::Graphics::Direct2D::D2D1_GAMMA_2_2,
                    windows::Win32::Graphics::Direct2D::D2D1_EXTEND_MODE_CLAMP,
                ) {
                    let rg_props = D2D1_RADIAL_GRADIENT_BRUSH_PROPERTIES {
                        center: Vector2 {
                            X: head_x,
                            Y: head_y,
                        },
                        gradientOriginOffset: Vector2 { X: 0.0, Y: 0.0 },
                        radiusX: 6.5,
                        radiusY: 3.4,
                    };
                    if let Ok(rg) = self.rt.CreateRadialGradientBrush(&rg_props, None, &h_sc) {
                        self.rt.PushAxisAlignedClip(
                            &rail_rr.rect,
                            D2D1_ANTIALIAS_MODE_PER_PRIMITIVE,
                        );
                        self.rt.FillEllipse(
                            &D2D1_ELLIPSE {
                                point: rg_props.center,
                                radiusX: 6.5,
                                radiusY: 3.4,
                            },
                            &rg,
                        );
                        self.rt.PopAxisAlignedClip();
                    }
                }
            }

            // Subtle 25% / 50% / 75% micro-ticks inside the inset stadium trough
            for mark in [25u32, 50, 75] {
                let tx = rail_x + rail_w * (mark as f32 / 100.0);
                let passed = bar_pct >= mark;
                let tick_c = match (is_light, passed) {
                    (true, true) => rgba(255, 250, 240, 0.72 * alpha),
                    (true, false) => rgba(110, 86, 58, 0.28 * alpha),
                    (false, true) => rgba(255, 255, 255, 0.58 * alpha),
                    (false, false) => rgba(203, 213, 225, 0.22 * alpha),
                };
                if let Ok(tk_br) = self.rt.CreateSolidColorBrush(&tick_c, None) {
                    self.rt.FillRectangle(
                        &D2D_RECT_F {
                            left: tx - 0.5,
                            top: rail_top + 0.5,
                            right: tx + 0.5,
                            bottom: rail_bottom - 0.5,
                        },
                        &tk_br,
                    );
                }
            }
        }

        // 3. Crisp outer pill border drawn on top of clipped fills
        if let Ok(br) = self.rt.CreateSolidColorBrush(&border, None) {
            self.rt.DrawRoundedRectangle(&rr, &br, 1.0, None);
        }

        // 4. Status dot (vertically centered in the upper text band above the inset stadium trough)
        let text_band_bottom = rail_top - 1.0;
        let text_band_mid_y = y + (text_band_bottom - y) * 0.52;
        let dot_color = if self.state.locked {
            rgba(148, 163, 184, alpha)
        } else if !self.state.tracking {
            rgba(251, 191, 36, alpha)
        } else if self.state.overtime {
            rgba(251, 113, 133, alpha)
        } else if self.state.active {
            rgba(52, 211, 153, alpha)
        } else {
            rgba(56, 189, 248, alpha)
        };
        if let Ok(br) = self.rt.CreateSolidColorBrush(&dot_color, None) {
            self.rt.FillEllipse(
                &D2D1_ELLIPSE {
                    point: Vector2 {
                        X: x + 9.5,
                        Y: text_band_mid_y,
                    },
                    radiusX: 2.9,
                    radiusY: 2.9,
                },
                &br,
            );
        }

        // 5. Left half text: live salary before 100%, seamlessly switches to live 2-decimal EXP once salary caps in overtime
        let left_txt = if self.state.overtime {
            let exp_num = self
                .state
                .today_exp_text
                .trim_end_matches("EXP")
                .trim();
            format!("✦ {exp_num}")
        } else {
            self.state.money_text.clone()
        };
        let mut main_c = palette.text_main;
        main_c.a *= alpha;
        if let Ok(br) = self.rt.CreateSolidColorBrush(&main_c, None) {
            let money_rect = D2D_RECT_F {
                left: x + 16.5,
                top: y + 0.5,
                right: x + w * 0.62,
                bottom: text_band_bottom,
            };
            let wide: Vec<u16> = left_txt.encode_utf16().collect();
            self.rt.DrawText(
                &wide,
                &self.fmt_pill_money,
                &money_rect,
                &br,
                D2D1_DRAW_TEXT_OPTIONS_ENABLE_COLOR_FONT,
                windows::Win32::Graphics::DirectWrite::DWRITE_MEASURING_MODE_NATURAL,
            );
        }

        // 6. Right half text: spacious single-focus telemetry (progress is read visually from the liquid capsule + inset stadium rail)
        let heat_icon = match self.state.ai_heat_level.as_str() {
            "overheat" => "🔥",
            "sprint" => "⚡",
            "warm" => "✦",
            _ => "",
        };
        let has_ai_today = !self.state.ai_today_text.is_empty() && self.state.ai_today_text != "0";
        let right_txt = if self.state.sprint_active {
            format!("⏱ {}", self.state.sprint_remaining_text)
        } else if has_ai_today {
            if !heat_icon.is_empty() {
                format!("{heat_icon} {}", self.state.ai_today_text)
            } else {
                self.state.ai_today_text.clone()
            }
        } else if self.state.overtime {
            format!("Lv.{}·{}%", self.state.level, bar_pct)
        } else {
            format!("{bar_pct}%")
        };
        let mut sub_c = palette.text_accent;
        sub_c.a *= alpha;
        if let Ok(br) = self.rt.CreateSolidColorBrush(&sub_c, None) {
            let r_rect = D2D_RECT_F {
                left: x + w * 0.50,
                top: y + 0.5,
                right: x + w - 7.5,
                bottom: text_band_bottom,
            };
            let wide: Vec<u16> = right_txt.encode_utf16().collect();
            self.rt.DrawText(
                &wide,
                &self.fmt_pill_sub,
                &r_rect,
                &br,
                D2D1_DRAW_TEXT_OPTIONS_ENABLE_COLOR_FONT,
                windows::Win32::Graphics::DirectWrite::DWRITE_MEASURING_MODE_NATURAL,
            );
        }

        // Two clickable zones on pill
        self.hit_regions.push(HitRegion {
            rect: D2D_RECT_F {
                left: x,
                top: y,
                right: x + w * 0.54,
                bottom: y + h,
            },
            action: HitAction::PillLeft,
        });
        self.hit_regions.push(HitRegion {
            rect: D2D_RECT_F {
                left: x + w * 0.54,
                top: y,
                right: x + w,
                bottom: y + h,
            },
            action: HitAction::PillRight,
        });
    }

    unsafe fn draw_speech_bubble(
        &mut self,
        text: &str,
        log_w: f32,
        bottom_y: f32,
        palette: &ThemePalette,
    ) {
        let bw = (log_w - 22.0).clamp(160.0, 240.0);
        let bh = if text.chars().count() > 16 { 48.0 } else { 32.0 };
        let bx = (log_w - bw) * 0.5;
        let by = (bottom_y - bh - 4.0).max(4.0);
        let rect = D2D_RECT_F {
            left: bx,
            top: by,
            right: bx + bw,
            bottom: by + bh,
        };
        let rr = D2D1_ROUNDED_RECT {
            rect,
            radiusX: 11.0,
            radiusY: 11.0,
        };
        if let Ok(br) = self.rt.CreateSolidColorBrush(&palette.card_bg, None) {
            self.rt.FillRoundedRectangle(&rr, &br);
        }
        if let Ok(br) = self.rt.CreateSolidColorBrush(&palette.card_border, None) {
            self.rt.DrawRoundedRectangle(&rr, &br, 1.0, None);
        }
        if let Ok(br) = self.rt.CreateSolidColorBrush(&palette.text_main, None) {
            let txt_rect = D2D_RECT_F {
                left: bx + 10.0,
                top: by + 5.0,
                right: bx + bw - 10.0,
                bottom: by + bh - 5.0,
            };
            let wide: Vec<u16> = text.encode_utf16().collect();
            self.rt.DrawText(
                &wide,
                &self.fmt_body,
                &txt_rect,
                &br,
                D2D1_DRAW_TEXT_OPTIONS_ENABLE_COLOR_FONT,
                windows::Win32::Graphics::DirectWrite::DWRITE_MEASURING_MODE_NATURAL,
            );
        }
        self.hit_regions.push(HitRegion {
            rect,
            action: HitAction::DismissBubble,
        });
    }

    unsafe fn draw_hover_summary_card(
        &self,
        log_w: f32,
        bottom_y: f32,
        palette: &ThemePalette,
        alpha: f32,
    ) {
        let has_ai = !self.state.ai_today_text.is_empty();
        let cw = (log_w - 16.0).clamp(210.0, 266.0);
        let ch = if has_ai { 96.0 } else { 78.0 };
        let cx = (log_w - cw) * 0.5;
        let cy = (bottom_y - ch - 4.0).max(6.0);
        let rect = D2D_RECT_F {
            left: cx,
            top: cy,
            right: cx + cw,
            bottom: cy + ch,
        };
        let rr = D2D1_ROUNDED_RECT {
            rect,
            radiusX: 13.0,
            radiusY: 13.0,
        };
        let mut bg = palette.card_bg;
        bg.a *= alpha;
        let mut border = palette.card_border;
        border.a *= alpha;
        if let Ok(br) = self.rt.CreateSolidColorBrush(&bg, None) {
            self.rt.FillRoundedRectangle(&rr, &br);
        }
        if let Ok(br) = self.rt.CreateSolidColorBrush(&border, None) {
            self.rt.DrawRoundedRectangle(&rr, &br, 1.0, None);
        }

        let mut main_c = palette.text_main;
        main_c.a *= alpha;
        let mut sub_c = palette.text_sub;
        sub_c.a *= alpha;
        let mut acc_c = palette.text_accent;
        acc_c.a *= alpha;

        let line1 = format!(
            "Lv.{} {} · {}",
            self.state.level, self.state.level_title, self.state.season_tier_name
        );
        let line2 = if self.state.overtime {
            format!(
                "加班 {} · 距 Lv.{} {}%",
                self.state.overtime_text,
                self.state.next_level,
                self.state.level_progress.min(100)
            )
        } else {
            format!(
                "活跃 {} ({}%) · {}",
                self.state.active_text,
                self.state.progress.min(100),
                self.state.countdown_text
            )
        };
        let line3 = if !self.state.payday_text.is_empty() {
            format!("{} · {}", self.state.today_exp_text, self.state.payday_text)
        } else {
            self.state.next_goal_text.clone()
        };

        if let Ok(br) = self.rt.CreateSolidColorBrush(&main_c, None) {
            let r1 = D2D_RECT_F {
                left: cx + 10.0,
                top: cy + 8.0,
                right: cx + cw - 10.0,
                bottom: cy + 26.0,
            };
            let w1: Vec<u16> = line1.encode_utf16().collect();
            self.rt.DrawText(
                &w1,
                &self.fmt_title,
                &r1,
                &br,
                D2D1_DRAW_TEXT_OPTIONS_ENABLE_COLOR_FONT,
                windows::Win32::Graphics::DirectWrite::DWRITE_MEASURING_MODE_NATURAL,
            );
        }
        if let Ok(br) = self.rt.CreateSolidColorBrush(&sub_c, None) {
            let r2 = D2D_RECT_F {
                left: cx + 10.0,
                top: cy + 28.0,
                right: cx + cw - 10.0,
                bottom: cy + 46.0,
            };
            let w2: Vec<u16> = line2.encode_utf16().collect();
            self.rt.DrawText(
                &w2,
                &self.fmt_body,
                &r2,
                &br,
                D2D1_DRAW_TEXT_OPTIONS_ENABLE_COLOR_FONT,
                windows::Win32::Graphics::DirectWrite::DWRITE_MEASURING_MODE_NATURAL,
            );

            let r3 = D2D_RECT_F {
                left: cx + 10.0,
                top: cy + 48.0,
                right: cx + cw - 10.0,
                bottom: cy + 68.0,
            };
            let w3: Vec<u16> = line3.encode_utf16().collect();
            self.rt.DrawText(
                &w3,
                &self.fmt_body,
                &r3,
                &br,
                D2D1_DRAW_TEXT_OPTIONS_ENABLE_COLOR_FONT,
                windows::Win32::Graphics::DirectWrite::DWRITE_MEASURING_MODE_NATURAL,
            );
        }
        if has_ai {
            let heat_lbl = match self.state.ai_heat_level.as_str() {
                "overheat" => "🔥 过载",
                "sprint" => "⚡ 冲刺",
                "warm" => "⚡ 运转",
                _ => "🧊 平稳",
            };
            let line4 = format!(
                "AI 今日 {} · 1h {} · {heat_lbl}",
                self.state.ai_today_text, self.state.ai_last1h_text
            );
            if let Ok(br) = self.rt.CreateSolidColorBrush(&acc_c, None) {
                let r4 = D2D_RECT_F {
                    left: cx + 10.0,
                    top: cy + 70.0,
                    right: cx + cw - 10.0,
                    bottom: cy + 90.0,
                };
                let w4: Vec<u16> = line4.encode_utf16().collect();
                self.rt.DrawText(
                    &w4,
                    &self.fmt_body,
                    &r4,
                    &br,
                    D2D1_DRAW_TEXT_OPTIONS_ENABLE_COLOR_FONT,
                    windows::Win32::Graphics::DirectWrite::DWRITE_MEASURING_MODE_NATURAL,
                );
            }
        }
    }

    unsafe fn draw_reminder_card(
        &mut self,
        rem: &crate::engine::PetReminder,
        log_w: f32,
        bottom_y: f32,
        palette: &ThemePalette,
    ) {
        let cw = (log_w - 14.0).clamp(220.0, 270.0);
        let ch = 104.0_f32;
        let cx = (log_w - cw) * 0.5;
        let cy = (bottom_y - ch - 4.0).max(6.0);
        let rect = D2D_RECT_F {
            left: cx,
            top: cy,
            right: cx + cw,
            bottom: cy + ch,
        };
        let rr = D2D1_ROUNDED_RECT {
            rect,
            radiusX: 14.0,
            radiusY: 14.0,
        };
        if let Ok(br) = self.rt.CreateSolidColorBrush(&palette.card_bg, None) {
            self.rt.FillRoundedRectangle(&rr, &br);
        }
        if let Ok(br) = self.rt.CreateSolidColorBrush(&palette.text_accent, None) {
            self.rt.DrawRoundedRectangle(&rr, &br, 1.2, None);
        }

        if let Ok(br) = self.rt.CreateSolidColorBrush(&palette.text_main, None) {
            let r = D2D_RECT_F {
                left: cx + 11.0,
                top: cy + 9.0,
                right: cx + cw - 11.0,
                bottom: cy + 28.0,
            };
            let w: Vec<u16> = rem.title.encode_utf16().collect();
            self.rt.DrawText(
                &w,
                &self.fmt_title,
                &r,
                &br,
                D2D1_DRAW_TEXT_OPTIONS_ENABLE_COLOR_FONT,
                windows::Win32::Graphics::DirectWrite::DWRITE_MEASURING_MODE_NATURAL,
            );
        }
        if let Ok(br) = self.rt.CreateSolidColorBrush(&palette.text_sub, None) {
            let r = D2D_RECT_F {
                left: cx + 11.0,
                top: cy + 29.0,
                right: cx + cw - 11.0,
                bottom: cy + 66.0,
            };
            let w: Vec<u16> = rem.body.encode_utf16().collect();
            self.rt.DrawText(
                &w,
                &self.fmt_body,
                &r,
                &br,
                D2D1_DRAW_TEXT_OPTIONS_ENABLE_COLOR_FONT,
                windows::Win32::Graphics::DirectWrite::DWRITE_MEASURING_MODE_NATURAL,
            );
        }

        let (btn1, btn2) = match rem.kind.as_str() {
            "rest" => ("喝口水休息", Some("延后10分")),
            "endTime" => ("收工签章", Some("再忙一会")),
            _ => ("收到，注意休息", None),
        };
        let btn_y = cy + ch - 31.0;
        let btn_h = 23.0;
        if let Some(b2_label) = btn2 {
            let half = (cw - 28.0) * 0.5;
            let r1 = D2D_RECT_F {
                left: cx + 10.0,
                top: btn_y,
                right: cx + 10.0 + half,
                bottom: btn_y + btn_h,
            };
            let r2 = D2D_RECT_F {
                left: cx + 18.0 + half,
                top: btn_y,
                right: cx + cw - 10.0,
                bottom: btn_y + btn_h,
            };
            self.draw_card_button(r1, btn1, true, palette, HitAction::ReminderPrimary);
            self.draw_card_button(r2, b2_label, false, palette, HitAction::ReminderSecondary);
        } else {
            let r1 = D2D_RECT_F {
                left: cx + 10.0,
                top: btn_y,
                right: cx + cw - 10.0,
                bottom: btn_y + btn_h,
            };
            self.draw_card_button(r1, btn1, true, palette, HitAction::ReminderPrimary);
        }
    }

    unsafe fn draw_fortune_card(
        &mut self,
        slip: &FortuneSlip,
        log_w: f32,
        bottom_y: f32,
        palette: &ThemePalette,
    ) {
        let cw = (log_w - 14.0).clamp(226.0, 272.0);
        let ch = 114.0_f32;
        let cx = (log_w - cw) * 0.5;
        let cy = (bottom_y - ch - 4.0).max(6.0);
        let rect = D2D_RECT_F {
            left: cx,
            top: cy,
            right: cx + cw,
            bottom: cy + ch,
        };
        let rr = D2D1_ROUNDED_RECT {
            rect,
            radiusX: 14.0,
            radiusY: 14.0,
        };
        if let Ok(br) = self.rt.CreateSolidColorBrush(&palette.card_bg, None) {
            self.rt.FillRoundedRectangle(&rr, &br);
        }
        if let Ok(br) = self.rt.CreateSolidColorBrush(&rgba(245, 158, 11, 0.72), None) {
            self.rt.DrawRoundedRectangle(&rr, &br, 1.2, None);
        }

        let title = format!("🎲 今日好运签 · {}", slip.rank);
        if let Ok(br) = self.rt.CreateSolidColorBrush(&rgba(251, 191, 36, 1.0), None) {
            let r = D2D_RECT_F {
                left: cx + 11.0,
                top: cy + 8.0,
                right: cx + cw - 11.0,
                bottom: cy + 26.0,
            };
            let w: Vec<u16> = title.encode_utf16().collect();
            self.rt.DrawText(
                &w,
                &self.fmt_title,
                &r,
                &br,
                D2D1_DRAW_TEXT_OPTIONS_ENABLE_COLOR_FONT,
                windows::Win32::Graphics::DirectWrite::DWRITE_MEASURING_MODE_NATURAL,
            );
        }
        let body = format!("宜：{} · 忌：{}\n{}", slip.good, slip.avoid, slip.quote);
        if let Ok(br) = self.rt.CreateSolidColorBrush(&palette.text_main, None) {
            let r = D2D_RECT_F {
                left: cx + 11.0,
                top: cy + 28.0,
                right: cx + cw - 11.0,
                bottom: cy + 78.0,
            };
            let w: Vec<u16> = body.encode_utf16().collect();
            self.rt.DrawText(
                &w,
                &self.fmt_body,
                &r,
                &br,
                D2D1_DRAW_TEXT_OPTIONS_ENABLE_COLOR_FONT,
                windows::Win32::Graphics::DirectWrite::DWRITE_MEASURING_MODE_NATURAL,
            );
        }

        let btn_y = cy + ch - 30.0;
        let btn_h = 22.0;
        let half = (cw - 28.0) * 0.5;
        let r1 = D2D_RECT_F {
            left: cx + 10.0,
            top: btn_y,
            right: cx + 10.0 + half,
            bottom: btn_y + btn_h,
        };
        let r2 = D2D_RECT_F {
            left: cx + 18.0 + half,
            top: btn_y,
            right: cx + cw - 10.0,
            bottom: btn_y + btn_h,
        };
        self.draw_card_button(r1, "再抽一签", false, palette, HitAction::FortuneRedraw);
        self.draw_card_button(r2, "收下好运", true, palette, HitAction::FortuneClose);
    }

    unsafe fn draw_card_button(
        &mut self,
        rect: D2D_RECT_F,
        label: &str,
        primary: bool,
        palette: &ThemePalette,
        action: HitAction,
    ) {
        let rr = D2D1_ROUNDED_RECT {
            rect,
            radiusX: 7.0,
            radiusY: 7.0,
        };
        let bg = if primary {
            palette.btn_primary_bg
        } else {
            palette.btn_bg
        };
        let fg = if primary {
            palette.btn_primary_text
        } else {
            palette.text_main
        };
        if let Ok(br) = self.rt.CreateSolidColorBrush(&bg, None) {
            self.rt.FillRoundedRectangle(&rr, &br);
        }
        if let Ok(br) = self.rt.CreateSolidColorBrush(&fg, None) {
            let w: Vec<u16> = label.encode_utf16().collect();
            self.rt.DrawText(
                &w,
                &self.fmt_small,
                &rect,
                &br,
                D2D1_DRAW_TEXT_OPTIONS_ENABLE_COLOR_FONT,
                windows::Win32::Graphics::DirectWrite::DWRITE_MEASURING_MODE_NATURAL,
            );
        }
        self.hit_regions.push(HitRegion { rect, action });
    }

    fn point_in_rect(&self, x: f32, y: f32, r: D2D_RECT_F) -> bool {
        x >= r.left && x <= r.right && y >= r.top && y <= r.bottom
    }

    fn hit_test(&self, log_x: f32, log_y: f32) -> Option<HitAction> {
        // Check in reverse order so top-most overlays/buttons win over WhaleBody
        for hr in self.hit_regions.iter().rev() {
            if self.point_in_rect(log_x, log_y, hr.rect) {
                return Some(hr.action);
            }
        }
        None
    }

    fn handle_click_action(&mut self, action: HitAction, log_x: f32, log_y: f32) {
        match action {
            HitAction::ReminderPrimary => {
                if let Some(rem) = &self.state.pet_reminder {
                    let act = match rem.kind.as_str() {
                        "rest" => "rest-ack",
                        "endTime" => "end-signoff",
                        _ => "dismiss-reminder",
                    };
                    (self.callback)(PetEvent::EngineAction(act.into()));
                }
            }
            HitAction::ReminderSecondary => {
                if let Some(rem) = &self.state.pet_reminder {
                    let act = if rem.kind == "rest" {
                        "rest-snooze"
                    } else {
                        "dismiss-reminder"
                    };
                    (self.callback)(PetEvent::EngineAction(act.into()));
                }
            }
            HitAction::FortuneRedraw => {
                self.trigger_interact(INTERACT_FORTUNE);
            }
            HitAction::FortuneClose => {
                self.fortune_card = None;
                self.sync_window_size_if_needed();
                self.render_and_present();
                self.update_timer_pacing();
            }
            HitAction::DismissBubble => {
                self.local_bubble = None;
                if !self.state.bubble.is_empty() {
                    self.dismissed_state_bubble = Some(self.state.bubble.clone());
                }
                self.sync_window_size_if_needed();
                self.render_and_present();
                self.update_timer_pacing();
            }
            HitAction::QuickFortune => {
                self.trigger_interact(INTERACT_FORTUNE);
            }
            HitAction::QuickFeed => {
                self.trigger_interact(INTERACT_FEED_FISH);
            }
            HitAction::PillLeft => {
                (self.callback)(PetEvent::EngineAction("cycle-mask".into()));
            }
            HitAction::PillRight => {
                (self.callback)(PetEvent::ToggleMain);
            }
            HitAction::WhaleBody => {
                self.handle_whale_single_tap(log_x, log_y);
            }
        }
    }

    fn handle_whale_single_tap(&mut self, _log_x: f32, log_y: f32) {
        let now = Instant::now();
        self.tap_times.push_back(now);
        while let Some(&front) = self.tap_times.front() {
            if now.duration_since(front).as_secs_f32() > 2.2 {
                self.tap_times.pop_front();
            } else {
                break;
            }
        }

        let log_h = self.win_h as f32 / self.dpi_scale;
        let whale_h = 186.0 * self.last_scale as f32;
        let whale_bottom = log_h - 38.0;
        let whale_top = whale_bottom - whale_h;
        let rel_y = ((log_y - whale_top) / whale_h).clamp(0.0, 1.0);

        if self.tap_times.len() >= 5 {
            self.tap_times.clear();
            let q = RAPID_POKE_QUOTES[self.quote_idx % RAPID_POKE_QUOTES.len()];
            self.quote_idx += 1;
            self.local_bubble = Some((q.to_string(), now + std::time::Duration::from_secs(4)));
            self.local_pose_override = Some((
                "fight".into(),
                now + std::time::Duration::from_millis(2200),
            ));
            self.squash_vel += 7.0;
            self.spawn_particles(&["⚡", "💥", "✨"]);
        } else if rel_y < 0.46 {
            // Headpat!
            let q = HEADPAT_QUOTES[self.quote_idx % HEADPAT_QUOTES.len()];
            self.quote_idx += 1;
            self.local_bubble = Some((q.to_string(), now + std::time::Duration::from_secs(4)));
            self.local_pose_override = Some((
                "celebrate".into(),
                now + std::time::Duration::from_millis(1600),
            ));
            self.squash_vel += 5.5;
            self.spawn_particles(&["💕", "✨"]);
        } else {
            // Gentle encouragement tap
            let q = ENCOURAGEMENT_QUOTES[self.quote_idx % ENCOURAGEMENT_QUOTES.len()];
            self.quote_idx += 1;
            self.local_bubble = Some((q.to_string(), now + std::time::Duration::from_secs(4)));
            self.squash_vel += 3.8;
            self.spawn_particles(&["✨"]);
        }

        self.check_sprite_transition();
        self.sync_window_size_if_needed();
        self.render_and_present();
        self.update_timer_pacing();
    }

    fn trigger_interact(&mut self, code: usize) {
        let now = Instant::now();
        let seed = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_nanos() as u64)
            .unwrap_or(0)
            ^ (self.quote_idx as u64);
        self.quote_idx += 1;
        match code {
            INTERACT_FORTUNE => {
                self.fortune_card = Some(bank_draw_fortune(seed));
                self.squash_vel += 4.5;
                self.spawn_particles(&["🎲", "✨"]);
            }
            INTERACT_FEED_FISH => {
                self.fortune_card = None;
                self.local_bubble = Some((
                    "啊呜~ 小鱼干真香！干劲瞬间回满！".into(),
                    now + std::time::Duration::from_secs(4),
                ));
                self.local_pose_override = Some((
                    "snack".into(),
                    now + std::time::Duration::from_millis(4500),
                ));
                self.squash_vel += 6.0;
                self.spawn_particles(&["🐟", "💕", "✨"]);
            }
            INTERACT_FEED_COFFEE => {
                self.fortune_card = None;
                self.local_bubble = Some((
                    "咕噜咕噜~ 冰美式续命成功，陪你稳稳推进！".into(),
                    now + std::time::Duration::from_secs(4),
                ));
                self.local_pose_override = Some((
                    "coffee".into(),
                    now + std::time::Duration::from_millis(4500),
                ));
                self.squash_vel += 5.5;
                self.spawn_particles(&["☕", "✨"]);
            }
            _ => {}
        }
        self.check_sprite_transition();
        self.sync_window_size_if_needed();
        self.render_and_present();
        self.update_timer_pacing();
    }

    fn update_edge_dock_after_drag(&mut self) {
        if !self.state.pet_edge_hide {
            self.edge_side = None;
            self.edge_tucked = false;
            return;
        }
        let work = monitor_work_area_for_point(POINT {
            x: self.win_x + self.win_w / 2,
            y: self.win_y + self.win_h / 2,
        });
        let thresh = (28.0 * self.dpi_scale).round() as i32;
        if self.win_x <= work.left + thresh {
            self.edge_side = Some("left");
        } else if self.win_x + self.win_w >= work.right - thresh {
            self.edge_side = Some("right");
        } else {
            self.edge_side = None;
            self.edge_tucked = false;
        }
    }

    fn tuck_to_edge_if_needed(&mut self) {
        if !self.state.pet_edge_hide
            || self.hovered
            || self.dragging
            || self.state.pet_reminder.is_some()
            || self.fortune_card.is_some()
        {
            return;
        }
        let Some(side) = self.edge_side else {
            return;
        };
        let work = monitor_work_area_for_point(POINT {
            x: self.win_x + self.win_w / 2,
            y: self.win_y + self.win_h / 2,
        });
        let peek = (68.0 * self.dpi_scale).round() as i32;
        let target_x = match side {
            "left" => work.left - (self.win_w - peek).max(0),
            "right" => work.right - peek.min(self.win_w),
            _ => return,
        };
        self.edge_tucked = true;
        self.edge_slide_cur_x = self.win_x as f32;
        self.edge_slide_target_x = Some(target_x as f32);
        self.update_timer_pacing();
    }

    fn untuck_from_edge(&mut self) {
        if !self.edge_tucked {
            return;
        }
        let Some(side) = self.edge_side else {
            self.edge_tucked = false;
            return;
        };
        let work = monitor_work_area_for_point(POINT {
            x: self.win_x + self.win_w / 2,
            y: self.win_y + self.win_h / 2,
        });
        let target_x = match side {
            "left" => work.left,
            "right" => work.right - self.win_w,
            _ => return,
        };
        self.edge_tucked = false;
        self.edge_slide_cur_x = self.win_x as f32;
        self.edge_slide_target_x = Some(target_x as f32);
        self.update_timer_pacing();
    }

    fn reset_position(&mut self) {
        self.edge_side = None;
        self.edge_tucked = false;
        self.edge_slide_target_x = None;
        let (hx, hy) = Self::primary_home_pos(self.win_w, self.win_h, self.dpi_scale);
        self.win_x = hx;
        self.win_y = hy;
        self.edge_slide_cur_x = hx as f32;
        self.state.visible = true;
        unsafe {
            let _ = ShowWindow(self.hwnd, SW_SHOWNOACTIVATE);
        }
        self.render_and_present();
        (self.callback)(PetEvent::EngineAction(format!("pet-moved:{hx},{hy}")));
        self.update_timer_pacing();
    }

    fn show_context_menu(&mut self) {
        unsafe {
            let Ok(menu) = CreatePopupMenu() else {
                return;
            };
            let append_str = |m, flags, id: usize, text: &str| {
                let w: Vec<u16> = text.encode_utf16().chain(std::iter::once(0)).collect();
                let _ = AppendMenuW(m, flags, id, PCWSTR(w.as_ptr()));
            };
            let check_flag = |checked: bool| {
                if checked {
                    MF_STRING | MF_CHECKED
                } else {
                    MF_STRING
                }
            };

            append_str(menu, MF_STRING, CMD_TOGGLE_MAIN as usize, "打开 / 收起工时面板");
            append_str(
                menu,
                MF_STRING,
                CMD_CYCLE_MASK as usize,
                "切换隐私遮罩（全遮 / 半隐 / 明文）",
            );
            append_str(
                menu,
                MF_STRING,
                CMD_TOGGLE_TRACKING as usize,
                if self.state.tracking {
                    "暂停计时"
                } else {
                    "开始计时"
                },
            );
            let _ = AppendMenuW(menu, MF_SEPARATOR, 0, PCWSTR::null());

            // Interact submenu
            if let Ok(sub) = CreatePopupMenu() {
                append_str(sub, MF_STRING, CMD_FORTUNE as usize, "抽今日好运签");
                append_str(sub, MF_STRING, CMD_FEED_FISH as usize, "投喂小鱼干");
                append_str(sub, MF_STRING, CMD_FEED_COFFEE as usize, "请小鲸喝冰美式");
                append_str(menu, MF_POPUP, sub.0 as usize, "互动一下");
            }

            // Sprint submenu
            if let Ok(sub) = CreatePopupMenu() {
                let start_flags = if self.state.sprint_active {
                    MF_STRING | MF_GRAYED
                } else {
                    MF_STRING
                };
                let stop_flags = if self.state.sprint_active {
                    MF_STRING
                } else {
                    MF_STRING | MF_GRAYED
                };
                append_str(sub, start_flags, CMD_SPRINT_25 as usize, "专注冲刺 25 分钟");
                append_str(sub, start_flags, CMD_SPRINT_45 as usize, "专注冲刺 45 分钟");
                let stop_lbl = if self.state.sprint_active
                    && !self.state.sprint_remaining_text.is_empty()
                {
                    format!("结束当前冲刺（余 {}）", self.state.sprint_remaining_text)
                } else {
                    "结束当前冲刺".into()
                };
                append_str(sub, stop_flags, CMD_SPRINT_STOP as usize, &stop_lbl);
                append_str(menu, MF_POPUP, sub.0 as usize, "专注冲刺");
            }

            // Skin submenu
            if let Ok(sub) = CreatePopupMenu() {
                let cur = self.state.base_skin.as_str();
                append_str(sub, check_flag(cur == "default"), CMD_SKIN_DEFAULT as usize, "默认小鲸");
                append_str(sub, check_flag(cur == "warm-assistant"), CMD_SKIN_WARM as usize, "暖色伪装");
                append_str(sub, check_flag(cur == "armored-whale"), CMD_SKIN_ARMORED as usize, "紫翼伪装");
                append_str(sub, check_flag(cur == "cyber-whale"), CMD_SKIN_CYBER as usize, "星核机能");
                append_str(sub, check_flag(cur == "mecha-whale"), CMD_SKIN_MECHA as usize, "重装机甲");
                let custom_flags = if self.state.has_custom_skin {
                    check_flag(cur == "custom")
                } else {
                    MF_STRING | MF_GRAYED
                };
                append_str(
                    sub,
                    custom_flags,
                    CMD_SKIN_CUSTOM as usize,
                    if self.state.has_custom_skin {
                        "自定义图片"
                    } else {
                        "自定义图片（请先在设置导入）"
                    },
                );
                append_str(menu, MF_POPUP, sub.0 as usize, "切换皮肤");
            }

            // Pose mode submenu (auto 3D state machine or manual pose lock)
            if let Ok(sub) = CreatePopupMenu() {
                let pm = self.state.pet_pose_mode.as_str();
                append_str(
                    sub,
                    check_flag(pm == "auto"),
                    CMD_POSE_AUTO as usize,
                    "自动编排（推荐）",
                );
                let _ = AppendMenuW(sub, MF_SEPARATOR, 0, PCWSTR::null());
                append_str(sub, check_flag(pm == "working"), CMD_POSE_WORKING as usize, "锁定：专注工作");
                append_str(sub, check_flag(pm == "chill"), CMD_POSE_CHILL as usize, "锁定：听歌心流");
                append_str(sub, check_flag(pm == "coffee"), CMD_POSE_COFFEE as usize, "锁定：咖啡小憩");
                append_str(sub, check_flag(pm == "night"), CMD_POSE_NIGHT as usize, "锁定：深夜提灯");
                append_str(sub, check_flag(pm == "nap"), CMD_POSE_NAP as usize, "锁定：午休打盹");
                append_str(sub, check_flag(pm == "snack"), CMD_POSE_SNACK as usize, "锁定：吃小鱼干");
                append_str(sub, check_flag(pm == "character"), CMD_POSE_CHARACTER as usize, "锁定：日常待机");
                append_str(sub, check_flag(pm == "celebrate"), CMD_POSE_CELEBRATE as usize, "锁定：开心庆祝");
                append_str(sub, check_flag(pm == "fight"), CMD_POSE_FIGHT as usize, "锁定：元气冲刺");
                append_str(menu, MF_POPUP, sub.0 as usize, "姿态模式");
            }

            // Theme submenu
            if let Ok(sub) = CreatePopupMenu() {
                let cur = self.state.theme.as_str();
                append_str(sub, check_flag(cur == "deep"), CMD_THEME_DEEP as usize, "深海存折");
                append_str(sub, check_flag(cur == "cream"), CMD_THEME_CREAM as usize, "围裙纸");
                append_str(sub, check_flag(cur == "glass"), CMD_THEME_GLASS as usize, "海雾玻璃");
                append_str(menu, MF_POPUP, sub.0 as usize, "切换主题");
            }

            // Scale submenu
            if let Ok(sub) = CreatePopupMenu() {
                let s = self.state.pet_scale;
                append_str(sub, check_flag((s - 0.8).abs() < 0.05), CMD_SCALE_80 as usize, "小巧（80%）");
                append_str(sub, check_flag((s - 1.0).abs() < 0.05), CMD_SCALE_100 as usize, "标准（100%）");
                append_str(sub, check_flag((s - 1.25).abs() < 0.05), CMD_SCALE_125 as usize, "大号（125%）");
                append_str(menu, MF_POPUP, sub.0 as usize, "桌宠尺寸");
            }

            // Mini mode submenu
            if let Ok(sub) = CreatePopupMenu() {
                let m = self.state.mini_mode.as_str();
                append_str(sub, check_flag(m == "always"), CMD_MINI_ALWAYS as usize, "常显");
                append_str(sub, check_flag(m == "hover"), CMD_MINI_HOVER as usize, "仅悬停显示");
                append_str(sub, check_flag(m == "hidden"), CMD_MINI_HIDDEN as usize, "隐藏");
                append_str(menu, MF_POPUP, sub.0 as usize, "迷你信息条");
            }

            append_str(
                menu,
                check_flag(self.state.pet_edge_hide),
                CMD_TOGGLE_EDGE_HIDE as usize,
                "贴边自动半藏",
            );
            append_str(menu, MF_STRING, CMD_RESET_POS as usize, "召回桌宠到主屏（重置位置）");
            let _ = AppendMenuW(menu, MF_SEPARATOR, 0, PCWSTR::null());
            append_str(menu, MF_STRING, CMD_OPEN_DIR as usize, "打开账本目录");
            append_str(menu, MF_STRING, CMD_QUIT as usize, "彻底退出鲸脉");

            let mut pt = POINT::default();
            let _ = GetCursorPos(&mut pt);
            let _ = SetForegroundWindow(self.hwnd);
            let cmd = TrackPopupMenuEx(
                menu,
                (TPM_RETURNCMD | TPM_RIGHTBUTTON).0,
                pt.x,
                pt.y,
                self.hwnd,
                None,
            );
            let _ = DestroyMenu(menu);

            let cmd_id = cmd.0 as u32;
            match cmd_id {
                CMD_TOGGLE_MAIN => (self.callback)(PetEvent::ToggleMain),
                CMD_CYCLE_MASK => (self.callback)(PetEvent::EngineAction("cycle-mask".into())),
                CMD_TOGGLE_TRACKING => {
                    (self.callback)(PetEvent::EngineAction("toggle-tracking".into()))
                }
                CMD_FORTUNE => self.trigger_interact(INTERACT_FORTUNE),
                CMD_FEED_FISH => self.trigger_interact(INTERACT_FEED_FISH),
                CMD_FEED_COFFEE => self.trigger_interact(INTERACT_FEED_COFFEE),
                CMD_SPRINT_25 => (self.callback)(PetEvent::EngineAction("start-sprint-25".into())),
                CMD_SPRINT_45 => (self.callback)(PetEvent::EngineAction("start-sprint-45".into())),
                CMD_SPRINT_STOP => (self.callback)(PetEvent::EngineAction("stop-sprint".into())),
                CMD_SKIN_DEFAULT => {
                    (self.callback)(PetEvent::EngineAction("set-skin:default".into()))
                }
                CMD_SKIN_WARM => {
                    (self.callback)(PetEvent::EngineAction("set-skin:warm-assistant".into()))
                }
                CMD_SKIN_ARMORED => {
                    (self.callback)(PetEvent::EngineAction("set-skin:armored-whale".into()))
                }
                CMD_SKIN_CYBER => {
                    (self.callback)(PetEvent::EngineAction("set-skin:cyber-whale".into()))
                }
                CMD_SKIN_MECHA => {
                    (self.callback)(PetEvent::EngineAction("set-skin:mecha-whale".into()))
                }
                CMD_SKIN_CUSTOM => {
                    (self.callback)(PetEvent::EngineAction("set-skin:custom".into()))
                }
                CMD_THEME_DEEP => (self.callback)(PetEvent::EngineAction("set-theme:deep".into())),
                CMD_THEME_CREAM => {
                    (self.callback)(PetEvent::EngineAction("set-theme:cream".into()))
                }
                CMD_THEME_GLASS => {
                    (self.callback)(PetEvent::EngineAction("set-theme:glass".into()))
                }
                CMD_SCALE_80 => (self.callback)(PetEvent::EngineAction("set-scale:0.8".into())),
                CMD_SCALE_100 => (self.callback)(PetEvent::EngineAction("set-scale:1".into())),
                CMD_SCALE_125 => (self.callback)(PetEvent::EngineAction("set-scale:1.25".into())),
                CMD_MINI_ALWAYS => (self.callback)(PetEvent::EngineAction("set-mini:always".into())),
                CMD_MINI_HOVER => (self.callback)(PetEvent::EngineAction("set-mini:hover".into())),
                CMD_MINI_HIDDEN => (self.callback)(PetEvent::EngineAction("set-mini:hidden".into())),
                CMD_POSE_AUTO => {
                    (self.callback)(PetEvent::EngineAction("set-pose-mode:auto".into()))
                }
                CMD_POSE_WORKING => {
                    (self.callback)(PetEvent::EngineAction("set-pose-mode:working".into()))
                }
                CMD_POSE_CHILL => {
                    (self.callback)(PetEvent::EngineAction("set-pose-mode:chill".into()))
                }
                CMD_POSE_COFFEE => {
                    (self.callback)(PetEvent::EngineAction("set-pose-mode:coffee".into()))
                }
                CMD_POSE_NIGHT => {
                    (self.callback)(PetEvent::EngineAction("set-pose-mode:night".into()))
                }
                CMD_POSE_NAP => (self.callback)(PetEvent::EngineAction("set-pose-mode:nap".into())),
                CMD_POSE_SNACK => {
                    (self.callback)(PetEvent::EngineAction("set-pose-mode:snack".into()))
                }
                CMD_POSE_CHARACTER => {
                    (self.callback)(PetEvent::EngineAction("set-pose-mode:character".into()))
                }
                CMD_POSE_CELEBRATE => {
                    (self.callback)(PetEvent::EngineAction("set-pose-mode:celebrate".into()))
                }
                CMD_POSE_FIGHT => {
                    (self.callback)(PetEvent::EngineAction("set-pose-mode:fight".into()))
                }
                CMD_TOGGLE_EDGE_HIDE => {
                    (self.callback)(PetEvent::EngineAction("toggle-edge-hide".into()))
                }
                CMD_RESET_POS => self.reset_position(),
                CMD_OPEN_DIR => (self.callback)(PetEvent::OpenDataDir),
                CMD_QUIT => (self.callback)(PetEvent::QuitApp),
                _ => {}
            }
        }
    }
}

fn lparam_xy(lp: LPARAM) -> (i32, i32) {
    let x = (lp.0 & 0xFFFF) as i16 as i32;
    let y = ((lp.0 >> 16) & 0xFFFF) as i16 as i32;
    (x, y)
}

unsafe extern "system" fn pet_wnd_proc(
    hwnd: HWND,
    msg: u32,
    wparam: WPARAM,
    lparam: LPARAM,
) -> LRESULT {
    let ptr = GetWindowLongPtrW(hwnd, GWLP_USERDATA) as *mut PetWindowCtx;
    if ptr.is_null() {
        return DefWindowProcW(hwnd, msg, wparam, lparam);
    }
    let ctx = &mut *ptr;

    match msg {
        WM_APP_STATE_UPDATED => {
            ctx.on_state_updated();
            LRESULT(0)
        }
        WM_APP_SET_VISIBLE => {
            let vis = wparam.0 != 0;
            ctx.state.visible = vis;
            let _ = ShowWindow(hwnd, if vis { SW_SHOWNOACTIVATE } else { SW_HIDE });
            if vis {
                ctx.render_and_present();
            }
            ctx.update_timer_pacing();
            LRESULT(0)
        }
        WM_APP_RESET_POS => {
            ctx.reset_position();
            LRESULT(0)
        }
        WM_APP_RELOAD_CUSTOM => {
            ctx.reload_custom_image();
            LRESULT(0)
        }
        WM_APP_INTERACT => {
            ctx.trigger_interact(wparam.0);
            LRESULT(0)
        }
        WM_TIMER => {
            if wparam.0 == TIMER_ANIM_ID {
                ctx.step_animation();
            } else if wparam.0 == TIMER_SINGLE_CLICK_ID {
                let _ = KillTimer(Some(hwnd), TIMER_SINGLE_CLICK_ID);
                if let Some((lx, ly)) = ctx.pending_single_tap.take() {
                    ctx.handle_whale_single_tap(lx, ly);
                }
            }
            LRESULT(0)
        }
        WM_MOUSEMOVE => {
            let (px, py) = lparam_xy(lparam);
            ctx.mouse_log_x = px as f32 / ctx.dpi_scale;
            ctx.mouse_log_y = py as f32 / ctx.dpi_scale;

            if !ctx.tracking_mouse_leave {
                let mut tme = TRACKMOUSEEVENT {
                    cbSize: std::mem::size_of::<TRACKMOUSEEVENT>() as u32,
                    dwFlags: TME_LEAVE,
                    hwndTrack: hwnd,
                    dwHoverTime: 0,
                };
                let _ = TrackMouseEvent(&mut tme);
                ctx.tracking_mouse_leave = true;
            }
            if !ctx.hovered {
                ctx.hovered = true;
                ctx.untuck_from_edge();
                ctx.sync_window_size_if_needed();
                ctx.render_and_present();
                ctx.update_timer_pacing();
            }

            if ctx.dragging {
                let mut cur = POINT::default();
                let _ = GetCursorPos(&mut cur);
                let dx = cur.x - ctx.drag_start_cursor.x;
                let dy = cur.y - ctx.drag_start_cursor.y;
                if dx.abs() > 4 || dy.abs() > 4 {
                    ctx.drag_moved = true;
                }
                if ctx.drag_moved {
                    let vel_x = (cur.x - ctx.last_cursor_x) as f32;
                    ctx.last_cursor_x = cur.x;
                    ctx.tilt_deg = (ctx.tilt_deg * 0.72 + (vel_x * 0.55).clamp(-11.0, 11.0) * 0.28)
                        .clamp(-11.0, 11.0);
                    ctx.win_x = ctx.drag_start_win.0 + dx;
                    ctx.win_y = ctx.drag_start_win.1 + dy;
                    ctx.edge_slide_cur_x = ctx.win_x as f32;
                    ctx.render_and_present();
                }
            }
            LRESULT(0)
        }
        WM_MOUSELEAVE => {
            ctx.tracking_mouse_leave = false;
            ctx.hovered = false;
            ctx.tuck_to_edge_if_needed();
            ctx.update_timer_pacing();
            LRESULT(0)
        }
        WM_LBUTTONDOWN => {
            let (px, py) = lparam_xy(lparam);
            let lx = px as f32 / ctx.dpi_scale;
            let ly = py as f32 / ctx.dpi_scale;
            ctx.mouse_log_x = lx;
            ctx.mouse_log_y = ly;

            // Interactive buttons & pill zones fire immediately without dragging
            if let Some(act) = ctx.hit_test(lx, ly) {
                if act != HitAction::WhaleBody {
                    ctx.handle_click_action(act, lx, ly);
                    return LRESULT(0);
                }
            }

            let mut cur = POINT::default();
            let _ = GetCursorPos(&mut cur);
            ctx.dragging = true;
            ctx.drag_moved = false;
            ctx.drag_start_cursor = cur;
            ctx.drag_start_win = (ctx.win_x, ctx.win_y);
            ctx.last_cursor_x = cur.x;
            ctx.edge_slide_target_x = None;
            SetCapture(hwnd);
            ctx.update_timer_pacing();
            LRESULT(0)
        }
        WM_LBUTTONUP => {
            if ctx.dragging {
                let _ = ReleaseCapture();
                let was_moved = ctx.drag_moved;
                ctx.dragging = false;
                ctx.drag_moved = false;

                if was_moved {
                    // Clamp onto active monitor work area and persist valid position
                    let work = monitor_work_area_for_point(POINT {
                        x: ctx.win_x + ctx.win_w / 2,
                        y: ctx.win_y + ctx.win_h / 2,
                    });
                    ctx.win_x = ctx
                        .win_x
                        .clamp(work.left, (work.right - ctx.win_w).max(work.left));
                    ctx.win_y = ctx
                        .win_y
                        .clamp(work.top, (work.bottom - ctx.win_h).max(work.top));
                    ctx.edge_slide_cur_x = ctx.win_x as f32;
                    ctx.update_edge_dock_after_drag();
                    ctx.render_and_present();
                    if ctx.win_x > -16_000 && ctx.win_y > -16_000 {
                        (ctx.callback)(PetEvent::EngineAction(format!(
                            "pet-moved:{},{}",
                            ctx.win_x, ctx.win_y
                        )));
                    }
                } else {
                    // Schedule single-tap slightly delayed so double-click cancels it cleanly
                    let (px, py) = lparam_xy(lparam);
                    let lx = px as f32 / ctx.dpi_scale;
                    let ly = py as f32 / ctx.dpi_scale;
                    ctx.pending_single_tap = Some((lx, ly));
                    let dbl = GetDoubleClickTime().clamp(180, 260);
                    SetTimer(Some(hwnd), TIMER_SINGLE_CLICK_ID, dbl, None);
                }
                ctx.update_timer_pacing();
            }
            LRESULT(0)
        }
        WM_LBUTTONDBLCLK => {
            let _ = KillTimer(Some(hwnd), TIMER_SINGLE_CLICK_ID);
            ctx.pending_single_tap = None;
            ctx.dragging = false;
            ctx.drag_moved = false;
            let _ = ReleaseCapture();
            (ctx.callback)(PetEvent::ToggleMain);
            LRESULT(0)
        }
        WM_RBUTTONUP => {
            ctx.show_context_menu();
            LRESULT(0)
        }
        WM_DPICHANGED => {
            let new_dpi = (wparam.0 & 0xFFFF) as u32;
            let suggested = if lparam.0 != 0 {
                Some(*(lparam.0 as *const RECT))
            } else {
                None
            };
            ctx.handle_dpi_changed(new_dpi, suggested);
            LRESULT(0)
        }
        WM_DISPLAYCHANGE => {
            ctx.handle_display_change();
            LRESULT(0)
        }
        WM_POWERBROADCAST => {
            if matches!(wparam.0, PBT_APMRESUMESUSPEND | PBT_APMRESUMEAUTOMATIC) {
                ctx.handle_power_resume();
            }
            LRESULT(1)
        }
        WM_QUERYENDSESSION | WM_ENDSESSION => {
            (ctx.callback)(PetEvent::FlushBeforeShutdown);
            DefWindowProcW(hwnd, msg, wparam, lparam)
        }
        WM_CLOSE => {
            let _ = KillTimer(Some(hwnd), TIMER_ANIM_ID);
            let _ = KillTimer(Some(hwnd), TIMER_SINGLE_CLICK_ID);
            let _ = DestroyWindow(hwnd);
            LRESULT(0)
        }
        WM_DESTROY => {
            SetWindowLongPtrW(hwnd, GWLP_USERDATA, 0);
            drop(Box::from_raw(ptr));
            PostQuitMessage(0);
            LRESULT(0)
        }
        _ => DefWindowProcW(hwnd, msg, wparam, lparam),
    }
}

fn run_pet_thread(
    hwnd_slot: Arc<AtomicIsize>,
    shared_state: Arc<Mutex<PetRenderState>>,
    custom_image_path: PathBuf,
    callback: PetCallback,
) {
    unsafe {
        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
        let hinstance = GetModuleHandleW(None).unwrap_or_default();
        let class_name = w!("WhalePulseNativePetClass");

        let wc = WNDCLASSEXW {
            cbSize: std::mem::size_of::<WNDCLASSEXW>() as u32,
            style: CS_DBLCLKS,
            lpfnWndProc: Some(pet_wnd_proc),
            hInstance: hinstance.into(),
            hCursor: LoadCursorW(None, IDC_ARROW).unwrap_or_default(),
            lpszClassName: class_name,
            ..Default::default()
        };
        RegisterClassExW(&wc);

        let ex_style = WS_EX_LAYERED | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE | WS_EX_TOPMOST;
        let Ok(hwnd) = CreateWindowExW(
            ex_style,
            class_name,
            w!("鲸脉小鲸"),
            WS_POPUP,
            0,
            0,
            240,
            268,
            None,
            None,
            Some(hinstance.into()),
            None,
        ) else {
            CoUninitialize();
            return;
        };

        let Ok(ctx) = PetWindowCtx::new(hwnd, shared_state, custom_image_path, callback) else {
            let _ = DestroyWindow(hwnd);
            CoUninitialize();
            return;
        };

        let boxed = Box::new(ctx);
        SetWindowLongPtrW(hwnd, GWLP_USERDATA, Box::into_raw(boxed) as isize);
        hwnd_slot.store(hwnd.0 as isize, Ordering::SeqCst);

        let mut msg = MSG::default();
        while GetMessageW(&mut msg, None, 0, 0).as_bool() {
            let _ = TranslateMessage(&msg);
            DispatchMessageW(&msg);
        }

        hwnd_slot.store(0, Ordering::SeqCst);
        CoUninitialize();
    }
}
