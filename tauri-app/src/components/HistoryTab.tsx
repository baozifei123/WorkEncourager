import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Download, TrendingUp } from 'lucide-react';
import {
  DayRecord,
  MaskMode,
  PeriodRange,
  bankDayAmount,
  bankFormatDuration,
  bankFormatMoney,
  bankHistoryDate,
  bankHistoryDateKey,
  bankIsRestDay,
  bankManualMinutes,
  bankMonthRange,
  bankOvertime,
  bankPeriodComparison,
  bankPeriodTotals,
  bankWeekRange,
  bankWeekdayAverages,
} from '../lib/bankCore';
import { ThemeTokens } from './theme';

interface HistoryTabProps {
  days: Record<string, DayRecord>;
  todayKey: string;
  maskMode: MaskMode;
  themeClasses: ThemeTokens;
  onExportCsv: () => void;
  onExportJson: () => void;
}

type PeriodMode = 'week' | 'month';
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
  maskMode,
  themeClasses,
  onExportCsv,
  onExportJson,
}) => {
  const [periodMode, setPeriodMode] = useState<PeriodMode>('month');
  const [anchorDate, setAnchorDate] = useState<string>(todayKey);
  const [sortField, setSortField] = useState<SortField>('date');
  const [sortAsc, setSortAsc] = useState<boolean>(false);
  const [hoveredDate, setHoveredDate] = useState<string | null>(null);

  const range: PeriodRange = useMemo(() => {
    if (periodMode === 'week') {
      return bankWeekRange(anchorDate) ?? bankWeekRange(todayKey)!;
    }
    return bankMonthRange(anchorDate.slice(0, 7)) ?? bankMonthRange(todayKey.slice(0, 7))!;
  }, [periodMode, anchorDate, todayKey]);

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

  // Calendar grid leading empty slots (Mon=0..Sun=6)
  const firstDateObj = bankHistoryDate(range.start);
  const leadingBlanks = firstDateObj ? (firstDateObj.getDay() + 6) % 7 : 0;

  const intensityClass = (sec: number) => {
    if (sec <= 0) return 'bg-slate-500/15 border-slate-500/20';
    const ratio = maxSeconds > 0 ? sec / maxSeconds : 0;
    if (ratio >= 0.85) return 'bg-amber-400/90 border-amber-300 text-slate-950';
    if (ratio >= 0.55) return 'bg-sky-400/80 border-sky-300 text-slate-950';
    if (ratio >= 0.25) return 'bg-sky-500/45 border-sky-400/50';
    return 'bg-sky-500/20 border-sky-500/30';
  };

  const activeDeltaHours =
    comparison.previous && comparison.previous.days > 0
      ? (totals.activeSeconds - comparison.previous.activeSeconds) / 3600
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
      {/* Header & Period Controls */}
      <section className={`rounded-2xl border p-3.5 space-y-3 ${themeClasses.card}`}>
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold leading-tight">每天都算数</h2>
            <p className={`text-[11px] ${themeClasses.sub}`}>{formatRangeLabel(range)}</p>
          </div>

          <div className="flex items-center gap-1.5">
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
                    periodMode === m ? 'bg-sky-600 text-white font-semibold' : themeClasses.sub
                  }`}
                >
                  {m === 'week' ? '按周' : '按月'}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => shiftPeriod(-1)}
              className={`p-1.5 rounded-lg cursor-pointer ${themeClasses.btn}`}
              title={periodMode === 'week' ? '上周' : '上月'}
            >
              <ChevronLeft size={14} />
            </button>
            <button
              type="button"
              onClick={() => {
                setAnchorDate(todayKey);
                setHoveredDate(null);
              }}
              className={`px-2 py-1 rounded-lg text-[11px] cursor-pointer ${themeClasses.btn}`}
            >
              本期
            </button>
            <button
              type="button"
              onClick={() => shiftPeriod(1)}
              className={`p-1.5 rounded-lg cursor-pointer ${themeClasses.btn}`}
              title={periodMode === 'week' ? '下周' : '下月'}
            >
              <ChevronRight size={14} />
            </button>
          </div>
        </div>

        {/* 4 KPI Cards */}
        <div className="grid grid-cols-4 gap-2">
          <div className={`rounded-xl p-2 ${themeClasses.subtleBg}`}>
            <div className={`text-[10px] ${themeClasses.sub}`}>参考金额</div>
            <div className={`text-xs font-bold tabular-nums mt-0.5 truncate ${themeClasses.accent}`}>
              {bankFormatMoney(totals.amount, 2, maskMode)}
            </div>
          </div>
          <div className={`rounded-xl p-2 ${themeClasses.subtleBg}`}>
            <div className={`text-[10px] ${themeClasses.sub}`}>活跃工时</div>
            <div className="text-xs font-bold tabular-nums mt-0.5">
              {(totals.activeSeconds / 3600).toFixed(1)}h
            </div>
          </div>
          <div className={`rounded-xl p-2 ${themeClasses.subtleBg}`}>
            <div className={`text-[10px] ${themeClasses.sub}`}>加班时长</div>
            <div className="text-xs font-bold tabular-nums mt-0.5">
              {(totals.overtimeSeconds / 3600).toFixed(1)}h
            </div>
          </div>
          <div className={`rounded-xl p-2 ${themeClasses.subtleBg}`}>
            <div className={`text-[10px] ${themeClasses.sub}`}>记录天数</div>
            <div className="text-xs font-bold tabular-nums mt-0.5">{totals.days} 天</div>
          </div>
        </div>

        {/* Period-over-period Comparison Strip */}
        <div className={`rounded-xl px-2.5 py-2 text-[11px] flex items-start gap-2 ${themeClasses.subtleBg}`}>
          <TrendingUp size={14} className="shrink-0 mt-0.5 text-sky-400" />
          <div className="leading-relaxed">
            {comparison.previous && comparison.previous.days > 0 && comparison.previousRange ? (
              <>
                <span className="font-semibold">
                  环比上期（{formatRangeLabel(comparison.previousRange)}）：
                </span>
                <span>
                  活跃 {(totals.activeSeconds / 3600).toFixed(1)}h /{' '}
                  {(comparison.previous.activeSeconds / 3600).toFixed(1)}h
                  {activeDeltaHours !== null && (
                    <span
                      className={`ml-1 font-mono font-semibold ${
                        activeDeltaHours >= 0 ? 'text-emerald-400' : 'text-amber-400'
                      }`}
                    >
                      ({activeDeltaHours >= 0 ? '+' : ''}
                      {activeDeltaHours.toFixed(1)}h)
                    </span>
                  )}
                  ；加班 {(totals.overtimeSeconds / 3600).toFixed(1)}h /{' '}
                  {(comparison.previous.overtimeSeconds / 3600).toFixed(1)}h；金额{' '}
                  {maskMode === 'none' ? bankFormatMoney(totals.amount, 2, 'none') : '¥ ****'} /{' '}
                  {maskMode === 'none'
                    ? bankFormatMoney(comparison.previous.amount, 2, 'none')
                    : '¥ ****'}
                  ；{totals.days} / {comparison.previous.days} 天
                </span>
              </>
            ) : (
              <span className={themeClasses.sub}>
                环比上期：暂无可比记录（上一周期没有已保存的活跃记录）
              </span>
            )}
          </div>
        </div>
      </section>

      {/* Daily Active Hours Bar Chart */}
      <section className={`rounded-2xl border p-3.5 space-y-2 ${themeClasses.card}`}>
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold">每日活跃工时柱图</h3>
          <span className={`text-[11px] tabular-nums ${themeClasses.sub}`}>
            {hoveredDate
              ? hoveredRecord
                ? `${hoveredDate} · 活跃 ${(hoveredRecord.activeSeconds / 3600).toFixed(2)}h · 加班 ${(bankOvertime(hoveredRecord) / 3600).toFixed(2)}h · ${bankFormatMoney(bankDayAmount(hoveredRecord), 2, maskMode)}`
                : `${hoveredDate} · 暂无记录`
              : `峰值 ${(maxSeconds / 3600).toFixed(2)}h（悬停查看详情）`}
          </span>
        </div>

        <div className="h-28 flex items-end gap-[3px] pt-2 pb-1">
          {dateList.map(dateKey => {
            const rec = days[dateKey];
            const sec = rec?.activeSeconds ?? 0;
            const heightPct = maxSeconds > 0 ? Math.max(sec > 0 ? 6 : 0, Math.round((sec / maxSeconds) * 100)) : 0;
            const dayNum = Number(dateKey.slice(8, 10));
            const showLabel =
              periodMode === 'week' || dayNum === 1 || dayNum % 5 === 0 || dayNum === dateList.length;
            const isHovered = hoveredDate === dateKey;
            const isToday = dateKey === todayKey;
            return (
              <button
                key={dateKey}
                type="button"
                onMouseEnter={() => setHoveredDate(dateKey)}
                onFocus={() => setHoveredDate(dateKey)}
                onMouseLeave={() => setHoveredDate(prev => (prev === dateKey ? null : prev))}
                title={`${dateKey} ${rec ? `活跃 ${bankFormatDuration(sec)}` : '暂无记录'}`}
                className="flex-1 h-full flex flex-col items-center justify-end gap-1 group cursor-pointer"
              >
                <div className="w-full flex-1 flex items-end justify-center">
                  <div
                    className={`w-full max-w-[18px] rounded-t transition-all ${
                      sec > 0
                        ? isHovered || isToday
                          ? 'bg-gradient-to-t from-sky-400 to-amber-300'
                          : 'bg-gradient-to-t from-sky-600/80 to-sky-400/90'
                        : 'bg-slate-500/15 h-[2px]'
                    }`}
                    style={sec > 0 ? { height: `${heightPct}%` } : undefined}
                  />
                </div>
                <span
                  className={`text-[9px] tabular-nums leading-none h-2.5 ${
                    isToday ? 'text-amber-400 font-bold' : themeClasses.sub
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
        {/* Calendar Activity Grid */}
        <section className={`rounded-2xl border p-3.5 space-y-2 ${themeClasses.card}`}>
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold">活跃日历热力图</h3>
            <span className={`text-[10px] ${themeClasses.sub}`}>一 ~ 日</span>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center text-[10px]">
            {['一', '二', '三', '四', '五', '六', '日'].map(d => (
              <div key={d} className={themeClasses.sub}>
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
                  className={`h-6 rounded-md border flex items-center justify-center text-[10px] tabular-nums cursor-default transition ${intensityClass(
                    sec,
                  )} ${dateKey === todayKey ? 'ring-1 ring-amber-400 font-bold' : ''}`}
                >
                  {dayNum}
                </div>
              );
            })}
          </div>
        </section>

        {/* Mon–Sun Weekday Averages */}
        <section className={`rounded-2xl border p-3.5 space-y-2 ${themeClasses.card}`}>
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold">星期平均活跃工时</h3>
            <span className={`text-[10px] ${themeClasses.sub}`}>周期内均值</span>
          </div>
          <div className="space-y-1.5">
            {weekdayAverages.map((item, idx) => {
              const widthPct =
                maxWeekdayAvg > 0 ? Math.round((item.averageActiveSeconds / maxWeekdayAvg) * 100) : 0;
              return (
                <div key={WEEKDAY_NAMES[idx]} className="flex items-center gap-2 text-[11px]">
                  <span className={`w-7 shrink-0 ${themeClasses.sub}`}>{WEEKDAY_NAMES[idx]}</span>
                  <div className="flex-1 h-2 rounded-full bg-slate-500/20 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-sky-500 to-amber-400 transition-all"
                      style={{ width: `${widthPct}%` }}
                    />
                  </div>
                  <span className="w-11 text-right font-mono tabular-nums">
                    {(item.averageActiveSeconds / 3600).toFixed(1)}h
                  </span>
                  <span className={`w-7 text-right text-[10px] ${themeClasses.sub}`}>
                    {item.days}天
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Sortable Daily Records Table + Export */}
      <section className={`rounded-2xl border p-3.5 space-y-2.5 ${themeClasses.card}`}>
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold">每日明细（共 {recordedRows.length} 条）</h3>
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={onExportCsv}
              className={`px-2.5 py-1 rounded-lg text-[11px] flex items-center gap-1 cursor-pointer ${themeClasses.btn}`}
            >
              <Download size={12} /> 导出 CSV
            </button>
            <button
              type="button"
              onClick={onExportJson}
              className={`px-2.5 py-1 rounded-lg text-[11px] flex items-center gap-1 cursor-pointer ${themeClasses.btn}`}
            >
              <Download size={12} /> 备份 JSON
            </button>
          </div>
        </div>

        <div className={`max-h-60 overflow-y-auto border rounded-xl ${themeClasses.border}`}>
          <table className="w-full text-xs">
            <thead className={`sticky top-0 ${themeClasses.tableHead}`}>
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
                  <td colSpan={4} className={`text-center py-6 ${themeClasses.sub}`}>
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
                      <td className="px-2.5 py-1.5 font-mono">
                        <span>{key}</span>
                        <span
                          className={`ml-1.5 px-1 py-0.5 rounded text-[9px] ${themeClasses.subtleBg} ${themeClasses.sub}`}
                        >
                          {modeTag}
                        </span>
                        {manualMin > 0 && (
                          <span className={`ml-1 text-[10px] ${themeClasses.sub}`}>
                            +{manualMin}m备
                          </span>
                        )}
                      </td>
                      <td className="px-2 py-1.5 text-right tabular-nums">
                        {(rec.activeSeconds / 3600).toFixed(2)}h
                      </td>
                      <td className="px-2 py-1.5 text-right tabular-nums">
                        {(bankOvertime(rec) / 3600).toFixed(2)}h
                      </td>
                      <td className="px-2.5 py-1.5 text-right tabular-nums">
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
