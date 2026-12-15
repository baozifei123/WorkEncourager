import React, { useMemo, useState } from 'react';
import { Check, Cpu, FolderOpen, ImagePlus, Lock, Plus, RefreshCw, RotateCcw, Trash2, Upload } from 'lucide-react';
import {
  AI_HEAT_THRESHOLDS,
  AiHeatLevel,
  AiHeatSensitivity,
  AiTokenSnapshot,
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
  bankAiAutoArmor,
  bankAiHeatSensitivity,
  bankAiPetReaction,
  bankAiTokenEnabled,
  bankAutoPaidDaysForMonth,
  bankFormatTokens,
  bankMiniMode,
  bankParseCustomGoals,
  bankPetScale,
  bankProgressGlow,
  bankThemeAlpha,
  bankTitleStyle,
  bankUsdToCnyRate,
  bankValidDate,
  bankWeekHours,
} from '../lib/bankCore';
import { THEME_META, ThemeTokens, resolveSkinAvatarSrc } from './theme';

interface SettingsTabProps {
  settings: BankSettings;
  effectiveTheme: ThemeMode;
  todayKey: string;
  themeClasses: ThemeTokens;
  petVisible: boolean;
  autoLaunch: boolean;
  customPetImage: string | null;
  ledgerPath: string;
  defaultCcSwitchDbPath: string;
  aiTokenSnapshot: AiTokenSnapshot | null;
  unlockedGlows: Record<ProgressGlowId, { unlocked: boolean; requirement: string }>;
  onUpdateSettings: (patch: Partial<BankSettings>) => void;
  onTogglePetVisible: (visible: boolean) => void;
  onResetPetPosition: () => void;
  onToggleAutoLaunch: (enabled: boolean) => void;
  onImportCustomPetImage: () => void;
  onClearCustomPetImage: () => void;
  onImportLedger: (mode: 'merge' | 'replace') => void;
  onPickCcSwitchDbPath: () => void;
  onRefreshAiTokens: () => void;
  onPreviewAiHeat: (level: Extract<AiHeatLevel, 'sprint' | 'overheat'>) => void;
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

const SKIN_CARDS: { id: PetSkinId; tagline: string }[] = [
  { id: 'default', tagline: '深海女仆本尊' },
  { id: 'warm-assistant', tagline: 'Claude 卫衣' },
  { id: 'armored-whale', tagline: 'GPT 纸壳翼' },
  { id: 'cyber-whale', tagline: '全息机能装' },
  { id: 'mecha-whale', tagline: '光翼重装机甲' },
  { id: 'custom', tagline: '导入本地立绘' },
];

function nextMonthKey(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  const d = new Date(y, m, 1);
  const nm = d.getMonth() + 1;
  return `${d.getFullYear()}-${nm < 10 ? '0' : ''}${nm}`;
}

export const SettingsTab: React.FC<SettingsTabProps> = ({
  settings,
  effectiveTheme,
  todayKey,
  themeClasses,
  petVisible,
  autoLaunch,
  customPetImage,
  ledgerPath,
  defaultCcSwitchDbPath,
  aiTokenSnapshot,
  unlockedGlows,
  onUpdateSettings,
  onTogglePetVisible,
  onResetPetPosition,
  onToggleAutoLaunch,
  onImportCustomPetImage,
  onClearCustomPetImage,
  onImportLedger,
  onPickCcSwitchDbPath,
  onRefreshAiTokens,
  onPreviewAiHeat,
  onOpenDataDir,
}) => {
  const currentMonthKey = todayKey.slice(0, 7);
  const followingMonthKey = nextMonthKey(currentMonthKey);

  const [selectedMonth, setSelectedMonth] = useState<string>(currentMonthKey);
  const [overrideDate, setOverrideDate] = useState<string>(todayKey);
  const [overrideHours, setOverrideHours] = useState<string>('0');

  const calcMode: CalculationMode = settings.calculationMode === 'days' ? 'days' : 'hours';
  const theme: ThemeMode = effectiveTheme;
  const autoThemeByTime = Boolean(settings.autoThemeByTime);
  const activeSkin: PetSkinId = settings.petSkin ?? 'default';
  const themeAlpha = bankThemeAlpha(settings);
  const currentAlpha = themeAlpha[theme];
  const weekHours = bankWeekHours(settings);
  const paidDaysMap = settings.paidDaysByMonth ?? {};
  const dayOverrides = settings.dayOverrides ?? {};
  const miniMode = bankMiniMode(settings);
  const petScale = bankPetScale(settings);
  const titleStyle = bankTitleStyle(settings);
  const progressGlow = bankProgressGlow(settings);
  const aiEnabled = bankAiTokenEnabled(settings);
  const aiPetReaction = bankAiPetReaction(settings);
  const aiAutoArmor = bankAiAutoArmor(settings);
  const aiHeatSensitivity = bankAiHeatSensitivity(settings);
  const usdRate = bankUsdToCnyRate(settings);
  const effectiveDbPath = (settings.ccSwitchDbPath || '').trim() || defaultCcSwitchDbPath;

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
      {/* 1. Visual Theme & Material Picker */}
      <section className={`rounded-2xl border p-4 space-y-3 ${themeClasses.heroCard}`}>
        <div className="flex items-center justify-between">
          <div>
            <div className={`font-ledger-mono text-[9px] tracking-[0.16em] uppercase ${themeClasses.muted}`}>
              APPEARANCE · THEME
            </div>
            <h2 className="font-semibold text-sm mt-0.5">纸张主题与透明度</h2>
          </div>
          <span className={`font-ledger-mono text-[10px] ${themeClasses.sub}`}>
            {THEME_META[theme].label} · {currentAlpha}%
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {(['deep', 'cream', 'glass'] as const).map(t => {
            const meta = THEME_META[t];
            const selected = theme === t;
            return (
              <button
                key={t}
                type="button"
                onClick={() => onUpdateSettings({ theme: t, autoThemeByTime: false })}
                className={`relative text-left rounded-xl border p-2 cursor-pointer transition ${
                  selected
                    ? `ring-2 ring-current ${themeClasses.accent} ${themeClasses.border}`
                    : `${themeClasses.border} hover:opacity-95`
                } ${themeClasses.subtleBg}`}
              >
                <div
                  className="h-11 rounded-lg border border-black/15 p-1.5 flex flex-col justify-between overflow-hidden"
                  style={{ background: meta.swatchBg }}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className="w-6 h-1.5 rounded-full"
                      style={{ backgroundColor: meta.swatchAccent }}
                    />
                    {selected && (
                      <span
                        className="w-3.5 h-3.5 rounded-full flex items-center justify-center text-[9px]"
                        style={{
                          backgroundColor: meta.swatchAccent,
                          color: meta.swatchBg.startsWith('#f') ? '#fff' : '#0b1120',
                        }}
                      >
                        <Check size={9} strokeWidth={3} />
                      </span>
                    )}
                  </div>
                  <div
                    className="h-4 rounded px-1 flex items-center justify-between"
                    style={{ background: meta.swatchCard }}
                  >
                    <span
                      className="w-8 h-1 rounded-full opacity-75"
                      style={{ backgroundColor: meta.swatchInk }}
                    />
                    <span
                      className="w-3 h-1 rounded-full"
                      style={{ backgroundColor: meta.swatchAccent }}
                    />
                  </div>
                </div>
                <div className="mt-1.5">
                  <div className={`text-[11px] font-semibold leading-tight ${themeClasses.root}`}>
                    {meta.label}
                  </div>
                  <div className={`text-[9px] truncate mt-0.5 ${themeClasses.muted}`}>
                    {meta.subtitle}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        <label className="flex items-center justify-between gap-2 cursor-pointer pt-0.5">
          <span className="flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={autoThemeByTime}
              onChange={e => onUpdateSettings({ autoThemeByTime: e.target.checked })}
            />
            <span>昼夜自动切换主题（08:00–18:30 围裙纸 · 夜间深海存折）</span>
          </span>
          {autoThemeByTime && (
            <span className={`text-[10px] font-ledger-mono shrink-0 ${themeClasses.accentText}`}>
              自动中
            </span>
          )}
        </label>

        <label className="block space-y-1 pt-0.5">
          <div className="flex justify-between text-[11px]">
            <span className={themeClasses.sub}>窗口不透明度（真实透出桌面）</span>
            <span className="font-ledger-mono font-semibold">{currentAlpha}%</span>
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
            className="w-full ledger-range"
          />
        </label>
      </section>

      {/* 2. Visual Pet Skin Picker & Controls */}
      <section className={`rounded-2xl border p-4 space-y-3 ${themeClasses.card}`}>
        <div className="flex items-center justify-between">
          <div>
            <div className={`font-ledger-mono text-[9px] tracking-[0.16em] uppercase ${themeClasses.muted}`}>
              DESKTOP COMPANION
            </div>
            <h2 className="font-semibold text-sm mt-0.5">桌面小鲸换装与交互</h2>
          </div>
          <span className={`text-[10px] ${themeClasses.muted}`}>皮肤与主题独立搭配</span>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {SKIN_CARDS.map(({ id, tagline }) => {
            const selected = activeSkin === id;
            const isCustom = id === 'custom';
            const avatar = resolveSkinAvatarSrc(id, customPetImage);
            const hasImage = !isCustom || Boolean(customPetImage);

            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  if (isCustom && !customPetImage) {
                    onImportCustomPetImage();
                  } else {
                    onUpdateSettings({ petSkin: id });
                  }
                }}
                className={`relative rounded-xl border p-1.5 text-center cursor-pointer transition flex flex-col items-center ${
                  selected
                    ? `ring-2 ring-current ${themeClasses.accent} ${themeClasses.border}`
                    : `${themeClasses.border} hover:opacity-95`
                } ${themeClasses.subtleBg}`}
              >
                <div
                  className={`relative w-full aspect-square rounded-lg overflow-hidden border flex items-center justify-center ${themeClasses.border} ${
                    themeClasses.isLight ? 'bg-[#f4ece0]' : 'bg-[#0b1322]'
                  }`}
                >
                  {hasImage ? (
                    <img
                      src={avatar.src}
                      alt={PET_SKINS[id].label}
                      className={
                        avatar.cropTop
                          ? 'w-full h-full object-cover object-top scale-125 translate-y-1'
                          : 'w-full h-full object-contain p-1.5 scale-105'
                      }
                    />
                  ) : (
                    <ImagePlus size={18} className={themeClasses.muted} />
                  )}
                  {selected && (
                    <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-emerald-600 text-white flex items-center justify-center shadow-xs">
                      <Check size={10} strokeWidth={3} />
                    </span>
                  )}
                </div>
                <div className={`text-[11px] font-semibold mt-1.5 leading-tight truncate w-full ${themeClasses.root}`}>
                  {PET_SKINS[id].label}
                </div>
                <div className={`text-[9px] truncate w-full ${themeClasses.muted}`}>{tagline}</div>
              </button>
            );
          })}
        </div>

        <div className={`rounded-xl px-2.5 py-2 flex items-center justify-between gap-2 ${themeClasses.subtleBg}`}>
          <span className={`text-[11px] truncate ${themeClasses.sub}`}>
            {customPetImage ? '已保存自定义立绘（支持 PNG/JPG/WebP）' : '可导入自己的透明立绘作为桌宠'}
          </span>
          <div className="flex gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onImportCustomPetImage}
              className={`px-2.5 py-1 rounded-lg text-[11px] cursor-pointer transition ${themeClasses.primaryBtn}`}
            >
              {customPetImage ? '更换图片' : '导入图片'}
            </button>
            {customPetImage && (
              <button
                type="button"
                onClick={onClearCustomPetImage}
                className={`px-2 py-1 rounded-lg text-[11px] cursor-pointer transition ${themeClasses.btn}`}
              >
                清除
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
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
        </div>

        <label className="block space-y-1">
          <div className="flex items-center justify-between">
            <span className={themeClasses.sub}>桌宠姿态模式（与右键菜单双向同步）</span>
            <span className={`text-[10px] ${themeClasses.muted}`}>
              {!settings.petPoseMode || settings.petPoseMode === 'auto' ? '随时间与状态自动切换' : '已锁定单态'}
            </span>
          </div>
          <select
            value={settings.petPoseMode || 'auto'}
            onChange={e => onUpdateSettings({ petPoseMode: e.target.value })}
            className={`w-full px-2.5 py-1.5 rounded-lg border ${themeClasses.input}`}
          >
            <option value="auto">自动拟真（按时段与活跃状态切换 · 推荐）</option>
            <option value="working">锁定：专注办公</option>
            <option value="chill">锁定：轻松敲代码</option>
            <option value="coffee">锁定：喝咖啡摸鱼</option>
            <option value="night">锁定：深夜台灯</option>
            <option value="nap">锁定：趴桌打盹</option>
            <option value="snack">锁定：干饭吃零食</option>
            <option value="character">锁定：经典站姿</option>
            <option value="celebrate">锁定：开心庆祝</option>
            <option value="fight">锁定：元气冲刺</option>
          </select>
        </label>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={petVisible}
                onChange={e => onTogglePetVisible(e.target.checked)}
              />
              <span>显示桌面小鲸</span>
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
              <span>拖到边缘自动半藏</span>
            </label>
          </div>
          <button
            type="button"
            onClick={onResetPetPosition}
            title="将桌面小鲸立即召回到主屏幕右下角（解决多屏或 Win+D 后看不见）"
            className={`px-2.5 py-1 rounded-lg text-[11px] flex items-center gap-1 shrink-0 cursor-pointer transition ${themeClasses.btn}`}
          >
            <RotateCcw size={11} /> 召回桌宠
          </button>
        </div>
      </section>

      {/* 3. Career Title Style & Unlocked Progress Glows */}
      <section className={`rounded-2xl border p-4 space-y-3 ${themeClasses.card}`}>
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-semibold text-sm">成长称号与进度光效</h2>
          <div className={`inline-flex rounded-lg p-0.5 text-[11px] ${themeClasses.subtleBg}`}>
            {(
              [
                ['growth', '专业风'],
                ['audit', '审计风'],
              ] as [TitleStyle, string][]
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => onUpdateSettings({ titleStyle: id })}
                className={`px-2.5 py-1 rounded-md cursor-pointer transition ${
                  titleStyle === id ? themeClasses.btnActive : themeClasses.sub
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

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
                    ? `${themeClasses.accentSoft} font-medium`
                    : state.unlocked
                      ? `${themeClasses.subtleBg} ${themeClasses.border} hover:opacity-90 cursor-pointer`
                      : `${themeClasses.subtleBg} ${themeClasses.border} opacity-55 cursor-not-allowed`
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-semibold text-[11px] flex items-center gap-1">
                    {!state.unlocked && <Lock size={10} />}
                    {spec.label}
                  </span>
                  {active && <span className={`text-[10px] font-semibold ${themeClasses.accentText}`}>使用中</span>}
                </div>
                <div className={`h-1.5 rounded-full mt-1.5 bg-gradient-to-r ${spec.swatchClass}`} />
                <div className={`text-[10px] mt-1 truncate ${active ? 'opacity-85' : themeClasses.muted}`}>
                  {state.requirement}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 4. Salary & Calculation Mode */}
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
                  calcMode === mode ? themeClasses.btnActive : themeClasses.sub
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
              className={`w-full px-2.5 py-1.5 rounded-lg border font-ledger-mono ${themeClasses.input}`}
            />
          </label>
          <label className="space-y-1">
            <span className={themeClasses.sub}>计划下班时间</span>
            <input
              type="time"
              value={settings.endTime || '18:00'}
              onChange={e => onUpdateSettings({ endTime: e.target.value || '18:00' })}
              className={`w-full px-2.5 py-1.5 rounded-lg border font-ledger-mono ${themeClasses.input}`}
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
                  className={`w-full px-2.5 py-1.5 rounded-lg border font-ledger-mono ${themeClasses.input}`}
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
                  className={`w-full px-2.5 py-1.5 rounded-lg border font-ledger-mono ${themeClasses.input}`}
                />
              </label>
            </>
          )}

          <label className="space-y-1 col-span-2">
            <span className={themeClasses.sub}>每月发薪日（可选 · 开启倒计时与发薪日祝福）</span>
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

        {/* Days Mode Full Schedule Editor */}
        {calcMode === 'days' && (() => {
          const autoPaidDays = bankAutoPaidDaysForMonth(settings, selectedMonth);
          const hasCustomPaidDays = typeof paidDaysMap[selectedMonth] === 'number';
          return (
          <div className={`space-y-3 pt-2.5 border-t border-dashed ${themeClasses.dashedDivider}`}>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <span className="font-semibold">月计薪天数</span>
                  <span
                    className={`px-1.5 py-0.5 rounded-full border text-[9.5px] font-ledger-mono ${
                      hasCustomPaidDays ? themeClasses.infoPill : themeClasses.neutralPill
                    }`}
                  >
                    {hasCustomPaidDays ? '已手动覆盖' : `日历自动 ${autoPaidDays} 天`}
                  </span>
                </div>
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => setSelectedMonth(currentMonthKey)}
                    className={`px-2 py-0.5 rounded text-[10px] cursor-pointer transition ${
                      selectedMonth === currentMonthKey ? themeClasses.btnActive : themeClasses.btn
                    }`}
                  >
                    本月 {currentMonthKey}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedMonth(followingMonthKey)}
                    className={`px-2 py-0.5 rounded text-[10px] cursor-pointer transition ${
                      selectedMonth === followingMonthKey ? themeClasses.btnActive : themeClasses.btn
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
                  className={`px-2 py-1.5 rounded-lg border font-ledger-mono ${themeClasses.input}`}
                />
                <input
                  type="number"
                  step="0.25"
                  min={0.01}
                  max={31}
                  placeholder={`自动 ${autoPaidDays} 天（可手填覆盖）`}
                  value={paidDaysMap[selectedMonth] ?? ''}
                  onChange={e => handlePaidDaysChange(selectedMonth, e.target.value)}
                  className={`flex-1 px-2.5 py-1.5 rounded-lg border font-ledger-mono ${themeClasses.input}`}
                />
                <span className={themeClasses.sub}>天</span>
                {hasCustomPaidDays && (
                  <button
                    type="button"
                    onClick={() => handlePaidDaysChange(selectedMonth, '')}
                    className={`px-2 py-1.5 rounded-lg text-[10px] shrink-0 cursor-pointer transition ${themeClasses.btn}`}
                    title="清除手动覆盖，恢复按周计划与调休覆盖自动推算"
                  >
                    恢复自动
                  </button>
                )}
              </div>

              <p className={`text-[10px] leading-relaxed ${themeClasses.muted}`}>
                {hasCustomPaidDays
                  ? `当前 ${selectedMonth} 使用手动值 ${paidDaysMap[selectedMonth]} 天（按日历自动推算为 ${autoPaidDays} 天）；修改仅影响新记录，不回溯改写历史日期。`
                  : `留空即按每周计划工时与单日调休自动统计工作日（${selectedMonth} 为 ${autoPaidDays} 天），无需每月手动配置。`}
              </p>

              {configuredMonths.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {configuredMonths.map(mk => (
                    <button
                      key={mk}
                      type="button"
                      onClick={() => setSelectedMonth(mk)}
                      className={`px-2 py-0.5 rounded-full text-[10px] font-ledger-mono cursor-pointer ${themeClasses.subtleBg} ${themeClasses.sub}`}
                    >
                      {mk}: {paidDaysMap[mk]}天
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-semibold">每周计划工时（0 = 休息日）</span>
                <span className={`text-[10px] ${themeClasses.muted}`}>周一 ~ 周日</span>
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
                      className={`w-full text-center px-1 py-1 rounded-lg border text-[11px] font-ledger-mono ${themeClasses.input}`}
                    />
                  </label>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="font-semibold block">特定日期调休 / 例外工时</span>
              <div className="flex gap-1.5">
                <input
                  type="date"
                  value={overrideDate}
                  onChange={e => setOverrideDate(e.target.value)}
                  className={`flex-1 px-2 py-1.5 rounded-lg border font-ledger-mono ${themeClasses.input}`}
                />
                <input
                  type="number"
                  step="0.5"
                  min={0}
                  max={24}
                  value={overrideHours}
                  onChange={e => setOverrideHours(e.target.value)}
                  className={`w-16 px-2 py-1.5 rounded-lg border text-center font-ledger-mono ${themeClasses.input}`}
                  placeholder="工时"
                />
                <button
                  type="button"
                  onClick={handleAddOverride}
                  className={`px-2.5 py-1.5 rounded-lg flex items-center gap-1 cursor-pointer shrink-0 transition ${themeClasses.primaryBtn}`}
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
                      <span className="font-ledger-mono">
                        {dk} → {dayOverrides[dk] === 0 ? '0h（休息日）' : `${dayOverrides[dk]}h`}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRemoveOverride(dk)}
                        className={`p-0.5 cursor-pointer opacity-75 hover:opacity-100 ${themeClasses.stampText}`}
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
          );
        })()}
      </section>

      {/* 5. Custom Goals */}
      <section className={`rounded-2xl border p-4 space-y-2 ${themeClasses.card}`}>
        <div className="flex items-center justify-between">
          <h2 className="font-semibold text-sm">自定义里程碑目标</h2>
          <span className={`text-[10px] ${themeClasses.muted}`}>每行：名称=金额（满3项生效）</span>
        </div>
        <textarea
          rows={3}
          value={settings.customGoals ?? ''}
          onChange={e => onUpdateSettings({ customGoals: e.target.value })}
          placeholder={'一杯冰美式=19\n一份正经午饭=45\n一顿火锅=150\n一天房租=266.67'}
          className={`w-full px-2.5 py-2 rounded-lg border font-ledger-mono text-[11px] leading-relaxed resize-y ${themeClasses.input}`}
        />
        <p className={`text-[11px] ${goalValidation.active ? themeClasses.accentText : themeClasses.sub}`}>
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

      {/* 6. AI Token Monitor (CC-Switch Local Read-Only) */}
      <section className={`rounded-2xl border p-4 space-y-3 ${themeClasses.card}`}>
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className={`font-ledger-mono text-[9px] tracking-[0.16em] uppercase ${themeClasses.muted}`}>
              AI COMPUTE · CC-SWITCH
            </div>
            <h2 className="font-semibold text-sm mt-0.5 flex items-center gap-1.5">
              <Cpu size={14} className={themeClasses.accentText} />
              <span>AI 算力监控（本地只读）</span>
            </h2>
          </div>
          <span
            className={`px-2 py-0.5 rounded-full border text-[10px] font-ledger-mono shrink-0 ${
              !aiEnabled
                ? themeClasses.neutralPill
                : aiTokenSnapshot?.available
                  ? themeClasses.positivePill
                  : themeClasses.warnPill
            }`}
          >
            {!aiEnabled
              ? '已关闭'
              : aiTokenSnapshot?.available
                ? `已连接 · 今日 ${bankFormatTokens(aiTokenSnapshot.today.totalTokens)}`
                : '未检测到库'}
          </span>
        </div>

        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={aiEnabled}
            onChange={e => onUpdateSettings({ aiTokenEnabled: e.target.checked })}
          />
          <span>启用 CC-Switch Token 统计（纯离线只读，不参与薪资扣减）</span>
        </label>

        {aiEnabled && (
          <div className="space-y-2.5 pt-0.5">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.aiRealtimeTail !== false}
                onChange={e => onUpdateSettings({ aiRealtimeTail: e.target.checked })}
              />
              <span>秒级会话增量直读（只读活跃会话末尾字节，仅取数字不存文本）</span>
            </label>

            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={aiPetReaction}
                onChange={e => onUpdateSettings({ aiPetReaction: e.target.checked })}
              />
              <span>桌宠 AI 燃速反应（切换专属手绘高燃 / 过载立绘与里程碑彩蛋）</span>
            </label>

            {aiPetReaction && (
              <div className="space-y-2">
                <label className="flex items-center gap-2 cursor-pointer pl-5">
                  <input
                    type="checkbox"
                    checked={aiAutoArmor}
                    onChange={e => onUpdateSettings({ aiAutoArmor: e.target.checked })}
                  />
                  <span className={themeClasses.sub}>
                    高燃自动变身武装（日常装在冲刺→星核机能、过载→重装机甲）
                  </span>
                </label>

                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className={themeClasses.sub}>燃速反应灵敏度（15m / 1h 双窗取高）</div>
                    <div className={`text-[10px] font-ledger-mono ${themeClasses.muted}`}>
                      {AI_HEAT_THRESHOLDS[aiHeatSensitivity].hint}
                    </div>
                  </div>
                  <div className={`inline-flex rounded-lg p-0.5 shrink-0 ${themeClasses.subtleBg}`}>
                    {(['gentle', 'standard', 'intense'] as AiHeatSensitivity[]).map(s => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => onUpdateSettings({ aiHeatSensitivity: s })}
                        className={`px-2 py-1 rounded-md text-[11px] cursor-pointer transition ${
                          aiHeatSensitivity === s ? themeClasses.btnActive : themeClasses.sub
                        }`}
                      >
                        {AI_HEAT_THRESHOLDS[s].label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className={`rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-2 ${themeClasses.subtleBg}`}>
                  <span className={`text-[10.5px] ${themeClasses.sub}`}>预览桌宠专属手绘姿态（8 秒后自动恢复）</span>
                  <div className="flex gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onPreviewAiHeat('sprint')}
                      className={`px-2 py-0.5 rounded-lg text-[10.5px] cursor-pointer transition ${themeClasses.btn}`}
                    >
                      ⚡ 试看高燃
                    </button>
                    <button
                      type="button"
                      onClick={() => onPreviewAiHeat('overheat')}
                      className={`px-2 py-0.5 rounded-lg text-[10.5px] cursor-pointer transition ${themeClasses.primaryBtn}`}
                    >
                      🔥 试看过载
                    </button>
                  </div>
                </div>
              </div>
            )}

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className={themeClasses.sub}>CC-Switch 数据库路径（cc-switch.db）</span>
                {settings.ccSwitchDbPath && (
                  <button
                    type="button"
                    onClick={() => onUpdateSettings({ ccSwitchDbPath: '' })}
                    className={`text-[10px] flex items-center gap-0.5 cursor-pointer hover:underline ${themeClasses.accentText}`}
                  >
                    <RotateCcw size={10} /> 恢复默认
                  </button>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                <div
                  className={`flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border font-ledger-mono text-[10.5px] truncate ${themeClasses.subtleBg} ${themeClasses.border} ${themeClasses.sub}`}
                  title={effectiveDbPath || '%USERPROFILE%\\.cc-switch\\cc-switch.db'}
                >
                  {effectiveDbPath || '%USERPROFILE%\\.cc-switch\\cc-switch.db'}
                </div>
                <button
                  type="button"
                  onClick={onPickCcSwitchDbPath}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] shrink-0 cursor-pointer transition ${themeClasses.btn}`}
                >
                  选择
                </button>
                <button
                  type="button"
                  onClick={onRefreshAiTokens}
                  title="重新检测并刷新"
                  className={`p-1.5 rounded-lg shrink-0 cursor-pointer transition ${themeClasses.btn}`}
                >
                  <RefreshCw size={12} />
                </button>
              </div>
              {aiTokenSnapshot?.error && (
                <p className={`text-[10.5px] ${themeClasses.stampText}`}>{aiTokenSnapshot.error}</p>
              )}
            </div>

            <label className="flex items-center justify-between gap-3">
              <div>
                <div className={themeClasses.sub}>算力杠杆换算汇率（USD → CNY）</div>
                <div className={`text-[10px] ${themeClasses.muted}`}>
                  仅用于趣味测算「今日调用了相当于工资几倍的算力」，绝不扣减工资
                </div>
              </div>
              <input
                type="number"
                step="0.05"
                min={1}
                max={50}
                value={usdRate}
                onChange={e => {
                  const val = Number(e.target.value);
                  if (Number.isFinite(val) && val >= 1 && val <= 50) {
                    onUpdateSettings({ usdToCnyRate: Math.round(val * 100) / 100 });
                  }
                }}
                className={`w-20 text-right px-2 py-1 rounded-lg border font-ledger-mono shrink-0 ${themeClasses.input}`}
              />
            </label>
          </div>
        )}
      </section>

      {/* 7. Privacy, Lock-screen, System & Ledger Import */}
      <section className={`rounded-2xl border p-4 space-y-3 ${themeClasses.card}`}>
        <h2 className="font-semibold text-sm">隐私、系统与账本迁移</h2>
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

        <div className="flex flex-wrap gap-x-4 gap-y-2 pt-0.5">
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
            <span>启动静默仅显桌宠</span>
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.motion !== false}
              onChange={e => onUpdateSettings({ motion: e.target.checked })}
            />
            <span>进度条与落章动效</span>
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

        {/* Ledger Import & Directory */}
        <div className={`pt-2.5 border-t border-dashed space-y-2 ${themeClasses.dashedDivider}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className={themeClasses.sub}>账本导入（支持旧版 HTA 与 JSON 备份）</span>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => onImportLedger('merge')}
                className={`px-2.5 py-1 rounded-lg text-[11px] flex items-center gap-1 cursor-pointer transition ${themeClasses.primaryBtn}`}
              >
                <Upload size={11} /> 智能合并
              </button>
              <button
                type="button"
                onClick={() => onImportLedger('replace')}
                className={`px-2.5 py-1 rounded-lg text-[11px] cursor-pointer transition ${themeClasses.btn}`}
              >
                覆盖恢复
              </button>
            </div>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className={`truncate font-ledger-mono text-[10px] ${themeClasses.muted}`} title={ledgerPath}>
              {ledgerPath || '%LOCALAPPDATA%\\鲸脉\\data\\workbank.json'}
            </span>
            <button
              type="button"
              onClick={onOpenDataDir}
              className={`px-2.5 py-1.5 rounded-lg flex items-center gap-1 shrink-0 cursor-pointer transition ${themeClasses.btn}`}
            >
              <FolderOpen size={12} /> 打开目录
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};
