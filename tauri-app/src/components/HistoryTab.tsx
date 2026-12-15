import React, { useEffect, useMemo, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Cpu, Download, TrendingUp } from 'lucide-react';
import {
  AiPeriodSummary,
  BankSettings,
  DayRecord,
  MaskMode,
  PeriodRange,
  bankAiCacheHitRate,
  bankDayAmount,
  bankFormatAiAppLabel,
  bankFormatDuration,
  bankFormatMoney,
  bankFormatTokens,
  bankFormatUsd,
  bankHistoryDate,
  bankHistoryDateKey,
  bankIsRestDay,
  bankManualMinutes,
  bankMonthRange,
  bankOvertime,
  bankPeriodComparison,
  bankPeriodTotals,
  bankRecentEffectiveRate,
  bankWeekRange,
  bankWeekdayAverages,
  defaultSettings,
} from '../lib/bankCore';
import { ThemeTokens } from './theme';

interface HistoryTabProps {
  days: Record<string, DayRecord>;
  todayKey: string;
  settings?: BankSettings;
  maskMode: MaskMode;
  aiTokenEnabled?: boolean;
  ccSwitchDbPath?: string;
  themeClasses: ThemeTokens;
  onExportCsv: () => void;
  onExportJson: () => void;
}

type PeriodMode = 'week' | 'month';
type ChartMetric = 'hours' | 'tokens';
type SortField = 'date' | 'active' | 'overtime' | 'amount';

const WEEKDAY_NAMES = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];

function formatRangeLabel(range: PeriodRange): string {
  if (range.type === 'month') {
    return `${range.start.slice(0, 4)}年${range.start.slice(5, 7)}月`;
  }
  const endObj = bankHistoryDate(range.end);
  if (!endObj) return range.start;
  endObj.setDate(endObj.getDate() - 1);
  return `${range.start.slice(5)} ~ ${bankHistoryDateKey(endObj).slice(5)}`;
}

function enumerateRangeDates(range: PeriodRange): string[] {
  const out: string[] = [];
  const cursor = bankHistoryDate(range.start);
  while (cursor && bankHistoryDateKey(cursor) < range.end) {
    out.push(bankHistoryDateKey(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }
  return out;
}

export const HistoryTab: React.FC<HistoryTabProps> = ({
  days,
  todayKey,
  settings,
  maskMode,
  aiTokenEnabled = true,
  ccSwitchDbPath = '',
  themeClasses,
  onExportCsv,
  onExportJson,
}) => {
  const effectiveSettings = settings ?? defaultSettings();
  const recentRate = useMemo(
    () => bankRecentEffectiveRate(days, todayKey, effectiveSettings, 7),
    [days, todayKey, effectiveSettings],
  );
  const [periodMode, setPeriodMode] = useState<PeriodMode>('month');
  const [anchorDate, setAnchorDate] = useState<string>(todayKey);
  const [sortField, setSortField] = useState<SortField>('date');
  const [sortAsc, setSortAsc] = useState<boolean>(false);
  const [hoveredDate, setHoveredDate] = useState<string | null>(null);
  const [chartMetric, setChartMetric] = useState<ChartMetric>('hours');
  const [aiPeriod, setAiPeriod] = useState<AiPeriodSummary | null>(null);

  const range: PeriodRange = useMemo(() => {
    if (periodMode === 'week') {
      return bankWeekRange(anchorDate) ?? bankWeekRange(todayKey)!;
    }
    return bankMonthRange(anchorDate.slice(0, 7)) ?? bankMonthRange(todayKey.slice(0, 7))!;
  }, [periodMode, anchorDate, todayKey]);

  useEffect(() => {
    if (!aiTokenEnabled) {
      setAiPeriod(null);
      return;
    }
    const startObj = bankHistoryDate(range.start);
    const endObj = bankHistoryDate(range.end);
    if (!startObj || !endObj) return;
    let cancelled = false;
    void invoke<AiPeriodSummary>('get_ai_token_period_summary', {
      dbPath: ccSwitchDbPath.trim() ? ccSwitchDbPath.trim() : null,
      startDate: range.start,
      endDate: range.end,
      startTs: Math.floor(startObj.getTime() / 1000),
      endTs: Math.floor(endObj.getTime() / 1000),
    })
      .then(res => {
        if (!cancelled) setAiPeriod(res);
      })
      .catch(() => {
        if (!cancelled) setAiPeriod(null);
      });
    return () => {
      cancelled = true;
    };
  }, [aiTokenEnabled, ccSwitchDbPath, range.start, range.end]);

  const dateList = useMemo(() => enumerateRangeDates(range), [range]);
  const totals = useMemo(() => bankPeriodTotals(days, range), [days, range]);
  const comparison = useMemo(() => bankPeriodComparison(days, range), [days, range]);
  const weekdayAverages = useMemo(() => bankWeekdayAverages(days, range), [days, range]);

  const maxSeconds = useMemo(() => {
    let max = 0;
    for (const d of dateList) {
      const rec = days[d];
      if (rec && rec.activeSeconds > max) max = rec.activeSeconds;
    }
    return max;
  }, [dateList, days]);

  const aiDailyMap = useMemo(() => {
    const map: Record<string, { requests: number; totalTokens: number; costUsd: number }> = {};
    for (const item of aiPeriod?.daily ?? []) {
      map[item.date] = {
        requests: item.requests,
        totalTokens: item.totalTokens,
        costUsd: item.costUsd,
      };
    }
    return map;
  }, [aiPeriod?.daily]);

  const maxDailyTokens = useMemo(() => {
    let max = 0;
    for (const d of dateList) {
      const tok = aiDailyMap[d]?.totalTokens ?? 0;
      if (tok > max) max = tok;
    }
    return max;
  }, [dateList, aiDailyMap]);

  const aiChartAvailable = Boolean(aiTokenEnabled && aiPeriod?.available);
  const effectiveChartMetric: ChartMetric = aiChartAvailable ? chartMetric : 'hours';

  const maxWeekdayAvg = useMemo(() => {
    let max = 0;
    for (const w of weekdayAverages) {
      if (w.averageActiveSeconds > max) max = w.averageActiveSeconds;
    }
    return max;
  }, [weekdayAverages]);

  const recordedRows = useMemo(() => {
    const rows = dateList
      .filter(k => Boolean(days[k]))
      .map(k => ({ key: k, rec: days[k] }));
    rows.sort((a, b) => {
      let cmp = 0;
      if (sortField === 'date') cmp = a.key.localeCompare(b.key);
      else if (sortField === 'active') cmp = a.rec.activeSeconds - b.rec.activeSeconds;
      else if (sortField === 'overtime') cmp = bankOvertime(a.rec) - bankOvertime(b.rec);
      else if (sortField === 'amount') cmp = bankDayAmount(a.rec) - bankDayAmount(b.rec);
      return sortAsc ? cmp : -cmp;
    });
    return rows;
  }, [dateList, days, sortField, sortAsc]);

  const shiftPeriod = (delta: number) => {
    const d = bankHistoryDate(anchorDate) ?? bankHistoryDate(todayKey)!;
    if (periodMode === 'week') {
      d.setDate(d.getDate() + delta * 7);
    } else {
      d.setDate(1);
      d.setMonth(d.getMonth() + delta);
    }
    setAnchorDate(bankHistoryDateKey(d));
    setHoveredDate(null);
  };

  const toggleSort = (field: SortField) => {
    if (sortField === field) setSortAsc(prev => !prev);
    else {
      setSortField(field);
      setSortAsc(false);
    }
  };

  const firstDateObj = bankHistoryDate(range.start);
  const leadingBlanks = firstDateObj ? (firstDateObj.getDay() + 6) % 7 : 0;

  const intensityClass = (sec: number) => {
    if (sec <= 0) return themeClasses.heat0;
    const ratio = maxSeconds > 0 ? sec / maxSeconds : 0;
    if (ratio >= 0.85) return themeClasses.heat4;
    if (ratio >= 0.55) return themeClasses.heat3;
    if (ratio >= 0.25) return themeClasses.heat2;
    return themeClasses.heat1;
  };

  const activeDeltaHours =
    comparison.previous && comparison.previous.days > 0
      ? (totals.activeSeconds - comparison.previous.activeSeconds) / 3600
      : null;

  const overtimeDeltaHours =
    comparison.previous && comparison.previous.days > 0
      ? (totals.overtimeSeconds - comparison.previous.overtimeSeconds) / 3600
      : null;

  const hoveredRecord = hoveredDate ? days[hoveredDate] : null;

  const SortIndicator: React.FC<{ field: SortField }> = ({ field }) =>
    sortField !== field ? null : sortAsc ? (
      <ArrowUp size={11} className="inline ml-0.5" />
    ) : (
      <ArrowDown size={11} className="inline ml-0.5" />
    );

  return (
    <div className="space-y-3">
      {/* Header & Period Ledger Summary */}
      <section className={`rounded-2xl border p-3.5 space-y-3 ${themeClasses.heroCard}`}>
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className={`font-ledger-mono text-[9px] tracking-[0.16em] uppercase ${themeClasses.muted}`}>
              LEDGER ARCHIVE
            </div>
            <h2 className="font-ledger-serif text-[15px] font-bold leading-tight mt-0.5">
              每天都算数 · <span className="font-sans text-xs font-medium">{formatRangeLabel(range)}</span>
            </h2>
          </div>

          <div className="flex items-center gap-1">
            <div className={`inline-flex rounded-lg p-0.5 ${themeClasses.subtleBg}`}>
              {(['week', 'month'] as const).map(m => (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    setPeriodMode(m);
                    setHoveredDate(null);
                  }}
                  className={`px-2 py-1 rounded-md text-[11px] cursor-pointer transition ${
                    periodMode === m ? themeClasses.btnActive : themeClasses.sub
                  }`}
                >
                  {m === 'week' ? '周' : '月'}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => shiftPeriod(-1)}
              className={`p-1.5 rounded-lg cursor-pointer transition ${themeClasses.btn}`}
              title={periodMode === 'week' ? '上周' : '上月'}
            >
              <ChevronLeft size={13} />
            </button>
            <button
              type="button"
              onClick={() => {
                setAnchorDate(todayKey);
                setHoveredDate(null);
              }}
              className={`px-2 py-1 rounded-lg text-[11px] cursor-pointer transition ${themeClasses.btn}`}
            >
              本期
            </button>
            <button
              type="button"
              onClick={() => shiftPeriod(1)}
              className={`p-1.5 rounded-lg cursor-pointer transition ${themeClasses.btn}`}
              title={periodMode === 'week' ? '下周' : '下月'}
            >
              <ChevronRight size={13} />
            </button>
          </div>
        </div>

        {/* 4 Ledger KPI Cells */}
        <div className="grid grid-cols-4 gap-2">
          <div className={`rounded-xl px-2.5 py-2 ${themeClasses.subtleBg}`}>
            <div className={`text-[10px] ${themeClasses.sub}`}>参考金额</div>
            <div className={`font-ledger-num text-[13px] font-bold mt-0.5 truncate ${themeClasses.accent}`}>
              {bankFormatMoney(totals.amount, 2, maskMode)}
            </div>
          </div>
          <div className={`rounded-xl px-2.5 py-2 ${themeClasses.subtleBg}`}>
            <div className={`text-[10px] ${themeClasses.sub}`}>活跃工时</div>
            <div className="font-ledger-num text-[13px] font-bold mt-0.5">
              {(totals.activeSeconds / 3600).toFixed(1)}h
            </div>
          </div>
          <div className={`rounded-xl px-2.5 py-2 ${themeClasses.subtleBg}`}>
            <div className={`text-[10px] ${themeClasses.sub}`}>加班时长</div>
            <div className="font-ledger-num text-[13px] font-bold mt-0.5">
              {(totals.overtimeSeconds / 3600).toFixed(1)}h
            </div>
          </div>
          <div className={`rounded-xl px-2.5 py-2 ${themeClasses.subtleBg}`}>
            <div className={`text-[10px] ${themeClasses.sub}`}>记录天数</div>
            <div className="font-ledger-num text-[13px] font-bold mt-0.5">{totals.days} 天</div>
          </div>
        </div>

        {/* Structured Period-over-Period Comparison Strip */}
        <div className={`pt-2.5 border-t border-dashed ${themeClasses.dashedDivider}`}>
          {comparison.previous && comparison.previous.days > 0 && comparison.previousRange ? (
            <div className="space-y-1.5">
              <div className={`text-[10px] flex items-center gap-1.5 ${themeClasses.sub}`}>
                <TrendingUp size={12} className={themeClasses.accentText} />
                <span>较上期（{formatRangeLabel(comparison.previousRange)}）</span>
              </div>
              <div className="flex flex-wrap gap-1.5 text-[10px]">
                <span
                  className={`px-2 py-0.5 rounded-full border font-ledger-mono ${
                    activeDeltaHours !== null && activeDeltaHours >= 0
                      ? themeClasses.positivePill
                      : themeClasses.warnPill
                  }`}
                >
                  活跃 {activeDeltaHours !== null && activeDeltaHours >= 0 ? '+' : ''}
                  {activeDeltaHours?.toFixed(1)}h
                </span>
                <span className={`px-2 py-0.5 rounded-full border font-ledger-mono ${themeClasses.neutralPill}`}>
                  加班 {overtimeDeltaHours !== null && overtimeDeltaHours >= 0 ? '+' : ''}
                  {overtimeDeltaHours?.toFixed(1)}h
                </span>
                <span className={`px-2 py-0.5 rounded-full border font-ledger-mono ${themeClasses.neutralPill}`}>
                  出勤 {totals.days}/{comparison.previous.days}天
                </span>
                {maskMode === 'none' && (
                  <span className={`px-2 py-0.5 rounded-full border font-ledger-mono ${themeClasses.infoPill}`}>
                    上期 {bankFormatMoney(comparison.previous.amount, 2, 'none')}
                  </span>
                )}
              </div>
            </div>
          ) : (
            <div className={`text-[11px] flex items-center gap-1.5 ${themeClasses.muted}`}>
              <TrendingUp size={12} />
              <span>环比上期：上一周期暂无已保存记录</span>
            </div>
          )}
        </div>

        {/* Read-Only 7-Day Real Effective Hourly Rate Reference Strip */}
        {recentRate.activeDays > 0 && (
          <div className={`pt-2.5 border-t border-dashed space-y-1.5 ${themeClasses.dashedDivider}`}>
            <div className="flex items-center justify-between gap-2 text-[10px]">
              <span className={themeClasses.sub}>
                近 7 天日均活跃{' '}
                <strong className="font-ledger-mono">{recentRate.avgActiveHours.toFixed(1)}h</strong>（
                {recentRate.activeDays} 天）
              </span>
              <span
                className={`px-1.5 py-0.5 rounded-full border font-ledger-mono text-[9.5px] ${
                  recentRate.ratioPercent < 95
                    ? themeClasses.warnPill
                    : recentRate.ratioPercent >= 98
                      ? themeClasses.positivePill
                      : themeClasses.neutralPill
                }`}
                title="真实有效时薪占名义时薪的比例（仅作观察参考，不影响工时银行计薪口径）"
              >
                时薪效率 {Math.round(recentRate.ratioPercent)}%
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className={themeClasses.sub}>
                真实有效时薪{' '}
                <strong className={`font-ledger-mono ${themeClasses.accentText}`}>
                  {bankFormatMoney(recentRate.effectiveHourlyRate, 2, maskMode)}/h
                </strong>
              </span>
              <span className={`font-ledger-mono text-[10px] ${themeClasses.muted}`}>
                名义 {bankFormatMoney(recentRate.nominalHourlyRate, 2, maskMode)}/h
              </span>
            </div>
          </div>
        )}
      </section>

      {/* Period AI Compute Summary Strip (auto-hidden when CC-Switch DB unavailable or disabled) */}
      {aiTokenEnabled && aiPeriod?.available && (
        <section className={`rounded-2xl border px-3.5 py-2.5 space-y-1.5 ${themeClasses.card}`}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <Cpu size={13} className={`shrink-0 ${themeClasses.accentText}`} />
              <span className="text-xs font-semibold shrink-0">本期 AI 算力</span>
              {aiPeriod.activeDays > 0 && (
                <span
                  className={`font-ledger-mono text-[9.5px] px-1.5 py-0.5 rounded-full border shrink-0 ${themeClasses.neutralPill}`}
                >
                  {aiPeriod.activeDays}天有调用
                </span>
              )}
            </div>
            <span className={`font-ledger-mono text-xs font-bold shrink-0 ${themeClasses.accentText}`}>
              {bankFormatUsd(aiPeriod.totals.costUsd, maskMode)}
            </span>
          </div>

          {aiPeriod.totals.totalTokens > 0 ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] font-ledger-mono">
                <span>
                  总计 <strong>{bankFormatTokens(aiPeriod.totals.totalTokens)}</strong>
                  <span className={`ml-1.5 text-[10px] ${themeClasses.sub}`}>
                    ({aiPeriod.totals.requests}次)
                  </span>
                </span>
                <span className={`text-[10px] ${themeClasses.sub}`}>
                  净入 {bankFormatTokens(aiPeriod.totals.uncachedInputTokens)} · 净出{' '}
                  {bankFormatTokens(aiPeriod.totals.outputTokens)} · 缓存命中{' '}
                  {bankAiCacheHitRate(aiPeriod.totals).toFixed(1)}%
                </span>
              </div>
              {(aiPeriod.topApps.length > 0 || aiPeriod.topModels.length > 0) && (
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  {aiPeriod.topApps.slice(0, 3).map(app => {
                    const share = Math.round((app.totalTokens / aiPeriod.totals.totalTokens) * 100);
                    return (
                      <span
                        key={app.name}
                        className={`px-2 py-0.5 rounded-full border text-[10px] font-ledger-mono ${themeClasses.neutralPill}`}
                      >
                        {bankFormatAiAppLabel(app.name)} {share}%
                      </span>
                    );
                  })}
                  {aiPeriod.topModels[0] && (
                    <span
                      className={`px-2 py-0.5 rounded-full border text-[10px] font-ledger-mono truncate max-w-[180px] ${themeClasses.infoPill}`}
                      title={`主力模型：${aiPeriod.topModels[0].name}（${bankFormatTokens(aiPeriod.topModels[0].totalTokens)}）`}
                    >
                      主力 {aiPeriod.topModels[0].name}
                    </span>
                  )}
                </div>
              )}
            </>
          ) : (
            <div className={`text-[11px] ${themeClasses.muted}`}>
              该周期内暂无 CC-Switch 调用记录
            </div>
          )}
        </section>
      )}

      {/* Daily Active Hours / AI Tokens Bar Chart */}
      <section className={`rounded-2xl border p-3.5 space-y-2 ${themeClasses.card}`}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <h3 className="text-xs font-semibold shrink-0">
              {effectiveChartMetric === 'tokens' ? '每日 AI 算力' : '每日活跃工时'}
            </h3>
            {aiChartAvailable && (
              <div className={`inline-flex rounded-lg p-0.5 text-[10px] shrink-0 ${themeClasses.subtleBg}`}>
                {(
                  [
                    ['hours', '工时'],
                    ['tokens', '算力'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setChartMetric(id)}
                    className={`px-1.5 py-0.5 rounded-md cursor-pointer transition ${
                      effectiveChartMetric === id ? themeClasses.btnActive : themeClasses.sub
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>
          <span className={`font-ledger-mono text-[10px] truncate ${themeClasses.sub}`}>
            {effectiveChartMetric === 'tokens'
              ? hoveredDate
                ? aiDailyMap[hoveredDate]
                  ? `${hoveredDate} · ${bankFormatTokens(aiDailyMap[hoveredDate].totalTokens)} · ${aiDailyMap[hoveredDate].requests}次 · ${bankFormatUsd(aiDailyMap[hoveredDate].costUsd, maskMode)}`
                  : `${hoveredDate} · 无调用`
                : `峰值 ${bankFormatTokens(maxDailyTokens)} · 悬停查看`
              : hoveredDate
                ? hoveredRecord
                  ? `${hoveredDate} · ${(hoveredRecord.activeSeconds / 3600).toFixed(2)}h · 班 ${(bankOvertime(hoveredRecord) / 3600).toFixed(1)}h · ${bankFormatMoney(bankDayAmount(hoveredRecord), 2, maskMode)}`
                  : `${hoveredDate} · 无记录`
                : `峰值 ${(maxSeconds / 3600).toFixed(2)}h · 悬停查看`}
          </span>
        </div>

        <div className="h-24 flex items-end gap-[3px] pt-2 pb-1">
          {dateList.map(dateKey => {
            const rec = days[dateKey];
            const aiRec = aiDailyMap[dateKey];
            const val = effectiveChartMetric === 'tokens' ? (aiRec?.totalTokens ?? 0) : (rec?.activeSeconds ?? 0);
            const maxVal = effectiveChartMetric === 'tokens' ? maxDailyTokens : maxSeconds;
            const heightPct =
              maxVal > 0 ? Math.max(val > 0 ? 7 : 0, Math.round((val / maxVal) * 100)) : 0;
            const dayNum = Number(dateKey.slice(8, 10));
            const showLabel =
              periodMode === 'week' || dayNum === 1 || dayNum % 5 === 0 || dayNum === dateList.length;
            const isHovered = hoveredDate === dateKey;
            const isToday = dateKey === todayKey;
            const barTitle =
              effectiveChartMetric === 'tokens'
                ? `${dateKey} ${aiRec ? `${bankFormatTokens(aiRec.totalTokens)} (${aiRec.requests}次)` : '无调用'}`
                : `${dateKey} ${rec ? `活跃 ${bankFormatDuration(rec.activeSeconds)}` : '暂无记录'}`;
            return (
              <button
                key={dateKey}
                type="button"
                onMouseEnter={() => setHoveredDate(dateKey)}
                onFocus={() => setHoveredDate(dateKey)}
                onMouseLeave={() => setHoveredDate(prev => (prev === dateKey ? null : prev))}
                title={barTitle}
                className="flex-1 h-full flex flex-col items-center justify-end gap-1 group cursor-pointer"
              >
                <div className="w-full flex-1 flex items-end justify-center">
                  <div
                    className={`w-full max-w-[16px] rounded-t transition-all ${
                      val > 0
                        ? isHovered || isToday
                          ? themeClasses.chartBarActive
                          : themeClasses.chartBar
                        : `${themeClasses.chartBarEmpty} h-[2px]`
                    }`}
                    style={val > 0 ? { height: `${heightPct}%` } : undefined}
                  />
                </div>
                <span
                  className={`font-ledger-mono text-[9px] leading-none h-2.5 ${
                    isToday ? `${themeClasses.accentText} font-bold` : themeClasses.muted
                  }`}
                >
                  {showLabel ? dayNum : ''}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Calendar Activity Grid + Weekday Averages */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <section className={`rounded-2xl border p-3.5 space-y-2 ${themeClasses.card}`}>
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold">活跃日历热力</h3>
            <span className={`text-[10px] ${themeClasses.muted}`}>一 ~ 日</span>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center text-[10px]">
            {['一', '二', '三', '四', '五', '六', '日'].map(d => (
              <div key={d} className={themeClasses.muted}>
                {d}
              </div>
            ))}
            {Array.from({ length: leadingBlanks }).map((_, i) => (
              <div key={`blank-${i}`} className="h-6" />
            ))}
            {dateList.map(dateKey => {
              const rec = days[dateKey];
              const sec = rec?.activeSeconds ?? 0;
              const dayNum = Number(dateKey.slice(8, 10));
              return (
                <div
                  key={dateKey}
                  onMouseEnter={() => setHoveredDate(dateKey)}
                  onMouseLeave={() => setHoveredDate(prev => (prev === dateKey ? null : prev))}
                  title={`${dateKey}：${rec ? `${(sec / 3600).toFixed(2)}h` : '无记录'}`}
                  className={`h-6 rounded-md border flex items-center justify-center font-ledger-mono text-[10px] cursor-default transition ${intensityClass(
                    sec,
                  )} ${
                    dateKey === todayKey
                      ? `ring-2 ring-offset-1 font-bold ${
                          themeClasses.isLight
                            ? 'ring-[#b5372b] ring-offset-[#fdfaf3]'
                            : 'ring-[#eab665] ring-offset-[#142138]'
                        }`
                      : ''
                  }`}
                >
                  {dayNum}
                </div>
              );
            })}
          </div>
        </section>

        <section className={`rounded-2xl border p-3.5 space-y-2 ${themeClasses.card}`}>
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold">星期均值</h3>
            <span className={`text-[10px] ${themeClasses.muted}`}>周期内日均</span>
          </div>
          <div className="space-y-1.5">
            {weekdayAverages.map((item, idx) => {
              const widthPct =
                maxWeekdayAvg > 0 ? Math.round((item.averageActiveSeconds / maxWeekdayAvg) * 100) : 0;
              return (
                <div key={WEEKDAY_NAMES[idx]} className="flex items-center gap-2 text-[11px]">
                  <span className={`w-7 shrink-0 ${themeClasses.sub}`}>{WEEKDAY_NAMES[idx]}</span>
                  <div className={`flex-1 h-1.5 rounded-full overflow-hidden ${themeClasses.trackBg}`}>
                    <div
                      className={`h-full rounded-full transition-all ${themeClasses.barNormal}`}
                      style={{ width: `${widthPct}%` }}
                    />
                  </div>
                  <span className="w-10 text-right font-ledger-mono text-[10px]">
                    {(item.averageActiveSeconds / 3600).toFixed(1)}h
                  </span>
                  <span className={`w-6 text-right text-[10px] ${themeClasses.muted}`}>
                    {item.days}d
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Sortable Daily Ledger Table + Export */}
      <section className={`rounded-2xl border p-3.5 space-y-2.5 ${themeClasses.card}`}>
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold">
            每日明细 <span className={`font-ledger-mono font-normal ${themeClasses.muted}`}>({recordedRows.length})</span>
          </h3>
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={onExportCsv}
              className={`px-2.5 py-1 rounded-lg text-[11px] flex items-center gap-1 cursor-pointer transition ${themeClasses.btn}`}
            >
              <Download size={11} /> CSV
            </button>
            <button
              type="button"
              onClick={onExportJson}
              className={`px-2.5 py-1 rounded-lg text-[11px] flex items-center gap-1 cursor-pointer transition ${themeClasses.btn}`}
            >
              <Download size={11} /> 备份 JSON
            </button>
          </div>
        </div>

        <div className={`max-h-56 overflow-y-auto ledger-scroll border rounded-xl ${themeClasses.border}`}>
          <table className="w-full text-xs">
            <thead className={`sticky top-0 z-10 ${themeClasses.tableHead}`}>
              <tr>
                <th className="text-left px-2.5 py-2">
                  <button
                    type="button"
                    onClick={() => toggleSort('date')}
                    className="cursor-pointer font-semibold"
                  >
                    日期
                    <SortIndicator field="date" />
                  </button>
                </th>
                <th className="text-right px-2 py-2">
                  <button
                    type="button"
                    onClick={() => toggleSort('active')}
                    className="cursor-pointer font-semibold"
                  >
                    活跃
                    <SortIndicator field="active" />
                  </button>
                </th>
                <th className="text-right px-2 py-2">
                  <button
                    type="button"
                    onClick={() => toggleSort('overtime')}
                    className="cursor-pointer font-semibold"
                  >
                    加班
                    <SortIndicator field="overtime" />
                  </button>
                </th>
                <th className="text-right px-2.5 py-2">
                  <button
                    type="button"
                    onClick={() => toggleSort('amount')}
                    className="cursor-pointer font-semibold"
                  >
                    参考金额
                    <SortIndicator field="amount" />
                  </button>
                </th>
              </tr>
            </thead>
            <tbody>
              {recordedRows.length === 0 ? (
                <tr>
                  <td colSpan={4} className={`text-center py-6 ${themeClasses.muted}`}>
                    本期暂无记录
                  </td>
                </tr>
              ) : (
                recordedRows.map(({ key, rec }) => {
                  const manualMin = bankManualMinutes(rec);
                  const modeTag =
                    rec.calculationMode === 'days'
                      ? bankIsRestDay(rec)
                        ? '休'
                        : '日'
                      : '时';
                  return (
                    <tr key={key} className={`border-t ${themeClasses.rowBorder}`}>
                      <td className="px-2.5 py-1.5 font-ledger-mono text-[11px]">
                        <span>{key}</span>
                        <span
                          className={`ml-1.5 px-1 py-0.5 rounded text-[9px] ${themeClasses.subtleBg} ${themeClasses.sub}`}
                        >
                          {modeTag}
                        </span>
                        {manualMin > 0 && (
                          <span className={`ml-1 text-[10px] ${themeClasses.muted}`}>
                            +{manualMin}m备
                          </span>
                        )}
                      </td>
                      <td className="px-2 py-1.5 text-right font-ledger-mono text-[11px]">
                        {(rec.activeSeconds / 3600).toFixed(2)}h
                      </td>
                      <td className="px-2 py-1.5 text-right font-ledger-mono text-[11px]">
                        {(bankOvertime(rec) / 3600).toFixed(2)}h
                      </td>
                      <td className="px-2.5 py-1.5 text-right font-ledger-mono text-[11px]">
                        {bankFormatMoney(bankDayAmount(rec), 2, maskMode)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
