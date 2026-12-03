import React, { useState } from 'react';
import { Award, CheckCircle2, Lock, Plus, Sparkles, Trash2, Trophy } from 'lucide-react';
import {
  AchievementBadge,
  CareerProfile,
  CompLeaveEntry,
  CompLeaveSummary,
  GrowthHistoryContext,
  PROGRESS_GLOWS,
  ProgressGlowId,
  SeasonProfile,
  TitleStyle,
  bankFormatDuration,
} from '../lib/bankCore';
import { ThemeTokens } from './theme';

interface GrowthTabProps {
  career: CareerProfile;
  currentSeason: SeasonProfile;
  pastSeasons: SeasonProfile[];
  achievements: AchievementBadge[];
  totalOvertimeSeconds: number;
  compLeaveSummary: CompLeaveSummary;
  compLeaveEntries: CompLeaveEntry[];
  onAddCompLeave: (days: number, note: string) => void;
  onRemoveCompLeave: (id: string) => void;
  diligence: number;
  restReminderMinutes: number;
  restSeconds: number;
  growthHistory: GrowthHistoryContext;
  titleStyle: TitleStyle;
  progressGlow: ProgressGlowId;
  onChangeTitleStyle: (style: TitleStyle) => void;
  themeClasses: ThemeTokens;
}

export const GrowthTab: React.FC<GrowthTabProps> = ({
  career,
  currentSeason,
  pastSeasons,
  achievements,
  totalOvertimeSeconds,
  compLeaveSummary,
  compLeaveEntries,
  onAddCompLeave,
  onRemoveCompLeave,
  diligence,
  restReminderMinutes,
  restSeconds,
  growthHistory,
  titleStyle,
  progressGlow,
  onChangeTitleStyle,
  themeClasses,
}) => {
  const [compDaysInput, setCompDaysInput] = useState<string>('0.5');
  const [compNoteInput, setCompNoteInput] = useState<string>('');
  const glowSpec = PROGRESS_GLOWS[progressGlow] || PROGRESS_GLOWS.ocean;
  const unlockedCount = achievements.filter(a => a.unlocked).length;

  const submitCompLeave = (overrideDays?: number) => {
    const val = overrideDays ?? Number(compDaysInput);
    if (!Number.isFinite(val) || val <= 0 || val > 30) return;
    onAddCompLeave(val, compNoteInput.trim() || '调休核销');
    setCompNoteInput('');
  };

  return (
    <div className="space-y-3">
      {/* 1. Career Level (12-tier Lifetime Cumulative) */}
      <section className={`rounded-2xl border p-4 space-y-3.5 ${themeClasses.card}`}>
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-xs text-amber-400 font-semibold flex items-center gap-1">
              <Sparkles size={13} /> 生涯总等级（永久累计 · 12 阶）
            </div>
            <div className="text-2xl font-bold mt-0.5">
              Lv.{career.level} · {career.title}
            </div>
          </div>
          <div className={`inline-flex rounded-lg p-0.5 text-[10px] shrink-0 ${themeClasses.subtleBg}`}>
            <button
              type="button"
              onClick={() => onChangeTitleStyle('growth')}
              className={`px-2 py-1 rounded-md cursor-pointer transition ${
                titleStyle === 'growth' ? 'bg-sky-600 text-white font-semibold' : themeClasses.sub
              }`}
            >
              专业风
            </button>
            <button
              type="button"
              onClick={() => onChangeTitleStyle('audit')}
              className={`px-2 py-1 rounded-md cursor-pointer transition ${
                titleStyle === 'audit' ? 'bg-sky-600 text-white font-semibold' : themeClasses.sub
              }`}
            >
              审计风
            </button>
          </div>
        </div>

        <div>
          <div className="flex justify-between text-xs mb-1">
            <span className={themeClasses.sub}>
              距 Lv.{career.nextLevel}（{career.nextTitle}）还差 {career.remainingExp.toFixed(1)} EXP
            </span>
            <span className="tabular-nums font-medium">{career.percent.toFixed(1)}%</span>
          </div>
          <div className="h-2.5 rounded-full bg-slate-500/25 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ${glowSpec.normalBarClass}`}
              style={{ width: `${Math.max(2, career.percent)}%` }}
            />
          </div>
          <div className={`flex justify-between text-[11px] mt-1.5 ${themeClasses.sub}`}>
            <span>总经验 {career.totalExp.toFixed(1)} EXP</span>
            <span>
              常规专注 {career.regularExp.toFixed(0)} + 加班加成 {career.overtimeExp.toFixed(0)}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div className={`rounded-xl p-2.5 ${themeClasses.subtleBg}`}>
            <div className={`text-[11px] ${themeClasses.sub}`}>累计加班时长</div>
            <div className="text-base font-bold tabular-nums mt-0.5">
              {(totalOvertimeSeconds / 3600).toFixed(2)} 小时
            </div>
            <div className={`text-[10px] mt-0.5 ${themeClasses.sub}`}>
              剩余参考调休 {compLeaveSummary.remainingDays.toFixed(2)} 天（已核销{' '}
              {compLeaveSummary.usedDays.toFixed(1)} 天）
            </div>
          </div>
          <div className={`rounded-xl p-2.5 ${themeClasses.subtleBg}`}>
            <div className={`text-[11px] ${themeClasses.sub}`}>今日勤奋分位</div>
            <div className="text-base font-bold tabular-nums mt-0.5">超过 {diligence}% 同行</div>
            <div className={`text-[10px] mt-0.5 ${themeClasses.sub}`}>
              {restReminderMinutes > 0
                ? `距护眼提醒 ${Math.max(0, Math.round(restReminderMinutes * 60 - restSeconds))}s`
                : '护眼提醒未开启'}
            </div>
          </div>
        </div>
      </section>

      {/* 2. Monthly Season Tier + Past Season Archive Wall */}
      <section className={`rounded-2xl border p-4 space-y-3 ${themeClasses.card}`}>
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-semibold flex items-center gap-1.5">
              <Award size={14} className="text-sky-400" /> 本月赛季段位（{currentSeason.month}）
            </h3>
            <p className={`text-[11px] mt-0.5 ${themeClasses.sub}`}>
              每月 1 号重置新赛季 · 常规 25 EXP/h · 加班 100 EXP/h
            </p>
          </div>
          <span
            className={`px-2.5 py-1 rounded-full border text-xs font-bold shrink-0 ${currentSeason.tier.badgeClass}`}
          >
            {currentSeason.tier.name}
          </span>
        </div>

        <div>
          <div className="flex justify-between text-xs mb-1">
            <span className={themeClasses.sub}>
              {currentSeason.nextTier
                ? `距「${currentSeason.nextTier.name}」还差 ${currentSeason.remainingExp.toFixed(0)} EXP`
                : '本月已登顶最高王者段位！'}
            </span>
            <span className="tabular-nums font-medium">{currentSeason.monthExp.toFixed(0)} EXP</span>
          </div>
          <div className="h-2 rounded-full bg-slate-500/25 overflow-hidden">
            <div
              className={`h-full rounded-full bg-gradient-to-r transition-all duration-500 ${currentSeason.tier.barClass}`}
              style={{ width: `${Math.max(2, currentSeason.percent)}%` }}
            />
          </div>
        </div>

        {pastSeasons.length > 0 && (
          <div className={`pt-2.5 border-t ${themeClasses.border}`}>
            <div className={`text-[11px] font-medium mb-2 ${themeClasses.sub}`}>
              历届赛季档案（共 {pastSeasons.length} 季）
            </div>
            <div className="flex flex-wrap gap-1.5">
              {pastSeasons.slice(0, 12).map(s => (
                <span
                  key={s.month}
                  title={`${s.month}：${s.monthExp.toFixed(0)} EXP · 记录 ${s.days} 天`}
                  className={`px-2 py-1 rounded-lg border text-[10px] inline-flex items-center gap-1 ${s.tier.badgeClass}`}
                >
                  <span className="font-mono opacity-85">{s.month}</span>
                  <span className="font-bold">{s.tier.name}</span>
                </span>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* 3. Local Achievement Badges Wall (10 Badges) */}
      <section className={`rounded-2xl border p-4 space-y-2.5 ${themeClasses.card}`}>
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold flex items-center gap-1.5">
            <Trophy size={14} className="text-amber-400" /> 本地成就勋章墙
          </h3>
          <span className={`text-[11px] tabular-nums ${themeClasses.sub}`}>
            已点亮 {unlockedCount} / {achievements.length}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {achievements.map(badge => (
            <div
              key={badge.id}
              className={`rounded-xl border p-2.5 transition ${
                badge.unlocked
                  ? 'bg-amber-500/12 border-amber-400/40'
                  : `${themeClasses.subtleBg} ${themeClasses.border} opacity-70`
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs font-semibold flex items-center gap-1 truncate">
                  {badge.unlocked ? (
                    <CheckCircle2 size={12} className="text-amber-400 shrink-0" />
                  ) : (
                    <Lock size={11} className={`${themeClasses.sub} shrink-0`} />
                  )}
                  <span className="truncate">{badge.name}</span>
                </span>
                <span
                  className={`text-[10px] tabular-nums shrink-0 ${
                    badge.unlocked ? 'text-amber-300 font-medium' : themeClasses.sub
                  }`}
                >
                  {badge.progressText}
                </span>
              </div>
              <p className={`text-[10px] mt-1 leading-snug ${themeClasses.sub}`}>
                {badge.description}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* 3.5 Comp-Leave Redemption Ledger (Deposit/Withdraw Loop) */}
      <section className={`rounded-2xl border p-4 space-y-2.5 ${themeClasses.card}`}>
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold">调休支取台账（不影响历史工时与经验）</h3>
          <span className="text-[11px] font-semibold text-emerald-400 tabular-nums">
            余 {compLeaveSummary.remainingDays.toFixed(2)} 天
          </span>
        </div>
        <div className={`text-[11px] ${themeClasses.sub}`}>
          累计加班折算 {compLeaveSummary.earnedDays.toFixed(2)} 天 − 已核销{' '}
          {compLeaveSummary.usedDays.toFixed(2)} 天
        </div>
        <div className="flex items-center gap-1.5">
          <input
            type="number"
            step="0.5"
            min={0.5}
            max={30}
            value={compDaysInput}
            onChange={e => setCompDaysInput(e.target.value)}
            className={`w-16 px-2 py-1.5 rounded-lg border text-xs ${themeClasses.input}`}
            placeholder="天数"
          />
          <input
            type="text"
            value={compNoteInput}
            onChange={e => setCompNoteInput(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && submitCompLeave()}
            className={`flex-1 px-2.5 py-1.5 rounded-lg border text-xs ${themeClasses.input}`}
            placeholder="备注，如：周五下午调休"
          />
          <button
            type="button"
            onClick={() => submitCompLeave()}
            className="px-2.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs flex items-center gap-1 cursor-pointer shrink-0"
          >
            <Plus size={12} /> 核销
          </button>
        </div>
        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={() => submitCompLeave(0.5)}
            className={`px-2 py-1 rounded-md text-[10px] cursor-pointer ${themeClasses.btn}`}
          >
            快捷 -0.5 天
          </button>
          <button
            type="button"
            onClick={() => submitCompLeave(1)}
            className={`px-2 py-1 rounded-md text-[10px] cursor-pointer ${themeClasses.btn}`}
          >
            快捷 -1.0 天
          </button>
        </div>
        {compLeaveEntries.length > 0 && (
          <ul className="space-y-1 max-h-28 overflow-y-auto pt-1">
            {compLeaveEntries
              .slice()
              .reverse()
              .map(entry => (
                <li
                  key={entry.id}
                  className={`text-[11px] flex items-center justify-between gap-2 px-2 py-1 rounded ${themeClasses.subtleBg}`}
                >
                  <span className="truncate">
                    <span className="font-mono opacity-80">{entry.date}</span> · {entry.note}
                  </span>
                  <span className="flex items-center gap-2 shrink-0">
                    <span className="font-mono text-amber-300">-{entry.days}天</span>
                    <button
                      type="button"
                      onClick={() => onRemoveCompLeave(entry.id)}
                      className="text-rose-400/80 hover:text-rose-400 cursor-pointer"
                      title="撤销此条核销"
                    >
                      <Trash2 size={11} />
                    </button>
                  </span>
                </li>
              ))}
          </ul>
        )}
      </section>

      {/* 4. Historical Overtime Comparison */}
      <section className={`rounded-2xl border p-4 space-y-2.5 ${themeClasses.card}`}>
        <h3 className="text-xs font-semibold flex items-center gap-1.5">
          <Trophy size={14} className="text-amber-400" /> 历史加班对比
        </h3>

        {growthHistory.beatsMonthRecord && (
          <div className="p-2.5 rounded-xl bg-amber-500/20 border border-amber-400/40 text-xs text-amber-200 font-medium">
            今日加班已刷新本月单日最高记录（原纪录{' '}
            {bankFormatDuration(growthHistory.monthBestPriorSeconds)}），记得早点收工休息！
          </div>
        )}
        {growthHistory.beatsRecentAvg && (
          <div className="p-2.5 rounded-xl bg-sky-500/20 border border-sky-400/40 text-xs text-sky-200 font-medium">
            今日加班高于近 30 天加班日均值（
            {bankFormatDuration(growthHistory.avg30OvertimeSeconds)}），注意劳逸结合！
          </div>
        )}

        <div className="grid grid-cols-2 gap-3 text-xs">
          <div className={`rounded-xl p-3 ${themeClasses.subtleBg}`}>
            <div className={themeClasses.sub}>本月此前单日最高加班</div>
            <div className="text-base font-bold tabular-nums mt-1">
              {growthHistory.hasPriorMonthOvertime
                ? bankFormatDuration(growthHistory.monthBestPriorSeconds)
                : '暂无记录'}
            </div>
          </div>
          <div className={`rounded-xl p-3 ${themeClasses.subtleBg}`}>
            <div className={themeClasses.sub}>
              近 30 天加班日均（{growthHistory.avg30Days} 天）
            </div>
            <div className="text-base font-bold tabular-nums mt-1">
              {growthHistory.avg30Days > 0
                ? bankFormatDuration(growthHistory.avg30OvertimeSeconds)
                : '暂无记录'}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
