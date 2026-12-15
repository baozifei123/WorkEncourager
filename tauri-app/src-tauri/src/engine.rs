use crate::ai_tokens::{AiTokenEngine, AiTokenSnapshot};
use chrono::{Datelike, Local, NaiveDate, TimeZone, Timelike};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::collections::{BTreeMap, HashSet};
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

pub const IDLE_LIMIT_MS: u64 = 60_000;
pub const REGULAR_EXP_PER_HOUR: f64 = 25.0;
pub const OVERTIME_EXP_PER_HOUR: f64 = 100.0;
pub const CAREER_EXTRA_STEP_EXP: f64 = 12_000.0;
pub const LEDGER_FLUSH_INTERVAL_MS: u64 = 60_000;

pub const AI_OVERHEAT_QUOTES: &[&str] = &[
    "Token 烧起来啦，小鲸快跑冒烟了💦",
    "火力全开！这波算力拉满，稳住节奏🔥",
    "显卡和算力一起起飞，小鲸全力跟跑中⚡",
    "大单子来啦！小鲸擦把汗陪你冲过去💦",
];

pub const AI_TODAY_MILESTONES: &[(u64, &str)] = &[
    (100_000_000, "AI 破 100M 🔥"),
    (500_000_000, "AI 破 500M 🚀"),
    (1_000_000_000, "AI 破 1B 👑"),
];

pub const ENCOURAGEMENT_QUOTES: &[&str] = &[
    "每一次认真投入，都值得被看见。",
    "小鲸在旁边陪着你，稳步推进就很棒。",
    "喝口温水、放松肩膀，节奏由你掌控。",
    "把大任务拆成一小步，做完就是胜利。",
    "专注的每一分钟，都在悄悄变成底气。",
    "别急着赶路，也记得照顾好自己。",
    "今天也很可靠，小鲸为你鼓掌！",
    "累了就远眺 20 秒，眼睛会感谢你的。",
    "你已经比早上更靠近收工啦！",
    "下班后的时间完全属于自己，先安心把当下做好。",
];

pub const HEADPAT_QUOTES: &[&str] = &[
    "呜哇~ 摸头充电完成，干劲 +100%！",
    "蹭蹭你~ 今天也要顺顺利利哦！",
    "被夸啦！小鲸陪你一起把难关敲掉！",
    "好舒服~ 顺手提醒你放松一下肩膀！",
    "贴贴！每一分钟的认真我都替你记着呢。",
];

pub const RAPID_POKE_QUOTES: &[&str] = &[
    "别戳啦别戳啦，底稿要写不完啦！",
    "哎呀好痒！给你变个满血冲刺 buff！",
    "五连拍触发！今天注定一路开挂！",
    "被你戳醒啦，立刻进入全神贯注模式！",
];

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct FortuneSlip {
    pub rank: String,
    pub good: String,
    pub avoid: String,
    pub quote: String,
}

pub const FORTUNE_SLIPS: &[(&str, &str, &str, &str)] = &[
    ("上上签", "底稿一次过审、函证秒回", "临下班改口径", "今天思路清透，复杂勾稽一眼看穿！"),
    ("上上签", "准点收工、喝杯好咖啡", "过度内耗", "节奏在你手里，稳稳推进就已经赢了大半。"),
    ("上上签", "顺手搞定最难的表", "忘记按 Ctrl+S", "难啃的硬骨头今天会自动裂开一条缝！"),
    ("上吉签", "先清核心大事再回杂讯", "同时开十个表乱切", "专注一件事，效率翻倍不是说说而已。"),
    ("上吉签", "和对方提前对齐需求", "闷头死磕半小时", "多确认一句，少返工两小时。"),
    ("上吉签", "午休小眯十五分钟", "空腹硬撑开会", "充好电再战，下午灵感更顺滑。"),
    ("上吉签", "把大任务拆成三小步", "完美主义卡开头", "先完成 60 分初稿，剩下的自然顺水推舟。"),
    ("上吉签", "整理桌面与清晰命名文件", "到处存“最终版2”", "清爽的工作区，会带来一整天的好心情。"),
    ("中吉签", "起身伸懒腰、补杯温水", "久坐忘记护眼", "身体舒服了，状态和情绪才会一起在线。"),
    ("中吉签", "复核一遍合计与公式", "盲信手输数字", "多看一眼小数点，稳稳避开所有小坑。"),
    ("中吉签", "奖励自己一顿热乎晚饭", "把焦虑带进被窝", "今天已经做得够好了，记得温柔善待自己。"),
    ("上上签", "灵感突发、一气呵成", "怀疑自己的专业判断", "你积累的经验正在悄悄复利，放手去干！"),
];

pub fn bank_draw_fortune(seed: u64) -> FortuneSlip {
    let idx = (seed as usize) % FORTUNE_SLIPS.len();
    let (rank, good, avoid, quote) = FORTUNE_SLIPS[idx];
    FortuneSlip {
        rank: rank.to_string(),
        good: good.to_string(),
        avoid: avoid.to_string(),
        quote: quote.to_string(),
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ThemeAlpha {
    #[serde(default = "default_alpha_100")]
    pub deep: u32,
    #[serde(default = "default_alpha_100")]
    pub cream: u32,
    #[serde(default = "default_alpha_82")]
    pub glass: u32,
}

fn default_alpha_100() -> u32 {
    100
}
fn default_alpha_82() -> u32 {
    82
}

impl Default for ThemeAlpha {
    fn default() -> Self {
        Self {
            deep: 100,
            cream: 100,
            glass: 82,
        }
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ManualEntry {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub time: Option<String>,
    #[serde(default)]
    pub minutes: f64,
    #[serde(default)]
    pub note: String,
    #[serde(flatten)]
    pub extra: Map<String, Value>,
}

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct DayRecord {
    #[serde(default)]
    pub active_seconds: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub calculation_mode: Option<String>,
    #[serde(default)]
    pub hourly_rate: f64,
    #[serde(default)]
    pub day_hours: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub paid_days: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub daily_amount: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub manual_only: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub manual_entries: Option<Vec<ManualEntry>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub unconfigured: Option<bool>,
    #[serde(flatten)]
    pub extra: Map<String, Value>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompLeaveEntry {
    pub id: String,
    pub date: String,
    pub days: f64,
    #[serde(default)]
    pub note: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BankSettings {
    #[serde(default = "default_salary")]
    pub salary: f64,
    #[serde(default = "default_month_hours")]
    pub month_hours: f64,
    #[serde(default = "default_day_hours")]
    pub day_hours: f64,
    #[serde(default = "default_calc_mode")]
    pub calculation_mode: String,
    #[serde(default = "default_week_hours")]
    pub week_hours: Vec<f64>,
    #[serde(default)]
    pub paid_days_by_month: BTreeMap<String, f64>,
    #[serde(default)]
    pub day_overrides: BTreeMap<String, f64>,
    #[serde(default = "default_end_time")]
    pub end_time: String,
    #[serde(default = "default_true")]
    pub mask_by_default: bool,
    #[serde(default = "default_mask_mode")]
    pub mask_mode: String,
    #[serde(default = "default_true")]
    pub announce: bool,
    #[serde(default = "default_true")]
    pub motion: bool,
    #[serde(default = "default_mini_mode")]
    pub mini_mode: String,
    #[serde(default = "default_true")]
    pub mini_info: bool,
    #[serde(default = "default_true")]
    pub auto_start: bool,
    #[serde(default)]
    pub auto_launch: bool,
    #[serde(default)]
    pub start_hidden: bool,
    #[serde(default = "default_lock_mode")]
    pub lock_mode: String,
    #[serde(default)]
    pub mask_timeout_seconds: u32,
    #[serde(default = "default_rest_minutes")]
    pub rest_reminder_minutes: u32,
    #[serde(default)]
    pub custom_goals: String,
    #[serde(default = "default_theme")]
    pub theme: String,
    #[serde(default)]
    pub auto_theme_by_time: bool,
    #[serde(default)]
    pub theme_alpha: ThemeAlpha,
    #[serde(default)]
    pub always_on_top: bool,
    #[serde(default = "default_true")]
    pub pet_on_top: bool,
    #[serde(default = "default_pet_skin")]
    pub pet_skin: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pet_x: Option<i32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pet_y: Option<i32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub title_style: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub progress_glow: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub rest_ack_count: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub sign_off_count: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pet_scale: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pet_edge_hide: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pet_pose_mode: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub onboarding_dismissed: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub payday_day: Option<u32>,
    #[serde(default = "default_true")]
    pub ai_token_enabled: bool,
    #[serde(default)]
    pub cc_switch_db_path: String,
    #[serde(default = "default_usd_to_cny")]
    pub usd_to_cny_rate: f64,
    #[serde(default = "default_true")]
    pub ai_pet_reaction: bool,
    #[serde(default = "default_true")]
    pub ai_auto_armor: bool,
    #[serde(default = "default_true")]
    pub ai_realtime_tail: bool,
    #[serde(default = "default_ai_sensitivity")]
    pub ai_heat_sensitivity: String,
    #[serde(flatten)]
    pub extra: Map<String, Value>,
}

fn default_salary() -> f64 {
    15000.0
}
fn default_month_hours() -> f64 {
    174.0
}
fn default_day_hours() -> f64 {
    8.0
}
fn default_calc_mode() -> String {
    "hours".into()
}
fn default_week_hours() -> Vec<f64> {
    vec![0.0, 8.0, 8.0, 8.0, 8.0, 8.0, 0.0]
}
fn default_end_time() -> String {
    "18:00".into()
}
fn default_true() -> bool {
    true
}
fn default_mask_mode() -> String {
    "partial".into()
}
fn default_mini_mode() -> String {
    "always".into()
}
fn default_lock_mode() -> String {
    "off".into()
}
fn default_rest_minutes() -> u32 {
    45
}
fn default_theme() -> String {
    "deep".into()
}
fn default_pet_skin() -> String {
    "default".into()
}
fn default_usd_to_cny() -> f64 {
    7.2
}
fn default_ai_sensitivity() -> String {
    "standard".into()
}

impl Default for BankSettings {
    fn default() -> Self {
        Self {
            salary: default_salary(),
            month_hours: default_month_hours(),
            day_hours: default_day_hours(),
            calculation_mode: default_calc_mode(),
            week_hours: default_week_hours(),
            paid_days_by_month: BTreeMap::new(),
            day_overrides: BTreeMap::new(),
            end_time: default_end_time(),
            mask_by_default: true,
            mask_mode: default_mask_mode(),
            announce: true,
            motion: true,
            mini_mode: default_mini_mode(),
            mini_info: true,
            auto_start: true,
            auto_launch: false,
            start_hidden: false,
            lock_mode: default_lock_mode(),
            mask_timeout_seconds: 0,
            rest_reminder_minutes: default_rest_minutes(),
            custom_goals: String::new(),
            theme: default_theme(),
            auto_theme_by_time: false,
            theme_alpha: ThemeAlpha::default(),
            always_on_top: false,
            pet_on_top: true,
            pet_skin: default_pet_skin(),
            pet_x: None,
            pet_y: None,
            title_style: None,
            progress_glow: None,
            rest_ack_count: None,
            sign_off_count: None,
            pet_scale: None,
            pet_edge_hide: None,
            pet_pose_mode: None,
            onboarding_dismissed: None,
            payday_day: None,
            ai_token_enabled: true,
            cc_switch_db_path: String::new(),
            usd_to_cny_rate: default_usd_to_cny(),
            ai_pet_reaction: true,
            ai_auto_armor: true,
            ai_realtime_tail: true,
            ai_heat_sensitivity: default_ai_sensitivity(),
            extra: Map::new(),
        }
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkBank {
    #[serde(default = "default_version")]
    pub version: u32,
    #[serde(default)]
    pub settings: BankSettings,
    #[serde(default)]
    pub days: BTreeMap<String, DayRecord>,
    #[serde(default)]
    pub comp_leave_entries: Vec<CompLeaveEntry>,
    #[serde(flatten)]
    pub extra: Map<String, Value>,
}

fn default_version() -> u32 {
    1
}

impl Default for WorkBank {
    fn default() -> Self {
        Self {
            version: 1,
            settings: BankSettings::default(),
            days: BTreeMap::new(),
            comp_leave_entries: Vec::new(),
            extra: Map::new(),
        }
    }
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PetReminder {
    pub kind: String, // "rest" | "endTime" | "overtime2h"
    pub title: String,
    pub body: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LevelUpEvent {
    pub level: u32,
    pub title: String,
    pub seq: u64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiMilestoneEvent {
    pub label: String,
    pub seq: u64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiOverheatEvent {
    pub text: String,
    pub seq: u64,
}

/// Complete live view pushed directly to the native Win32 Direct2D desktop pet (in-process, zero JSON IPC).
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PetRenderState {
    pub visible: bool,
    pub on_top: bool,
    pub money_text: String,
    pub mask_mode: String,
    pub active_text: String,
    pub overtime_text: String,
    pub progress: u32,
    pub active: bool,
    pub tracking: bool,
    pub overtime: bool,
    pub locked: bool,
    pub motion: bool,
    pub pose: String,
    pub skin: String,
    pub base_skin: String,
    pub has_custom_skin: bool,
    pub mini_mode: String,
    pub pet_scale: f64,
    pub pet_edge_hide: bool,
    pub pet_pose_mode: String,
    pub bubble: String,
    pub theme: String,
    pub countdown_text: String,
    pub payday_text: String,
    pub is_payday: bool,
    pub next_goal_text: String,
    pub today_exp_text: String,
    pub exp_whole_count: u64,
    pub level: u32,
    pub level_title: String,
    pub next_level: u32,
    pub next_level_title: String,
    pub level_progress: u32,
    pub remaining_exp_text: String,
    pub diligence: u32,
    pub season_tier_name: String,
    pub progress_glow: String,
    pub sprint_active: bool,
    pub sprint_remaining_text: String,
    pub ai_today_text: String,
    pub ai_last1h_text: String,
    pub ai_last15m_text: String,
    pub ai_heat_level: String,
    pub ai_pet_reaction: bool,
    pub ai_preview_active: bool,
    pub ai_milestone_event: Option<AiMilestoneEvent>,
    pub ai_overheat_event: Option<AiOverheatEvent>,
    pub pet_reminder: Option<PetReminder>,
    pub milestone_seq: u64,
    pub level_up_event: Option<LevelUpEvent>,
    pub pet_x: Option<i32>,
    pub pet_y: Option<i32>,
}

/// Full engine state hydrated by `MainPanel` when opened on-demand, and updated via `workbank:engine-state`.
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EngineFrontendState {
    pub bank: WorkBank,
    pub ledger_path: String,
    pub from_backup: bool,
    pub fatal_error: Option<String>,
    pub tracking: bool,
    pub is_active: bool,
    pub is_locked: bool,
    pub signed_off: bool,
    pub mask_mode: String,
    pub pet_visible: bool,
    pub rest_seconds: f64,
    pub rest_alert: bool,
    pub pet_reminder: Option<PetReminder>,
    pub sprint_ends_at: Option<u64>,
    pub sprints_today: u32,
    pub ai_snapshot: Option<AiTokenSnapshot>,
    pub ai_preview_heat: Option<String>,
    pub goal_celebration: String,
    pub status_notice: String,
    pub status_notice_seq: u64,
    pub bar_sparkle_seq: u64,
    pub open_receipt_seq: u64,
    pub now_ms: u64,
}

/* ── Pure Calculation Functions (100% Parity with bankCore.ts) ── */

pub fn bank_day_amount(day: &DayRecord) -> f64 {
    (day.active_seconds / 3600.0).min(day.day_hours) * day.hourly_rate
}

pub fn bank_overtime(day: &DayRecord) -> f64 {
    (day.active_seconds - day.day_hours * 3600.0).max(0.0)
}

pub fn bank_is_rest_day(day: Option<&DayRecord>) -> bool {
    match day {
        Some(d) => d.calculation_mode.as_deref() == Some("days") && d.day_hours == 0.0,
        None => false,
    }
}

pub fn bank_progress_percent(day: Option<&DayRecord>) -> f64 {
    match day {
        Some(d) if d.day_hours > 0.0 => (d.active_seconds / (d.day_hours * 3600.0)) * 100.0,
        _ => 0.0,
    }
}

pub fn bank_is_overtime_mode(day: Option<&DayRecord>, tracking_now: bool) -> bool {
    let Some(d) = day else {
        return false;
    };
    if d.unconfigured.unwrap_or(false) {
        return false;
    }
    if bank_is_rest_day(Some(d)) {
        return d.active_seconds > 0.0 || tracking_now;
    }
    d.day_hours > 0.0 && d.active_seconds >= d.day_hours * 3600.0 - 0.5
}

pub fn bank_day_exp(day: Option<&DayRecord>) -> (f64, f64, f64) {
    let Some(d) = day else {
        return (0.0, 0.0, 0.0);
    };
    let active = d.active_seconds.max(0.0);
    let plan_sec = (d.day_hours * 3600.0).max(0.0);
    let regular_sec = active.min(plan_sec);
    let overtime_sec = (active - plan_sec).max(0.0);
    let regular_exp = (regular_sec * REGULAR_EXP_PER_HOUR) / 3600.0;
    let overtime_exp = (overtime_sec * OVERTIME_EXP_PER_HOUR) / 3600.0;
    (regular_exp, overtime_exp, regular_exp + overtime_exp)
}

pub fn bank_valid_date(value: &str) -> bool {
    if value.len() != 10 {
        return false;
    }
    let Ok(d) = NaiveDate::parse_from_str(value, "%Y-%m-%d") else {
        return false;
    };
    d.year() >= 1900 && d.format("%Y-%m-%d").to_string() == value
}

pub fn bank_plan_hours(settings: &BankSettings, date_str: &str) -> f64 {
    if settings.calculation_mode != "days" {
        return settings.day_hours;
    }
    if let Some(&ov) = settings.day_overrides.get(date_str) {
        return ov;
    }
    let dow = NaiveDate::parse_from_str(date_str, "%Y-%m-%d")
        .map(|d| d.weekday().num_days_from_sunday() as usize)
        .unwrap_or(1);
    if settings.week_hours.len() == 7 {
        settings.week_hours[dow]
    } else {
        let h = if settings.day_hours > 0.0 {
            settings.day_hours
        } else {
            8.0
        };
        if dow == 0 || dow == 6 {
            0.0
        } else {
            h
        }
    }
}

pub fn bank_auto_paid_days_for_month(settings: &BankSettings, month_key: &str) -> f64 {
    if month_key.len() != 7 {
        return 21.75;
    }
    let (Ok(year), Ok(month)) = (
        month_key[0..4].parse::<i32>(),
        month_key[5..7].parse::<u32>(),
    ) else {
        return 21.75;
    };
    if !(1..=12).contains(&month) {
        return 21.75;
    }
    let (ny, nm) = if month == 12 {
        (year + 1, 1)
    } else {
        (year, month + 1)
    };
    let days_in_month = NaiveDate::from_ymd_opt(ny, nm, 1)
        .and_then(|d| d.pred_opt())
        .map(|d| d.day())
        .unwrap_or(30);
    let mut count = 0u32;
    for d in 1..=days_in_month {
        let dk = format!("{month_key}-{d:02}");
        if bank_plan_hours(settings, &dk) > 0.0 {
            count += 1;
        }
    }
    if count > 0 {
        count as f64
    } else {
        21.75
    }
}

pub fn bank_snapshot_for_date(settings: &BankSettings, date_str: &str) -> Option<DayRecord> {
    if !bank_valid_date(date_str) {
        return None;
    }
    if settings.calculation_mode != "days" {
        let mh = if settings.month_hours > 0.0 {
            settings.month_hours
        } else {
            174.0
        };
        return Some(DayRecord {
            active_seconds: 0.0,
            calculation_mode: Some("hours".into()),
            day_hours: settings.day_hours,
            hourly_rate: settings.salary / mh,
            ..Default::default()
        });
    }
    let month_key = &date_str[0..7];
    let paid = settings
        .paid_days_by_month
        .get(month_key)
        .copied()
        .filter(|&p| p.is_finite() && (0.01..=31.0).contains(&p))
        .unwrap_or_else(|| bank_auto_paid_days_for_month(settings, month_key));
    let hours = bank_plan_hours(settings, date_str);
    let daily = settings.salary / paid;
    Some(DayRecord {
        active_seconds: 0.0,
        calculation_mode: Some("days".into()),
        day_hours: hours,
        hourly_rate: if hours > 0.0 { daily / hours } else { 0.0 },
        paid_days: Some(paid),
        daily_amount: Some(daily),
        ..Default::default()
    })
}

pub struct CareerProfileRust {
    pub level: u32,
    pub title: String,
    pub next_level: u32,
    pub next_title: String,
    #[allow(dead_code)]
    pub total_exp: f64,
    pub remaining_exp: f64,
    pub percent: f64,
}

const CAREER_LEVELS: &[(u32, f64, &str, &str)] = &[
    (1, 0.0, "萌芽", "盘点新秀"),
    (2, 300.0, "积跬步", "抽凭能手"),
    (3, 1000.0, "稳扎稳打", "函证猎人"),
    (4, 2500.0, "渐入佳境", "底稿工匠"),
    (5, 5000.0, "笃行者", "调账大师"),
    (6, 9000.0, "精进者", "项目经理"),
    (7, 15000.0, "破壁人", "质控守门人"),
    (8, 24000.0, "复利大师", "签字注师"),
    (9, 36000.0, "掌灯人", "授薪合伙人"),
    (10, 52000.0, "勤奋标杆", "权益合伙人"),
    (11, 72000.0, "定海针", "事务所支柱"),
    (12, 100000.0, "传奇行者", "行业泰斗"),
];

pub fn bank_career_profile(days: &BTreeMap<String, DayRecord>, style: &str) -> CareerProfileRust {
    let mut regular_exp = 0.0;
    let mut overtime_exp = 0.0;
    for entry in days.values() {
        let (r, o, _) = bank_day_exp(Some(entry));
        regular_exp += r;
        overtime_exp += o;
    }
    let total_exp = regular_exp + overtime_exp;
    let title_of = |spec: &(u32, f64, &str, &str)| -> String {
        if style == "audit" {
            spec.3.to_string()
        } else {
            spec.2.to_string()
        }
    };
    let last = &CAREER_LEVELS[CAREER_LEVELS.len() - 1];
    let (level, title, next_title, floor_exp, next_target_exp) = if total_exp >= last.1 {
        let extra = ((total_exp - last.1) / CAREER_EXTRA_STEP_EXP).floor() as u32;
        let floor = last.1 + (extra as f64) * CAREER_EXTRA_STEP_EXP;
        (
            last.0 + extra,
            title_of(last),
            title_of(last),
            floor,
            floor + CAREER_EXTRA_STEP_EXP,
        )
    } else {
        let mut idx = 0usize;
        for i in (0..CAREER_LEVELS.len()).rev() {
            if total_exp >= CAREER_LEVELS[i].1 {
                idx = i;
                break;
            }
        }
        (
            CAREER_LEVELS[idx].0,
            title_of(&CAREER_LEVELS[idx]),
            title_of(&CAREER_LEVELS[idx + 1]),
            CAREER_LEVELS[idx].1,
            CAREER_LEVELS[idx + 1].1,
        )
    };
    let span = (next_target_exp - floor_exp).max(1.0);
    let in_level = (total_exp - floor_exp).max(0.0);
    CareerProfileRust {
        level,
        title,
        next_level: level + 1,
        next_title,
        total_exp,
        remaining_exp: (next_target_exp - total_exp).max(0.0),
        percent: ((in_level / span) * 100.0).clamp(0.0, 100.0),
    }
}

const SEASON_TIERS: &[(f64, &str)] = &[
    (0.0, "见习"),
    (1000.0, "青铜"),
    (2500.0, "白银"),
    (4500.0, "黄金"),
    (7000.0, "铂金"),
    (10000.0, "钻石"),
    (14000.0, "王者"),
];

pub fn bank_season_tier_name(days: &BTreeMap<String, DayRecord>, month_key: &str) -> String {
    let mut month_exp = 0.0;
    for (k, entry) in days {
        if k.len() >= 7 && &k[0..7] == month_key {
            let (_, _, tot) = bank_day_exp(Some(entry));
            month_exp += tot;
        }
    }
    let mut name = SEASON_TIERS[0].1;
    for &(min_exp, tier_name) in SEASON_TIERS {
        if month_exp >= min_exp {
            name = tier_name;
        }
    }
    name.to_string()
}

pub fn bank_diligence_percentile(overtime_seconds: f64) -> u32 {
    const PTS: &[(f64, f64)] = &[
        (0.0, 50.0),
        (900.0, 62.0),
        (1800.0, 72.0),
        (3600.0, 82.0),
        (7200.0, 92.0),
        (10800.0, 97.0),
        (14400.0, 99.0),
    ];
    let s = overtime_seconds.max(0.0);
    if s <= PTS[0].0 {
        return PTS[0].1 as u32;
    }
    let end = PTS[PTS.len() - 1];
    if s >= end.0 {
        return end.1 as u32;
    }
    for i in 1..PTS.len() {
        if s <= PTS[i].0 {
            let (x0, y0) = PTS[i - 1];
            let (x1, y1) = PTS[i];
            return (y0 + ((s - x0) / (x1 - x0)) * (y1 - y0)).floor() as u32;
        }
    }
    end.1 as u32
}

#[derive(Clone, Debug)]
pub struct GoalItem {
    pub name: String,
    pub value: f64,
}

const DEFAULT_GOALS: &[(&str, f64)] = &[
    ("一杯冰美式", 19.0),
    ("一份正经午饭", 45.0),
    ("一杯手冲咖啡", 68.0),
    ("一顿火锅", 150.0),
    ("一天房租", 266.67),
    ("一张机票", 800.0),
];

pub fn bank_parse_custom_goals(text: &str) -> Vec<GoalItem> {
    let mut goals: Vec<GoalItem> = Vec::new();
    let mut used: HashSet<i64> = HashSet::new();
    for raw_line in text.lines() {
        let line = raw_line.trim();
        if line.is_empty() {
            continue;
        }
        let sep = line.find('=').or_else(|| line.find('＝'));
        let Some(pos) = sep else {
            continue;
        };
        let name = line[..pos].trim();
        let sep_len = if line[pos..].starts_with('＝') {
            '＝'.len_utf8()
        } else {
            1
        };
        let val_str = line[pos + sep_len..].trim();
        let Ok(value) = val_str.parse::<f64>() else {
            continue;
        };
        if name.is_empty()
            || name.chars().count() > 12
            || !value.is_finite()
            || value <= 0.0
            || value > 100_000_000.0
            || goals.len() >= 20
        {
            continue;
        }
        let key = (value * 100.0).round() as i64;
        if used.contains(&key) {
            continue;
        }
        used.insert(key);
        goals.push(GoalItem {
            name: name.to_string(),
            value,
        });
    }
    if goals.len() < 3 {
        return DEFAULT_GOALS
            .iter()
            .map(|(n, v)| GoalItem {
                name: (*n).to_string(),
                value: *v,
            })
            .collect();
    }
    goals.sort_by(|a, b| a.value.partial_cmp(&b.value).unwrap_or(std::cmp::Ordering::Equal));
    let mut merged: Vec<GoalItem> = Vec::new();
    for g in goals {
        if merged.is_empty() || g.value - merged.last().unwrap().value >= 2.0 {
            merged.push(g);
        }
    }
    merged
}

pub fn bank_goal_progress(amount: f64, custom_goals: &str) -> (Vec<GoalItem>, Option<GoalItem>, f64) {
    let safe_amount = amount.max(0.0);
    let goals = bank_parse_custom_goals(custom_goals);
    let mut unlocked = Vec::new();
    let mut next_goal = None;
    for g in goals {
        if safe_amount >= g.value - 1e-6 {
            unlocked.push(g);
        } else if next_goal.is_none() {
            next_goal = Some(g);
        }
    }
    let remaining = next_goal
        .as_ref()
        .map(|g| (g.value - safe_amount).max(0.0))
        .unwrap_or(0.0);
    (unlocked, next_goal, remaining)
}

pub fn bank_format_money(amount: f64, precision: usize, mode: &str) -> String {
    if mode == "full" {
        return "¥ ****".into();
    }
    let fixed = format!("{:.*}", precision, amount.max(0.0));
    if mode == "none" {
        return format!("¥ {fixed}");
    }
    if let Some(dot) = fixed.find('.') {
        let int_part = &fixed[..dot];
        let tail2 = if int_part.len() >= 2 {
            int_part[int_part.len() - 2..].to_string()
        } else {
            format!("0{int_part}")
        };
        format!("¥ …{tail2}{}", &fixed[dot..])
    } else {
        let tail2 = if fixed.len() >= 2 {
            fixed[fixed.len() - 2..].to_string()
        } else {
            format!("0{fixed}")
        };
        format!("¥ …{tail2}")
    }
}

pub fn bank_format_duration(seconds: f64) -> String {
    let s = seconds.max(0.0).floor() as u64;
    let h = s / 3600;
    let m = (s % 3600) / 60;
    let sec = s % 60;
    format!("{h:02}:{m:02}:{sec:02}")
}

pub fn bank_format_tokens(tokens: u64) -> String {
    let n = tokens as f64;
    if n < 1_000.0 {
        format!("{tokens}")
    } else if n < 1_000_000.0 {
        format!("{:.1}K", n / 1_000.0)
    } else if n < 1_000_000_000.0 {
        format!("{:.1}M", n / 1_000_000.0)
    } else {
        format!("{:.2}B", n / 1_000_000_000.0)
    }
}

pub fn bank_default_mask_mode(settings: &BankSettings) -> String {
    match settings.mask_mode.as_str() {
        "full" | "partial" | "none" => settings.mask_mode.clone(),
        _ => {
            if !settings.mask_by_default {
                "none".into()
            } else {
                "full".into()
            }
        }
    }
}

pub fn bank_next_mask_mode(mode: &str) -> String {
    match mode {
        "partial" => "none".into(),
        "none" => "full".into(),
        _ => "partial".into(),
    }
}

pub fn bank_auto_mask_target(settings: &BankSettings) -> String {
    let def = bank_default_mask_mode(settings);
    if def == "none" {
        "partial".into()
    } else {
        def
    }
}

pub fn bank_mini_mode(settings: &BankSettings) -> String {
    match settings.mini_mode.as_str() {
        "always" | "hover" | "hidden" => settings.mini_mode.clone(),
        "off" => "hidden".into(),
        _ => {
            if !settings.mini_info {
                "hidden".into()
            } else {
                "always".into()
            }
        }
    }
}

pub fn bank_next_mini_mode(mode: &str) -> String {
    match mode {
        "always" => "hover".into(),
        "hover" => "hidden".into(),
        _ => "always".into(),
    }
}

pub fn bank_pet_scale(settings: &BankSettings) -> f64 {
    match settings.pet_scale {
        Some(v) if (v - 0.8).abs() < 0.05 => 0.8,
        Some(v) if (v - 1.25).abs() < 0.05 => 1.25,
        _ => 1.0,
    }
}

pub fn bank_next_pet_scale(scale: f64) -> f64 {
    if (scale - 0.8).abs() < 0.05 {
        1.0
    } else if (scale - 1.0).abs() < 0.05 {
        1.25
    } else {
        0.8
    }
}

pub fn bank_resolve_effective_theme(settings: &BankSettings, local_hour: u32, local_min: u32) -> String {
    if settings.auto_theme_by_time {
        let mins = local_hour * 60 + local_min;
        if (8 * 60..18 * 60 + 30).contains(&mins) {
            return "cream".into();
        }
        return "deep".into();
    }
    match settings.theme.as_str() {
        "cream" | "glass" => settings.theme.clone(),
        _ => "deep".into(),
    }
}

pub fn bank_payday_countdown(today_key: &str, payday_day: Option<u32>) -> (bool, bool, String) {
    let Some(day_num) = payday_day else {
        return (false, false, String::new());
    };
    if !(1..=31).contains(&day_num) {
        return (false, false, String::new());
    }
    let Ok(today) = NaiveDate::parse_from_str(today_key, "%Y-%m-%d") else {
        return (false, false, String::new());
    };
    let last_day_of = |y: i32, m: u32| -> u32 {
        let (ny, nm) = if m == 12 { (y + 1, 1) } else { (y, m + 1) };
        NaiveDate::from_ymd_opt(ny, nm, 1)
            .and_then(|d| d.pred_opt())
            .map(|d| d.day())
            .unwrap_or(28)
    };
    let d_this = day_num.min(last_day_of(today.year(), today.month()));
    let target_this = NaiveDate::from_ymd_opt(today.year(), today.month(), d_this).unwrap();
    if target_this == today {
        return (true, true, "今天发薪日".into());
    }
    let target = if target_this < today {
        let (ny, nm) = if today.month() == 12 {
            (today.year() + 1, 1)
        } else {
            (today.year(), today.month() + 1)
        };
        let d_next = day_num.min(last_day_of(ny, nm));
        NaiveDate::from_ymd_opt(ny, nm, d_next).unwrap()
    } else {
        target_this
    };
    let days_left = (target - today).num_days().max(0);
    (true, false, format!("距发薪 {days_left} 天"))
}

pub fn bank_morning_greeting(today_key: &str, payday_label: Option<&str>) -> String {
    let week_names = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
    let dow = NaiveDate::parse_from_str(today_key, "%Y-%m-%d")
        .map(|d| d.weekday().num_days_from_sunday() as usize)
        .unwrap_or(1);
    let week_label = week_names[dow];
    let extra = if let Some(pl) = payday_label.filter(|s| !s.is_empty()) {
        format!(" · {pl}")
    } else if dow == 5 {
        " · 今天周五，胜利在望！".to_string()
    } else if (1..=4).contains(&dow) {
        format!(" · 距周末还有 {} 天", 5 - dow)
    } else {
        " · 辛苦加班啦，注意劳逸结合".to_string()
    };
    format!("早安！{week_label}开工顺利{extra}")
}

pub fn bank_ai_heat_level(last15m_tokens: u64, last1h_tokens: u64, sensitivity: &str) -> &'static str {
    let (w15, s15, o15, w1h, s1h, o1h) = match sensitivity {
        "gentle" => (
            1_500_000,
            5_000_000,
            12_000_000,
            5_000_000,
            15_000_000,
            35_000_000,
        ),
        "intense" => (
            12_000_000,
            30_000_000,
            60_000_000,
            35_000_000,
            90_000_000,
            160_000_000,
        ),
        _ => (
            5_000_000,
            15_000_000,
            30_000_000,
            15_000_000,
            45_000_000,
            90_000_000,
        ),
    };
    let classify = |v: u64, w: u64, s: u64, o: u64| -> usize {
        if v >= o {
            3
        } else if v >= s {
            2
        } else if v >= w {
            1
        } else {
            0
        }
    };
    let rank = classify(last15m_tokens, w15, s15, o15).max(classify(last1h_tokens, w1h, s1h, o1h));
    match rank {
        3 => "overheat",
        2 => "sprint",
        1 => "warm",
        _ => "calm",
    }
}

pub fn bank_resolve_ai_pet_visual(
    base_skin: &str,
    base_pose: &str,
    heat: &str,
    reaction_on: bool,
    auto_armor_on: bool,
    allow_ai_pose: bool,
) -> (String, String) {
    if !reaction_on || !allow_ai_pose || base_skin == "custom" {
        return (base_skin.to_string(), base_pose.to_string());
    }
    let is_everyday = matches!(base_skin, "default" | "warm-assistant" | "armored-whale");
    match heat {
        "overheat" => (
            if auto_armor_on && is_everyday {
                "mecha-whale".to_string()
            } else {
                base_skin.to_string()
            },
            "ai-overheat".to_string(),
        ),
        "sprint" => (
            if auto_armor_on && is_everyday {
                "cyber-whale".to_string()
            } else {
                base_skin.to_string()
            },
            "ai-busy".to_string(),
        ),
        _ => (base_skin.to_string(), base_pose.to_string()),
    }
}

pub fn bank_ai_today_milestone_index(today_tokens: u64) -> usize {
    AI_TODAY_MILESTONES
        .iter()
        .filter(|&&(t, _)| today_tokens >= t)
        .count()
}

pub fn format_end_countdown(end_time: &str, tracking: bool) -> String {
    let parts: Vec<&str> = end_time.split(':').collect();
    if parts.len() != 2 {
        return "计划下班 18:00".into();
    }
    let (Ok(h), Ok(m)) = (parts[0].parse::<u32>(), parts[1].parse::<u32>()) else {
        return "计划下班 18:00".into();
    };
    if h >= 24 || m >= 60 {
        return "计划下班 18:00".into();
    }
    if !tracking {
        return format!("计划下班 {end_time}");
    }
    let now = Local::now();
    let cur_sec = (now.hour() * 3600 + now.minute() * 60 + now.second()) as i64;
    let target_sec = (h * 3600 + m * 60) as i64;
    let diff = target_sec - cur_sec;
    if diff > 0 {
        format!("距下班 {}", bank_format_duration(diff as f64))
    } else {
        format!("已过下班 {}", bank_format_duration((-diff) as f64))
    }
}

pub fn bank_merge_ledgers(
    current: &WorkBank,
    incoming: WorkBank,
    mode: &str,
) -> (WorkBank, usize, usize) {
    if mode == "replace" {
        let mut clean_days = BTreeMap::new();
        for (k, v) in incoming.days {
            if bank_valid_date(&k) {
                clean_days.insert(k, v);
            }
        }
        let added = clean_days.len();
        return (
            WorkBank {
                version: incoming.version,
                settings: incoming.settings,
                days: clean_days,
                comp_leave_entries: incoming.comp_leave_entries,
                extra: incoming.extra,
            },
            added,
            0,
        );
    }

    let mut next_days = current.days.clone();
    let mut added_days = 0usize;
    let mut updated_days = 0usize;
    for (k, inc) in incoming.days {
        if !bank_valid_date(&k) {
            continue;
        }
        if let Some(cur) = next_days.get(&k).cloned() {
            let mut merged_notes = cur.manual_entries.clone().unwrap_or_default();
            let mut existing_keys: HashSet<String> = merged_notes
                .iter()
                .map(|n| format!("{}|{}|{}", n.time.as_deref().unwrap_or(""), n.minutes, n.note))
                .collect();
            let mut added_note = false;
            for n in inc.manual_entries.clone().unwrap_or_default() {
                let sig = format!("{}|{}|{}", n.time.as_deref().unwrap_or(""), n.minutes, n.note);
                if existing_keys.insert(sig) {
                    merged_notes.push(n);
                    added_note = true;
                }
            }
            if inc.active_seconds > cur.active_seconds + 0.5 {
                let mut replaced = inc;
                replaced.manual_entries = if merged_notes.is_empty() {
                    None
                } else {
                    Some(merged_notes)
                };
                next_days.insert(k, replaced);
                updated_days += 1;
            } else if added_note {
                let mut updated = cur;
                updated.manual_entries = Some(merged_notes);
                next_days.insert(k, updated);
                updated_days += 1;
            }
        } else {
            next_days.insert(k, inc);
            added_days += 1;
        }
    }

    let mut merged_comp = current.comp_leave_entries.clone();
    let mut comp_ids: HashSet<String> = merged_comp.iter().map(|c| c.id.clone()).collect();
    for c in incoming.comp_leave_entries {
        if !c.id.is_empty() && comp_ids.insert(c.id.clone()) {
            merged_comp.push(c);
        }
    }

    let mut merged = current.clone();
    merged.days = next_days;
    merged.comp_leave_entries = merged_comp;
    (merged, added_days, updated_days)
}

/* ── Atomic Ledger I/O ── */

pub fn save_ledger_atomic(dir: &Path, content: &str) -> Result<PathBuf, String> {
    let _: Value = serde_json::from_str(content).map_err(|e| format!("拒绝写入非法 JSON: {e}"))?;
    fs::create_dir_all(dir).map_err(|e| format!("无法创建账本目录: {e}"))?;

    let main_path = dir.join("workbank.json");
    let bak_path = dir.join("workbank.json.bak");
    let tmp_path = dir.join("workbank.json.tmp");

    {
        let mut f =
            fs::File::create(&tmp_path).map_err(|e| format!("创建临时账本失败: {e}"))?;
        f.write_all(content.as_bytes())
            .map_err(|e| format!("写入临时账本失败: {e}"))?;
        let _ = f.sync_all();
    }

    if main_path.exists() {
        let _ = fs::copy(&main_path, &bak_path);
    }

    #[cfg(target_os = "windows")]
    {
        use std::os::windows::ffi::OsStrExt;
        use windows::core::PCWSTR;
        use windows::Win32::Storage::FileSystem::{ReplaceFileW, REPLACE_FILE_FLAGS};

        if main_path.exists() {
            let main_w: Vec<u16> = main_path
                .as_os_str()
                .encode_wide()
                .chain(std::iter::once(0))
                .collect();
            let tmp_w: Vec<u16> = tmp_path
                .as_os_str()
                .encode_wide()
                .chain(std::iter::once(0))
                .collect();
            let replaced = unsafe {
                ReplaceFileW(
                    PCWSTR(main_w.as_ptr()),
                    PCWSTR(tmp_w.as_ptr()),
                    PCWSTR::null(),
                    REPLACE_FILE_FLAGS(0),
                    None,
                    None,
                )
            };
            if replaced.is_ok() {
                return Ok(main_path);
            }
        }
    }

    // Fallback: rename or copy + remove tmp
    if fs::rename(&tmp_path, &main_path).is_err() {
        fs::copy(&tmp_path, &main_path).map_err(|e| format!("覆盖主账本失败: {e}"))?;
        let _ = fs::remove_file(&tmp_path);
    }
    Ok(main_path)
}

/* ── Authoritative WorkBank Engine ── */

pub struct WorkBankEngine {
    pub data_dir: PathBuf,
    pub ledger_path: String,
    pub from_backup: bool,
    pub fatal_error: Option<String>,
    pub bank: WorkBank,
    pub has_custom_skin: bool,

    pub tracking: bool,
    pub is_active: bool,
    pub is_locked: bool,
    lock_paused_tracking: bool,
    pub signed_off: bool,
    pub mask_mode: String,
    mask_revealed_at_ms: Option<u64>,
    pub pet_visible: bool,

    pub rest_seconds: f64,
    pub rest_alert: bool,
    pub pet_reminder: Option<PetReminder>,
    rest_snooze_until_ms: u64,
    end_reminder_day: String,
    ot2h_reminder_day: String,
    morning_greet_day: String,
    lunch_greet_day: String,
    late_night_greet_day: String,
    was_long_idle: bool,
    last_idle_ms: u64,
    welcome_back_until_ms: u64,

    pub sprint_ends_at_ms: Option<u64>,
    pub sprints_today: u32,

    pub ai_engine: AiTokenEngine,
    pub ai_snapshot: Option<AiTokenSnapshot>,
    last_ai_poll_ms: u64,
    seen_ai_milestone: Option<(String, usize)>,
    ai_milestone_event: Option<AiMilestoneEvent>,
    prev_ai_heat: String,
    last_overheat_bubble_ms: u64,
    overheat_quote_idx: usize,
    ai_overheat_event: Option<AiOverheatEvent>,
    ai_preview_heat: Option<(String, u64)>,

    celebrate_bubble: (String, u64),
    seen_goals: Option<(String, usize)>,
    pub goal_celebration: String,
    goal_celebration_until_ms: u64,

    milestone_seq: u64,
    seen_level: Option<u32>,
    level_up_event: Option<LevelUpEvent>,
    reached_full_day: String,

    pub status_notice: String,
    pub status_notice_seq: u64,
    pub bar_sparkle_seq: u64,
    pub open_receipt_seq: u64,

    pub dirty: bool,
    last_saved_ms: u64,
    last_tick_ms: u64,
}

fn now_epoch_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn local_date_and_midnight() -> (String, i64, u32, u32) {
    let now = Local::now();
    let date_key = now.format("%Y-%m-%d").to_string();
    let midnight = Local
        .with_ymd_and_hms(now.year(), now.month(), now.day(), 0, 0, 0)
        .single()
        .map(|dt| dt.timestamp())
        .unwrap_or_else(|| {
            let ts = now.timestamp();
            ts - ts.rem_euclid(86400)
        });
    (date_key, midnight, now.hour(), now.minute())
}

impl WorkBankEngine {
    pub fn init(
        data_dir: PathBuf,
        loaded_content: Option<String>,
        from_backup: bool,
        fatal_error: Option<String>,
        has_custom_skin: bool,
    ) -> Self {
        let ledger_path = data_dir.join("workbank.json").to_string_lossy().to_string();
        let now_ms = now_epoch_ms();
        let (bank, parse_err) = if let Some(err) = fatal_error {
            (WorkBank::default(), Some(err))
        } else if let Some(raw) = loaded_content {
            match serde_json::from_str::<WorkBank>(&raw) {
                Ok(mut b) => {
                    // Self-heal corrupted sentinel pet coordinates on startup
                    if let (Some(x), Some(y)) = (b.settings.pet_x, b.settings.pet_y) {
                        if x <= -16_000 || y <= -16_000 {
                            b.settings.pet_x = None;
                            b.settings.pet_y = None;
                        }
                    }
                    (b, None)
                }
                Err(e) => (WorkBank::default(), Some(format!("解析账本失败: {e}"))),
            }
        } else {
            (WorkBank::default(), None)
        };

        let mask_mode = bank_default_mask_mode(&bank.settings);
        let tracking = bank.settings.auto_start;
        let style = bank.settings.title_style.as_deref().unwrap_or("growth");
        let init_level = bank_career_profile(&bank.days, style).level;

        let (today_key, _, _, _) = local_date_and_midnight();
        let init_day = bank.days.get(&today_key);
        let init_earned = init_day.map(bank_day_amount).unwrap_or(0.0);
        let init_reached_full_day = if bank_progress_percent(init_day) >= 100.0 {
            today_key.clone()
        } else {
            String::new()
        };
        let (init_unlocked, _, _) = bank_goal_progress(init_earned, &bank.settings.custom_goals);

        let mut engine = Self {
            data_dir,
            ledger_path,
            from_backup,
            fatal_error: parse_err,
            bank,
            has_custom_skin,
            tracking,
            is_active: tracking,
            is_locked: false,
            lock_paused_tracking: false,
            signed_off: false,
            mask_mode,
            mask_revealed_at_ms: None,
            pet_visible: true,
            rest_seconds: 0.0,
            rest_alert: false,
            pet_reminder: None,
            rest_snooze_until_ms: 0,
            end_reminder_day: String::new(),
            ot2h_reminder_day: String::new(),
            morning_greet_day: String::new(),
            lunch_greet_day: String::new(),
            late_night_greet_day: String::new(),
            was_long_idle: false,
            last_idle_ms: 0,
            welcome_back_until_ms: 0,
            sprint_ends_at_ms: None,
            sprints_today: 0,
            ai_engine: AiTokenEngine::new(),
            ai_snapshot: None,
            last_ai_poll_ms: 0,
            seen_ai_milestone: None,
            ai_milestone_event: None,
            prev_ai_heat: "calm".into(),
            last_overheat_bubble_ms: 0,
            overheat_quote_idx: 0,
            ai_overheat_event: None,
            ai_preview_heat: None,
            celebrate_bubble: (String::new(), 0),
            seen_goals: Some((today_key, init_unlocked.len())),
            goal_celebration: String::new(),
            goal_celebration_until_ms: 0,
            milestone_seq: 0,
            seen_level: Some(init_level),
            level_up_event: None,
            reached_full_day: init_reached_full_day,
            status_notice: if from_backup {
                "主账本已从 .bak 备份安全恢复".into()
            } else {
                String::new()
            },
            status_notice_seq: if from_backup { 1 } else { 0 },
            bar_sparkle_seq: 0,
            open_receipt_seq: 0,
            dirty: false,
            last_saved_ms: now_ms,
            last_tick_ms: now_ms,
        };

        // Initial fast AI snapshot load
        engine.poll_ai_tokens(now_ms, true);
        engine
    }

    pub fn push_notice(&mut self, msg: impl Into<String>) {
        self.status_notice = msg.into();
        self.status_notice_seq += 1;
    }

    pub fn flush_now(&mut self) -> Result<(), String> {
        if self.fatal_error.is_some() {
            return Ok(());
        }
        let content = serde_json::to_string_pretty(&self.bank)
            .map_err(|e| format!("序列化账本失败: {e}"))?;
        save_ledger_atomic(&self.data_dir, &content)?;
        self.dirty = false;
        self.last_saved_ms = now_epoch_ms();
        Ok(())
    }

    pub fn flush_if_dirty(&mut self) {
        if self.dirty {
            let _ = self.flush_now();
        }
    }

    pub fn poll_ai_tokens(&mut self, now_ms: u64, force: bool) {
        if !self.bank.settings.ai_token_enabled {
            self.ai_snapshot = None;
            return;
        }
        if !force && now_ms.saturating_sub(self.last_ai_poll_ms) < 2000 {
            return;
        }
        self.last_ai_poll_ms = now_ms;
        let (today_key, day_start, _, _) = local_date_and_midnight();
        let now_s = (now_ms / 1000) as i64;
        let db_opt = {
            let trimmed = self.bank.settings.cc_switch_db_path.trim();
            if trimmed.is_empty() {
                None
            } else {
                Some(trimmed.to_string())
            }
        };
        let realtime_tail = self.bank.settings.ai_realtime_tail;
        let snap = self
            .ai_engine
            .snapshot(db_opt.as_deref(), Some(day_start), Some(now_s), realtime_tail);

        if snap.available {
            let sens = self.bank.settings.ai_heat_sensitivity.as_str();
            let reaction_on = self.bank.settings.ai_pet_reaction;
            let next_heat = bank_ai_heat_level(
                snap.last_15m.total_tokens,
                snap.last_1h.total_tokens,
                sens,
            );
            let milestone_count = bank_ai_today_milestone_index(snap.today.total_tokens);
            match &self.seen_ai_milestone {
                Some((day, prev_count)) if day == &today_key => {
                    if milestone_count > *prev_count {
                        self.seen_ai_milestone = Some((today_key.clone(), milestone_count));
                        if reaction_on && self.tracking {
                            if let Some(&(_, label)) = AI_TODAY_MILESTONES.get(milestone_count - 1)
                            {
                                let seq = self
                                    .ai_milestone_event
                                    .as_ref()
                                    .map(|e| e.seq + 1)
                                    .unwrap_or(1);
                                self.ai_milestone_event = Some(AiMilestoneEvent {
                                    label: label.to_string(),
                                    seq,
                                });
                            }
                        }
                    }
                }
                _ => {
                    self.seen_ai_milestone = Some((today_key.clone(), milestone_count));
                }
            }

            if reaction_on
                && self.tracking
                && next_heat == "overheat"
                && self.prev_ai_heat != "overheat"
                && now_ms.saturating_sub(self.last_overheat_bubble_ms) >= 15 * 60 * 1000
            {
                self.last_overheat_bubble_ms = now_ms;
                let quote = AI_OVERHEAT_QUOTES[self.overheat_quote_idx % AI_OVERHEAT_QUOTES.len()];
                self.overheat_quote_idx += 1;
                let seq = self
                    .ai_overheat_event
                    .as_ref()
                    .map(|e| e.seq + 1)
                    .unwrap_or(1);
                self.ai_overheat_event = Some(AiOverheatEvent {
                    text: quote.to_string(),
                    seq,
                });
            }
            self.prev_ai_heat = next_heat.to_string();
        }
        self.ai_snapshot = Some(snap);
    }

    /// 1-second authoritative daemon tick driven by Rust thread (zero WebView2 required!).
    pub fn tick_1s(&mut self, idle_ms: u64, sample_locked: bool) {
        let now_ms = now_epoch_ms();
        let (today_key, _, now_hour, now_min) = local_date_and_midnight();
        self.tick_at(idle_ms, sample_locked, now_ms, &today_key, now_hour, now_min);
    }

    /// Deterministic sampling step used by both live background polling and unit tests.
    /// Protects against sleep/hibernate or system clock jumps (>15s forward or backward) by
    /// treating that resume tick as 0s so phantom work time is never accrued.
    pub fn tick_at(
        &mut self,
        idle_ms: u64,
        sample_locked: bool,
        now_ms: u64,
        today_key: &str,
        now_hour: u32,
        now_min: u32,
    ) {
        if self.fatal_error.is_some() {
            return;
        }
        let dt_sec = if now_ms < self.last_tick_ms {
            0.0
        } else {
            let elapsed_ms = now_ms - self.last_tick_ms;
            if elapsed_ms > 15_000 {
                0.0
            } else {
                (elapsed_ms as f64 / 1000.0).clamp(0.0, 3.0)
            }
        };
        self.last_tick_ms = now_ms;

        // Clear expired goal celebration / AI preview
        if self.goal_celebration_until_ms > 0 && now_ms >= self.goal_celebration_until_ms {
            self.goal_celebration.clear();
            self.goal_celebration_until_ms = 0;
        }
        if let Some((_, until)) = &self.ai_preview_heat {
            if now_ms >= *until {
                self.ai_preview_heat = None;
            }
        }

        // Auto-mask timeout when maskMode == 'none'
        let mask_timeout = self.bank.settings.mask_timeout_seconds;
        if self.mask_mode == "none" && (mask_timeout == 30 || mask_timeout == 60) {
            let revealed_at = *self.mask_revealed_at_ms.get_or_insert(now_ms);
            if now_ms.saturating_sub(revealed_at) >= (mask_timeout as u64) * 1000 {
                let target = bank_auto_mask_target(&self.bank.settings);
                self.mask_mode = target.clone();
                self.mask_revealed_at_ms = None;
                let label = if target == "full" { "全遮" } else { "尾数" };
                self.push_notice(format!("已自动恢复隐私遮罩（{label}）"));
            }
        } else {
            self.mask_revealed_at_ms = None;
        }

        // Workstation lock handling
        let lock_mode = self.bank.settings.lock_mode.clone();
        if lock_mode == "manual" || lock_mode == "auto" {
            if sample_locked && !self.is_locked {
                self.is_locked = true;
                self.lock_paused_tracking = self.tracking;
                if self.tracking {
                    self.tracking = false;
                }
                self.flush_if_dirty();
            } else if !sample_locked && self.is_locked {
                self.is_locked = false;
                let should_resume = self.lock_paused_tracking;
                self.lock_paused_tracking = false;
                if should_resume {
                    if lock_mode == "auto" {
                        self.tracking = true;
                        self.push_notice("Windows 已解锁，小鲸自动继续记录（锁屏期间不补算）");
                    } else {
                        self.push_notice("Windows 已解锁，计时仍暂停，确认后请手动继续");
                    }
                }
            }
        } else if self.is_locked {
            self.is_locked = false;
            self.lock_paused_tracking = false;
        }

        let prev_active = self.is_active;
        let prev_idle_ms = self.last_idle_ms;
        self.last_idle_ms = idle_ms;

        let active_now = if self.tracking && !(lock_mode != "off" && self.is_locked) {
            if idle_ms >= 15 * 60 * 1000 {
                self.was_long_idle = true;
            }
            idle_ms < IDLE_LIMIT_MS
        } else {
            false
        };
        if active_now && !prev_active && prev_idle_ms >= IDLE_LIMIT_MS {
            self.welcome_back_until_ms = now_ms + 2200;
        }
        self.is_active = active_now;

        let today_key = today_key.to_string();

        if active_now && dt_sec > 0.0 {
            let next_day = if let Some(existing) = self.bank.days.get(&today_key).cloned() {
                DayRecord {
                    active_seconds: existing.active_seconds + dt_sec,
                    ..existing
                }
            } else if let Some(mut snap) = bank_snapshot_for_date(&self.bank.settings, &today_key) {
                snap.active_seconds = dt_sec;
                snap
            } else {
                DayRecord {
                    active_seconds: dt_sec,
                    calculation_mode: Some(self.bank.settings.calculation_mode.clone()),
                    day_hours: self.bank.settings.day_hours,
                    hourly_rate: 0.0,
                    unconfigured: Some(true),
                    ..Default::default()
                }
            };
            self.bank.days.insert(today_key.clone(), next_day.clone());
            self.dirty = true;

            // Rest reminder
            let remind_min = self.bank.settings.rest_reminder_minutes;
            if matches!(remind_min, 45 | 60 | 90) && now_ms >= self.rest_snooze_until_ms {
                self.rest_seconds += dt_sec;
                if self.rest_seconds >= (remind_min as f64) * 60.0 {
                    self.rest_seconds = 0.0;
                    self.rest_alert = true;
                    self.pet_reminder = Some(PetReminder {
                        kind: "rest".into(),
                        title: "护眼休息提醒".into(),
                        body: format!(
                            "已连续专注 {remind_min} 分钟，起来喝口水、远眺 2 分钟吧！"
                        ),
                    });
                }
            }

            // End-time reminder (within 15m window after endTime)
            if self.end_reminder_day != today_key && !self.signed_off {
                let parts: Vec<&str> = self.bank.settings.end_time.split(':').collect();
                if parts.len() == 2 {
                    if let (Ok(eh), Ok(em)) = (parts[0].parse::<u32>(), parts[1].parse::<u32>()) {
                        if eh < 24 && em < 60 {
                            let cur_min = (now_hour * 60 + now_min) as i32;
                            let end_min = (eh * 60 + em) as i32;
                            let diff = cur_min - end_min;
                            if (0..15).contains(&diff) {
                                self.end_reminder_day = today_key.clone();
                                if self.pet_reminder.is_none() {
                                    self.pet_reminder = Some(PetReminder {
                                        kind: "endTime".into(),
                                        title: format!("到下班点啦（{}）", self.bank.settings.end_time),
                                        body: "今日辛苦了，要现在签章收工吗？".into(),
                                    });
                                }
                            }
                        }
                    }
                }
            }

            // Long idle return greeting
            if self.was_long_idle {
                self.was_long_idle = false;
                self.celebrate_bubble = (
                    "欢迎回来！小鲸一直在等你，继续稳稳推进~".into(),
                    now_ms + 5000,
                );
            }

            // Morning greeting
            if self.morning_greet_day != today_key {
                self.morning_greet_day = today_key.clone();
                let (pd_on, _, pd_label) =
                    bank_payday_countdown(&today_key, self.bank.settings.payday_day);
                self.celebrate_bubble = (
                    bank_morning_greeting(&today_key, if pd_on { Some(&pd_label) } else { None }),
                    now_ms + 6000,
                );
            }

            // Lunch greeting
            if now_hour == 12 && now_min <= 35 && self.lunch_greet_day != today_key {
                self.lunch_greet_day = today_key.clone();
                self.celebrate_bubble = (
                    "到午饭点啦，记得吃顿热乎的再继续！".into(),
                    now_ms + 6000,
                );
            }

            // Late night greeting
            if now_hour >= 21 && self.late_night_greet_day != today_key {
                self.late_night_greet_day = today_key.clone();
                self.celebrate_bubble = (
                    "夜深了还在坚持，小鲸陪你收尾，早点休息哦~".into(),
                    now_ms + 6500,
                );
            }

            // 2h overtime care reminder
            if bank_overtime(&next_day) >= 7200.0 && self.ot2h_reminder_day != today_key {
                self.ot2h_reminder_day = today_key.clone();
                if self.pet_reminder.is_none() {
                    self.pet_reminder = Some(PetReminder {
                        kind: "overtime2h".into(),
                        title: "已连续加班 2 小时".into(),
                        body: "经验涨了不少，但也记得活动肩颈、早点收工！".into(),
                    });
                }
            }

            // Full day milestone (one-time 5.5s transient celebration bubble)
            let pct = bank_progress_percent(Some(&next_day));
            if pct >= 100.0 && self.reached_full_day != today_key {
                self.reached_full_day = today_key.clone();
                self.milestone_seq += 1;
                self.bar_sparkle_seq += 1;
                self.celebrate_bubble = (
                    "今日计划工时已满，进入加班成长模式！".into(),
                    now_ms + 5500,
                );
            }

            // Goal milestone celebration
            let earned = bank_day_amount(&next_day);
            let (unlocked, _, _) = bank_goal_progress(earned, &self.bank.settings.custom_goals);
            let count = unlocked.len();
            match &self.seen_goals {
                Some((d, prev_c)) if d == &today_key => {
                    if count > *prev_c {
                        let g = &unlocked[count - 1];
                        let msg = format!("{}（¥{}），已赚到！", g.name, g.value);
                        self.milestone_seq += 1;
                        self.bar_sparkle_seq += 1;
                        self.goal_celebration = msg.clone();
                        self.goal_celebration_until_ms = now_ms + 6500;
                        self.celebrate_bubble = (msg, now_ms + 6500);
                    }
                    self.seen_goals = Some((today_key.clone(), count));
                }
                _ => {
                    self.seen_goals = Some((today_key.clone(), count));
                }
            }

            // Career level-up celebration
            let style = self.bank.settings.title_style.as_deref().unwrap_or("growth");
            let career = bank_career_profile(&self.bank.days, style);
            if let Some(prev_lvl) = self.seen_level {
                if career.level > prev_lvl {
                    let seq = self
                        .level_up_event
                        .as_ref()
                        .map(|e| e.seq + 1)
                        .unwrap_or(1);
                    self.level_up_event = Some(LevelUpEvent {
                        level: career.level,
                        title: career.title,
                        seq,
                    });
                    self.bar_sparkle_seq += 1;
                }
            }
            self.seen_level = Some(career.level);
        }

        // Focus sprint completion
        if let Some(ends_at) = self.sprint_ends_at_ms {
            if now_ms >= ends_at {
                self.sprint_ends_at_ms = None;
                self.sprints_today += 1;
                self.milestone_seq += 1;
                self.bar_sparkle_seq += 1;
                self.celebrate_bubble = (
                    "专注冲刺完成！站起来喝口水放松 5 分钟吧！".into(),
                    now_ms + 6500,
                );
                self.push_notice("恭喜完成一轮专注冲刺！");
            }
        }

        // Refresh AI tokens every 2s (0.04ms stat short-circuit when idle, <1s live tail when active!)
        self.poll_ai_tokens(now_ms, false);

        // Periodic 60-second atomic ledger flush when dirty
        if self.dirty && now_ms.saturating_sub(self.last_saved_ms) >= LEDGER_FLUSH_INTERVAL_MS {
            let _ = self.flush_now();
        }
    }

    pub fn update_settings_patch(&mut self, patch: Value) -> Result<(), String> {
        let mut settings_val = serde_json::to_value(&self.bank.settings)
            .map_err(|e| format!("序列化设置失败: {e}"))?;
        if let (Some(dst), Some(src)) = (settings_val.as_object_mut(), patch.as_object()) {
            for (k, v) in src {
                if (v.is_null() && matches!(k.as_str(), "petX" | "petY" | "paydayDay" | "petPoseMode"))
                    || (k.as_str() == "petPoseMode" && v.as_str() == Some("auto"))
                {
                    dst.remove(k);
                } else {
                    dst.insert(k.clone(), v.clone());
                }
            }
        }
        let next_settings: BankSettings = serde_json::from_value(settings_val)
            .map_err(|e| format!("应用设置补丁失败: {e}"))?;

        if let Some(mm) = patch.get("maskMode").and_then(|v| v.as_str()) {
            if matches!(mm, "full" | "partial" | "none") {
                self.mask_mode = mm.to_string();
                self.mask_revealed_at_ms = if mm == "none" { Some(now_epoch_ms()) } else { None };
            }
        }

        self.bank.settings = next_settings;

        // If today was unconfigured and settings now resolve a valid snapshot, upgrade today's record
        let (today_key, _, _, _) = local_date_and_midnight();
        if let Some(existing) = self.bank.days.get(&today_key).cloned() {
            if existing.unconfigured.unwrap_or(false) {
                if let Some(mut snap) = bank_snapshot_for_date(&self.bank.settings, &today_key) {
                    snap.active_seconds = existing.active_seconds;
                    snap.manual_entries = existing.manual_entries;
                    snap.manual_only = existing.manual_only;
                    snap.unconfigured = Some(false);
                    self.bank.days.insert(today_key, snap);
                }
            }
        }

        // Refresh AI tokens immediately if AI settings changed
        if patch.get("aiTokenEnabled").is_some()
            || patch.get("ccSwitchDbPath").is_some()
            || patch.get("aiRealtimeTail").is_some()
        {
            self.poll_ai_tokens(now_epoch_ms(), true);
        }

        self.dirty = true;
        self.flush_now()
    }

    pub fn apply_action(&mut self, action: &str, payload: Option<Value>) -> Result<(), String> {
        let now_ms = now_epoch_ms();
        let (today_key, _, _, _) = local_date_and_midnight();

        match action {
            "cycle-mask" => {
                self.mask_mode = bank_next_mask_mode(&self.mask_mode);
                self.mask_revealed_at_ms = if self.mask_mode == "none" {
                    Some(now_ms)
                } else {
                    None
                };
            }
            "toggle-tracking" => {
                if self.is_locked && self.bank.settings.lock_mode != "off" {
                    self.push_notice("Windows 处于锁屏状态，解锁后再开始记录");
                } else {
                    self.tracking = !self.tracking;
                    if self.tracking {
                        self.signed_off = false;
                    }
                }
            }
            "sign-off" => {
                self.tracking = false;
                self.signed_off = true;
                self.pet_reminder = None;
                self.open_receipt_seq += 1;
                self.celebrate_bubble = ("今日已收工签章，辛苦啦！".into(), now_ms + 6000);
                let next_count = self.bank.settings.sign_off_count.unwrap_or(0) + 1;
                self.bank.settings.sign_off_count = Some(next_count);
                self.dirty = true;
                let _ = self.flush_now();
            }
            "cycle-skin" => {
                let mut order = vec![
                    "default",
                    "warm-assistant",
                    "armored-whale",
                    "cyber-whale",
                    "mecha-whale",
                ];
                if self.has_custom_skin {
                    order.push("custom");
                }
                let cur = self.bank.settings.pet_skin.as_str();
                let idx = order.iter().position(|&s| s == cur).unwrap_or(0);
                let next = order[(idx + 1) % order.len()];
                self.bank.settings.pet_skin = next.to_string();
                self.dirty = true;
                let _ = self.flush_now();
                self.push_notice(format!("桌宠皮肤已切换：{}", skin_label(next)));
            }
            "cycle-mini" => {
                let next = bank_next_mini_mode(&bank_mini_mode(&self.bank.settings));
                self.bank.settings.mini_mode = next.clone();
                self.bank.settings.mini_info = next != "hidden";
                self.dirty = true;
                let _ = self.flush_now();
            }
            "cycle-scale" => {
                let next = bank_next_pet_scale(bank_pet_scale(&self.bank.settings));
                self.bank.settings.pet_scale = Some(next);
                self.dirty = true;
                let _ = self.flush_now();
                self.push_notice(format!("桌宠尺寸已切至 {}%", (next * 100.0).round() as u32));
            }
            "toggle-edge-hide" => {
                let next = !self.bank.settings.pet_edge_hide.unwrap_or(false);
                self.bank.settings.pet_edge_hide = Some(next);
                self.dirty = true;
                let _ = self.flush_now();
                self.push_notice(if next {
                    "已开启贴边半藏（拖到屏幕左右边缘生效）"
                } else {
                    "已关闭贴边半藏"
                });
            }
            "rest-ack" => {
                self.rest_alert = false;
                self.pet_reminder = None;
                self.rest_seconds = 0.0;
                let next_c = self.bank.settings.rest_ack_count.unwrap_or(0) + 1;
                self.bank.settings.rest_ack_count = Some(next_c);
                self.celebrate_bubble = ("眼睛休息一下，干劲更足！".into(), now_ms + 3500);
                self.dirty = true;
                let _ = self.flush_now();
            }
            "rest-snooze" => {
                self.rest_alert = false;
                self.pet_reminder = None;
                self.rest_snooze_until_ms = now_ms + 10 * 60 * 1000;
                self.celebrate_bubble = ("好的，10 分钟后再提醒你喝水~".into(), now_ms + 3200);
            }
            "end-signoff" => {
                self.pet_reminder = None;
                self.tracking = false;
                self.signed_off = true;
                self.open_receipt_seq += 1;
                let next_c = self.bank.settings.sign_off_count.unwrap_or(0) + 1;
                self.bank.settings.sign_off_count = Some(next_c);
                self.dirty = true;
                let _ = self.flush_now();
            }
            "dismiss-reminder" => {
                self.pet_reminder = None;
            }
            "start-sprint-25" | "start-sprint-45" => {
                let mins: u64 = if action == "start-sprint-45" { 45 } else { 25 };
                self.sprint_ends_at_ms = Some(now_ms + mins * 60 * 1000);
                self.tracking = true;
                self.signed_off = false;
                self.celebrate_bubble = (
                    format!("{mins} 分钟专注冲刺开始，加油！"),
                    now_ms + 3500,
                );
                self.push_notice(format!("已开启 {mins} 分钟专注冲刺"));
            }
            "stop-sprint" => {
                self.sprint_ends_at_ms = None;
                self.push_notice("已结束当前专注冲刺");
            }
            "refresh-ai" => {
                self.poll_ai_tokens(now_ms, true);
            }
            "add-manual-note" => {
                if let Some(p) = payload {
                    let mins = p
                        .get("minutes")
                        .and_then(|v| v.as_f64())
                        .unwrap_or(0.0)
                        .clamp(0.0, 1440.0);
                    let text = p
                        .get("note")
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .trim()
                        .to_string();
                    if !text.is_empty() {
                        let now_local = Local::now();
                        let time_str = now_local.format("%H:%M").to_string();
                        let mut day = self.bank.days.get(&today_key).cloned().unwrap_or_else(|| {
                            let mut base = bank_snapshot_for_date(&self.bank.settings, &today_key)
                                .unwrap_or_else(|| DayRecord {
                                    calculation_mode: Some(
                                        self.bank.settings.calculation_mode.clone(),
                                    ),
                                    day_hours: self.bank.settings.day_hours,
                                    hourly_rate: if self.bank.settings.calculation_mode == "days" {
                                        0.0
                                    } else {
                                        self.bank.settings.salary
                                            / self.bank.settings.month_hours.max(1.0)
                                    },
                                    ..Default::default()
                                });
                            base.manual_only = Some(true);
                            base
                        });
                        let mut entries = day.manual_entries.unwrap_or_default();
                        entries.push(ManualEntry {
                            id: Some(now_ms.to_string()),
                            time: Some(time_str),
                            minutes: mins,
                            note: text,
                            extra: Map::new(),
                        });
                        day.manual_entries = Some(entries);
                        self.bank.days.insert(today_key, day);
                        self.dirty = true;
                        let _ = self.flush_now();
                        self.push_notice("已记入手动备注（不虚增活跃工时与金额）");
                    }
                }
            }
            "remove-manual-note" => {
                if let Some(p) = payload {
                    let note_id = p.get("id").and_then(|v| v.as_str());
                    let idx = p.get("idx").and_then(|v| v.as_u64()).map(|v| v as usize);
                    if let Some(day) = self.bank.days.get_mut(&today_key) {
                        if let Some(entries) = day.manual_entries.as_mut() {
                            if let Some(id) = note_id {
                                entries.retain(|e| e.id.as_deref() != Some(id));
                            } else if let Some(i) = idx {
                                if i < entries.len() {
                                    entries.remove(i);
                                }
                            }
                            self.dirty = true;
                            let _ = self.flush_now();
                        }
                    }
                }
            }
            "add-comp-leave" => {
                if let Some(p) = payload {
                    let days = p.get("days").and_then(|v| v.as_f64()).unwrap_or(0.0);
                    let note = p
                        .get("note")
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .trim()
                        .to_string();
                    if days > 0.0 {
                        self.bank.comp_leave_entries.push(CompLeaveEntry {
                            id: format!("{now_ms}-{}", self.bank.comp_leave_entries.len()),
                            date: today_key,
                            days,
                            note,
                        });
                        self.dirty = true;
                        let _ = self.flush_now();
                        self.push_notice(format!("已核销调休 {days} 天"));
                    }
                }
            }
            "remove-comp-leave" => {
                if let Some(id) = payload
                    .as_ref()
                    .and_then(|p| p.get("id"))
                    .and_then(|v| v.as_str())
                {
                    self.bank.comp_leave_entries.retain(|e| e.id != id);
                    self.dirty = true;
                    let _ = self.flush_now();
                    self.push_notice("已撤销该条调休核销");
                }
            }
            "import-ledger" => {
                if let Some(p) = payload {
                    let mode = p.get("mode").and_then(|v| v.as_str()).unwrap_or("merge");
                    let raw = p.get("raw").and_then(|v| v.as_str()).unwrap_or("");
                    let incoming: WorkBank = serde_json::from_str(raw)
                        .map_err(|e| format!("解析导入账本失败: {e}"))?;
                    let (merged, added, updated) = bank_merge_ledgers(&self.bank, incoming, mode);
                    self.bank = merged;
                    self.mask_mode = bank_default_mask_mode(&self.bank.settings);
                    self.seen_goals = None;
                    self.dirty = true;
                    self.flush_now()?;
                    if mode == "replace" {
                        self.push_notice(format!(
                            "已覆盖恢复账本（共 {added} 天记录，原账本已留 .bak 备份）"
                        ));
                    } else {
                        self.push_notice(format!("智能合并完成：新增 {added} 天，更新 {updated} 天"));
                    }
                }
            }
            other => {
                if let Some(skin) = other.strip_prefix("set-skin:") {
                    if matches!(
                        skin,
                        "default"
                            | "warm-assistant"
                            | "armored-whale"
                            | "cyber-whale"
                            | "mecha-whale"
                            | "custom"
                    ) {
                        self.bank.settings.pet_skin = skin.to_string();
                        self.dirty = true;
                        let _ = self.flush_now();
                        self.push_notice(format!("桌宠皮肤已切换：{}", skin_label(skin)));
                    }
                } else if let Some(theme) = other.strip_prefix("set-theme:") {
                    if matches!(theme, "deep" | "cream" | "glass") {
                        self.bank.settings.theme = theme.to_string();
                        self.bank.settings.auto_theme_by_time = false;
                        self.dirty = true;
                        let _ = self.flush_now();
                        self.push_notice(format!("界面主题已切换：{}", theme_label(theme)));
                    }
                } else if let Some(scale_s) = other.strip_prefix("set-scale:") {
                    if let Ok(v) = scale_s.parse::<f64>() {
                        if (v - 0.8).abs() < 0.05 || (v - 1.0).abs() < 0.05 || (v - 1.25).abs() < 0.05
                        {
                            self.bank.settings.pet_scale = Some(v);
                            self.dirty = true;
                            let _ = self.flush_now();
                            self.push_notice(format!("桌宠尺寸已切至 {}%", (v * 100.0).round() as u32));
                        }
                    }
                } else if let Some(m) = other.strip_prefix("set-mini:") {
                    if matches!(m, "always" | "hover" | "hidden") {
                        self.bank.settings.mini_mode = m.to_string();
                        self.bank.settings.mini_info = m != "hidden";
                        self.dirty = true;
                        let _ = self.flush_now();
                    }
                } else if let Some(heat) = other.strip_prefix("preview-ai-heat:") {
                    if matches!(heat, "sprint" | "overheat") {
                        self.ai_preview_heat = Some((heat.to_string(), now_ms + 8000));
                        let label = if heat == "overheat" { "过载" } else { "高燃" };
                        self.push_notice(format!("桌宠正在预览 AI {label} 姿态（8 秒后自动恢复）"));
                    }
                } else if let Some(coords) = other.strip_prefix("pet-moved:") {
                    let parts: Vec<&str> = coords.split(',').collect();
                    if parts.len() == 2 {
                        if let (Ok(x), Ok(y)) = (parts[0].parse::<i32>(), parts[1].parse::<i32>()) {
                            if x > -16_000 && y > -16_000 {
                                self.bank.settings.pet_x = Some(x);
                                self.bank.settings.pet_y = Some(y);
                                self.dirty = true;
                                let _ = self.flush_now();
                            }
                        }
                    }
                } else if let Some(pose_mode) = other.strip_prefix("set-pose-mode:") {
                    if matches!(
                        pose_mode,
                        "auto"
                            | "working"
                            | "chill"
                            | "coffee"
                            | "night"
                            | "nap"
                            | "snack"
                            | "character"
                            | "celebrate"
                            | "fight"
                    ) {
                        self.bank.settings.pet_pose_mode = if pose_mode == "auto" {
                            None
                        } else {
                            Some(pose_mode.to_string())
                        };
                        self.dirty = true;
                        let _ = self.flush_now();
                        self.push_notice(format!("桌宠姿态模式：{}", pose_mode_label(pose_mode)));
                    }
                } else if let Some(mask) = other.strip_prefix("set-mask:") {
                    if matches!(mask, "full" | "partial" | "none") {
                        self.mask_mode = mask.to_string();
                        self.mask_revealed_at_ms =
                            if mask == "none" { Some(now_ms) } else { None };
                    }
                }
            }
        }
        Ok(())
    }

    pub fn frontend_state(&self) -> EngineFrontendState {
        let now_ms = now_epoch_ms();
        EngineFrontendState {
            bank: self.bank.clone(),
            ledger_path: self.ledger_path.clone(),
            from_backup: self.from_backup,
            fatal_error: self.fatal_error.clone(),
            tracking: self.tracking,
            is_active: self.is_active,
            is_locked: self.is_locked,
            signed_off: self.signed_off,
            mask_mode: self.mask_mode.clone(),
            pet_visible: self.pet_visible,
            rest_seconds: self.rest_seconds,
            rest_alert: self.rest_alert,
            pet_reminder: self.pet_reminder.clone(),
            sprint_ends_at: self.sprint_ends_at_ms,
            sprints_today: self.sprints_today,
            ai_snapshot: self.ai_snapshot.clone(),
            ai_preview_heat: self
                .ai_preview_heat
                .as_ref()
                .filter(|(_, until)| *until > now_ms)
                .map(|(h, _)| h.clone()),
            goal_celebration: self.goal_celebration.clone(),
            status_notice: self.status_notice.clone(),
            status_notice_seq: self.status_notice_seq,
            bar_sparkle_seq: self.bar_sparkle_seq,
            open_receipt_seq: self.open_receipt_seq,
            now_ms,
        }
    }

    pub fn pet_render_state(&self) -> PetRenderState {
        let now_ms = now_epoch_ms();
        let (today_key, _, now_hour, now_min) = local_date_and_midnight();
        let month_key = &today_key[0..7];
        let day = self.bank.days.get(&today_key);
        let earned = day.map(bank_day_amount).unwrap_or(0.0);
        let pct = bank_progress_percent(day);
        let overtime_sec = day.map(bank_overtime).unwrap_or(0.0);
        let overtime_mode = bank_is_overtime_mode(day, self.is_active);
        let lock_mode = self.bank.settings.lock_mode.as_str();
        let style = self.bank.settings.title_style.as_deref().unwrap_or("growth");
        let career = bank_career_profile(&self.bank.days, style);
        let season_tier_name = bank_season_tier_name(&self.bank.days, month_key);
        let (_, today_ot_exp, today_exp) = bank_day_exp(day);
        let diligence = bank_diligence_percentile(overtime_sec);
        let (_, next_goal, remaining_to_next) =
            bank_goal_progress(earned, &self.bank.settings.custom_goals);

        let sprint_rem_sec = self
            .sprint_ends_at_ms
            .map(|end| end.saturating_sub(now_ms).div_ceil(1000))
            .unwrap_or(0);
        let sprint_active = self.sprint_ends_at_ms.is_some() && sprint_rem_sec > 0;
        let sprint_remaining_text = if sprint_active {
            format!("{:02}:{:02}", sprint_rem_sec / 60, sprint_rem_sec % 60)
        } else {
            String::new()
        };

        let (payday_enabled, is_payday, payday_label) =
            bank_payday_countdown(&today_key, self.bank.settings.payday_day);

        let mini_mode = bank_mini_mode(&self.bank.settings);
        let ai_on = self.bank.settings.ai_token_enabled;
        let ai_reaction_on = self.bank.settings.ai_pet_reaction;
        let ai_auto_armor_on = self.bank.settings.ai_auto_armor;
        let ai_sens = self.bank.settings.ai_heat_sensitivity.as_str();
        let ai_avail = ai_on && self.ai_snapshot.as_ref().map(|s| s.available).unwrap_or(false);

        let (ai_today_text, ai_last1h_text, ai_last15m_text) =
            if let (true, Some(snap)) = (ai_avail, &self.ai_snapshot) {
                (
                    bank_format_tokens(snap.today.total_tokens),
                    bank_format_tokens(snap.last_1h.total_tokens),
                    bank_format_tokens(snap.last_15m.total_tokens),
                )
            } else {
                (String::new(), String::new(), String::new())
            };

        let preview_active = self
            .ai_preview_heat
            .as_ref()
            .map(|(_, until)| *until > now_ms)
            .unwrap_or(false);
        let ai_heat_level = if preview_active {
            self.ai_preview_heat
                .as_ref()
                .map(|(h, _)| h.clone())
                .unwrap_or_else(|| "calm".into())
        } else if let (true, Some(snap)) = (ai_avail, &self.ai_snapshot) {
            bank_ai_heat_level(
                snap.last_15m.total_tokens,
                snap.last_1h.total_tokens,
                ai_sens,
            )
            .to_string()
        } else {
            "calm".into()
        };

        let base_skin = self.bank.settings.pet_skin.as_str();
        let pose_mode = self
            .bank
            .settings
            .pet_pose_mode
            .as_deref()
            .filter(|m| {
                matches!(
                    *m,
                    "working"
                        | "chill"
                        | "coffee"
                        | "night"
                        | "nap"
                        | "snack"
                        | "character"
                        | "celebrate"
                        | "fight"
                )
            })
            .unwrap_or("auto");

        let ambient_slot = (now_ms / (5 * 60 * 1000)) % 6;
        let now_mins = now_hour * 60 + now_min;
        let is_morning_start = (8 * 60..10 * 60 + 30).contains(&now_mins);
        let is_lunch_meal = (12 * 60..12 * 60 + 30).contains(&now_mins);
        let is_midday_siesta = (12 * 60 + 30..13 * 60 + 30).contains(&now_mins);
        let is_afternoon_tea = (14 * 60 + 30..16 * 60 + 30).contains(&now_mins);
        let is_evening_calm = (18 * 60..21 * 60).contains(&now_mins);
        let is_late_night = now_hour >= 21 || now_hour < 5;
        let is_rest_reminder = self
            .pet_reminder
            .as_ref()
            .map(|r| r.kind == "rest")
            .unwrap_or(false);

        let base_pose = if pose_mode != "auto" {
            pose_mode
        } else if self.is_locked && lock_mode != "off" {
            "nap"
        } else if !self.tracking {
            if self.signed_off {
                "celebrate"
            } else {
                "nap"
            }
        } else if sprint_active {
            "fight"
        } else if is_rest_reminder {
            "coffee"
        } else if self.welcome_back_until_ms > now_ms {
            "wave"
        } else if !self.is_active {
            if self.last_idle_ms >= 180_000 || is_midday_siesta {
                "nap"
            } else if is_lunch_meal {
                "snack"
            } else if is_late_night {
                "night"
            } else {
                "wave"
            }
        } else if is_late_night {
            match ambient_slot {
                0 | 2 | 4 => "night",
                1 | 3 => "chill",
                _ => "working",
            }
        } else if is_lunch_meal {
            match ambient_slot {
                0 | 2 | 4 => "snack",
                1 | 3 => "chill",
                _ => "coffee",
            }
        } else if is_midday_siesta {
            match ambient_slot {
                0 | 2 | 4 => "nap",
                1 | 3 => "chill",
                _ => "coffee",
            }
        } else if is_morning_start {
            match ambient_slot {
                0 | 2 | 4 => "working",
                1 | 3 => "chill",
                _ => "coffee",
            }
        } else if is_afternoon_tea {
            match ambient_slot {
                0 | 3 => "working",
                1 | 4 => "chill",
                2 => "coffee",
                _ => {
                    if is_payday && pct < 100.0 {
                        "celebrate"
                    } else {
                        "character"
                    }
                }
            }
        } else if is_evening_calm {
            match ambient_slot {
                0 | 2 | 4 => "working",
                _ => "chill",
            }
        } else {
            match ambient_slot {
                0 | 2 | 4 => "working",
                1 | 3 => "chill",
                _ => {
                    if is_payday && pct < 100.0 {
                        "celebrate"
                    } else {
                        "character"
                    }
                }
            }
        };

        let allow_ai_pose = preview_active
            || (pose_mode == "auto"
                && self.is_active
                && self.tracking
                && !(self.is_locked && lock_mode != "off")
                && !sprint_active
                && !(is_payday && !overtime_mode));

        let (effective_skin, effective_pose) = bank_resolve_ai_pet_visual(
            base_skin,
            base_pose,
            &ai_heat_level,
            preview_active || ai_reaction_on,
            ai_auto_armor_on,
            allow_ai_pose,
        );

        // Pure transient event bubble only (never blocks desktop space permanently;
        // steady status lives in the bottom mini pill & hover summary card).
        let bubble = if self.celebrate_bubble.1 > now_ms && !self.celebrate_bubble.0.is_empty() {
            self.celebrate_bubble.0.clone()
        } else {
            String::new()
        };

        let next_goal_text = if let Some(ng) = next_goal {
            format!(
                "下个目标：{}（差 {}）",
                ng.name,
                bank_format_money(remaining_to_next, 2, &self.mask_mode)
            )
        } else {
            "今日所有里程碑均已达成！".into()
        };

        let progress_glow = match self.bank.settings.progress_glow.as_deref() {
            Some("aurora") => "aurora",
            Some("nebula") => "nebula",
            Some("crimson") => "crimson",
            _ => "ocean",
        };

        PetRenderState {
            visible: self.pet_visible,
            on_top: self.bank.settings.pet_on_top,
            money_text: bank_format_money(earned, 2, &self.mask_mode),
            mask_mode: self.mask_mode.clone(),
            active_text: bank_format_duration(day.map(|d| d.active_seconds).unwrap_or(0.0)),
            overtime_text: bank_format_duration(overtime_sec),
            progress: pct.round().clamp(0.0, 100.0) as u32,
            active: self.is_active,
            tracking: self.tracking,
            overtime: overtime_mode,
            locked: self.is_locked && lock_mode != "off",
            motion: self.bank.settings.motion,
            pose: effective_pose,
            skin: effective_skin,
            base_skin: base_skin.to_string(),
            has_custom_skin: self.has_custom_skin,
            mini_mode,
            pet_scale: bank_pet_scale(&self.bank.settings),
            pet_edge_hide: self.bank.settings.pet_edge_hide.unwrap_or(false),
            pet_pose_mode: pose_mode.to_string(),
            bubble,
            theme: bank_resolve_effective_theme(&self.bank.settings, now_hour, now_min),
            countdown_text: format_end_countdown(&self.bank.settings.end_time, self.tracking),
            payday_text: if payday_enabled {
                payday_label
            } else {
                String::new()
            },
            is_payday,
            next_goal_text,
            today_exp_text: format!("+{today_exp:.2} EXP"),
            exp_whole_count: today_ot_exp.floor().max(0.0) as u64,
            level: career.level,
            level_title: career.title,
            next_level: career.next_level,
            next_level_title: career.next_title,
            level_progress: career.percent.round() as u32,
            remaining_exp_text: format!("{:.1} EXP", career.remaining_exp),
            diligence,
            season_tier_name,
            progress_glow: progress_glow.to_string(),
            sprint_active,
            sprint_remaining_text,
            ai_today_text,
            ai_last1h_text,
            ai_last15m_text,
            ai_heat_level,
            ai_pet_reaction: preview_active || ai_reaction_on,
            ai_preview_active: preview_active,
            ai_milestone_event: self.ai_milestone_event.clone(),
            ai_overheat_event: self.ai_overheat_event.clone(),
            pet_reminder: self.pet_reminder.clone(),
            milestone_seq: self.milestone_seq,
            level_up_event: self.level_up_event.clone(),
            pet_x: self.bank.settings.pet_x,
            pet_y: self.bank.settings.pet_y,
        }
    }
}

fn skin_label(id: &str) -> &'static str {
    match id {
        "warm-assistant" => "暖色伪装",
        "armored-whale" => "紫翼伪装",
        "cyber-whale" => "星核机能",
        "mecha-whale" => "重装机甲",
        "custom" => "自定义图片",
        _ => "默认小鲸",
    }
}

fn theme_label(id: &str) -> &'static str {
    match id {
        "cream" => "围裙纸",
        "glass" => "海雾玻璃",
        _ => "深海存折",
    }
}

fn pose_mode_label(id: &str) -> &'static str {
    match id {
        "working" => "锁定 · 专注工作",
        "chill" => "锁定 · 听歌心流",
        "coffee" => "锁定 · 咖啡小憩",
        "night" => "锁定 · 深夜提灯",
        "nap" => "锁定 · 午休打盹",
        "snack" => "锁定 · 吃小鱼干",
        "character" => "锁定 · 日常待机",
        "celebrate" => "锁定 · 开心庆祝",
        "fight" => "锁定 · 元气冲刺",
        _ => "自动编排",
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn golden_equivalence_with_bank_core_ts() {
        // 1. Hours mode & Days mode snapshots
        let mut settings = BankSettings::default();
        settings.salary = 22000.0;
        settings.month_hours = 176.0;
        settings.day_hours = 8.0;
        let snap_h = bank_snapshot_for_date(&settings, "2026-12-15").unwrap();
        assert!((snap_h.hourly_rate - 125.0).abs() < 1e-9);
        assert_eq!(snap_h.day_hours, 8.0);

        // Overtime caps salary at plan hours
        let mut day = snap_h;
        day.active_seconds = 10.0 * 3600.0; // 10h active, 8h plan => 2h overtime
        assert!((bank_day_amount(&day) - 1000.0).abs() < 1e-9);
        assert!((bank_overtime(&day) - 7200.0).abs() < 1e-9);
        let (reg_exp, ot_exp, tot_exp) = bank_day_exp(Some(&day));
        assert!((reg_exp - 200.0).abs() < 1e-9); // 8 * 25
        assert!((ot_exp - 200.0).abs() < 1e-9); // 2 * 100
        assert!((tot_exp - 400.0).abs() < 1e-9);

        // Days mode: auto calendar paid days (2026-12 has 23 Mon-Fri weekdays) + explicit override
        settings.calculation_mode = "days".into();
        let snap_auto = bank_snapshot_for_date(&settings, "2026-12-15").unwrap();
        assert_eq!(snap_auto.paid_days, Some(23.0));
        assert!((snap_auto.daily_amount.unwrap() - (22000.0 / 23.0)).abs() < 1e-9);

        settings.paid_days_by_month.insert("2026-12".into(), 22.0);
        settings.day_overrides.insert("2026-12-19".into(), 6.0);
        let snap_d = bank_snapshot_for_date(&settings, "2026-12-19").unwrap();
        assert!((snap_d.daily_amount.unwrap() - 1000.0).abs() < 1e-9);
        assert!((snap_d.hourly_rate - (1000.0 / 6.0)).abs() < 1e-9);

        // 2. Career & Season & Diligence
        let mut days = BTreeMap::new();
        days.insert("2026-12-15".into(), day.clone());
        let career_g = bank_career_profile(&days, "growth");
        assert_eq!(career_g.level, 2);
        assert_eq!(career_g.title, "积跬步");
        let career_a = bank_career_profile(&days, "audit");
        assert_eq!(career_a.title, "抽凭能手");
        assert_eq!(bank_diligence_percentile(7200.0), 92);
        assert_eq!(bank_diligence_percentile(2700.0), 77); // midpoint between 1800->72 and 3600->82

        // 3. Money masking & Token formatting
        assert_eq!(bank_format_money(1234.56, 2, "full"), "¥ ****");
        assert_eq!(bank_format_money(1234.56, 2, "partial"), "¥ …34.56");
        assert_eq!(bank_format_money(5.1, 2, "partial"), "¥ …05.10");
        assert_eq!(bank_format_money(1234.56, 2, "none"), "¥ 1234.56");
        assert_eq!(bank_format_tokens(15_200_000), "15.2M");
        assert_eq!(bank_format_tokens(1_250_000_000), "1.25B");

        // 4. Dual-window AI heat & 2-stage auto-armor
        assert_eq!(bank_ai_heat_level(16_000_000, 0, "standard"), "sprint");
        assert_eq!(bank_ai_heat_level(0, 95_000_000, "standard"), "overheat");
        assert_eq!(
            bank_resolve_ai_pet_visual("default", "working", "sprint", true, true, true),
            ("cyber-whale".into(), "ai-busy".into())
        );
        assert_eq!(
            bank_resolve_ai_pet_visual("default", "working", "overheat", true, true, true),
            ("mecha-whale".into(), "ai-overheat".into())
        );
        assert_eq!(
            bank_resolve_ai_pet_visual("cyber-whale", "working", "overheat", true, true, true),
            ("cyber-whale".into(), "ai-overheat".into())
        );

        // 5. Day/Night auto-theme
        settings.auto_theme_by_time = true;
        assert_eq!(bank_resolve_effective_theme(&settings, 9, 30), "cream");
        assert_eq!(bank_resolve_effective_theme(&settings, 18, 29), "cream");
        assert_eq!(bank_resolve_effective_theme(&settings, 18, 30), "deep");
        assert_eq!(bank_resolve_effective_theme(&settings, 7, 59), "deep");

        // 6. Unknown JSON fields preserved through round-trip!
        let raw_json = r#"{"version":1,"settings":{"salary":18000,"futureFlag":42},"days":{"2026-12-15":{"activeSeconds":3600,"hourlyRate":100,"dayHours":8,"customTag":"keep"}},"extraRoot":true}"#;
        let parsed: WorkBank = serde_json::from_str(raw_json).unwrap();
        let dumped = serde_json::to_string(&parsed).unwrap();
        assert!(dumped.contains("\"futureFlag\":42"));
        assert!(dumped.contains("\"customTag\":\"keep\""));
        assert!(dumped.contains("\"extraRoot\":true"));
    }

    #[test]
    fn atomic_save_creates_backup_and_no_leftover_tmp() {
        let dir = std::env::temp_dir().join(format!("whalepulse_atomic_{}", now_epoch_ms()));
        let _ = fs::remove_dir_all(&dir);
        save_ledger_atomic(&dir, r#"{"version":1,"days":{}}"#).unwrap();
        assert!(dir.join("workbank.json").exists());
        assert!(!dir.join("workbank.json.tmp").exists());

        save_ledger_atomic(&dir, r#"{"version":2,"days":{}}"#).unwrap();
        assert!(dir.join("workbank.json.bak").exists());
        let main_txt = fs::read_to_string(dir.join("workbank.json")).unwrap();
        let bak_txt = fs::read_to_string(dir.join("workbank.json.bak")).unwrap();
        assert!(main_txt.contains("\"version\":2"));
        assert!(bak_txt.contains("\"version\":1"));
        assert!(!dir.join("workbank.json.tmp").exists());
        let _ = fs::remove_dir_all(&dir);
    }

    fn make_test_engine(dir: &Path, initial_json: Option<&str>) -> WorkBankEngine {
        let _ = fs::remove_dir_all(dir);
        fs::create_dir_all(dir).unwrap();
        let mut eng = WorkBankEngine::init(
            dir.to_path_buf(),
            initial_json.map(|s| s.to_string()),
            false,
            None,
            false,
        );
        eng.bank.settings.ai_token_enabled = false;
        eng.tracking = true;
        eng
    }

    #[test]
    fn midnight_rollover_preserves_yesterday_snapshot_and_creates_new_day() {
        let dir = std::env::temp_dir().join(format!("whalepulse_midnight_{}", now_epoch_ms()));
        let mut eng = make_test_engine(&dir, None);
        eng.bank.settings.salary = 17_400.0;
        eng.bank.settings.month_hours = 174.0; // 100/h
        eng.bank.settings.day_hours = 8.0;
        eng.last_tick_ms = 1_000_000;

        // Tick on 2026-12-15 at 23:59
        eng.tick_at(0, false, 1_001_000, "2026-12-15", 23, 59);
        eng.tick_at(0, false, 1_002_000, "2026-12-15", 23, 59);
        let yday = eng.bank.days.get("2026-12-15").unwrap().clone();
        assert!((yday.active_seconds - 2.0).abs() < 1e-6);
        assert!((yday.hourly_rate - 100.0).abs() < 1e-6);

        // Salary raised before midnight rollover; yesterday snapshot MUST stay immutable!
        eng.bank.settings.salary = 34_800.0; // 200/h

        // Cross midnight into 2026-12-16 00:00
        eng.tick_at(0, false, 1_003_000, "2026-12-16", 0, 0);
        let yday_after = eng.bank.days.get("2026-12-15").unwrap();
        let today = eng.bank.days.get("2026-12-16").unwrap();
        assert!((yday_after.active_seconds - 2.0).abs() < 1e-6);
        assert!((yday_after.hourly_rate - 100.0).abs() < 1e-6);
        assert!((today.active_seconds - 1.0).abs() < 1e-6);
        assert!((today.hourly_rate - 200.0).abs() < 1e-6);

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn sleep_jump_and_clock_rollback_never_accrue_phantom_seconds() {
        let dir = std::env::temp_dir().join(format!("whalepulse_sleep_{}", now_epoch_ms()));
        let mut eng = make_test_engine(&dir, None);
        eng.last_tick_ms = 2_000_000;

        // Normal 1s tick accrues 1.0s
        eng.tick_at(0, false, 2_001_000, "2026-12-16", 10, 0);
        assert!((eng.bank.days["2026-12-16"].active_seconds - 1.0).abs() < 1e-6);

        // 3-hour sleep/hibernate jump (+10,800,000 ms) must accrue 0.0s!
        eng.tick_at(0, false, 2_001_000 + 10_800_000, "2026-12-16", 13, 0);
        assert!((eng.bank.days["2026-12-16"].active_seconds - 1.0).abs() < 1e-6);

        // System clock rollback (-60s) must accrue 0.0s!
        eng.tick_at(0, false, 2_001_000 + 10_740_000, "2026-12-16", 12, 59);
        assert!((eng.bank.days["2026-12-16"].active_seconds - 1.0).abs() < 1e-6);

        // Next normal 2s tick resumes cleanly
        eng.tick_at(0, false, 2_001_000 + 10_742_000, "2026-12-16", 12, 59);
        assert!((eng.bank.days["2026-12-16"].active_seconds - 3.0).abs() < 1e-6);

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn days_mode_auto_paid_days_never_retroactively_rewrites_history() {
        let dir = std::env::temp_dir().join(format!("whalepulse_days_hist_{}", now_epoch_ms()));
        let hist_json = r#"{
            "version": 1,
            "settings": { "salary": 15000, "calculationMode": "days", "dayHours": 8, "monthHours": 174 },
            "days": {
                "2026-11-10": { "activeSeconds": 28800, "calculationMode": "days", "dayHours": 8, "hourlyRate": 85.227272727, "paidDays": 22, "dailyAmount": 681.818181818 }
            }
        }"#;
        let mut eng = make_test_engine(&dir, Some(hist_json));
        eng.update_settings_patch(serde_json::json!({
            "salary": 23000,
            "calculationMode": "days",
            "paidDaysByMonth": {}
        }))
        .unwrap();

        // Historical Nov 10 snapshot remains untouched!
        let nov = eng.bank.days.get("2026-11-10").unwrap();
        assert_eq!(nov.paid_days, Some(22.0));
        assert!((nov.daily_amount.unwrap() - 681.818181818).abs() < 1e-6);

        // New day in Dec 2026 auto-derives 23 calendar weekdays (23000 / 23 = 1000/day)
        eng.last_tick_ms = 5_000_000;
        eng.tick_at(0, false, 5_001_000, "2026-12-16", 9, 30);
        let dec = eng.bank.days.get("2026-12-16").unwrap();
        assert_eq!(dec.paid_days, Some(23.0));
        assert!((dec.daily_amount.unwrap() - 1000.0).abs() < 1e-6);
        assert!((dec.hourly_rate - 125.0).abs() < 1e-6);

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn manual_notes_remain_isolated_from_active_seconds_and_amount() {
        let dir = std::env::temp_dir().join(format!("whalepulse_manual_{}", now_epoch_ms()));
        let mut eng = make_test_engine(&dir, None);
        eng.bank.settings.salary = 17_400.0;
        eng.bank.settings.month_hours = 174.0; // 100/h
        eng.bank.settings.day_hours = 8.0;

        eng.apply_action(
            "add-manual-note",
            Some(serde_json::json!({ "date": "2026-12-16", "minutes": 90, "note": "现场盘点" })),
        )
        .unwrap();

        let rec = eng.bank.days.get("2026-12-16").unwrap();
        assert_eq!(rec.active_seconds, 0.0);
        assert_eq!(bank_day_amount(rec), 0.0);
        assert_eq!(bank_overtime(rec), 0.0);
        assert_eq!(rec.manual_only, Some(true));
        let entries = rec.manual_entries.as_ref().unwrap();
        assert_eq!(entries.len(), 1);
        assert_eq!(entries[0].minutes, 90.0);
        assert_eq!(entries[0].note, "现场盘点");

        let _ = fs::remove_dir_all(&dir);
    }
}
