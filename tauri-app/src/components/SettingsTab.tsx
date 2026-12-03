import React, { useMemo, useState } from 'react';
import { FolderOpen, ImagePlus, Lock, Plus, Trash2, Upload } from 'lucide-react';
import {
  BankSettings,
  CalculationMode,
  LockMode,
  MaskMode,
  MiniMode,
  PET_SKINS,
  PROGRESS_GLOWS,
  PetSkinId,
  ProgressGlowId,
  ThemeMode,
  TitleStyle,
  bankMiniMode,
  bankParseCustomGoals,
  bankPetScale,
  bankProgressGlow,
  bankThemeAlpha,
  bankTitleStyle,
  bankValidDate,
  bankWeekHours,
} from '../lib/bankCore';
import { THEME_LABELS, ThemeTokens } from './theme';

interface SettingsTabProps {
  settings: BankSettings;
  todayKey: string;
  themeClasses: ThemeTokens;
  petVisible: boolean;
  autoLaunch: boolean;
  customPetImage: string | null;
  ledgerPath: string;
  unlockedGlows: Record<ProgressGlowId, { unlocked: boolean; requirement: string }>;
  onUpdateSettings: (patch: Partial<BankSettings>) => void;
  onTogglePetVisible: (visible: boolean) => void;
  onToggleAutoLaunch: (enabled: boolean) => void;
  onImportCustomPetImage: () => void;
  onClearCustomPetImage: () => void;
  onImportLedger: (mode: 'merge' | 'replace') => void;
  onOpenDataDir: () => void;
}

const WEEKDAY_ORDER: { label: string; dayIndex: number }[] = [
  { label: '周一', dayIndex: 1 },
  { label: '周二', dayIndex: 2 },
  { label: '周三', dayIndex: 3 },
  { label: '周四', dayIndex: 4 },
  { label: '周五', dayIndex: 5 },
  { label: '周六', dayIndex: 6 },
  { label: '周日', dayIndex: 0 },
];

function nextMonthKey(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  const d = new Date(y, m, 1);
  const nm = d.getMonth() + 1;
  return `${d.getFullYear()}-${nm < 10 ? '0' : ''}${nm}`;
}

export const SettingsTab: React.FC<SettingsTabProps> = ({
  settings,
  todayKey,
  themeClasses,
  petVisible,
  autoLaunch,
  customPetImage,
  ledgerPath,
  unlockedGlows,
  onUpdateSettings,
  onTogglePetVisible,
  onToggleAutoLaunch,
  onImportCustomPetImage,
  onClearCustomPetImage,
  onImportLedger,
  onOpenDataDir,
}) => {
  const currentMonthKey = todayKey.slice(0, 7);
  const followingMonthKey = nextMonthKey(currentMonthKey);

  const [selectedMonth, setSelectedMonth] = useState<string>(currentMonthKey);
  const [overrideDate, setOverrideDate] = useState<string>(todayKey);
  const [overrideHours, setOverrideHours] = useState<string>('0');

  const calcMode: CalculationMode = settings.calculationMode === 'days' ? 'days' : 'hours';
  const theme: ThemeMode = settings.theme ?? 'deep';
  const themeAlpha = bankThemeAlpha(settings);
  const currentAlpha = themeAlpha[theme];
  const weekHours = bankWeekHours(settings);
  const paidDaysMap = settings.paidDaysByMonth ?? {};
  const dayOverrides = settings.dayOverrides ?? {};
  const miniMode = bankMiniMode(settings);
  const petScale = bankPetScale(settings);
  const titleStyle = bankTitleStyle(settings);
  const progressGlow = bankProgressGlow(settings);

  const goalValidation = useMemo(
    () => bankParseCustomGoals(settings.customGoals),
    [settings.customGoals],
  );

  const handlePaidDaysChange = (month: string, raw: string) => {
    const nextMap = { ...paidDaysMap };
    const trimmed = raw.trim();
    if (!trimmed) {
      delete nextMap[month];
    } else {
      const val = Number(trimmed);
      if (Number.isFinite(val) && val >= 0.01 && val <= 31) {
        nextMap[month] = val;
      }
    }
    onUpdateSettings({ paidDaysByMonth: nextMap });
  };

  const handleWeekHourChange = (dayIndex: number, raw: string) => {
    const val = Math.max(0, Math.min(24, Number(raw) || 0));
    const next = weekHours.slice();
    next[dayIndex] = val;
    onUpdateSettings({ weekHours: next });
  };

  const handleAddOverride = () => {
    if (!bankValidDate(overrideDate)) return;
    const val = Math.max(0, Math.min(24, Number(overrideHours) || 0));
    onUpdateSettings({
      dayOverrides: { ...dayOverrides, [overrideDate]: val },
    });
  };

  const handleRemoveOverride = (dateKey: string) => {
    const next = { ...dayOverrides };
    delete next[dateKey];
    onUpdateSettings({ dayOverrides: next });
  };

  const overrideKeys = Object.keys(dayOverrides).sort().reverse();
  const configuredMonths = Object.keys(paidDaysMap).sort().reverse();

  return (
    <div className="space-y-3 text-xs">
      {/* Salary & Calculation Mode */}
      <section className={`rounded-2xl border p-4 space-y-3 ${themeClasses.card}`}>
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-semibold text-sm">薪资与工时模式</h2>
          <div className={`inline-flex rounded-lg p-0.5 ${themeClasses.subtleBg}`}>
            {(
              [
                ['hours', '按月工时'],
                ['days', '按计薪日'],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => onUpdateSettings({ calculationMode: mode })}
                className={`px-2.5 py-1 rounded-md text-[11px] cursor-pointer transition ${
                  calcMode === mode ? 'bg-sky-600 text-white font-semibold' : themeClasses.sub
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="space-y-1">
            <span className={themeClasses.sub}>月薪参考（元）</span>
            <input
              type="number"
              min={1}
              value={settings.salary}
              onChange={e =>
                onUpdateSettings({ salary: Math.max(1, Number(e.target.value) || 1) })
              }
              className={`w-full px-2.5 py-1.5 rounded-lg border ${themeClasses.input}`}
            />
          </label>
          <label className="space-y-1">
            <span className={themeClasses.sub}>计划下班时间</span>
            <input
              type="time"
              value={settings.endTime || '18:00'}
              onChange={e => onUpdateSettings({ endTime: e.target.value || '18:00' })}
              className={`w-full px-2.5 py-1.5 rounded-lg border ${themeClasses.input}`}
            />
          </label>

          {calcMode === 'hours' && (
            <>
              <label className="space-y-1">
                <span className={themeClasses.sub}>月计划工时（小时）</span>
                <input
                  type="number"
                  min={1}
                  max={744}
                  value={settings.monthHours}
                  onChange={e =>
                    onUpdateSettings({
                      monthHours: Math.max(1, Math.min(744, Number(e.target.value) || 174)),
                    })
                  }
                  className={`w-full px-2.5 py-1.5 rounded-lg border ${themeClasses.input}`}
                />
              </label>
              <label className="space-y-1">
                <span className={themeClasses.sub}>每日计划工时（小时）</span>
                <input
                  type="number"
                  step="0.5"
                  min={0.5}
                  max={24}
                  value={settings.dayHours}
                  onChange={e =>
                    onUpdateSettings({
                      dayHours: Math.max(0.5, Math.min(24, Number(e.target.value) || 8)),
                    })
                  }
                  className={`w-full px-2.5 py-1.5 rounded-lg border ${themeClasses.input}`}
                />
              </label>
            </>
          )}
        </div>

        {/* Days Mode Full Schedule Editor */}
        {calcMode === 'days' && (
          <div className={`space-y-3 pt-2 border-t ${themeClasses.border}`}>
            {/* Paid days by month */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-semibold">月计薪天数（paidDaysByMonth）</span>
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => setSelectedMonth(currentMonthKey)}
                    className={`px-2 py-0.5 rounded text-[10px] cursor-pointer ${
                      selectedMonth === currentMonthKey
                        ? 'bg-sky-600 text-white'
                        : themeClasses.btn
                    }`}
                  >
                    本月 {currentMonthKey}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedMonth(followingMonthKey)}
                    className={`px-2 py-0.5 rounded text-[10px] cursor-pointer ${
                      selectedMonth === followingMonthKey
                        ? 'bg-sky-600 text-white'
                        : themeClasses.btn
                    }`}
                  >
                    下月 {followingMonthKey}
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="month"
                  value={selectedMonth}
                  onChange={e => e.target.value && setSelectedMonth(e.target.value)}
                  className={`px-2 py-1.5 rounded-lg border ${themeClasses.input}`}
                />
                <input
                  type="number"
                  step="0.25"
                  min={0.01}
                  max={31}
                  placeholder="如 21.75 或 22"
                  value={paidDaysMap[selectedMonth] ?? ''}
                  onChange={e => handlePaidDaysChange(selectedMonth, e.target.value)}
                  className={`flex-1 px-2.5 py-1.5 rounded-lg border ${themeClasses.input}`}
                />
                <span className={themeClasses.sub}>天</span>
              </div>

              {configuredMonths.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {configuredMonths.map(mk => (
                    <button
                      key={mk}
                      type="button"
                      onClick={() => setSelectedMonth(mk)}
                      className={`px-2 py-0.5 rounded-full text-[10px] cursor-pointer ${themeClasses.subtleBg} ${themeClasses.sub}`}
                    >
                      {mk}: {paidDaysMap[mk]}天
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* 7-day weekHours */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-semibold">每周计划工时（0 = 休息日）</span>
                <span className={`text-[10px] ${themeClasses.sub}`}>周一 ~ 周日</span>
              </div>
              <div className="grid grid-cols-7 gap-1.5">
                {WEEKDAY_ORDER.map(({ label, dayIndex }) => (
                  <label key={label} className="flex flex-col items-center gap-1">
                    <span className={`text-[10px] ${themeClasses.sub}`}>{label}</span>
                    <input
                      type="number"
                      step="0.5"
                      min={0}
                      max={24}
                      value={weekHours[dayIndex]}
                      onChange={e => handleWeekHourChange(dayIndex, e.target.value)}
                      className={`w-full text-center px-1 py-1 rounded-lg border text-[11px] tabular-nums ${themeClasses.input}`}
                    />
                  </label>
                ))}
              </div>
            </div>

            {/* Specific date overrides */}
            <div className="space-y-1.5">
              <span className="font-semibold block">特定日期调休 / 例外工时（dayOverrides）</span>
              <div className="flex gap-1.5">
                <input
                  type="date"
                  value={overrideDate}
                  onChange={e => setOverrideDate(e.target.value)}
                  className={`flex-1 px-2 py-1.5 rounded-lg border ${themeClasses.input}`}
                />
                <input
                  type="number"
                  step="0.5"
                  min={0}
                  max={24}
                  value={overrideHours}
                  onChange={e => setOverrideHours(e.target.value)}
                  className={`w-16 px-2 py-1.5 rounded-lg border text-center ${themeClasses.input}`}
                  placeholder="工时"
                />
                <button
                  type="button"
                  onClick={handleAddOverride}
                  className="px-2.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <Plus size={12} /> 添加
                </button>
              </div>
              {overrideKeys.length > 0 && (
                <ul className="max-h-24 overflow-y-auto space-y-1 pt-1">
                  {overrideKeys.map(dk => (
                    <li
                      key={dk}
                      className={`flex items-center justify-between px-2.5 py-1 rounded-lg ${themeClasses.subtleBg}`}
                    >
                      <span className="font-mono">
                        {dk} → {dayOverrides[dk] === 0 ? '0h（休息日）' : `${dayOverrides[dk]}h`}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRemoveOverride(dk)}
                        className="text-rose-400 hover:text-rose-300 p-0.5 cursor-pointer"
                        title="移除此日期例外"
                      >
                        <Trash2 size={12} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Custom Goals */}
      <section className={`rounded-2xl border p-4 space-y-2 ${themeClasses.card}`}>
        <div className="flex items-center justify-between">
          <h2 className="font-semibold text-sm">自定义里程碑目标</h2>
          <span className={`text-[10px] ${themeClasses.sub}`}>每行：名称=金额（满3项生效）</span>
        </div>
        <textarea
          rows={4}
          value={settings.customGoals ?? ''}
          onChange={e => onUpdateSettings({ customGoals: e.target.value })}
          placeholder={'一杯冰美式=19\n一份正经午饭=45\n一顿火锅=150\n一天房租=266.67'}
          className={`w-full px-2.5 py-2 rounded-lg border font-mono text-[11px] leading-relaxed resize-y ${themeClasses.input}`}
        />
        <p className={`text-[11px] ${goalValidation.active ? 'text-emerald-400' : themeClasses.sub}`}>
          {goalValidation.count === 0
            ? '留空时使用内置目标（一杯冰美式 ¥19 ～ 一张机票 ¥800）。'
            : `已识别 ${goalValidation.goals.length} 项，忽略 ${goalValidation.ignored} 行${
                goalValidation.mergedCount
                  ? `，金额接近（差<¥2）的 ${goalValidation.mergedCount} 项将合并`
                  : ''
              }${
                goalValidation.active
                  ? '；已覆盖内置目标。'
                  : '；不足 3 项，当前仍使用内置目标。'
              }`}
        </p>
      </section>

      {/* Privacy, Lock-screen, System & Theme */}
      <section className={`rounded-2xl border p-4 space-y-3 ${themeClasses.card}`}>
        <h2 className="font-semibold text-sm">隐私、锁屏与系统</h2>
        <div className="grid grid-cols-2 gap-3">
          <label className="space-y-1">
            <span className={themeClasses.sub}>默认隐私遮罩</span>
            <select
              value={settings.maskMode ?? 'partial'}
              onChange={e => onUpdateSettings({ maskMode: e.target.value as MaskMode })}
              className={`w-full px-2.5 py-1.5 rounded-lg border ${themeClasses.input}`}
            >
              <option value="full">全遮（¥ ****）</option>
              <option value="partial">尾数（¥ …34.56）</option>
              <option value="none">明文显示</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className={themeClasses.sub}>明文自动重遮</span>
            <select
              value={settings.maskTimeoutSeconds ?? 0}
              onChange={e => onUpdateSettings({ maskTimeoutSeconds: Number(e.target.value) })}
              className={`w-full px-2.5 py-1.5 rounded-lg border ${themeClasses.input}`}
            >
              <option value={0}>关闭</option>
              <option value={30}>30 秒后自动遮罩</option>
              <option value={60}>60 秒后自动遮罩</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className={themeClasses.sub}>Windows 锁屏处理</span>
            <select
              value={settings.lockMode ?? 'off'}
              onChange={e => onUpdateSettings({ lockMode: e.target.value as LockMode })}
              className={`w-full px-2.5 py-1.5 rounded-lg border ${themeClasses.input}`}
            >
              <option value="off">关闭锁屏监测</option>
              <option value="manual">锁屏暂停，解锁后手动继续</option>
              <option value="auto">锁屏暂停，解锁后自动继续</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className={themeClasses.sub}>护眼休息提醒</span>
            <select
              value={settings.restReminderMinutes ?? 0}
              onChange={e => onUpdateSettings({ restReminderMinutes: Number(e.target.value) })}
              className={`w-full px-2.5 py-1.5 rounded-lg border ${themeClasses.input}`}
            >
              <option value={0}>关闭</option>
              <option value={45}>每 45 分钟</option>
              <option value={60}>每 60 分钟</option>
              <option value={90}>每 90 分钟</option>
            </select>
          </label>
        </div>

        <div className="grid grid-cols-2 gap-3 pt-1">
          <label className="space-y-1">
            <span className={themeClasses.sub}>界面主题</span>
            <select
              value={theme}
              onChange={e => onUpdateSettings({ theme: e.target.value as ThemeMode })}
              className={`w-full px-2.5 py-1.5 rounded-lg border ${themeClasses.input}`}
            >
              {(['deep', 'cream', 'glass'] as const).map(t => (
                <option key={t} value={t}>
                  {THEME_LABELS[t]}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1">
            <div className="flex justify-between">
              <span className={themeClasses.sub}>主题不透明度</span>
              <span className="font-mono tabular-nums">{currentAlpha}%</span>
            </div>
            <input
              type="range"
              min={60}
              max={100}
              step={1}
              value={currentAlpha}
              onChange={e =>
                onUpdateSettings({
                  themeAlpha: { ...themeAlpha, [theme]: Number(e.target.value) },
                })
              }
              className="w-full accent-sky-500 mt-1.5 cursor-pointer"
            />
          </label>
        </div>

        <div className="flex flex-wrap gap-x-4 gap-y-2 pt-1">
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={autoLaunch}
              onChange={e => onToggleAutoLaunch(e.target.checked)}
            />
            <span>开机自启</span>
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.startHidden !== false}
              onChange={e => onUpdateSettings({ startHidden: e.target.checked })}
            />
            <span>启动时静默仅显示桌宠</span>
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.motion !== false}
              onChange={e => onUpdateSettings({ motion: e.target.checked })}
            />
            <span>启用进度条与桌宠动效</span>
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={!!settings.alwaysOnTop}
              onChange={e => onUpdateSettings({ alwaysOnTop: e.target.checked })}
            />
            <span>主面板置顶</span>
          </label>
        </div>

        {/* Career Title Style + Unlocked Progress Glow Selector */}
        <div className={`pt-3 mt-1 border-t space-y-2.5 ${themeClasses.border}`}>
          <div className="flex items-center justify-between gap-2">
            <span className={themeClasses.sub}>等级称号风格</span>
            <div className={`inline-flex rounded-lg p-0.5 text-[11px] ${themeClasses.subtleBg}`}>
              {(
                [
                  ['growth', '专业成长风'],
                  ['audit', '审计职场风'],
                ] as [TitleStyle, string][]
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => onUpdateSettings({ titleStyle: id })}
                  className={`px-2.5 py-1 rounded-md cursor-pointer transition ${
                    titleStyle === id ? 'bg-sky-600 text-white font-semibold' : themeClasses.sub
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className={themeClasses.sub}>进度条专属光效（升级或提升月度段位解锁）</div>
            <div className="grid grid-cols-2 gap-2">
              {(Object.keys(PROGRESS_GLOWS) as ProgressGlowId[]).map(gid => {
                const spec = PROGRESS_GLOWS[gid];
                const state = unlockedGlows[gid] || { unlocked: gid === 'ocean', requirement: spec.requirement };
                const active = progressGlow === gid;
                return (
                  <button
                    key={gid}
                    type="button"
                    disabled={!state.unlocked}
                    onClick={() => state.unlocked && onUpdateSettings({ progressGlow: gid })}
                    title={state.unlocked ? `切换到「${spec.label}」` : `未解锁：${state.requirement}`}
                    className={`rounded-xl border p-2 text-left transition ${
                      active
                        ? 'border-sky-400 bg-sky-500/15'
                        : state.unlocked
                          ? `${themeClasses.subtleBg} ${themeClasses.border} hover:border-sky-400/50 cursor-pointer`
                          : `${themeClasses.subtleBg} ${themeClasses.border} opacity-55 cursor-not-allowed`
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-semibold text-[11px] flex items-center gap-1">
                        {!state.unlocked && <Lock size={10} />}
                        {spec.label}
                      </span>
                      {active && <span className="text-[10px] text-sky-300">使用中</span>}
                    </div>
                    <div className={`h-1.5 rounded-full mt-1.5 bg-gradient-to-r ${spec.swatchClass}`} />
                    <div className={`text-[10px] mt-1 truncate ${themeClasses.sub}`}>
                      {state.requirement}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Pet Appearance & Controls */}
      <section className={`rounded-2xl border p-4 space-y-3 ${themeClasses.card}`}>
        <h2 className="font-semibold text-sm">桌面小鲸外观与交互</h2>
        <div className="grid grid-cols-2 gap-3">
          <label className="space-y-1">
            <span className={themeClasses.sub}>桌宠皮肤</span>
            <select
              value={settings.petSkin ?? 'default'}
              onChange={e => onUpdateSettings({ petSkin: e.target.value as PetSkinId })}
              className={`w-full px-2.5 py-1.5 rounded-lg border ${themeClasses.input}`}
            >
              {(Object.entries(PET_SKINS) as [PetSkinId, { label: string }][]).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1">
            <span className={themeClasses.sub}>迷你信息条模式</span>
            <select
              value={miniMode}
              onChange={e =>
                onUpdateSettings({
                  miniMode: e.target.value as MiniMode,
                  miniInfo: e.target.value !== 'hidden',
                })
              }
              className={`w-full px-2.5 py-1.5 rounded-lg border ${themeClasses.input}`}
            >
              <option value="always">常显</option>
              <option value="hover">仅悬停时显示</option>
              <option value="hidden">隐藏</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className={themeClasses.sub}>桌宠尺寸缩放</span>
            <select
              value={String(petScale)}
              onChange={e => onUpdateSettings({ petScale: Number(e.target.value) as 0.8 | 1 | 1.25 })}
              className={`w-full px-2.5 py-1.5 rounded-lg border ${themeClasses.input}`}
            >
              <option value="0.8">小巧（80% · 笔记本推荐）</option>
              <option value="1">标准（100%）</option>
              <option value="1.25">大号（125% · 4K 屏推荐）</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className={themeClasses.sub}>每月发薪日（可选）</span>
            <select
              value={settings.paydayDay ?? 0}
              onChange={e => onUpdateSettings({ paydayDay: Number(e.target.value) })}
              className={`w-full px-2.5 py-1.5 rounded-lg border ${themeClasses.input}`}
            >
              <option value={0}>不显示发薪倒计时</option>
              {Array.from({ length: 31 }, (_, i) => i + 1).map(day => (
                <option key={day} value={day}>
                  每月 {day} 日
                </option>
              ))}
            </select>
          </label>
        </div>

        {/* Custom Pet Image Import / Clear */}
        <div className={`rounded-xl p-2.5 flex items-center justify-between gap-2 ${themeClasses.subtleBg}`}>
          <div className="flex items-center gap-2.5 min-w-0">
            {customPetImage ? (
              <img
                src={customPetImage}
                alt="自定义桌宠预览"
                className="w-10 h-10 rounded-lg object-contain bg-black/20 shrink-0"
              />
            ) : (
              <div className="w-10 h-10 rounded-lg border border-dashed border-slate-500/50 flex items-center justify-center shrink-0">
                <ImagePlus size={16} className={themeClasses.sub} />
              </div>
            )}
            <div className="min-w-0">
              <div className="font-medium truncate">自定义桌宠图片（PNG/JPG/WebP）</div>
              <div className={`text-[10px] ${themeClasses.sub}`}>
                {customPetImage ? '已导入，选择「自定义图片」皮肤即可使用' : '导入后自动切换为自定义皮肤'}
              </div>
            </div>
          </div>
          <div className="flex gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onImportCustomPetImage}
              className="px-2.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-[11px] cursor-pointer"
            >
              导入
            </button>
            {customPetImage && (
              <button
                type="button"
                onClick={onClearCustomPetImage}
                className={`px-2 py-1.5 rounded-lg text-[11px] cursor-pointer ${themeClasses.btn}`}
              >
                清除
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap gap-x-4 gap-y-2">
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={petVisible}
              onChange={e => onTogglePetVisible(e.target.checked)}
            />
            <span>显示桌面小鲸宠物</span>
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.petOnTop !== false}
              onChange={e => onUpdateSettings({ petOnTop: e.target.checked })}
            />
            <span>桌宠置顶</span>
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={!!settings.petEdgeHide}
              onChange={e => onUpdateSettings({ petEdgeHide: e.target.checked })}
            />
            <span>拖到屏幕左右边缘自动半藏（鼠标靠近滑出）</span>
          </label>
        </div>

        {/* Ledger Import & Smart Merge */}
        <div className={`pt-2 border-t space-y-2 ${themeClasses.border}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className={themeClasses.sub}>账本导入（支持旧版 HTA UTF-16 与 JSON 备份）</span>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => onImportLedger('merge')}
                className="px-2.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-[11px] flex items-center gap-1 cursor-pointer"
              >
                <Upload size={12} /> 智能合并导入
              </button>
              <button
                type="button"
                onClick={() => onImportLedger('replace')}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] cursor-pointer ${themeClasses.btn}`}
              >
                覆盖恢复
              </button>
            </div>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className={`truncate text-[11px] ${themeClasses.sub}`} title={ledgerPath}>
              账本：{ledgerPath || '%LOCALAPPDATA%\\上班鼓励器\\workbank.json'}
            </span>
            <button
              type="button"
              onClick={onOpenDataDir}
              className={`px-2.5 py-1.5 rounded-lg flex items-center gap-1 shrink-0 cursor-pointer ${themeClasses.btn}`}
            >
              <FolderOpen size={13} /> 打开目录
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};
