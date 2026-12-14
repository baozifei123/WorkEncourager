import React, { useState } from 'react';
import { Award, CheckCircle2, Lock, Plus, Sparkles, Trash2, Trophy } from 'lucide-react';
import {
  AchievementBadge,
  CareerProfile,
  CompLeaveEntry,
  CompLeaveSummary,
  GrowthHistoryContext,
  ProgressGlowId,
  SeasonProfile,
  TitleStyle,
  bankFormatDuration,
} from '../lib/bankCore';
import { ThemeTokens, getProgressBarClass, getSeasonBarClass } from './theme';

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
  const unlockedCount = achievements.filter(a => a.unlocked).length;
  const careerBarClass = getProgressBarClass(progressGlow, false, themeClasses.isLight);
  const seasonBarClass = getSeasonBarClass(currentSeason.tier.id, themeClasses.isLight);
  const restRemSec = Math.max(0, Math.round(restReminderMinutes * 60 - restSeconds));
  const restCountdownLabel =
    restReminderMinutes <= 0
      ? '护眼提醒未开启'
      : restRemSec < 60
        ? `距护眼提醒 ${restRemSec} 秒`
        : `约 ${Math.ceil(restRemSec / 60)} 分钟后护眼提醒`;

  const submitCompLeave = (overrideDays?: number) => {
    const val = overrideDays ?? Number(compDaysInput);
    if (!Number.isFinite(val) || val <= 0 || val > 30) return;
    onAddCompLeave(val, compNoteInput.trim() || '调休核销');
    setCompNoteInput('');
  };

  return (
    <div className="space-y-3">
      {/* 1. Career Passport (12-tier Lifetime Cumulative) */}
      <section className={`rounded-2xl border p-4 space-y-3.5 ${themeClasses.heroCard}`}>
        <div className="flex items-start justify-between gap-2">
          <div>
            <div
              className={`font-ledger-mono text-[10px] tracking-[0.16em] uppercase flex items-center gap-1.5 ${themeClasses.accentText}`}
            >
              <Sparkles size={11} /> GROWTH PASSPORT · 12 阶生涯
            </div>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="font-ledger-num text-2xl font-bold tracking-tight">
                Lv.{career.level}
              </span>
              <span className="font-ledger-serif text-lg font-bold tracking-wide">
                {career.title}
              </span>
            </div>
          </div>

          <div className={`inline-flex rounded-lg p-0.5 text-[10px] shrink-0 ${themeClasses.subtleBg}`}>
            <button
              type="button"
              onClick={() => onChangeTitleStyle('growth')}
              className={`px-2 py-1 rounded-md cursor-pointer transition ${
                titleStyle === 'growth' ? themeClasses.btnActive : themeClasses.sub
              }`}
            >
              专业风
            </button>
            <button
              type="button"
              onClick={() => onChangeTitleStyle('audit')}
              className={`px-2 py-1 rounded-md cursor-pointer transition ${
                titleStyle === 'audit' ? themeClasses.btnActive : themeClasses.sub
              }`}
            >
              审计风
            </button>
          </div>
        </div>

        <div>
          <div className="flex justify-between text-[11px] mb-1.5">
            <span className={themeClasses.sub}>
              距 Lv.{career.nextLevel}（{career.nextTitle}）还差{' '}
              <span className="font-ledger-mono font-medium">
                {career.remainingExp.toFixed(1)} EXP
              </span>
            </span>
            <span className="font-ledger-mono font-semibold">{career.percent.toFixed(1)}%</span>
          </div>
          <div className={`h-2 rounded-full overflow-hidden ${themeClasses.trackBg}`}>
            <div
              className={`h-full rounded-full transition-all duration-500 ${careerBarClass}`}
              style={{ width: `${Math.max(2, career.percent)}%` }}
            />
          </div>
          <div className={`flex justify-between text-[10px] mt-1.5 font-ledger-mono ${themeClasses.muted}`}>
            <span>总经验 {career.totalExp.toFixed(1)} EXP</span>
            <span>
              专注 {career.regularExp.toFixed(0)} + 加班 {career.overtimeExp.toFixed(0)}
            </span>
          </div>
        </div>

        <div className={`border-t border-dashed ${themeClasses.dashedDivider}`} />

        <div className="grid grid-cols-2 gap-2.5">
          <div className={`rounded-xl p-2.5 ${themeClasses.subtleBg}`}>
            <div className={`text-[10px] ${themeClasses.sub}`}>累计加班时长</div>
            <div className="font-ledger-num text-base font-bold mt-0.5">
              {(totalOvertimeSeconds / 3600).toFixed(2)}h
            </div>
            <div className={`text-[10px] mt-0.5 ${themeClasses.muted}`}>
              余调休 {compLeaveSummary.remainingDays.toFixed(2)} 天（已核销{' '}
              {compLeaveSummary.usedDays.toFixed(1)} 天）
            </div>
          </div>
          <div className={`rounded-xl p-2.5 ${themeClasses.subtleBg}`}>
            <div className={`text-[10px] ${themeClasses.sub}`}>今日勤奋分位</div>
            <div className="font-ledger-num text-base font-bold mt-0.5">超 {diligence}% 同行</div>
            <div className={`text-[10px] mt-0.5 ${themeClasses.muted}`}>
              {restCountdownLabel}
            </div>
          </div>
        </div>
      </section>

      {/* 2. Monthly Season Tier + Past Season Archive Wall */}
      <section className={`rounded-2xl border p-4 space-y-3 ${themeClasses.card}`}>
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-semibold flex items-center gap-1.5">
              <Award size={13} className={themeClasses.accentText} /> 本月赛季段位（{currentSeason.month}）
            </h3>
            <p className={`text-[10px] mt-0.5 ${themeClasses.muted}`}>
              每月 1 号重置新赛季 · 常规 25 EXP/h · 加班 100 EXP/h
            </p>
          </div>
          <span
            className={`px-2.5 py-0.5 rounded-full border text-xs font-bold shrink-0 ${
              themeClasses.isLight ? themeClasses.accentSoft : currentSeason.tier.badgeClass
            }`}
          >
            {currentSeason.tier.name}
          </span>
        </div>

        <div>
          <div className="flex justify-between text-[11px] mb-1.5">
            <span className={themeClasses.sub}>
              {currentSeason.nextTier
                ? `距「${currentSeason.nextTier.name}」还差 ${currentSeason.remainingExp.toFixed(0)} EXP`
                : '本月已登顶最高王者段位！'}
            </span>
            <span className="font-ledger-mono font-semibold">{currentSeason.monthExp.toFixed(0)} EXP</span>
          </div>
          <div className={`h-2 rounded-full overflow-hidden ${themeClasses.trackBg}`}>
            <div
              className={`h-full rounded-full bg-gradient-to-r transition-all duration-500 ${seasonBarClass}`}
              style={{ width: `${Math.max(2, currentSeason.percent)}%` }}
            />
          </div>
        </div>

        {pastSeasons.length > 0 && (
          <div className={`pt-2.5 border-t border-dashed ${themeClasses.dashedDivider}`}>
            <div className={`text-[10px] font-medium mb-2 ${themeClasses.sub}`}>
              历届赛季档案（共 {pastSeasons.length} 季）
            </div>
            <div className="flex flex-wrap gap-1.5">
              {pastSeasons.slice(0, 12).map(s => (
                <span
                  key={s.month}
                  title={`${s.month}：${s.monthExp.toFixed(0)} EXP · 记录 ${s.days} 天`}
                  className={`px-2 py-0.5 rounded-lg border text-[10px] inline-flex items-center gap-1 ${
                    themeClasses.isLight ? themeClasses.neutralPill : s.tier.badgeClass
                  }`}
                >
                  <span className="font-ledger-mono opacity-85">{s.month}</span>
                  <span className="font-bold">{s.tier.name}</span>
                </span>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* 3. Local Achievement Badges Wall */}
      <section className={`rounded-2xl border p-4 space-y-2.5 ${themeClasses.card}`}>
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold flex items-center gap-1.5">
            <Trophy size={13} className={themeClasses.accentText} /> 本地成就勋章墙
          </h3>
          <span className={`font-ledger-mono text-[10px] ${themeClasses.sub}`}>
            {unlockedCount} / {achievements.length}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {achievements.map(badge => (
            <div
              key={badge.id}
              className={`rounded-xl border p-2.5 transition ${
                badge.unlocked
                  ? themeClasses.accentSoft
                  : `${themeClasses.subtleBg} ${themeClasses.border} opacity-70`
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs font-semibold flex items-center gap-1 truncate">
                  {badge.unlocked ? (
                    <CheckCircle2 size={12} className={`shrink-0 ${themeClasses.accentText}`} />
                  ) : (
                    <Lock size={11} className={`${themeClasses.muted} shrink-0`} />
                  )}
                  <span className="truncate">{badge.name}</span>
                </span>
                <span
                  className={`font-ledger-mono text-[10px] shrink-0 ${
                    badge.unlocked ? 'font-semibold' : themeClasses.muted
                  }`}
                >
                  {badge.progressText}
                </span>
              </div>
              <p className={`text-[10px] mt-1 leading-snug ${badge.unlocked ? 'opacity-85' : themeClasses.sub}`}>
                {badge.description}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* 4. Comp-Leave Redemption Ledger */}
      <section className={`rounded-2xl border p-4 space-y-2.5 ${themeClasses.card}`}>
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold">调休支取台账</h3>
          <span className={`px-2 py-0.5 rounded-full border font-ledger-mono text-[10px] font-semibold ${themeClasses.positivePill}`}>
            余 {compLeaveSummary.remainingDays.toFixed(2)} 天
          </span>
        </div>
        <div className={`text-[11px] ${themeClasses.sub}`}>
          累计折算 {compLeaveSummary.earnedDays.toFixed(2)} 天 − 已核销{' '}
          {compLeaveSummary.usedDays.toFixed(2)} 天（不影响历史工时与经验）
        </div>
        <div className="flex items-center gap-1.5">
          <input
            type="number"
            step="0.5"
            min={0.5}
            max={30}
            value={compDaysInput}
            onChange={e => setCompDaysInput(e.target.value)}
            className={`w-16 px-2 py-1.5 rounded-lg border text-xs font-ledger-mono ${themeClasses.input}`}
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
            className={`px-2.5 py-1.5 rounded-lg text-xs flex items-center gap-1 cursor-pointer shrink-0 transition ${themeClasses.primaryBtn}`}
          >
            <Plus size={12} /> 核销
          </button>
        </div>
        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={() => submitCompLeave(0.5)}
            className={`px-2 py-1 rounded-lg text-[10px] font-ledger-mono cursor-pointer transition ${themeClasses.btn}`}
          >
            快捷 -0.5 天
          </button>
          <button
            type="button"
            onClick={() => submitCompLeave(1)}
            className={`px-2 py-1 rounded-lg text-[10px] font-ledger-mono cursor-pointer transition ${themeClasses.btn}`}
          >
            快捷 -1.0 天
          </button>
        </div>
        {compLeaveEntries.length > 0 && (
          <ul className={`space-y-1 max-h-28 overflow-y-auto pt-2 border-t border-dashed ${themeClasses.dashedDivider}`}>
            {compLeaveEntries
              .slice()
              .reverse()
              .map(entry => (
                <li
                  key={entry.id}
                  className={`text-[11px] flex items-center justify-between gap-2 px-2 py-1 rounded-lg ${themeClasses.subtleBg}`}
                >
                  <span className="truncate">
                    <span className={`font-ledger-mono mr-1 ${themeClasses.muted}`}>{entry.date}</span>
                    {entry.note}
                  </span>
                  <span className="flex items-center gap-2 shrink-0">
                    <span className={`font-ledger-mono font-semibold ${themeClasses.accentText}`}>
                      -{entry.days}天
                    </span>
                    <button
                      type="button"
                      onClick={() => onRemoveCompLeave(entry.id)}
                      className={`cursor-pointer opacity-75 hover:opacity-100 ${themeClasses.stampText}`}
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

      {/* 5. Historical Overtime Benchmarks */}
      <section className={`rounded-2xl border p-4 space-y-2.5 ${themeClasses.card}`}>
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold flex items-center gap-1.5">
            <Trophy size={13} className={themeClasses.accentText} /> 历史加班印记
          </h3>
          <span className={`font-ledger-mono text-[10px] ${themeClasses.muted}`}>BENCHMARKS</span>
        </div>

        {growthHistory.beatsMonthRecord && (
          <div className={`px-3 py-2 rounded-xl border text-xs font-medium ${themeClasses.warnPill}`}>
            今日加班已刷新本月单日最高记录（原纪录{' '}
            <span className="font-ledger-mono">
              {bankFormatDuration(growthHistory.monthBestPriorSeconds)}
            </span>
            ），记得早点收工休息。
          </div>
        )}
        {growthHistory.beatsRecentAvg && (
          <div className={`px-3 py-2 rounded-xl border text-xs font-medium ${themeClasses.infoPill}`}>
            今日加班高于近 30 天加班日均值（
            <span className="font-ledger-mono">
              {bankFormatDuration(growthHistory.avg30OvertimeSeconds)}
            </span>
            ），注意劳逸结合。
          </div>
        )}

        <div className="grid grid-cols-2 gap-2.5 text-xs">
          <div className={`rounded-xl p-3 ${themeClasses.subtleBg}`}>
            <div className={`text-[11px] ${themeClasses.sub}`}>本月此前单日最高</div>
            <div className="font-ledger-num text-base font-bold mt-1">
              {growthHistory.hasPriorMonthOvertime
                ? bankFormatDuration(growthHistory.monthBestPriorSeconds)
                : '暂无记录'}
            </div>
          </div>
          <div className={`rounded-xl p-3 ${themeClasses.subtleBg}`}>
            <div className={`text-[11px] ${themeClasses.sub}`}>
              近 30 天日均（{growthHistory.avg30Days} 天）
            </div>
            <div className="font-ledger-num text-base font-bold mt-1">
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
