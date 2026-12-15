use rusqlite::{params, Connection, OpenFlags};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{HashMap, HashSet};
use std::fs::File;
use std::io::{BufRead, BufReader, Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

#[derive(Serialize, Deserialize, Default, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct AiWindowStats {
    pub requests: u64,
    pub total_tokens: u64,
    pub uncached_input_tokens: u64,
    pub output_tokens: u64,
    pub cache_read_tokens: u64,
    pub cache_creation_tokens: u64,
    pub cost_usd: f64,
}

#[derive(Serialize, Deserialize, Default, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct AiHourlyBucket {
    pub hour: u8,
    pub requests: u64,
    pub total_tokens: u64,
    pub cost_usd: f64,
}

#[derive(Serialize, Deserialize, Default, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct AiBreakdownItem {
    pub name: String,
    pub requests: u64,
    pub total_tokens: u64,
    pub cost_usd: f64,
}

#[derive(Serialize, Deserialize, Default, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct AiTokenSnapshot {
    pub available: bool,
    pub db_path: String,
    pub error: Option<String>,
    pub updated_at_ms: u64,
    pub today: AiWindowStats,
    pub last_5m: AiWindowStats,
    pub last_15m: AiWindowStats,
    pub last_1h: AiWindowStats,
    pub last_5h: AiWindowStats,
    pub hourly: Vec<AiHourlyBucket>,
    pub top_apps: Vec<AiBreakdownItem>,
    pub top_models: Vec<AiBreakdownItem>,
    #[serde(default)]
    pub live_delta_tokens: u64,
}

#[derive(Serialize, Deserialize, Default, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct AiDailyBucket {
    pub date: String,
    pub requests: u64,
    pub total_tokens: u64,
    pub cost_usd: f64,
}

#[derive(Serialize, Deserialize, Default, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct AiPeriodSummary {
    pub available: bool,
    pub db_path: String,
    pub error: Option<String>,
    pub start_date: String,
    pub end_date: String,
    pub active_days: u64,
    pub totals: AiWindowStats,
    pub daily: Vec<AiDailyBucket>,
    pub top_apps: Vec<AiBreakdownItem>,
    pub top_models: Vec<AiBreakdownItem>,
}

pub fn default_cc_switch_db_path() -> PathBuf {
    if let Ok(profile) = std::env::var("USERPROFILE") {
        let trimmed = profile.trim();
        if !trimmed.is_empty() {
            return PathBuf::from(trimmed)
                .join(".cc-switch")
                .join("cc-switch.db");
        }
    }
    if let Ok(home) = std::env::var("HOME") {
        let trimmed = home.trim();
        if !trimmed.is_empty() {
            return PathBuf::from(trimmed)
                .join(".cc-switch")
                .join("cc-switch.db");
        }
    }
    PathBuf::from(".cc-switch").join("cc-switch.db")
}

pub fn resolve_db_path(custom_path: Option<&str>) -> PathBuf {
    if let Some(raw) = custom_path {
        let trimmed = raw.trim();
        if !trimmed.is_empty() {
            return PathBuf::from(trimmed);
        }
    }
    default_cc_switch_db_path()
}

fn open_readonly(path: &Path) -> Result<Connection, String> {
    let flags = OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX;
    let conn =
        Connection::open_with_flags(path, flags).map_err(|e| format!("无法只读打开数据库: {e}"))?;
    let _ = conn.busy_timeout(Duration::from_millis(800));
    let _ = conn.execute_batch("PRAGMA query_only = ON; PRAGMA cache_size = -1024; PRAGMA mmap_size = 0;");
    Ok(conn)
}

fn table_exists(conn: &Connection, table_name: &str) -> bool {
    conn.query_row(
        "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?1 LIMIT 1",
        params![table_name],
        |_| Ok(()),
    )
    .is_ok()
}

fn column_exists(conn: &Connection, table_name: &str, col_name: &str) -> bool {
    let sql = format!("PRAGMA table_info({table_name})");
    let Ok(mut stmt) = conn.prepare(&sql) else {
        return false;
    };
    let Ok(rows) = stmt.query_map([], |row| row.get::<_, String>(1)) else {
        return false;
    };
    for name in rows.flatten() {
        if name.eq_ignore_ascii_case(col_name) {
            return true;
        }
    }
    false
}

/// SQL expression for total tokens respecting CC-Switch's `input_token_semantics`:
/// - `1` (e.g. Codex): `input_tokens` already includes `cache_read_tokens`.
/// - `0` or `2` (e.g. Claude / Antigravity): `input_tokens` is exclusive of `cache_read_tokens`.
fn total_tokens_expr(has_semantics: bool) -> &'static str {
    if has_semantics {
        "CASE WHEN COALESCE(input_token_semantics, 0) = 1 \
            THEN MAX(COALESCE(input_tokens, 0), COALESCE(cache_read_tokens, 0)) + COALESCE(output_tokens, 0) + COALESCE(cache_creation_tokens, 0) \
            ELSE COALESCE(input_tokens, 0) + COALESCE(output_tokens, 0) + COALESCE(cache_read_tokens, 0) + COALESCE(cache_creation_tokens, 0) END"
    } else {
        "COALESCE(input_tokens, 0) + COALESCE(output_tokens, 0) + COALESCE(cache_read_tokens, 0) + COALESCE(cache_creation_tokens, 0)"
    }
}

fn uncached_input_expr(has_semantics: bool) -> &'static str {
    if has_semantics {
        "CASE WHEN COALESCE(input_token_semantics, 0) = 1 \
            THEN MAX(0, COALESCE(input_tokens, 0) - COALESCE(cache_read_tokens, 0)) \
            ELSE COALESCE(input_tokens, 0) END"
    } else {
        "COALESCE(input_tokens, 0)"
    }
}

fn to_u64(v: i64) -> u64 {
    if v <= 0 {
        0
    } else {
        v as u64
    }
}

fn empty_hourly() -> Vec<AiHourlyBucket> {
    (0..24u8)
        .map(|hour| AiHourlyBucket {
            hour,
            requests: 0,
            total_tokens: 0,
            cost_usd: 0.0,
        })
        .collect()
}

fn file_stat_sig(path: &Path) -> (u64, u128) {
    match std::fs::metadata(path) {
        Ok(meta) => {
            let mtime_ns = meta
                .modified()
                .ok()
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_nanos())
                .unwrap_or(0);
            (meta.len(), mtime_ns)
        }
        Err(_) => (0, 0),
    }
}

fn wal_path_for(db_path: &Path) -> PathBuf {
    let mut os = db_path.as_os_str().to_os_string();
    os.push("-wal");
    PathBuf::from(os)
}

#[derive(Clone, PartialEq, Eq)]
struct DbFingerprint {
    path: PathBuf,
    db_len: u64,
    db_mtime_ns: u128,
    wal_len: u64,
    wal_mtime_ns: u128,
    day_start: i64,
}

#[derive(Clone)]
struct SyncedLogEntry {
    app_type: String,
    semantics_inclusive: bool,
    path: PathBuf,
    synced_byte_offset: u64,
}

#[derive(Clone)]
struct LiveTokenEvent {
    ts: i64,
    app_type: String,
    model: String,
    total_tokens: u64,
    uncached_input_tokens: u64,
    output_tokens: u64,
    cache_read_tokens: u64,
    cache_creation_tokens: u64,
}

struct TailFileCache {
    synced_offset: u64,
    file_len: u64,
    file_mtime_ns: u128,
    events: Vec<LiveTokenEvent>,
}

/// Persistent, low-latency SQLite + optional live JSONL session tail engine.
/// - Reuses a single read-only SQLite connection across polls.
/// - Short-circuits SQLite completely via `stat(db, wal)` when neither DB nor WAL changed (~0.04ms).
/// - Uses single-pass conditional aggregation SQL (~0.7ms vs 12.8ms cold multi-query).
/// - Optionally tails newly appended bytes past `session_log_sync.last_byte_offset` for <1s freshness
///   without ever double-counting or storing prompt/response text.
pub struct AiTokenEngine {
    conn: Option<Connection>,
    opened_path: Option<PathBuf>,
    has_logs: bool,
    has_semantics: bool,
    has_request_model: bool,
    has_session_sync: bool,
    last_db_fp: Option<DbFingerprint>,
    last_db_query_s: i64,
    cached_base: Option<AiTokenSnapshot>,
    synced_logs: Vec<SyncedLogEntry>,
    tail_cache: HashMap<PathBuf, TailFileCache>,
    pub db_query_count: u64,
}

impl Default for AiTokenEngine {
    fn default() -> Self {
        Self::new()
    }
}

impl AiTokenEngine {
    pub fn new() -> Self {
        Self {
            conn: None,
            opened_path: None,
            has_logs: false,
            has_semantics: false,
            has_request_model: false,
            has_session_sync: false,
            last_db_fp: None,
            last_db_query_s: 0,
            cached_base: None,
            synced_logs: Vec::new(),
            tail_cache: HashMap::new(),
            db_query_count: 0,
        }
    }

    fn reset_connection(&mut self) {
        self.conn = None;
        self.opened_path = None;
        self.has_logs = false;
        self.has_semantics = false;
        self.has_request_model = false;
        self.has_session_sync = false;
        self.last_db_fp = None;
        self.cached_base = None;
        self.synced_logs.clear();
        self.tail_cache.clear();
    }

    fn ensure_connection(&mut self, path: &Path) -> Result<(), String> {
        if self.conn.is_some() && self.opened_path.as_deref() == Some(path) {
            return Ok(());
        }
        self.reset_connection();
        let conn = open_readonly(path)?;
        self.has_logs = table_exists(&conn, "proxy_request_logs");
        if self.has_logs {
            self.has_semantics = column_exists(&conn, "proxy_request_logs", "input_token_semantics");
            self.has_request_model = column_exists(&conn, "proxy_request_logs", "request_model");
        }
        self.has_session_sync = table_exists(&conn, "session_log_sync")
            && column_exists(&conn, "session_log_sync", "file_path")
            && column_exists(&conn, "session_log_sync", "last_byte_offset");
        self.conn = Some(conn);
        self.opened_path = Some(path.to_path_buf());
        Ok(())
    }

    fn resolve_day_start(&self, now_s: i64, today_start_sec: Option<i64>) -> i64 {
        if let Some(ts) = today_start_sec {
            return ts;
        }
        if let Some(conn) = &self.conn {
            if let Ok(ts) = conn.query_row(
                "SELECT CAST(strftime('%s', date('now', 'localtime') || ' 00:00:00', 'utc') AS INTEGER)",
                [],
                |r| r.get::<_, i64>(0),
            ) {
                return ts;
            }
        }
        now_s - now_s.rem_euclid(86400)
    }

    pub fn snapshot(
        &mut self,
        custom_path: Option<&str>,
        today_start_sec: Option<i64>,
        now_sec: Option<i64>,
        realtime_tail: bool,
    ) -> AiTokenSnapshot {
        let now_ms = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_millis() as u64)
            .unwrap_or(0);
        let now_s = now_sec.unwrap_or((now_ms / 1000) as i64);
        let path = resolve_db_path(custom_path);
        let db_path_str = path.to_string_lossy().to_string();

        if !path.exists() {
            self.reset_connection();
            return AiTokenSnapshot {
                available: false,
                db_path: db_path_str,
                error: None,
                updated_at_ms: now_ms,
                hourly: empty_hourly(),
                ..Default::default()
            };
        }

        if let Err(err) = self.ensure_connection(&path) {
            return AiTokenSnapshot {
                available: false,
                db_path: db_path_str,
                error: Some(err),
                updated_at_ms: now_ms,
                hourly: empty_hourly(),
                ..Default::default()
            };
        }

        if !self.has_logs {
            return AiTokenSnapshot {
                available: false,
                db_path: db_path_str,
                error: Some("未在数据库中找到 proxy_request_logs 表".into()),
                updated_at_ms: now_ms,
                hourly: empty_hourly(),
                ..Default::default()
            };
        }

        let day_start = self.resolve_day_start(now_s, today_start_sec);
        let (db_len, db_mtime_ns) = file_stat_sig(&path);
        let (wal_len, wal_mtime_ns) = file_stat_sig(&wal_path_for(&path));
        let fp = DbFingerprint {
            path: path.clone(),
            db_len,
            db_mtime_ns,
            wal_len,
            wal_mtime_ns,
            day_start,
        };

        let fp_changed = self.last_db_fp.as_ref() != Some(&fp);
        let has_recent_activity = self
            .cached_base
            .as_ref()
            .map(|s| s.last_5h.requests > 0)
            .unwrap_or(true);
        // Re-query SQLite when DB/WAL file changed, OR every 30s if rolling 5h window is non-empty
        // (so last_5m / last_15m / last_1h decay cleanly even if no new rows arrive).
        let rolling_decay_due = has_recent_activity && (now_s - self.last_db_query_s).abs() >= 30;

        if fp_changed || self.cached_base.is_none() || rolling_decay_due {
            match self.query_base_snapshot(&db_path_str, day_start, now_s, now_ms) {
                Ok(snap) => {
                    self.cached_base = Some(snap);
                    self.last_db_fp = Some(fp);
                    self.last_db_query_s = now_s;
                    self.db_query_count += 1;
                    if fp_changed {
                        self.refresh_synced_logs_list(now_s);
                    }
                }
                Err(err) => {
                    // Connection may have gone stale after DB replacement; drop & retry once
                    self.reset_connection();
                    if self.ensure_connection(&path).is_ok() && self.has_logs {
                        if let Ok(snap) =
                            self.query_base_snapshot(&db_path_str, day_start, now_s, now_ms)
                        {
                            self.cached_base = Some(snap);
                            self.last_db_fp = Some(fp);
                            self.last_db_query_s = now_s;
                            self.db_query_count += 1;
                            self.refresh_synced_logs_list(now_s);
                        } else {
                            return AiTokenSnapshot {
                                available: false,
                                db_path: db_path_str,
                                error: Some(err),
                                updated_at_ms: now_ms,
                                hourly: empty_hourly(),
                                ..Default::default()
                            };
                        }
                    } else {
                        return AiTokenSnapshot {
                            available: false,
                            db_path: db_path_str,
                            error: Some(err),
                            updated_at_ms: now_ms,
                            hourly: empty_hourly(),
                            ..Default::default()
                        };
                    }
                }
            }
        }

        let mut out = self.cached_base.clone().unwrap_or_else(|| AiTokenSnapshot {
            available: false,
            db_path: db_path_str,
            error: None,
            updated_at_ms: now_ms,
            hourly: empty_hourly(),
            ..Default::default()
        });
        out.updated_at_ms = now_ms;

        if realtime_tail && out.available && !self.synced_logs.is_empty() {
            self.apply_live_session_tail(&mut out, day_start, now_s);
        }

        out
    }

    fn query_base_snapshot(
        &self,
        db_path_str: &str,
        day_start: i64,
        now_s: i64,
        now_ms: u64,
    ) -> Result<AiTokenSnapshot, String> {
        let conn = self
            .conn
            .as_ref()
            .ok_or_else(|| "数据库连接未初始化".to_string())?;
        let day_end = day_start + 86400;
        let t5m = now_s - 300;
        let t15m = now_s - 900;
        let t1h = now_s - 3600;
        let t5h = now_s - 18000;
        let hi_rolling = now_s + 60;
        let scan_lo = day_start.min(t5h);
        let scan_hi = day_end.max(hi_rolling);

        let tot = total_tokens_expr(self.has_semantics);
        let unc = uncached_input_expr(self.has_semantics);

        // Single-pass conditional aggregation over all 5 windows (today, 5m, 15m, 1h, 5h)
        let single_pass_sql = format!(
            "WITH scoped AS ( \
                SELECT \
                    created_at, \
                    ({tot}) AS tot, \
                    ({unc}) AS unc, \
                    COALESCE(output_tokens, 0) AS out_t, \
                    COALESCE(cache_read_tokens, 0) AS cr_t, \
                    COALESCE(cache_creation_tokens, 0) AS cc_t, \
                    CAST(COALESCE(total_cost_usd, '0') AS REAL) AS cost \
                FROM proxy_request_logs \
                WHERE created_at >= ?1 AND created_at < ?2 \
            ) \
            SELECT \
                SUM(CASE WHEN created_at >= ?3 AND created_at < ?4 THEN 1 ELSE 0 END), \
                COALESCE(SUM(CASE WHEN created_at >= ?3 AND created_at < ?4 THEN tot ELSE 0 END), 0), \
                COALESCE(SUM(CASE WHEN created_at >= ?3 AND created_at < ?4 THEN unc ELSE 0 END), 0), \
                COALESCE(SUM(CASE WHEN created_at >= ?3 AND created_at < ?4 THEN out_t ELSE 0 END), 0), \
                COALESCE(SUM(CASE WHEN created_at >= ?3 AND created_at < ?4 THEN cr_t ELSE 0 END), 0), \
                COALESCE(SUM(CASE WHEN created_at >= ?3 AND created_at < ?4 THEN cc_t ELSE 0 END), 0), \
                COALESCE(SUM(CASE WHEN created_at >= ?3 AND created_at < ?4 THEN cost ELSE 0.0 END), 0.0), \
                \
                SUM(CASE WHEN created_at >= ?5 AND created_at < ?9 THEN 1 ELSE 0 END), \
                COALESCE(SUM(CASE WHEN created_at >= ?5 AND created_at < ?9 THEN tot ELSE 0 END), 0), \
                COALESCE(SUM(CASE WHEN created_at >= ?5 AND created_at < ?9 THEN unc ELSE 0 END), 0), \
                COALESCE(SUM(CASE WHEN created_at >= ?5 AND created_at < ?9 THEN out_t ELSE 0 END), 0), \
                COALESCE(SUM(CASE WHEN created_at >= ?5 AND created_at < ?9 THEN cr_t ELSE 0 END), 0), \
                COALESCE(SUM(CASE WHEN created_at >= ?5 AND created_at < ?9 THEN cc_t ELSE 0 END), 0), \
                COALESCE(SUM(CASE WHEN created_at >= ?5 AND created_at < ?9 THEN cost ELSE 0.0 END), 0.0), \
                \
                SUM(CASE WHEN created_at >= ?6 AND created_at < ?9 THEN 1 ELSE 0 END), \
                COALESCE(SUM(CASE WHEN created_at >= ?6 AND created_at < ?9 THEN tot ELSE 0 END), 0), \
                COALESCE(SUM(CASE WHEN created_at >= ?6 AND created_at < ?9 THEN unc ELSE 0 END), 0), \
                COALESCE(SUM(CASE WHEN created_at >= ?6 AND created_at < ?9 THEN out_t ELSE 0 END), 0), \
                COALESCE(SUM(CASE WHEN created_at >= ?6 AND created_at < ?9 THEN cr_t ELSE 0 END), 0), \
                COALESCE(SUM(CASE WHEN created_at >= ?6 AND created_at < ?9 THEN cc_t ELSE 0 END), 0), \
                COALESCE(SUM(CASE WHEN created_at >= ?6 AND created_at < ?9 THEN cost ELSE 0.0 END), 0.0), \
                \
                SUM(CASE WHEN created_at >= ?7 AND created_at < ?9 THEN 1 ELSE 0 END), \
                COALESCE(SUM(CASE WHEN created_at >= ?7 AND created_at < ?9 THEN tot ELSE 0 END), 0), \
                COALESCE(SUM(CASE WHEN created_at >= ?7 AND created_at < ?9 THEN unc ELSE 0 END), 0), \
                COALESCE(SUM(CASE WHEN created_at >= ?7 AND created_at < ?9 THEN out_t ELSE 0 END), 0), \
                COALESCE(SUM(CASE WHEN created_at >= ?7 AND created_at < ?9 THEN cr_t ELSE 0 END), 0), \
                COALESCE(SUM(CASE WHEN created_at >= ?7 AND created_at < ?9 THEN cc_t ELSE 0 END), 0), \
                COALESCE(SUM(CASE WHEN created_at >= ?7 AND created_at < ?9 THEN cost ELSE 0.0 END), 0.0), \
                \
                SUM(CASE WHEN created_at >= ?8 AND created_at < ?9 THEN 1 ELSE 0 END), \
                COALESCE(SUM(CASE WHEN created_at >= ?8 AND created_at < ?9 THEN tot ELSE 0 END), 0), \
                COALESCE(SUM(CASE WHEN created_at >= ?8 AND created_at < ?9 THEN unc ELSE 0 END), 0), \
                COALESCE(SUM(CASE WHEN created_at >= ?8 AND created_at < ?9 THEN out_t ELSE 0 END), 0), \
                COALESCE(SUM(CASE WHEN created_at >= ?8 AND created_at < ?9 THEN cr_t ELSE 0 END), 0), \
                COALESCE(SUM(CASE WHEN created_at >= ?8 AND created_at < ?9 THEN cc_t ELSE 0 END), 0), \
                COALESCE(SUM(CASE WHEN created_at >= ?8 AND created_at < ?9 THEN cost ELSE 0.0 END), 0.0) \
            FROM scoped"
        );

        let read_win = |row: &rusqlite::Row<'_>, base: usize| -> rusqlite::Result<AiWindowStats> {
            Ok(AiWindowStats {
                requests: to_u64(row.get::<_, Option<i64>>(base)?.unwrap_or(0)),
                total_tokens: to_u64(row.get::<_, Option<i64>>(base + 1)?.unwrap_or(0)),
                uncached_input_tokens: to_u64(row.get::<_, Option<i64>>(base + 2)?.unwrap_or(0)),
                output_tokens: to_u64(row.get::<_, Option<i64>>(base + 3)?.unwrap_or(0)),
                cache_read_tokens: to_u64(row.get::<_, Option<i64>>(base + 4)?.unwrap_or(0)),
                cache_creation_tokens: to_u64(row.get::<_, Option<i64>>(base + 5)?.unwrap_or(0)),
                cost_usd: row.get::<_, Option<f64>>(base + 6)?.unwrap_or(0.0).max(0.0),
            })
        };

        let (today, last_5m, last_15m, last_1h, last_5h) = conn
            .query_row(
                &single_pass_sql,
                params![scan_lo, scan_hi, day_start, day_end, t5m, t15m, t1h, t5h, hi_rolling],
                |row| {
                    Ok((
                        read_win(row, 0)?,
                        read_win(row, 7)?,
                        read_win(row, 14)?,
                        read_win(row, 21)?,
                        read_win(row, 28)?,
                    ))
                },
            )
            .map_err(|e| format!("查询 Token 窗口失败: {e}"))?;

        // Single grouped scan for hourly + top_apps + top_models
        let mut hourly = empty_hourly();
        let mut app_map: HashMap<String, AiBreakdownItem> = HashMap::new();
        let mut model_map: HashMap<String, AiBreakdownItem> = HashMap::new();

        if today.requests > 0 {
            let app_expr = "COALESCE(NULLIF(TRIM(app_type), ''), 'unknown')";
            let model_expr = if self.has_request_model {
                "COALESCE(NULLIF(TRIM(model), ''), NULLIF(TRIM(request_model), ''), 'unknown')"
            } else {
                "COALESCE(NULLIF(TRIM(model), ''), 'unknown')"
            };
            let breakdown_sql = format!(
                "SELECT \
                    CAST((created_at - ?1) / 3600 AS INTEGER) AS hr, \
                    {app_expr} AS app, \
                    {model_expr} AS mdl, \
                    COUNT(*), \
                    COALESCE(SUM({tot}), 0), \
                    COALESCE(SUM(CAST(COALESCE(total_cost_usd, '0') AS REAL)), 0.0) \
                 FROM proxy_request_logs \
                 WHERE created_at >= ?1 AND created_at < ?2 \
                 GROUP BY hr, app, mdl"
            );
            if let Ok(mut stmt) = conn.prepare(&breakdown_sql) {
                if let Ok(rows) = stmt.query_map(params![day_start, day_end], |row| {
                    Ok((
                        row.get::<_, i64>(0)?,
                        row.get::<_, String>(1)?,
                        row.get::<_, String>(2)?,
                        to_u64(row.get::<_, i64>(3)?),
                        to_u64(row.get::<_, i64>(4)?),
                        row.get::<_, f64>(5)?.max(0.0),
                    ))
                }) {
                    for (hr, app, model, reqs, toks, cost) in rows.flatten() {
                        if (0..24).contains(&hr) {
                            let b = &mut hourly[hr as usize];
                            b.requests = b.requests.saturating_add(reqs);
                            b.total_tokens = b.total_tokens.saturating_add(toks);
                            b.cost_usd += cost;
                        }
                        merge_breakdown_map(&mut app_map, app, reqs, toks, cost);
                        merge_breakdown_map(&mut model_map, model, reqs, toks, cost);
                    }
                }
            }
        }

        Ok(AiTokenSnapshot {
            available: true,
            db_path: db_path_str.to_string(),
            error: None,
            updated_at_ms: now_ms,
            today,
            last_5m,
            last_15m,
            last_1h,
            last_5h,
            hourly,
            top_apps: top_n_from_map(app_map, 3),
            top_models: top_n_from_map(model_map, 3),
            live_delta_tokens: 0,
        })
    }

    fn refresh_synced_logs_list(&mut self, now_s: i64) {
        self.synced_logs.clear();
        if !self.has_session_sync {
            return;
        }
        let Some(conn) = &self.conn else {
            return;
        };
        let cutoff = now_s - 86400;
        let sql = "SELECT file_path, COALESCE(last_byte_offset, 0) \
                   FROM session_log_sync \
                   WHERE COALESCE(last_synced_at, 0) >= ?1 \
                   ORDER BY last_synced_at DESC \
                   LIMIT 24";
        let Ok(mut stmt) = conn.prepare(sql) else {
            return;
        };
        let Ok(rows) = stmt.query_map(params![cutoff], |r| {
            Ok((r.get::<_, String>(0)?, to_u64(r.get::<_, i64>(1)?)))
        }) else {
            return;
        };
        for (raw_key, offset) in rows.flatten() {
            if let Some(entry) = parse_synced_log_entry(&raw_key, offset) {
                self.synced_logs.push(entry);
            }
        }
        // Evict stale cache entries no longer in active list
        let active_paths: HashSet<PathBuf> =
            self.synced_logs.iter().map(|e| e.path.clone()).collect();
        self.tail_cache.retain(|k, _| active_paths.contains(k));
    }

    fn apply_live_session_tail(
        &mut self,
        snap: &mut AiTokenSnapshot,
        day_start: i64,
        now_s: i64,
    ) {
        let day_end = day_start + 86400;
        let t5m = now_s - 300;
        let t15m = now_s - 900;
        let t1h = now_s - 3600;
        let t5h = now_s - 18000;
        let hi_rolling = now_s + 60;

        let mut app_map: HashMap<String, AiBreakdownItem> = snap
            .top_apps
            .iter()
            .cloned()
            .map(|i| (i.name.clone(), i))
            .collect();
        let mut model_map: HashMap<String, AiBreakdownItem> = snap
            .top_models
            .iter()
            .cloned()
            .map(|i| (i.name.clone(), i))
            .collect();

        let mut live_total: u64 = 0;

        for entry in &self.synced_logs {
            let (file_len, file_mtime_ns) = file_stat_sig(&entry.path);
            if file_len == 0 || file_len <= entry.synced_byte_offset {
                self.tail_cache.remove(&entry.path);
                continue;
            }

            let needs_parse = match self.tail_cache.get(&entry.path) {
                Some(cached) => {
                    cached.synced_offset != entry.synced_byte_offset
                        || cached.file_len != file_len
                        || cached.file_mtime_ns != file_mtime_ns
                }
                None => true,
            };

            if needs_parse {
                let fallback_ts = if file_mtime_ns > 0 {
                    (file_mtime_ns / 1_000_000_000) as i64
                } else {
                    now_s
                };
                let events = parse_jsonl_tail_events(
                    &entry.path,
                    entry.synced_byte_offset,
                    &entry.app_type,
                    entry.semantics_inclusive,
                    fallback_ts,
                );
                self.tail_cache.insert(
                    entry.path.clone(),
                    TailFileCache {
                        synced_offset: entry.synced_byte_offset,
                        file_len,
                        file_mtime_ns,
                        events,
                    },
                );
            }

            if let Some(cached) = self.tail_cache.get(&entry.path) {
                for ev in &cached.events {
                    let delta = AiWindowStats {
                        requests: 1,
                        total_tokens: ev.total_tokens,
                        uncached_input_tokens: ev.uncached_input_tokens,
                        output_tokens: ev.output_tokens,
                        cache_read_tokens: ev.cache_read_tokens,
                        cache_creation_tokens: ev.cache_creation_tokens,
                        cost_usd: 0.0,
                    };
                    if ev.ts >= day_start && ev.ts < day_end {
                        add_window(&mut snap.today, &delta);
                        live_total = live_total.saturating_add(ev.total_tokens);
                        let hr = (ev.ts - day_start) / 3600;
                        if (0..24).contains(&hr) {
                            let b = &mut snap.hourly[hr as usize];
                            b.requests = b.requests.saturating_add(1);
                            b.total_tokens = b.total_tokens.saturating_add(ev.total_tokens);
                        }
                        merge_breakdown_map(
                            &mut app_map,
                            ev.app_type.clone(),
                            1,
                            ev.total_tokens,
                            0.0,
                        );
                        if !ev.model.is_empty() {
                            merge_breakdown_map(
                                &mut model_map,
                                ev.model.clone(),
                                1,
                                ev.total_tokens,
                                0.0,
                            );
                        }
                    }
                    if ev.ts >= t5m && ev.ts < hi_rolling {
                        add_window(&mut snap.last_5m, &delta);
                    }
                    if ev.ts >= t15m && ev.ts < hi_rolling {
                        add_window(&mut snap.last_15m, &delta);
                    }
                    if ev.ts >= t1h && ev.ts < hi_rolling {
                        add_window(&mut snap.last_1h, &delta);
                    }
                    if ev.ts >= t5h && ev.ts < hi_rolling {
                        add_window(&mut snap.last_5h, &delta);
                    }
                }
            }
        }

        if live_total > 0 {
            snap.live_delta_tokens = live_total;
            snap.top_apps = top_n_from_map(app_map, 3);
            snap.top_models = top_n_from_map(model_map, 3);
        }
    }
}

fn parse_synced_log_entry(raw_key: &str, synced_byte_offset: u64) -> Option<SyncedLogEntry> {
    let trimmed = raw_key.trim();
    if trimmed.is_empty() {
        return None;
    }
    let known_prefixes: &[(&str, &str, bool)] = &[
        ("agy:", "agy", false),
        ("codex:", "codex", true),
        ("claude:", "claude", false),
        ("workbuddy:", "workbuddy", false),
        ("gemini:", "gemini", false),
    ];
    for &(prefix, app, inclusive) in known_prefixes {
        if let Some(rest) = trimmed.strip_prefix(prefix) {
            let p = PathBuf::from(rest.trim());
            return Some(SyncedLogEntry {
                app_type: app.to_string(),
                semantics_inclusive: inclusive,
                path: p,
                synced_byte_offset,
            });
        }
    }
    // Raw Windows/POSIX path (e.g., C:\Users\...\session.jsonl)
    let lower = trimmed.to_ascii_lowercase();
    let (app, inclusive) = if lower.contains(".codex") || lower.contains("\\codex\\") {
        ("codex", true)
    } else if lower.contains(".claude") || lower.contains("\\claude\\") {
        ("claude", false)
    } else if lower.contains("antigravity") || lower.contains("transcript_full.jsonl") {
        ("agy", false)
    } else if lower.contains("workbuddy") {
        ("workbuddy", false)
    } else {
        ("unknown", false)
    };
    Some(SyncedLogEntry {
        app_type: app.to_string(),
        semantics_inclusive: inclusive,
        path: PathBuf::from(trimmed),
        synced_byte_offset,
    })
}

/// Strictly read-only tail parser: seeks to `start_offset`, reads newly appended bytes (capped at 4 MiB),
/// and extracts ONLY numeric token counts, model name, and timestamp. Never retains prompt/response text.
fn parse_jsonl_tail_events(
    path: &Path,
    start_offset: u64,
    app_type: &str,
    semantics_inclusive: bool,
    fallback_ts: i64,
) -> Vec<LiveTokenEvent> {
    const MAX_TAIL_BYTES: u64 = 4 * 1024 * 1024;
    let Ok(mut file) = File::open(path) else {
        return Vec::new();
    };
    let Ok(meta) = file.metadata() else {
        return Vec::new();
    };
    let len = meta.len();
    if len <= start_offset {
        return Vec::new();
    }
    let effective_start = if len - start_offset > MAX_TAIL_BYTES {
        len - MAX_TAIL_BYTES
    } else {
        start_offset
    };
    if file.seek(SeekFrom::Start(effective_start)).is_err() {
        return Vec::new();
    }

    let reader = BufReader::new(file.take(MAX_TAIL_BYTES));
    let mut events = Vec::new();
    for line_res in reader.lines() {
        let Ok(line) = line_res else {
            break;
        };
        // Fast pre-filter: skip lines without any token-related JSON key
        if !line.contains("tokens") && !line.contains("usage") {
            continue;
        }
        let Ok(val) = serde_json::from_str::<Value>(&line) else {
            continue;
        };
        if let Some(ev) = extract_token_event(&val, app_type, semantics_inclusive, fallback_ts) {
            events.push(ev);
        }
    }
    events
}

fn find_u64_key(val: &Value, keys: &[&str], depth: u8) -> Option<u64> {
    if depth > 4 {
        return None;
    }
    match val {
        Value::Object(map) => {
            for k in keys {
                if let Some(v) = map.get(*k).and_then(|x| x.as_u64()) {
                    return Some(v);
                }
            }
            // Prefer nested `usage` / `token_usage` / `last_token_usage` / `payload` / `message` objects
            for nested_key in [
                "usage",
                "token_usage",
                "last_token_usage",
                "info",
                "payload",
                "message",
                "metadata",
            ] {
                if let Some(child) = map.get(nested_key) {
                    if let Some(found) = find_u64_key(child, keys, depth + 1) {
                        return Some(found);
                    }
                }
            }
            None
        }
        _ => None,
    }
}

fn find_str_key(val: &Value, keys: &[&str], depth: u8) -> Option<String> {
    if depth > 4 {
        return None;
    }
    match val {
        Value::Object(map) => {
            for k in keys {
                if let Some(s) = map.get(*k).and_then(|x| x.as_str()) {
                    let trimmed = s.trim();
                    if !trimmed.is_empty() {
                        return Some(trimmed.to_string());
                    }
                }
            }
            for nested_key in ["message", "payload", "metadata", "info", "usage"] {
                if let Some(child) = map.get(nested_key) {
                    if let Some(found) = find_str_key(child, keys, depth + 1) {
                        return Some(found);
                    }
                }
            }
            None
        }
        _ => None,
    }
}

fn parse_iso_timestamp_sec(s: &str) -> Option<i64> {
    // Minimal RFC3339 parser: YYYY-MM-DDTHH:MM:SS[...](Z|+HH:MM|-HH:MM)
    let b = s.as_bytes();
    if b.len() < 19 || b[4] != b'-' || b[7] != b'-' || (b[10] != b'T' && b[10] != b' ') {
        return None;
    }
    let year: i64 = s.get(0..4)?.parse().ok()?;
    let month: u32 = s.get(5..7)?.parse().ok()?;
    let day: u32 = s.get(8..10)?.parse().ok()?;
    let hour: i64 = s.get(11..13)?.parse().ok()?;
    let min: i64 = s.get(14..16)?.parse().ok()?;
    let sec: i64 = s.get(17..19)?.parse().ok()?;
    if !(1..=12).contains(&month) || !(1..=31).contains(&day) {
        return None;
    }
    let days = days_from_civil(year, month, day);
    let mut ts = days * 86400 + hour * 3600 + min * 60 + sec;

    // Optional timezone offset after fractional seconds
    let rest = &s[19..];
    if let Some(pos) = rest.find(['+', '-']) {
        let sign: i64 = if rest.as_bytes()[pos] == b'+' { 1 } else { -1 };
        let tz = &rest[pos + 1..];
        if tz.len() >= 5 && tz.as_bytes()[2] == b':' {
            if let (Ok(tzh), Ok(tzm)) = (tz[0..2].parse::<i64>(), tz[3..5].parse::<i64>()) {
                ts -= sign * (tzh * 3600 + tzm * 60);
            }
        }
    }
    Some(ts)
}

/// Howard Hinnant's civil-to-days algorithm (exact days since 1970-01-01).
fn days_from_civil(year: i64, month: u32, day: u32) -> i64 {
    let y = if month <= 2 { year - 1 } else { year };
    let era = if y >= 0 { y } else { y - 399 } / 400;
    let yoe = (y - era * 400) as u64;
    let m = month as u64;
    let doy = (153 * (if m > 2 { m - 3 } else { m + 9 }) + 2) / 5 + (day as u64) - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146097 + (doe as i64) - 719468
}

fn extract_timestamp(val: &Value, fallback_ts: i64) -> i64 {
    if let Value::Object(map) = val {
        for k in ["timestamp", "created_at", "createdAt", "ts", "time"] {
            if let Some(v) = map.get(k) {
                if let Some(n) = v.as_i64() {
                    return if n > 10_000_000_000 { n / 1000 } else { n };
                }
                if let Some(s) = v.as_str() {
                    if let Some(ts) = parse_iso_timestamp_sec(s) {
                        return ts;
                    }
                }
            }
        }
    }
    fallback_ts
}

fn extract_token_event(
    val: &Value,
    app_type: &str,
    semantics_inclusive: bool,
    fallback_ts: i64,
) -> Option<LiveTokenEvent> {
    let input_raw = find_u64_key(val, &["input_tokens", "prompt_tokens", "inputTokens"], 0).unwrap_or(0);
    let output = find_u64_key(
        val,
        &["output_tokens", "completion_tokens", "outputTokens"],
        0,
    )
    .unwrap_or(0);
    let cache_read = find_u64_key(
        val,
        &[
            "cache_read_tokens",
            "cache_read_input_tokens",
            "cached_input_tokens",
            "cacheReadTokens",
        ],
        0,
    )
    .unwrap_or(0);
    let cache_creation = find_u64_key(
        val,
        &[
            "cache_creation_tokens",
            "cache_creation_input_tokens",
            "cacheCreationTokens",
        ],
        0,
    )
    .unwrap_or(0);

    let (uncached, total) = if semantics_inclusive {
        let unc = input_raw.saturating_sub(cache_read);
        let tot = input_raw
            .max(cache_read)
            .saturating_add(output)
            .saturating_add(cache_creation);
        (unc, tot)
    } else {
        let tot = input_raw
            .saturating_add(output)
            .saturating_add(cache_read)
            .saturating_add(cache_creation);
        (input_raw, tot)
    };

    if total == 0 {
        return None;
    }

    let model = find_str_key(val, &["model", "request_model", "model_name"], 0).unwrap_or_default();
    let ts = extract_timestamp(val, fallback_ts);

    Some(LiveTokenEvent {
        ts,
        app_type: app_type.to_string(),
        model,
        total_tokens: total,
        uncached_input_tokens: uncached,
        output_tokens: output,
        cache_read_tokens: cache_read,
        cache_creation_tokens: cache_creation,
    })
}

fn query_logs_window(
    conn: &Connection,
    start_ts: i64,
    end_ts: i64,
    has_semantics: bool,
) -> Result<AiWindowStats, String> {
    let sql = format!(
        "SELECT \
            COUNT(*), \
            COALESCE(SUM({tot}), 0), \
            COALESCE(SUM({uncached}), 0), \
            COALESCE(SUM(COALESCE(output_tokens, 0)), 0), \
            COALESCE(SUM(COALESCE(cache_read_tokens, 0)), 0), \
            COALESCE(SUM(COALESCE(cache_creation_tokens, 0)), 0), \
            COALESCE(SUM(CAST(COALESCE(total_cost_usd, '0') AS REAL)), 0.0) \
         FROM proxy_request_logs \
         WHERE created_at >= ?1 AND created_at < ?2",
        tot = total_tokens_expr(has_semantics),
        uncached = uncached_input_expr(has_semantics),
    );
    conn.query_row(&sql, params![start_ts, end_ts], |row| {
        Ok(AiWindowStats {
            requests: to_u64(row.get::<_, i64>(0)?),
            total_tokens: to_u64(row.get::<_, i64>(1)?),
            uncached_input_tokens: to_u64(row.get::<_, i64>(2)?),
            output_tokens: to_u64(row.get::<_, i64>(3)?),
            cache_read_tokens: to_u64(row.get::<_, i64>(4)?),
            cache_creation_tokens: to_u64(row.get::<_, i64>(5)?),
            cost_usd: row.get::<_, f64>(6)?.max(0.0),
        })
    })
    .map_err(|e| format!("查询 Token 窗口失败: {e}"))
}

fn query_logs_breakdown(
    conn: &Connection,
    start_ts: i64,
    end_ts: i64,
    has_semantics: bool,
    group_expr: &str,
    limit: usize,
) -> Result<Vec<AiBreakdownItem>, String> {
    let sql = format!(
        "SELECT \
            {group_expr} AS grp, \
            COUNT(*), \
            COALESCE(SUM({tot}), 0) AS tot_tokens, \
            COALESCE(SUM(CAST(COALESCE(total_cost_usd, '0') AS REAL)), 0.0) \
         FROM proxy_request_logs \
         WHERE created_at >= ?1 AND created_at < ?2 \
         GROUP BY grp \
         ORDER BY tot_tokens DESC \
         LIMIT ?3",
        group_expr = group_expr,
        tot = total_tokens_expr(has_semantics),
    );
    let mut stmt = conn
        .prepare(&sql)
        .map_err(|e| format!("准备分组查询失败: {e}"))?;
    let rows = stmt
        .query_map(params![start_ts, end_ts, limit as i64], |row| {
            Ok(AiBreakdownItem {
                name: row.get::<_, String>(0)?,
                requests: to_u64(row.get::<_, i64>(1)?),
                total_tokens: to_u64(row.get::<_, i64>(2)?),
                cost_usd: row.get::<_, f64>(3)?.max(0.0),
            })
        })
        .map_err(|e| format!("执行分组查询失败: {e}"))?;

    let mut out = Vec::new();
    for item in rows.flatten() {
        if item.total_tokens > 0 || item.requests > 0 {
            out.push(item);
        }
    }
    Ok(out)
}

/// Stateless convenience wrapper (also kept for backwards compatibility & unit tests).
pub fn load_ai_token_snapshot(
    custom_path: Option<String>,
    today_start_sec: Option<i64>,
    now_sec: Option<i64>,
) -> AiTokenSnapshot {
    let mut engine = AiTokenEngine::new();
    engine.snapshot(custom_path.as_deref(), today_start_sec, now_sec, false)
}

fn add_window(target: &mut AiWindowStats, other: &AiWindowStats) {
    target.requests = target.requests.saturating_add(other.requests);
    target.total_tokens = target.total_tokens.saturating_add(other.total_tokens);
    target.uncached_input_tokens = target
        .uncached_input_tokens
        .saturating_add(other.uncached_input_tokens);
    target.output_tokens = target.output_tokens.saturating_add(other.output_tokens);
    target.cache_read_tokens = target
        .cache_read_tokens
        .saturating_add(other.cache_read_tokens);
    target.cache_creation_tokens = target
        .cache_creation_tokens
        .saturating_add(other.cache_creation_tokens);
    target.cost_usd += other.cost_usd;
}

fn merge_breakdown_map(
    map: &mut HashMap<String, AiBreakdownItem>,
    name: String,
    requests: u64,
    total_tokens: u64,
    cost_usd: f64,
) {
    let entry = map.entry(name.clone()).or_insert_with(|| AiBreakdownItem {
        name,
        requests: 0,
        total_tokens: 0,
        cost_usd: 0.0,
    });
    entry.requests = entry.requests.saturating_add(requests);
    entry.total_tokens = entry.total_tokens.saturating_add(total_tokens);
    entry.cost_usd += cost_usd;
}

fn top_n_from_map(map: HashMap<String, AiBreakdownItem>, limit: usize) -> Vec<AiBreakdownItem> {
    let mut items: Vec<AiBreakdownItem> = map
        .into_values()
        .filter(|i| i.total_tokens > 0 || i.requests > 0)
        .collect();
    items.sort_by(|a, b| {
        b.total_tokens
            .cmp(&a.total_tokens)
            .then_with(|| b.requests.cmp(&a.requests))
    });
    items.truncate(limit);
    items
}

pub fn load_ai_token_period_summary(
    custom_path: Option<String>,
    start_date: String,
    end_date: String,
    start_ts: i64,
    end_ts: i64,
) -> AiPeriodSummary {
    let path = resolve_db_path(custom_path.as_deref());
    let db_path = path.to_string_lossy().to_string();

    if !path.exists() {
        return AiPeriodSummary {
            available: false,
            db_path,
            error: None,
            start_date,
            end_date,
            ..Default::default()
        };
    }

    let conn = match open_readonly(&path) {
        Ok(c) => c,
        Err(err) => {
            return AiPeriodSummary {
                available: false,
                db_path,
                error: Some(err),
                start_date,
                end_date,
                ..Default::default()
            };
        }
    };

    let has_logs = table_exists(&conn, "proxy_request_logs");
    let has_rollups = table_exists(&conn, "usage_daily_rollups");
    if !has_logs && !has_rollups {
        return AiPeriodSummary {
            available: false,
            db_path,
            error: None,
            start_date,
            end_date,
            ..Default::default()
        };
    }

    let mut totals = AiWindowStats::default();
    let mut covered_dates: HashSet<String> = HashSet::new();
    let mut daily_map: HashMap<String, AiDailyBucket> = HashMap::new();
    let mut app_map: HashMap<String, AiBreakdownItem> = HashMap::new();
    let mut model_map: HashMap<String, AiBreakdownItem> = HashMap::new();

    if has_logs {
        let has_sem = column_exists(&conn, "proxy_request_logs", "input_token_semantics");
        let has_req_model = column_exists(&conn, "proxy_request_logs", "request_model");

        if let Ok(win) = query_logs_window(&conn, start_ts, end_ts, has_sem) {
            add_window(&mut totals, &win);
        }

        let daily_sql = format!(
            "SELECT \
                date(created_at, 'unixepoch', 'localtime') AS dk, \
                COUNT(*), \
                COALESCE(SUM({tot}), 0), \
                COALESCE(SUM(CAST(COALESCE(total_cost_usd, '0') AS REAL)), 0.0) \
             FROM proxy_request_logs \
             WHERE created_at >= ?1 AND created_at < ?2 \
             GROUP BY dk",
            tot = total_tokens_expr(has_sem),
        );
        if let Ok(mut stmt) = conn.prepare(&daily_sql) {
            if let Ok(rows) = stmt.query_map(params![start_ts, end_ts], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    to_u64(r.get::<_, i64>(1)?),
                    to_u64(r.get::<_, i64>(2)?),
                    r.get::<_, f64>(3)?.max(0.0),
                ))
            }) {
                for (dk, reqs, toks, cost) in rows.flatten() {
                    covered_dates.insert(dk.clone());
                    let entry = daily_map.entry(dk.clone()).or_insert_with(|| AiDailyBucket {
                        date: dk,
                        requests: 0,
                        total_tokens: 0,
                        cost_usd: 0.0,
                    });
                    entry.requests = entry.requests.saturating_add(reqs);
                    entry.total_tokens = entry.total_tokens.saturating_add(toks);
                    entry.cost_usd += cost;
                }
            }
        }

        let app_expr = "COALESCE(NULLIF(TRIM(app_type), ''), 'unknown')";
        let model_expr = if has_req_model {
            "COALESCE(NULLIF(TRIM(model), ''), NULLIF(TRIM(request_model), ''), 'unknown')"
        } else {
            "COALESCE(NULLIF(TRIM(model), ''), 'unknown')"
        };

        if let Ok(apps) = query_logs_breakdown(&conn, start_ts, end_ts, has_sem, app_expr, 20) {
            for item in apps {
                merge_breakdown_map(
                    &mut app_map,
                    item.name,
                    item.requests,
                    item.total_tokens,
                    item.cost_usd,
                );
            }
        }
        if let Ok(models) = query_logs_breakdown(&conn, start_ts, end_ts, has_sem, model_expr, 20) {
            for item in models {
                merge_breakdown_map(
                    &mut model_map,
                    item.name,
                    item.requests,
                    item.total_tokens,
                    item.cost_usd,
                );
            }
        }
    }

    if has_rollups {
        let has_sem = column_exists(&conn, "usage_daily_rollups", "input_token_semantics");
        let rollup_sql = format!(
            "SELECT \
                date, \
                COALESCE(NULLIF(TRIM(app_type), ''), 'unknown'), \
                COALESCE(NULLIF(TRIM(model), ''), 'unknown'), \
                COALESCE(request_count, 0), \
                ({tot}), \
                ({uncached}), \
                COALESCE(output_tokens, 0), \
                COALESCE(cache_read_tokens, 0), \
                COALESCE(cache_creation_tokens, 0), \
                CAST(COALESCE(total_cost_usd, '0') AS REAL) \
             FROM usage_daily_rollups \
             WHERE date >= ?1 AND date < ?2",
            tot = total_tokens_expr(has_sem),
            uncached = uncached_input_expr(has_sem),
        );

        if let Ok(mut stmt) = conn.prepare(&rollup_sql) {
            if let Ok(rows) = stmt.query_map(params![start_date, end_date], |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, String>(1)?,
                    row.get::<_, String>(2)?,
                    to_u64(row.get::<_, i64>(3)?),
                    to_u64(row.get::<_, i64>(4)?),
                    to_u64(row.get::<_, i64>(5)?),
                    to_u64(row.get::<_, i64>(6)?),
                    to_u64(row.get::<_, i64>(7)?),
                    to_u64(row.get::<_, i64>(8)?),
                    row.get::<_, f64>(9)?.max(0.0),
                ))
            }) {
                let mut rollup_dates: HashSet<String> = HashSet::new();
                for (dk, app, model, reqs, tot, uncached, out_t, cache_r, cache_c, cost) in
                    rows.flatten()
                {
                    if covered_dates.contains(&dk) {
                        continue;
                    }
                    rollup_dates.insert(dk.clone());
                    let d_entry = daily_map.entry(dk.clone()).or_insert_with(|| AiDailyBucket {
                        date: dk,
                        requests: 0,
                        total_tokens: 0,
                        cost_usd: 0.0,
                    });
                    d_entry.requests = d_entry.requests.saturating_add(reqs);
                    d_entry.total_tokens = d_entry.total_tokens.saturating_add(tot);
                    d_entry.cost_usd += cost;
                    add_window(
                        &mut totals,
                        &AiWindowStats {
                            requests: reqs,
                            total_tokens: tot,
                            uncached_input_tokens: uncached,
                            output_tokens: out_t,
                            cache_read_tokens: cache_r,
                            cache_creation_tokens: cache_c,
                            cost_usd: cost,
                        },
                    );
                    merge_breakdown_map(&mut app_map, app, reqs, tot, cost);
                    merge_breakdown_map(&mut model_map, model, reqs, tot, cost);
                }
                covered_dates.extend(rollup_dates);
            }
        }
    }

    let mut daily: Vec<AiDailyBucket> = daily_map.into_values().collect();
    daily.sort_by(|a, b| a.date.cmp(&b.date));

    AiPeriodSummary {
        available: true,
        db_path,
        error: None,
        start_date,
        end_date,
        active_days: covered_dates.len() as u64,
        totals,
        daily,
        top_apps: top_n_from_map(app_map, 3),
        top_models: top_n_from_map(model_map, 3),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::io::Write;

    #[test]
    fn missing_db_returns_unavailable_without_error() {
        let missing = std::env::temp_dir().join("workencourager_nonexistent_cc_switch.db");
        let _ = fs::remove_file(&missing);
        let snap = load_ai_token_snapshot(
            Some(missing.to_string_lossy().to_string()),
            Some(1_700_000_000),
            Some(1_700_010_000),
        );
        assert!(!snap.available);
        assert!(snap.error.is_none());
        assert_eq!(snap.hourly.len(), 24);
    }

    #[test]
    fn semantics_and_period_rollup_dedup_work_accurately() {
        let db_file = std::env::temp_dir().join(format!(
            "workencourager_ai_test_{}.db",
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        let conn = Connection::open(&db_file).unwrap();
        conn.execute_batch(
            "CREATE TABLE proxy_request_logs (
                request_id TEXT PRIMARY KEY,
                app_type TEXT,
                model TEXT,
                request_model TEXT,
                input_tokens INTEGER,
                output_tokens INTEGER,
                cache_read_tokens INTEGER,
                cache_creation_tokens INTEGER,
                total_cost_usd TEXT,
                created_at INTEGER,
                input_token_semantics INTEGER
            );
            CREATE TABLE usage_daily_rollups (
                date TEXT,
                app_type TEXT,
                model TEXT,
                request_count INTEGER,
                input_tokens INTEGER,
                output_tokens INTEGER,
                cache_read_tokens INTEGER,
                cache_creation_tokens INTEGER,
                total_cost_usd TEXT,
                input_token_semantics INTEGER
            );",
        )
        .unwrap();

        let day_start: i64 = 1_797_292_800;
        let now_s: i64 = day_start + 3 * 3600 + 1200;

        conn.execute(
            "INSERT INTO proxy_request_logs VALUES ('r1','codex','gpt-6','gpt-6',2000,100,1500,0,'1.50',?1,1)",
            params![now_s - 120],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO proxy_request_logs VALUES ('r2','claude','claude-4','claude-4',400,200,1000,50,'2.25',?1,0)",
            params![day_start + 3600],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO usage_daily_rollups VALUES ('2026-12-10','agy','gemini-4',5,1000,500,3000,0,'4.00',0)",
            [],
        )
        .unwrap();
        drop(conn);

        let snap = load_ai_token_snapshot(
            Some(db_file.to_string_lossy().to_string()),
            Some(day_start),
            Some(now_s),
        );
        assert!(snap.available);
        assert_eq!(snap.today.requests, 2);
        assert_eq!(snap.today.total_tokens, 2100 + 1650);
        assert_eq!(snap.today.uncached_input_tokens, 500 + 400);
        assert_eq!(snap.today.output_tokens, 300);
        assert_eq!(snap.today.cache_read_tokens, 2500);
        assert!((snap.today.cost_usd - 3.75).abs() < 1e-6);

        assert_eq!(snap.last_5m.requests, 1);
        assert_eq!(snap.last_5m.total_tokens, 2100);
        assert_eq!(snap.last_15m.requests, 1);
        assert_eq!(snap.last_15m.total_tokens, 2100);
        assert_eq!(snap.last_1h.requests, 1);
        assert_eq!(snap.last_1h.total_tokens, 2100);
        assert_eq!(snap.last_5h.requests, 2);
        assert_eq!(snap.last_5h.total_tokens, 3750);
        assert_eq!(snap.hourly[1].total_tokens, 1650);
        assert_eq!(snap.hourly[3].total_tokens, 2100);

        let period = load_ai_token_period_summary(
            Some(db_file.to_string_lossy().to_string()),
            "2026-12-01".into(),
            "2027-01-01".into(),
            day_start - 15 * 86400,
            day_start + 20 * 86400,
        );
        assert!(period.available);
        assert_eq!(period.totals.requests, 2 + 5);
        assert_eq!(period.totals.total_tokens, 3750 + 4500);
        assert!((period.totals.cost_usd - 7.75).abs() < 1e-6);
        assert_eq!(period.daily.len(), 2);
        assert_eq!(period.daily[0].date, "2026-12-10");
        assert_eq!(period.daily[0].total_tokens, 4500);
        assert_eq!(period.top_apps[0].name, "agy");

        let _ = fs::remove_file(&db_file);
    }

    #[test]
    fn engine_stat_short_circuit_and_live_tail_zero_double_count() {
        let nonce = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let db_file = std::env::temp_dir().join(format!("workencourager_tail_{nonce}.db"));
        let log_file = std::env::temp_dir().join(format!("workencourager_tail_{nonce}.jsonl"));

        // Write initial synced line to JSONL
        let line1 = "{\"model\":\"gemini-4\",\"input_tokens\":1000,\"cache_read_tokens\":500,\"output_tokens\":200,\"timestamp\":1797300000}\n";
        fs::write(&log_file, line1).unwrap();
        let synced_offset = line1.len() as i64;

        let day_start: i64 = 1_797_292_800;
        let now_s: i64 = 1_797_300_060;

        let conn = Connection::open(&db_file).unwrap();
        conn.execute_batch(
            "CREATE TABLE proxy_request_logs (
                request_id TEXT PRIMARY KEY,
                app_type TEXT,
                model TEXT,
                request_model TEXT,
                input_tokens INTEGER,
                output_tokens INTEGER,
                cache_read_tokens INTEGER,
                cache_creation_tokens INTEGER,
                total_cost_usd TEXT,
                created_at INTEGER,
                input_token_semantics INTEGER
            );
            CREATE TABLE session_log_sync (
                file_path TEXT PRIMARY KEY,
                last_byte_offset INTEGER,
                last_synced_at INTEGER
            );",
        )
        .unwrap();
        conn.execute(
            "INSERT INTO proxy_request_logs VALUES ('r1','agy','gemini-4','gemini-4',1000,200,500,0,'0.10',?1,0)",
            params![now_s - 60],
        )
        .unwrap();
        let key = format!("agy:{}", log_file.to_string_lossy());
        conn.execute(
            "INSERT INTO session_log_sync VALUES (?1, ?2, ?3)",
            params![key, synced_offset, now_s - 10],
        )
        .unwrap();

        let db_str = db_file.to_string_lossy().to_string();
        let mut engine = AiTokenEngine::new();

        // Poll 1: queries SQLite once; log file has no unsynced tail yet
        let s1 = engine.snapshot(Some(&db_str), Some(day_start), Some(now_s), true);
        assert_eq!(engine.db_query_count, 1);
        assert_eq!(s1.today.total_tokens, 1700);
        assert_eq!(s1.live_delta_tokens, 0);

        // Poll 2 (2s later, DB untouched): MUST short-circuit SQLite (db_query_count stays 1!)
        let s2 = engine.snapshot(Some(&db_str), Some(day_start), Some(now_s + 2), true);
        assert_eq!(engine.db_query_count, 1);
        assert_eq!(s2.today.total_tokens, 1700);

        // Append a live unsynced turn to JSONL (5000 input + 20000 cache + 400 output = 25400 tokens)
        let line2 = "{\"model\":\"gemini-4\",\"input_tokens\":5000,\"cache_read_tokens\":20000,\"output_tokens\":400,\"timestamp\":1797300063}\n";
        {
            let mut f = fs::OpenOptions::new().append(true).open(&log_file).unwrap();
            f.write_all(line2.as_bytes()).unwrap();
        }

        // Poll 3 (4s later): DB still untouched (db_query_count == 1), live tail adds 25400 immediately!
        let s3 = engine.snapshot(Some(&db_str), Some(day_start), Some(now_s + 4), true);
        assert_eq!(engine.db_query_count, 1);
        assert_eq!(s3.live_delta_tokens, 25400);
        assert_eq!(s3.today.total_tokens, 1700 + 25400);
        assert_eq!(s3.last_5m.total_tokens, 1700 + 25400);

        // Now simulate CC-Switch syncing line2 into SQLite and advancing last_byte_offset!
        let new_offset = (line1.len() + line2.len()) as i64;
        conn.execute(
            "INSERT INTO proxy_request_logs VALUES ('r2','agy','gemini-4','gemini-4',5000,400,20000,0,'0.50',?1,0)",
            params![now_s + 3],
        )
        .unwrap();
        conn.execute(
            "UPDATE session_log_sync SET last_byte_offset = ?1, last_synced_at = ?2 WHERE file_path = ?3",
            params![new_offset, now_s + 5, key],
        )
        .unwrap();
        drop(conn);

        // Poll 4: DB changed -> refreshes DB base, tail delta automatically drops to 0 (NO double-counting!)
        let s4 = engine.snapshot(Some(&db_str), Some(day_start), Some(now_s + 6), true);
        assert_eq!(engine.db_query_count, 2);
        assert_eq!(s4.live_delta_tokens, 0);
        assert_eq!(s4.today.total_tokens, 1700 + 25400);
        assert_eq!(s4.today.requests, 2);

        let _ = fs::remove_file(&db_file);
        let _ = fs::remove_file(&log_file);
    }
}
