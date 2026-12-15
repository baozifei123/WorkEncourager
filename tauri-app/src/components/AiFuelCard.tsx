import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Cpu, Flame, RefreshCw } from 'lucide-react';
import {
  AI_HEAT_META,
  AiHeatLevel,
  AiHeatSensitivity,
  AiTokenSnapshot,
  MaskMode,
  bankAiBurnRatePerHour,
  bankAiCacheHitRate,
  bankAiHeatLevel,
  bankAiLeverageRatio,
  bankFormatAiAppLabel,
  bankFormatTokens,
  bankFormatUsd,
} from '../lib/bankCore';
import { ThemeTokens } from './theme';

interface AiFuelCardProps {
  snapshot: AiTokenSnapshot;
  sensitivity: AiHeatSensitivity;
  expanded: boolean;
  loading: boolean;
  maskMode: MaskMode;
  todayEarnedCny: number;
  usdToCnyRate: number;
  themeClasses: ThemeTokens;
  onToggleExpand: () => void;
  onRefresh: () => void;
}

const HEAT_STEPS: { level: AiHeatLevel; label: string; activeCls: string }[] = [
  { level: 'calm', label: '平稳', activeCls: 'bg-emerald-500/80' },
  { level: 'warm', label: '运转', activeCls: 'bg-sky-500' },
  { level: 'sprint', label: '冲刺', activeCls: 'bg-amber-500' },
  { level: 'overheat', label: '过载', activeCls: 'bg-rose-500' },
];

export const AiFuelCard: React.FC<AiFuelCardProps> = ({
  snapshot,
  sensitivity,
  expanded,
  loading,
  maskMode,
  todayEarnedCny,
  usdToCnyRate,
  themeClasses,
  onToggleExpand,
  onRefresh,
}) => {
  const [hoveredHour, setHoveredHour] = useState<number | null>(null);

  const currentHour = new Date().getHours();
  const { today, last5m, last1h, last5h, hourly, topApps, topModels } = snapshot;

  const heat = bankAiHeatLevel(last5m?.totalTokens ?? 0, sensitivity);
  const heatMeta = AI_HEAT_META[heat];
  const heatPillCls =
    heat === 'overheat'
      ? themeClasses.dangerPill
      : heat === 'sprint'
        ? themeClasses.warnPill
        : heat === 'warm'
          ? themeClasses.infoPill
          : themeClasses.neutralPill;

  const cacheHitPct = bankAiCacheHitRate(today);
  const burnRate5h = bankAiBurnRatePerHour(last5h.totalTokens);
  const leverage = bankAiLeverageRatio(today.costUsd, todayEarnedCny, usdToCnyRate);

  const maxHourlyTokens = useMemo(() => {
    let max = 0;
    for (const b of hourly) {
      if (b.totalTokens > max) max = b.totalTokens;
    }
    return max;
  }, [hourly]);

  const hoveredBucket =
    hoveredHour !== null ? hourly.find(b => b.hour === hoveredHour) ?? null : null;

  const updatedTimeLabel = useMemo(() => {
    if (!snapshot.updatedAtMs) return '';
    const d = new Date(snapshot.updatedAtMs);
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
  }, [snapshot.updatedAtMs]);

  return (
    <section className={`rounded-2xl border px-3.5 py-2.5 ${themeClasses.card}`}>
      {/* Single-Line Collapsible Fuel Bar */}
      <button
        type="button"
        onClick={onToggleExpand}
        className="w-full text-left flex items-center justify-between gap-2 cursor-pointer"
      >
        <div className="flex items-center gap-1.5 min-w-0 text-xs">
          <Cpu size={13} className={`shrink-0 ${themeClasses.accentText}`} />
          <span className="font-medium shrink-0">AI 算力</span>
          {heat !== 'calm' && (
            <span
              className={`px-1.5 py-0.5 rounded-full border text-[9.5px] font-medium shrink-0 leading-none ${heatPillCls}`}
            >
              {heatMeta.emoji} {heatMeta.label}
            </span>
          )}
          <span className={`font-ledger-mono text-[11px] truncate ${themeClasses.sub}`}>
            今日 <strong className={themeClasses.root}>{bankFormatTokens(today.totalTokens)}</strong>
            {(last5m?.totalTokens ?? 0) > 0
              ? ` · 近5m ${bankFormatTokens(last5m.totalTokens)}`
              : ` · 近1h ${bankFormatTokens(last1h.totalTokens)}`}
          </span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <span className={`font-ledger-mono text-[11px] font-semibold ${themeClasses.accentText}`}>
            {bankFormatUsd(today.costUsd, maskMode)}
          </span>
          <span className={themeClasses.sub}>
            {expanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          </span>
        </div>
      </button>

      {/* Expanded Details */}
      {expanded && (
        <div className={`mt-2.5 pt-2.5 border-t border-dashed space-y-2.5 ${themeClasses.dashedDivider}`}>
          {/* 4-Step Live 5-Minute Burn-Rate Tachometer */}
          <div className={`rounded-xl px-2.5 py-2 space-y-1.5 ${themeClasses.subtleBg}`}>
            <div className="flex items-center justify-between gap-2 text-[10.5px]">
              <span className="font-medium flex items-center gap-1.5">
                <span className={`px-1.5 py-0.5 rounded-full border text-[9.5px] leading-none ${heatPillCls}`}>
                  {heatMeta.emoji} {heatMeta.label}
                </span>
                <span className={themeClasses.sub}>实时 5 分钟燃速</span>
              </span>
              <span className="font-ledger-mono font-semibold">
                {bankFormatTokens(last5m?.totalTokens ?? 0)}
                <span className={`ml-1 text-[9.5px] font-normal ${themeClasses.muted}`}>
                  ({last5m?.requests ?? 0}次)
                </span>
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {HEAT_STEPS.map((step, idx) => {
                const lit = idx <= heatMeta.index && ((last5m?.totalTokens ?? 0) > 0 || idx === 0);
                return (
                  <div key={step.level} className="space-y-0.5">
                    <div
                      className={`h-1.5 rounded-full transition-colors ${
                        lit ? step.activeCls : themeClasses.trackBg
                      }`}
                    />
                    <div
                      className={`text-[9px] text-center ${
                        idx === heatMeta.index ? `${themeClasses.root} font-semibold` : themeClasses.muted
                      }`}
                    >
                      {step.label}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 3 Window KPI Cards: 1h / 5h / Today */}
          <div className="grid grid-cols-3 gap-1.5">
            <div className={`rounded-xl px-2.5 py-2 ${themeClasses.subtleBg}`}>
              <div className={`text-[10px] ${themeClasses.sub}`}>近 1 小时</div>
              <div className="font-ledger-num text-[14px] font-bold mt-0.5">
                {bankFormatTokens(last1h.totalTokens)}
              </div>
              <div className={`font-ledger-mono text-[9.5px] mt-0.5 truncate ${themeClasses.muted}`}>
                {last1h.requests} 次请求
              </div>
            </div>
            <div className={`rounded-xl px-2.5 py-2 ${themeClasses.subtleBg}`}>
              <div className={`text-[10px] ${themeClasses.sub}`}>近 5 小时</div>
              <div className="font-ledger-num text-[14px] font-bold mt-0.5">
                {bankFormatTokens(last5h.totalTokens)}
              </div>
              <div className={`font-ledger-mono text-[9.5px] mt-0.5 truncate ${themeClasses.muted}`}>
                均速 {bankFormatTokens(burnRate5h)}/h
              </div>
            </div>
            <div className={`rounded-xl px-2.5 py-2 ${themeClasses.subtleBg}`}>
              <div className={`text-[10px] ${themeClasses.sub}`}>今日累计</div>
              <div className={`font-ledger-num text-[14px] font-bold mt-0.5 ${themeClasses.accent}`}>
                {bankFormatTokens(today.totalTokens)}
              </div>
              <div className={`font-ledger-mono text-[9.5px] mt-0.5 truncate ${themeClasses.muted}`}>
                {bankFormatUsd(today.costUsd, maskMode)} · {today.requests}次
              </div>
            </div>
          </div>

          {/* Net Input / Output / Cache Hit Rate Breakdown */}
          <div
            className={`rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-2 text-[10px] font-ledger-mono ${themeClasses.subtleBg}`}
          >
            <span className={themeClasses.sub}>
              净入 {bankFormatTokens(today.uncachedInputTokens)} · 净出{' '}
              {bankFormatTokens(today.outputTokens)}
            </span>
            <span className={`font-semibold ${themeClasses.accentText}`}>
              缓存命中 {cacheHitPct.toFixed(1)}%
            </span>
          </div>

          {/* 24-Hour Mini Bar Chart */}
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2 text-[10px]">
              <span className={`font-medium ${themeClasses.sub}`}>今日 24h 逐时消耗</span>
              <span className={`font-ledger-mono truncate ${themeClasses.muted}`}>
                {hoveredBucket
                  ? `${String(hoveredBucket.hour).padStart(2, '0')}:00 · ${bankFormatTokens(hoveredBucket.totalTokens)} · ${hoveredBucket.requests}次 · ${bankFormatUsd(hoveredBucket.costUsd, maskMode)}`
                  : maxHourlyTokens > 0
                    ? `峰值 ${bankFormatTokens(maxHourlyTokens)} · 悬停查看`
                    : '今日暂无请求'}
              </span>
            </div>

            <div className="h-14 flex items-end gap-[2px] pt-1">
              {hourly.map(bucket => {
                const tok = bucket.totalTokens;
                const heightPct =
                  maxHourlyTokens > 0
                    ? Math.max(tok > 0 ? 10 : 0, Math.round((tok / maxHourlyTokens) * 100))
                    : 0;
                const isHovered = hoveredHour === bucket.hour;
                const isCurrent = bucket.hour === currentHour;
                const showTick =
                  bucket.hour === 0 ||
                  bucket.hour === 6 ||
                  bucket.hour === 12 ||
                  bucket.hour === 18 ||
                  bucket.hour === 23;
                return (
                  <button
                    key={bucket.hour}
                    type="button"
                    onMouseEnter={() => setHoveredHour(bucket.hour)}
                    onFocus={() => setHoveredHour(bucket.hour)}
                    onMouseLeave={() => setHoveredHour(prev => (prev === bucket.hour ? null : prev))}
                    title={`${String(bucket.hour).padStart(2, '0')}:00 · ${bankFormatTokens(tok)} (${bucket.requests}次)`}
                    className="flex-1 h-full flex flex-col items-center justify-end gap-0.5 cursor-pointer"
                  >
                    <div className="w-full flex-1 flex items-end justify-center">
                      <div
                        className={`w-full rounded-t-[2px] transition-all ${
                          tok > 0
                            ? isHovered || isCurrent
                              ? themeClasses.chartBarActive
                              : themeClasses.chartBar
                            : `${themeClasses.chartBarEmpty} h-[2px]`
                        }`}
                        style={tok > 0 ? { height: `${heightPct}%` } : undefined}
                      />
                    </div>
                    <span
                      className={`font-ledger-mono text-[8.5px] leading-none h-2.5 ${
                        isCurrent ? `${themeClasses.accentText} font-bold` : themeClasses.muted
                      }`}
                    >
                      {showTick ? bucket.hour : ''}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* App & Model Top 3 Breakdown */}
          {(topApps.length > 0 || topModels.length > 0) && (
            <div className="space-y-2">
              {topApps.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className={`text-[10px] shrink-0 ${themeClasses.muted}`}>来源</span>
                  {topApps.map(app => {
                    const share =
                      today.totalTokens > 0
                        ? Math.round((app.totalTokens / today.totalTokens) * 100)
                        : 0;
                    return (
                      <span
                        key={app.name}
                        className={`px-2 py-0.5 rounded-full border text-[10px] font-ledger-mono ${themeClasses.neutralPill}`}
                        title={`${bankFormatAiAppLabel(app.name)}：${bankFormatTokens(app.totalTokens)}（${app.requests}次，${bankFormatUsd(app.costUsd, maskMode)}）`}
                      >
                        {bankFormatAiAppLabel(app.name)} {share}%
                      </span>
                    );
                  })}
                </div>
              )}

              {topModels.length > 0 && (
                <div className="space-y-1">
                  {topModels.map(model => {
                    const sharePct =
                      today.totalTokens > 0
                        ? Math.max(3, Math.round((model.totalTokens / today.totalTokens) * 100))
                        : 0;
                    return (
                      <div key={model.name} className="space-y-0.5">
                        <div className="flex items-center justify-between gap-2 text-[10px]">
                          <span className="font-ledger-mono truncate">{model.name}</span>
                          <span className={`font-ledger-mono shrink-0 ${themeClasses.sub}`}>
                            {bankFormatTokens(model.totalTokens)} · {sharePct}%
                          </span>
                        </div>
                        <div className={`h-1 rounded-full overflow-hidden ${themeClasses.trackBg}`}>
                          <div
                            className={`h-full rounded-full ${themeClasses.barNormal}`}
                            style={{ width: `${sharePct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Footer: Non-Deducting AI Leverage + Refresh */}
          <div className={`pt-2 border-t border-dashed flex items-center justify-between gap-2 ${themeClasses.dashedDivider}`}>
            <span className={`text-[10px] flex items-center gap-1 min-w-0 truncate ${themeClasses.sub}`}>
              <Flame size={11} className={`shrink-0 ${themeClasses.accentText}`} />
              {maskMode === 'full' ? (
                <span className="truncate">算力杠杆：$ ****（独立于薪资核算）</span>
              ) : leverage !== null ? (
                <span className="truncate">
                  算力杠杆：相当于今日工资的{' '}
                  <strong className={`font-ledger-mono ${themeClasses.accentText}`}>
                    {leverage.toFixed(1)}×
                  </strong>
                </span>
              ) : (
                <span className="truncate">只读本地 CC-Switch · 不影响工时与薪资</span>
              )}
            </span>
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              title="立即刷新 CC-Switch 统计"
              className={`px-1.5 py-0.5 rounded-md text-[10px] font-ledger-mono flex items-center gap-1 shrink-0 cursor-pointer transition disabled:opacity-50 ${themeClasses.btn}`}
            >
              <RefreshCw size={10} className={loading ? 'animate-spin' : ''} />
              <span>{updatedTimeLabel || '刷新'}</span>
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
