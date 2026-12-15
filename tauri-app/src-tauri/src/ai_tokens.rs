use rusqlite::{params, Connection, OpenFlags};
use serde::Serialize;
use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

#[derive(Serialize, Default, Clone)]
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

#[derive(Serialize, Default, Clone)]
#[serde(rename_all = "camelCase")]
pub struct AiHourlyBucket {
    pub hour: u8,
    pub requests: u64,
    pub total_tokens: u64,
    pub cost_usd: f64,
}

#[derive(Serialize, Default, Clone)]
#[serde(rename_all = "camelCase")]
pub struct AiBreakdownItem {
    pub name: String,
    pub requests: u64,
    pub total_tokens: u64,
    pub cost_usd: f64,
}

#[derive(Serialize, Default, Clone)]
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
}

#[derive(Serialize, Default, Clone)]
#[serde(rename_all = "camelCase")]
pub struct AiDailyBucket {
    pub date: String,
    pub requests: u64,
    pub total_tokens: u64,
    pub cost_usd: f64,
}

#[derive(Serialize, Default, Clone)]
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
    let _ = conn.execute_batch("PRAGMA query_only = ON;");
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

pub fn load_ai_token_snapshot(
    custom_path: Option<String>,
    today_start_sec: Option<i64>,
    now_sec: Option<i64>,
) -> AiTokenSnapshot {
    let now_ms = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);
    let now_s = now_sec.unwrap_or((now_ms / 1000) as i64);
    let path = resolve_db_path(custom_path.as_deref());
    let db_path = path.to_string_lossy().to_string();

    let empty_hourly = || -> Vec<AiHourlyBucket> {
        (0..24u8)
            .map(|hour| AiHourlyBucket {
                hour,
                requests: 0,
                total_tokens: 0,
                cost_usd: 0.0,
            })
            .collect()
    };

    if !path.exists() {
        return AiTokenSnapshot {
            available: false,
            db_path,
            error: None,
            updated_at_ms: now_ms,
            hourly: empty_hourly(),
            ..Default::default()
        };
    }

    let conn = match open_readonly(&path) {
        Ok(c) => c,
        Err(err) => {
            return AiTokenSnapshot {
                available: false,
                db_path,
                error: Some(err),
                updated_at_ms: now_ms,
                hourly: empty_hourly(),
                ..Default::default()
            };
        }
    };

    if !table_exists(&conn, "proxy_request_logs") {
        return AiTokenSnapshot {
            available: false,
            db_path,
            error: Some("未在数据库中找到 proxy_request_logs 表".into()),
            updated_at_ms: now_ms,
            hourly: empty_hourly(),
            ..Default::default()
        };
    }

    let has_semantics = column_exists(&conn, "proxy_request_logs", "input_token_semantics");
    let has_request_model = column_exists(&conn, "proxy_request_logs", "request_model");

    let day_start = today_start_sec.unwrap_or_else(|| {
        conn.query_row(
            "SELECT CAST(strftime('%s', date('now', 'localtime') || ' 00:00:00', 'utc') AS INTEGER)",
            [],
            |r| r.get::<_, i64>(0),
        )
        .unwrap_or(now_s - (now_s.rem_euclid(86400)))
    });
    let day_end = day_start + 86400;

    let today = match query_logs_window(&conn, day_start, day_end, has_semantics) {
        Ok(w) => w,
        Err(err) => {
            return AiTokenSnapshot {
                available: false,
                db_path,
                error: Some(err),
                updated_at_ms: now_ms,
                hourly: empty_hourly(),
                ..Default::default()
            };
        }
    };
    let last_5m =
        query_logs_window(&conn, now_s - 300, now_s + 60, has_semantics).unwrap_or_default();
    let last_15m =
        query_logs_window(&conn, now_s - 900, now_s + 60, has_semantics).unwrap_or_default();
    let last_1h =
        query_logs_window(&conn, now_s - 3600, now_s + 60, has_semantics).unwrap_or_default();
    let last_5h =
        query_logs_window(&conn, now_s - 18000, now_s + 60, has_semantics).unwrap_or_default();

    let mut hourly = empty_hourly();
    let hourly_sql = format!(
        "SELECT \
            CAST((created_at - ?1) / 3600 AS INTEGER) AS hr, \
            COUNT(*), \
            COALESCE(SUM({tot}), 0), \
            COALESCE(SUM(CAST(COALESCE(total_cost_usd, '0') AS REAL)), 0.0) \
         FROM proxy_request_logs \
         WHERE created_at >= ?1 AND created_at < ?2 \
         GROUP BY hr",
        tot = total_tokens_expr(has_semantics),
    );
    if let Ok(mut stmt) = conn.prepare(&hourly_sql) {
        if let Ok(rows) = stmt.query_map(params![day_start, day_end], |row| {
            Ok((
                row.get::<_, i64>(0)?,
                to_u64(row.get::<_, i64>(1)?),
                to_u64(row.get::<_, i64>(2)?),
                row.get::<_, f64>(3)?.max(0.0),
            ))
        }) {
            for (hr, reqs, toks, cost) in rows.flatten() {
                if (0..24).contains(&hr) {
                    let bucket = &mut hourly[hr as usize];
                    bucket.requests = reqs;
                    bucket.total_tokens = toks;
                    bucket.cost_usd = cost;
                }
            }
        }
    }

    let app_expr = "COALESCE(NULLIF(TRIM(app_type), ''), 'unknown')";
    let model_expr = if has_request_model {
        "COALESCE(NULLIF(TRIM(model), ''), NULLIF(TRIM(request_model), ''), 'unknown')"
    } else {
        "COALESCE(NULLIF(TRIM(model), ''), 'unknown')"
    };

    let top_apps = query_logs_breakdown(&conn, day_start, day_end, has_semantics, app_expr, 3)
        .unwrap_or_default();
    let top_models = query_logs_breakdown(&conn, day_start, day_end, has_semantics, model_expr, 3)
        .unwrap_or_default();

    AiTokenSnapshot {
        available: true,
        db_path,
        error: None,
        updated_at_ms: now_ms,
        today,
        last_5m,
        last_15m,
        last_1h,
        last_5h,
        hourly,
        top_apps,
        top_models,
    }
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

        // Day start: 2026-12-15 00:00:00 UTC = 1797292800
        let day_start: i64 = 1_797_292_800;
        let now_s: i64 = day_start + 3 * 3600 + 1200; // hour 3, +20m

        // Row 1: Codex semantics=1 (input_tokens=2000 includes cache_read=1500 => uncached=500, total=2000+100=2100)
        // Placed 120s before now_s so it falls inside last_5m, last_1h, last_5h, and today
        conn.execute(
            "INSERT INTO proxy_request_logs VALUES ('r1','codex','gpt-6','gpt-6',2000,100,1500,0,'1.50',?1,1)",
            params![now_s - 120],
        )
        .unwrap();
        // Row 2: Claude semantics=0 (input_tokens=400 exclusive of cache_read=1000 => uncached=400, total=400+200+1000+50=1650)
        conn.execute(
            "INSERT INTO proxy_request_logs VALUES ('r2','claude','claude-4','claude-4',400,200,1000,50,'2.25',?1,0)",
            params![day_start + 3600],
        )
        .unwrap();

        // Historical rollup day (2026-12-10) should be included in period summary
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

        // Only r1 is within last 5m, last 15m, and last 1h
        assert_eq!(snap.last_5m.requests, 1);
        assert_eq!(snap.last_5m.total_tokens, 2100);
        assert_eq!(snap.last_15m.requests, 1);
        assert_eq!(snap.last_15m.total_tokens, 2100);
        assert_eq!(snap.last_1h.requests, 1);
        assert_eq!(snap.last_1h.total_tokens, 2100);
        // Both r1 and r2 are within last 5h
        assert_eq!(snap.last_5h.requests, 2);
        assert_eq!(snap.last_5h.total_tokens, 3750);
        // Hourly buckets: hour 1 has r2 (1650), hour 3 has r1 (2100)
        assert_eq!(snap.hourly[1].total_tokens, 1650);
        assert_eq!(snap.hourly[3].total_tokens, 2100);

        // Period summary merges logs + non-overlapping rollup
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
}
