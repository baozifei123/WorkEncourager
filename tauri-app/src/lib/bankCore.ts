/* 纯计算逻辑：与 HTA 版 bank-core 100% 保持一致；时间以秒为单位，金额不提前四舍五入。 */

export type CalculationMode = 'hours' | 'days';
export type MaskMode = 'full' | 'partial' | 'none';
export type ThemeMode = 'deep' | 'cream' | 'glass';
export type PetSkinId =
  | 'default'
  | 'warm-assistant'
  | 'armored-whale'
  | 'cyber-whale'
  | 'mecha-whale'
  | 'custom';
export type MiniMode = 'always' | 'hover' | 'hidden';
export type LockMode = 'off' | 'manual' | 'auto';
export type TitleStyle = 'growth' | 'audit';
export type ProgressGlowId = 'ocean' | 'aurora' | 'nebula' | 'crimson';
export type SeasonTierId =
  | 'novice'
  | 'bronze'
  | 'silver'
  | 'gold'
  | 'platinum'
  | 'diamond'
  | 'king';

export interface ThemeAlpha {
  deep: number;
  cream: number;
  glass: number;
}

export interface ManualEntry {
  id?: string;
  time?: string;
  minutes: number;
  note: string;
}

export interface DayRecord {
  activeSeconds: number;
  calculationMode?: CalculationMode;
  hourlyRate: number;
  dayHours: number;
  paidDays?: number;
  dailyAmount?: number;
  manualOnly?: boolean;
  manualEntries?: ManualEntry[];
  unconfigured?: boolean;
}

export interface BankSettings {
  salary: number;
  monthHours: number;
  dayHours: number;
  calculationMode: CalculationMode;
  weekHours?: number[];
  paidDaysByMonth?: Record<string, number>;
  dayOverrides?: Record<string, number>;
  endTime: string;
  maskByDefault?: boolean;
  maskMode?: MaskMode;
  announce?: boolean;
  motion?: boolean;
  miniMode?: MiniMode;
  miniInfo?: boolean;
  autoStart?: boolean;
  autoLaunch?: boolean;
  startHidden?: boolean;
  lockMode?: LockMode;
  maskTimeoutSeconds?: number;
  restReminderMinutes?: number;
  customGoals?: string;
  theme?: ThemeMode;
  autoThemeByTime?: boolean;
  themeAlpha?: ThemeAlpha;
  alwaysOnTop?: boolean;
  petOnTop?: boolean;
  petSkin?: PetSkinId;
  petX?: number;
  petY?: number;
  titleStyle?: TitleStyle;
  progressGlow?: ProgressGlowId;
  restAckCount?: number;
  signOffCount?: number;
  petScale?: 0.8 | 1 | 1.25;
  petEdgeHide?: boolean;
  petPoseMode?: string;
  onboardingDismissed?: boolean;
  paydayDay?: number;
  aiTokenEnabled?: boolean;
  ccSwitchDbPath?: string;
  usdToCnyRate?: number;
  aiPetReaction?: boolean;
  aiAutoArmor?: boolean;
  aiRealtimeTail?: boolean;
  aiHeatSensitivity?: AiHeatSensitivity;
}

export interface CompLeaveEntry {
  id: string;
  date: string;
  days: number;
  note: string;
}

export interface WorkBank {
  version: number;
  settings: BankSettings;
  days: Record<string, DayRecord>;
  compLeaveEntries?: CompLeaveEntry[];
}

export interface PeriodRange {
  type: 'week' | 'month';
  start: string;
  end: string;
}

export interface PeriodTotals {
  amount: number;
  activeSeconds: number;
  overtimeSeconds: number;
  days: number;
}

export interface PeriodComparison {
  current: PeriodTotals;
  previous: PeriodTotals | null;
  previousRange: PeriodRange | null;
}

export interface WeekdayAverage {
  weekday: number; // 1=Mon..6=Sat, 0=Sun
  activeSeconds: number;
  days: number;
  averageActiveSeconds: number;
}

export interface GrowthProfile {
  totalSeconds: number;
  totalExp: number;
  level: number;
  title: string;
  nextLevel: number;
  nextTitle: string;
  currentFloorExp: number;
  nextTargetExp: number;
  inLevelExp: number;
  spanExp: number;
  remainingExp: number;
  percent: number;
}

export interface GrowthHistoryContext {
  monthBestPriorSeconds: number;
  hasPriorMonthOvertime: boolean;
  avg30OvertimeSeconds: number;
  avg30Days: number;
  beatsMonthRecord: boolean;
  beatsRecentAvg: boolean;
}

export interface GoalItem {
  name: string;
  value: number;
}

export interface ParsedCustomGoals {
  goals: GoalItem[];
  mergedGoals: GoalItem[];
  ignored: number;
  count: number;
  mergedCount: number;
  active: boolean;
}

export interface GoalProgress {
  goals: GoalItem[];
  isCustom: boolean;
  unlocked: GoalItem[];
  nextGoal: GoalItem | null;
  prevGoal: GoalItem | null;
  percentToNext: number;
  overallPercent: number;
  remainingToNext: number;
}

export const PET_SKINS: Record<PetSkinId, { label: string; basePath: string }> = {
  default: { label: '默认小鲸', basePath: '/assets' },
  'warm-assistant': { label: '暖色伪装', basePath: '/assets/skins/warm-assistant' },
  'armored-whale': { label: '紫翼伪装', basePath: '/assets/skins/armored-whale' },
  'cyber-whale': { label: '星核机能', basePath: '/assets/skins/cyber-whale' },
  'mecha-whale': { label: '重装机甲', basePath: '/assets/skins/mecha-whale' },
  custom: { label: '自定义图片', basePath: '' },
};

export const THEME_DEFAULT_ALPHA: ThemeAlpha = {
  deep: 100,
  cream: 100,
  glass: 82,
};

export const DEFAULT_GOALS: GoalItem[] = [
  { name: '一杯冰美式', value: 19 },
  { name: '一份正经午饭', value: 45 },
  { name: '一杯手冲咖啡', value: 68 },
  { name: '一顿火锅', value: 150 },
  { name: '一天房租', value: 266.67 },
  { name: '一张机票', value: 800 },
];

export const ENCOURAGEMENT_QUOTES: string[] = [
  '每一次认真投入，都值得被看见。',
  '小鲸在旁边陪着你，稳步推进就很棒。',
  '喝口温水、放松肩膀，节奏由你掌控。',
  '把大任务拆成一小步，做完就是胜利。',
  '专注的每一分钟，都在悄悄变成底气。',
  '别急着赶路，也记得照顾好自己。',
  '今天也很可靠，小鲸为你鼓掌！',
  '累了就远眺 20 秒，眼睛会感谢你的。',
  '你已经比早上更靠近收工啦！',
  '下班后的时间完全属于自己，先安心把当下做好。',
];

export const GROWTH_EXP_PER_HOUR = 100;
export const GROWTH_LEVELS = [
  { level: 1, title: '萌芽', exp: 0 },
  { level: 2, title: '积跬步', exp: 100 },
  { level: 3, title: '稳扎稳打', exp: 300 },
  { level: 4, title: '渐入佳境', exp: 600 },
  { level: 5, title: '精进者', exp: 1000 },
  { level: 6, title: '破壁人', exp: 1600 },
  { level: 7, title: '复利大师', exp: 2400 },
  { level: 8, title: '勤奋标杆', exp: 3600 },
  { level: 9, title: '传奇卷王', exp: 5000 },
];
const GROWTH_EXTRA_STEP_EXP = 2000;
const GROWTH_PERCENTILE_POINTS: [number, number][] = [
  [0, 50],
  [900, 62],
  [1800, 72],
  [3600, 82],
  [7200, 92],
  [10800, 97],
  [14400, 99],
];

export function defaultSettings(): BankSettings {
  return {
    salary: 15000,
    monthHours: 174,
    dayHours: 8,
    calculationMode: 'hours',
    weekHours: [0, 8, 8, 8, 8, 8, 0],
    paidDaysByMonth: {},
    dayOverrides: {},
    endTime: '18:00',
    maskByDefault: true,
    maskMode: 'partial',
    announce: true,
    motion: true,
    miniMode: 'always',
    miniInfo: true,
    autoStart: true,
    autoLaunch: false,
    startHidden: false,
    lockMode: 'off',
    maskTimeoutSeconds: 0,
    restReminderMinutes: 45,
    customGoals: '',
    theme: 'deep',
    autoThemeByTime: false,
    themeAlpha: { ...THEME_DEFAULT_ALPHA },
    alwaysOnTop: false,
    petOnTop: true,
    petSkin: 'default',
    aiTokenEnabled: true,
    ccSwitchDbPath: '',
    usdToCnyRate: 7.2,
    aiPetReaction: true,
    aiAutoArmor: true,
    aiRealtimeTail: true,
    aiHeatSensitivity: 'standard',
  };
}

export function defaultBank(): WorkBank {
  return { version: 1, settings: defaultSettings(), days: {} };
}

export function clampAlpha(value: unknown, fallback: number): number {
  if (value === null || typeof value === 'undefined' || value === '') return fallback;
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  const rounded = Math.round(n);
  return rounded < 60 ? 60 : rounded > 100 ? 100 : rounded;
}

export function bankThemeAlpha(settings?: Partial<BankSettings>): ThemeAlpha {
  const stored = settings?.themeAlpha;
  return {
    deep: clampAlpha(stored?.deep, THEME_DEFAULT_ALPHA.deep),
    cream: clampAlpha(stored?.cream, THEME_DEFAULT_ALPHA.cream),
    glass: clampAlpha(stored?.glass, THEME_DEFAULT_ALPHA.glass),
  };
}

/**
 * Resolves effective theme: when `autoThemeByTime` is enabled, uses warm cotton paper ('cream')
 * during daytime [08:00, 18:30) and night-reading navy ('deep') outside daytime hours.
 */
export function bankResolveEffectiveTheme(
  settings?: Partial<BankSettings>,
  nowMs?: number,
): ThemeMode {
  if (settings?.autoThemeByTime) {
    const d = new Date(typeof nowMs === 'number' && Number.isFinite(nowMs) ? nowMs : Date.now());
    const mins = d.getHours() * 60 + d.getMinutes();
    return mins >= 8 * 60 && mins < 18 * 60 + 30 ? 'cream' : 'deep';
  }
  const t = settings?.theme;
  return t === 'cream' || t === 'glass' ? t : 'deep';
}

export function bankMiniMode(settings?: Partial<BankSettings>): MiniMode {
  const raw = settings?.miniMode as string | undefined;
  if (raw === 'always' || raw === 'hover' || raw === 'hidden') return raw;
  if (raw === 'off') return 'hidden';
  if (settings && settings.miniInfo === false) return 'hidden';
  return 'always';
}

export function bankNextMiniMode(mode: MiniMode): MiniMode {
  return mode === 'always' ? 'hover' : mode === 'hover' ? 'hidden' : 'always';
}

export function bankLockMode(settings?: Partial<BankSettings>): LockMode {
  return settings?.lockMode === 'manual' || settings?.lockMode === 'auto' ? settings.lockMode : 'off';
}

export function bankMaskTimeout(settings?: Partial<BankSettings>): number {
  const v = Number(settings?.maskTimeoutSeconds);
  return v === 30 || v === 60 ? v : 0;
}

export function bankRestReminder(settings?: Partial<BankSettings>): number {
  const v = Number(settings?.restReminderMinutes);
  return v === 45 || v === 60 || v === 90 ? v : 0;
}

export function bankAutoMaskTarget(settings?: Partial<BankSettings>): MaskMode {
  const def = bankDefaultMaskMode(settings);
  return def === 'none' ? 'partial' : def;
}

export function bankDayAmount(day: Pick<DayRecord, 'activeSeconds' | 'dayHours' | 'hourlyRate'>): number {
  return Math.min(day.activeSeconds / 3600, day.dayHours) * day.hourlyRate;
}

export function bankOvertime(day: Pick<DayRecord, 'activeSeconds' | 'dayHours'>): number {
  return Math.max(0, day.activeSeconds - day.dayHours * 3600);
}

export function bankManualMinutes(day?: Pick<DayRecord, 'manualEntries'> | null): number {
  const entries = day?.manualEntries ?? [];
  let total = 0;
  for (const e of entries) total += Number(e.minutes) || 0;
  return total;
}

export function bankDate(ms: number): string {
  const d = new Date(ms);
  const m = d.getMonth() + 1;
  const day = d.getDate();
  return `${d.getFullYear()}-${m < 10 ? '0' : ''}${m}-${day < 10 ? '0' : ''}${day}`;
}

export function bankValidDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match || Number(match[1]) < 1900) return false;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return bankDate(date.getTime()) === value;
}

export function bankValidMonth(value: string): boolean {
  return /^(?:19\d{2}|[2-9]\d{3})-(?:0[1-9]|1[0-2])$/.test(value);
}

export function bankHistoryDate(dateKey: string): Date | null {
  if (!bankValidDate(dateKey)) return null;
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function bankHistoryDateKey(date: Date): string {
  const m = date.getMonth() + 1;
  const d = date.getDate();
  return `${date.getFullYear()}-${m < 10 ? '0' : ''}${m}-${d < 10 ? '0' : ''}${d}`;
}

export function bankWeekRange(dateKey: string): PeriodRange | null {
  const date = bankHistoryDate(dateKey);
  if (!date) return null;
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
  const end = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 7);
  return { type: 'week', start: bankHistoryDateKey(date), end: bankHistoryDateKey(end) };
}

export function bankMonthRange(monthKey: string): PeriodRange | null {
  if (!bankValidMonth(monthKey)) return null;
  const year = Number(monthKey.substring(0, 4));
  const month = Number(monthKey.substring(5, 7));
  const end = new Date(year, month, 1);
  return { type: 'month', start: `${monthKey}-01`, end: bankHistoryDateKey(end) };
}

export function bankPreviousRange(range: PeriodRange | null): PeriodRange | null {
  if (!range || !range.start) return null;
  if (range.type === 'week') {
    const date = bankHistoryDate(range.start);
    if (!date) return null;
    date.setDate(date.getDate() - 7);
    return bankWeekRange(bankHistoryDateKey(date));
  }
  if (range.type === 'month') {
    const parts = range.start.split('-');
    const year = Number(parts[0]);
    const month = Number(parts[1]);
    const previous = new Date(year, month - 2, 1);
    return bankMonthRange(bankHistoryDateKey(previous).substring(0, 7));
  }
  return null;
}

export function bankRecordedWorkDay(day?: DayRecord | null): boolean {
  return !!day && (day.activeSeconds > 0 || (!day.manualOnly && (!day.manualEntries || !day.manualEntries.length)));
}

export function bankPeriodTotals(days: Record<string, DayRecord>, range: PeriodRange | null): PeriodTotals {
  const result: PeriodTotals = { amount: 0, activeSeconds: 0, overtimeSeconds: 0, days: 0 };
  if (!days || !range || !range.start || !range.end || range.start >= range.end) return result;
  for (const [key, day] of Object.entries(days)) {
    if (key < range.start || key >= range.end || !bankValidDate(key)) continue;
    result.amount += bankDayAmount(day);
    result.activeSeconds += day.activeSeconds;
    result.overtimeSeconds += bankOvertime(day);
    if (bankRecordedWorkDay(day)) result.days++;
  }
  return result;
}

export function bankPeriodComparison(days: Record<string, DayRecord>, range: PeriodRange | null): PeriodComparison {
  const previousRange = bankPreviousRange(range);
  return {
    current: bankPeriodTotals(days, range),
    previous: previousRange ? bankPeriodTotals(days, previousRange) : null,
    previousRange,
  };
}

export function bankWeekdayAverages(days: Record<string, DayRecord>, range: PeriodRange | null): WeekdayAverage[] {
  const result: WeekdayAverage[] = [];
  for (let i = 0; i < 7; i++) {
    result.push({ weekday: (i + 1) % 7, activeSeconds: 0, days: 0, averageActiveSeconds: 0 });
  }
  if (!days || !range || !range.start || !range.end || range.start >= range.end) return result;
  for (const [key, day] of Object.entries(days)) {
    if (key < range.start || key >= range.end || !bankValidDate(key)) continue;
    if (!bankRecordedWorkDay(day)) continue;
    const date = bankHistoryDate(key);
    if (!date) continue;
    const idx = (date.getDay() + 6) % 7;
    result[idx].activeSeconds += day.activeSeconds;
    result[idx].days++;
  }
  for (const item of result) {
    item.averageActiveSeconds = item.days ? item.activeSeconds / item.days : 0;
  }
  return result;
}

export function bankCalcMode(settings?: Partial<BankSettings>): CalculationMode {
  return settings?.calculationMode === 'days' ? 'days' : 'hours';
}

export function bankWeekHours(settings?: Partial<BankSettings>): number[] {
  if (Array.isArray(settings?.weekHours) && settings!.weekHours!.length === 7) {
    return settings!.weekHours!.slice(0);
  }
  const h = settings?.dayHours && settings.dayHours > 0 ? settings.dayHours : 8;
  return [0, h, h, h, h, h, 0];
}

export function bankPlanHours(settings: BankSettings, date: string): number {
  if (bankCalcMode(settings) !== 'days') return settings.dayHours;
  const overrides = settings.dayOverrides || {};
  if (Object.prototype.hasOwnProperty.call(overrides, date)) return overrides[date];
  const [y, m, d] = date.split('-').map(Number);
  return bankWeekHours(settings)[new Date(y, m - 1, d).getDay()];
}

export function bankAutoPaidDaysForMonth(settings: BankSettings, monthKey: string): number {
  if (!bankValidMonth(monthKey)) return 21.75;
  const year = Number(monthKey.substring(0, 4));
  const month = Number(monthKey.substring(5, 7));
  const daysInMonth = new Date(year, month, 0).getDate();
  let count = 0;
  for (let d = 1; d <= daysInMonth; d++) {
    const dk = `${monthKey}-${d < 10 ? '0' : ''}${d}`;
    if (bankPlanHours(settings, dk) > 0) count++;
  }
  return count > 0 ? count : 21.75;
}

export function bankSnapshotForDate(
  settings: BankSettings,
  date: string,
): Omit<DayRecord, 'activeSeconds'> | null {
  if (!settings || !bankValidDate(date)) return null;
  if (bankCalcMode(settings) !== 'days') {
    return {
      calculationMode: 'hours',
      dayHours: settings.dayHours,
      hourlyRate: settings.salary / settings.monthHours,
    };
  }
  const monthKey = date.substring(0, 7);
  const explicitPaid = settings.paidDaysByMonth?.[monthKey];
  const paid =
    typeof explicitPaid === 'number' && Number.isFinite(explicitPaid) && explicitPaid >= 0.01 && explicitPaid <= 31
      ? explicitPaid
      : bankAutoPaidDaysForMonth(settings, monthKey);
  const hours = bankPlanHours(settings, date);
  const daily = settings.salary / paid;
  return {
    calculationMode: 'days',
    dayHours: hours,
    hourlyRate: hours > 0 ? daily / hours : 0,
    paidDays: paid,
    dailyAmount: daily,
  };
}

export function bankIsRestDay(day?: DayRecord | null): boolean {
  return !!day && day.calculationMode === 'days' && day.dayHours === 0;
}

export function bankProgressPercent(day?: DayRecord | null): number {
  return day && day.dayHours > 0 ? (day.activeSeconds / (day.dayHours * 3600)) * 100 : 0;
}

export function bankIsOvertimeMode(day?: DayRecord | null, trackingNow?: boolean): boolean {
  if (!day || day.unconfigured) return false;
  if (bankIsRestDay(day)) return day.activeSeconds > 0 || !!trackingNow;
  return day.dayHours > 0 && day.activeSeconds >= day.dayHours * 3600 - 0.5;
}

export function bankDefaultMaskMode(settings?: Partial<BankSettings>): MaskMode {
  if (!settings) return 'partial';
  if (settings.maskMode === 'full' || settings.maskMode === 'partial' || settings.maskMode === 'none') {
    return settings.maskMode;
  }
  return settings.maskByDefault === false ? 'none' : 'full';
}

export function bankNextMaskMode(mode: MaskMode): MaskMode {
  return mode === 'partial' ? 'none' : mode === 'none' ? 'full' : 'partial';
}

export function bankFormatMoney(amount: number, precision: 2 | 4, mode: MaskMode): string {
  if (mode === 'full') return '¥ ****';
  const fixed = Math.max(0, Number(amount) || 0).toFixed(precision);
  if (mode === 'none') return `¥ ${fixed}`;
  const dot = fixed.indexOf('.');
  const intPart = dot >= 0 ? fixed.substring(0, dot) : fixed;
  const tail2 = intPart.length >= 2 ? intPart.substring(intPart.length - 2) : `0${intPart}`;
  return `¥ …${tail2}${dot >= 0 ? fixed.substring(dot) : ''}`;
}

export function bankFormatDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`);
  return `${pad(h)}:${pad(m)}:${pad(sec)}`;
}

export interface RecentEffectiveRate {
  windowDays: number;
  activeDays: number;
  totalActiveSeconds: number;
  avgActiveHours: number;
  totalEarned: number;
  effectiveHourlyRate: number;
  nominalHourlyRate: number;
  ratioPercent: number;
}

/**
 * Read-only 7-day rolling reference metric: compares real effective hourly rate
 * (total capped earnings / actual active hours) against current nominal hourly rate.
 * Strictly observational — never alters salary accounting or historical snapshots.
 */
export function bankRecentEffectiveRate(
  days: Record<string, DayRecord>,
  todayKey: string,
  settings: BankSettings,
  windowDays: number = 7,
): RecentEffectiveRate {
  const safeWindow = Math.max(1, Math.min(31, Math.floor(windowDays)));
  const todayObj = bankHistoryDate(todayKey);
  const snap = bankSnapshotForDate(settings, todayKey);
  const nominalHourlyRate =
    snap && snap.hourlyRate > 0
      ? snap.hourlyRate
      : settings.salary / Math.max(1, settings.monthHours || 174);

  if (!todayObj) {
    return {
      windowDays: safeWindow,
      activeDays: 0,
      totalActiveSeconds: 0,
      avgActiveHours: 0,
      totalEarned: 0,
      effectiveHourlyRate: 0,
      nominalHourlyRate,
      ratioPercent: 100,
    };
  }

  let activeDays = 0;
  let totalActiveSeconds = 0;
  let totalEarned = 0;

  for (let i = 0; i < safeWindow; i++) {
    const d = new Date(todayObj.getFullYear(), todayObj.getMonth(), todayObj.getDate() - i);
    const key = bankHistoryDateKey(d);
    const rec = days[key];
    if (!rec || rec.activeSeconds <= 0) continue;
    activeDays++;
    totalActiveSeconds += rec.activeSeconds;
    totalEarned += bankDayAmount(rec);
  }

  const totalHours = totalActiveSeconds / 3600;
  const avgActiveHours = activeDays > 0 ? totalHours / activeDays : 0;
  const effectiveHourlyRate = totalHours > 0 ? totalEarned / totalHours : 0;
  const ratioPercent =
    nominalHourlyRate > 0 && effectiveHourlyRate > 0
      ? (effectiveHourlyRate / nominalHourlyRate) * 100
      : 100;

  return {
    windowDays: safeWindow,
    activeDays,
    totalActiveSeconds,
    avgActiveHours,
    totalEarned,
    effectiveHourlyRate,
    nominalHourlyRate,
    ratioPercent,
  };
}

export function bankMonth(days: Record<string, DayRecord>, month: string): PeriodTotals {
  const result: PeriodTotals = { amount: 0, activeSeconds: 0, overtimeSeconds: 0, days: 0 };
  for (const [key, day] of Object.entries(days)) {
    if (key.substring(0, 7) !== month) continue;
    result.amount += bankDayAmount(day);
    result.activeSeconds += day.activeSeconds;
    result.overtimeSeconds += bankOvertime(day);
    if (bankRecordedWorkDay(day)) {
      result.days++;
    }
  }
  return result;
}

export function bankTotalOvertimeSeconds(
  days: Record<string, DayRecord>,
  todayKey?: string,
  todayDay?: DayRecord,
): number {
  let total = 0;
  for (const [key, entry] of Object.entries(days)) {
    if (todayKey && key === todayKey) continue;
    if (typeof entry.activeSeconds === 'number' && typeof entry.dayHours === 'number') {
      total += bankOvertime(entry);
    }
  }
  if (todayDay && typeof todayDay.activeSeconds === 'number' && typeof todayDay.dayHours === 'number') {
    total += bankOvertime(todayDay);
  }
  return total;
}

export function bankGrowthExp(seconds: number): number {
  return (Math.max(0, Number(seconds) || 0) * GROWTH_EXP_PER_HOUR) / 3600;
}

export function bankGrowthProfile(totalSeconds: number): GrowthProfile {
  const seconds = Math.max(0, Number(totalSeconds) || 0);
  const totalExp = bankGrowthExp(seconds);
  const last = GROWTH_LEVELS[GROWTH_LEVELS.length - 1];
  let level: number;
  let title: string;
  let nextTitle: string;
  let floorExp: number;
  let nextTargetExp: number;

  if (totalExp >= last.exp) {
    const extraLevels = Math.floor((totalExp - last.exp) / GROWTH_EXTRA_STEP_EXP);
    level = last.level + extraLevels;
    title = last.title;
    nextTitle = last.title;
    floorExp = last.exp + extraLevels * GROWTH_EXTRA_STEP_EXP;
    nextTargetExp = floorExp + GROWTH_EXTRA_STEP_EXP;
  } else {
    let idx = 0;
    for (let i = GROWTH_LEVELS.length - 1; i >= 0; i--) {
      if (totalExp >= GROWTH_LEVELS[i].exp) {
        idx = i;
        break;
      }
    }
    level = GROWTH_LEVELS[idx].level;
    title = GROWTH_LEVELS[idx].title;
    nextTitle = GROWTH_LEVELS[idx + 1].title;
    floorExp = GROWTH_LEVELS[idx].exp;
    nextTargetExp = GROWTH_LEVELS[idx + 1].exp;
  }

  const spanExp = Math.max(1, nextTargetExp - floorExp);
  const inLevelExp = Math.max(0, totalExp - floorExp);
  return {
    totalSeconds: seconds,
    totalExp,
    level,
    title,
    nextLevel: level + 1,
    nextTitle,
    currentFloorExp: floorExp,
    nextTargetExp,
    inLevelExp,
    spanExp,
    remainingExp: Math.max(0, nextTargetExp - totalExp),
    percent: Math.max(0, Math.min(100, (inLevelExp / spanExp) * 100)),
  };
}

export function bankDiligencePercentile(overtimeSeconds: number): number {
  const s = Math.max(0, Number(overtimeSeconds) || 0);
  const pts = GROWTH_PERCENTILE_POINTS;
  if (s <= pts[0][0]) return pts[0][1];
  const end = pts[pts.length - 1];
  if (s >= end[0]) return end[1];
  for (let i = 1; i < pts.length; i++) {
    if (s <= pts[i][0]) {
      const [x0, y0] = pts[i - 1];
      const [x1, y1] = pts[i];
      return Math.floor(y0 + ((s - x0) / (x1 - x0)) * (y1 - y0));
    }
  }
  return end[1];
}

export function bankGrowthHistoryContext(
  days: Record<string, DayRecord>,
  todayKey: string,
  todayOvertimeSeconds: number,
): GrowthHistoryContext {
  const otToday = Math.max(0, Number(todayOvertimeSeconds) || 0);
  const monthKey = typeof todayKey === 'string' && todayKey.length >= 7 ? todayKey.substring(0, 7) : '';
  const todayObj = bankHistoryDate(todayKey);
  let start30Key = '';
  if (todayObj) {
    const d30 = new Date(todayObj.getFullYear(), todayObj.getMonth(), todayObj.getDate() - 30);
    start30Key = bankHistoryDateKey(d30);
  }
  let monthBestPriorSeconds = 0;
  let hasPriorMonthOvertime = false;
  let sum30 = 0;
  let avg30Days = 0;

  if (days && todayKey) {
    for (const [key, entry] of Object.entries(days)) {
      if (key === todayKey || key > todayKey || !bankValidDate(key)) continue;
      if (!entry || typeof entry.activeSeconds !== 'number' || typeof entry.dayHours !== 'number') continue;
      const ot = bankOvertime(entry);
      if (ot <= 0) continue;
      if (monthKey && key.substring(0, 7) === monthKey) {
        hasPriorMonthOvertime = true;
        if (ot > monthBestPriorSeconds) monthBestPriorSeconds = ot;
      }
      if (start30Key && key >= start30Key) {
        sum30 += ot;
        avg30Days++;
      }
    }
  }

  const avg30OvertimeSeconds = avg30Days > 0 ? sum30 / avg30Days : 0;
  const beatsMonthRecord = hasPriorMonthOvertime && otToday >= 900 && otToday > monthBestPriorSeconds + 0.5;
  const beatsRecentAvg = !beatsMonthRecord && avg30Days >= 2 && otToday >= 900 && otToday > avg30OvertimeSeconds + 0.5;

  return {
    monthBestPriorSeconds,
    hasPriorMonthOvertime,
    avg30OvertimeSeconds,
    avg30Days,
    beatsMonthRecord,
    beatsRecentAvg,
  };
}

function mergeCloseGoals(goals: GoalItem[]): GoalItem[] {
  const sorted = goals.slice().sort((a, b) => a.value - b.value);
  const merged: GoalItem[] = [];
  for (const g of sorted) {
    if (!merged.length || g.value - merged[merged.length - 1].value >= 2) {
      merged.push(g);
    }
  }
  return merged;
}

export function bankParseCustomGoals(text?: string): ParsedCustomGoals {
  const lines = String(text || '').split(/\r\n|\r|\n/);
  const goals: GoalItem[] = [];
  const used = new Set<string>();
  let ignored = 0;
  let count = 0;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    count++;
    const match = /^(.{1,12}?)[=＝]\s*([0-9]+(?:\.[0-9]+)?)$/.exec(line);
    const name = match ? match[1].trim() : '';
    const value = match ? Number(match[2]) : 0;
    const key = String(Math.round(value * 100));
    if (
      !match ||
      !name ||
      name.length > 12 ||
      !Number.isFinite(value) ||
      value <= 0 ||
      value > 100_000_000 ||
      used.has(key) ||
      goals.length >= 20
    ) {
      ignored++;
      continue;
    }
    used.add(key);
    goals.push({ name, value });
  }

  const mergedGoals = mergeCloseGoals(goals);
  return {
    goals,
    mergedGoals,
    ignored,
    count,
    mergedCount: goals.length - mergedGoals.length,
    active: goals.length >= 3,
  };
}

export function bankGoalProgress(amount: number, customGoalsText?: string): GoalProgress {
  const safeAmount = Math.max(0, Number(amount) || 0);
  const parsed = bankParseCustomGoals(customGoalsText);
  const isCustom = parsed.active;
  const goals = isCustom ? parsed.mergedGoals : DEFAULT_GOALS.slice().sort((a, b) => a.value - b.value);

  const unlocked: GoalItem[] = [];
  let nextGoal: GoalItem | null = null;
  for (const g of goals) {
    if (safeAmount >= g.value - 1e-6) {
      unlocked.push(g);
    } else if (!nextGoal) {
      nextGoal = g;
    }
  }

  const prevGoal = unlocked.length > 0 ? unlocked[unlocked.length - 1] : null;
  let percentToNext = 100;
  let remainingToNext = 0;
  if (nextGoal) {
    const floor = prevGoal ? prevGoal.value : 0;
    const span = Math.max(0.01, nextGoal.value - floor);
    percentToNext = Math.max(0, Math.min(100, ((safeAmount - floor) / span) * 100));
    remainingToNext = Math.max(0, nextGoal.value - safeAmount);
  }

  const maxTarget = goals.length > 0 ? goals[goals.length - 1].value : 1;
  const overallPercent = Math.max(0, Math.min(100, (safeAmount / Math.max(0.01, maxTarget)) * 100));

  return {
    goals,
    isCustom,
    unlocked,
    nextGoal,
    prevGoal,
    percentToNext,
    overallPercent,
    remainingToNext,
  };
}

export function bankToCsv(days: Record<string, DayRecord>): string {
  const header = ['日期', '活跃时长(小时)', '计划工时(小时)', '加班时长(小时)', '时薪(参考)', '当日参考金额', '手动备注'];
  const keys = Object.keys(days).sort().reverse();
  const rows = keys.map(date => {
    const d = days[date];
    const activeH = (d.activeSeconds / 3600).toFixed(2);
    const otH = (bankOvertime(d) / 3600).toFixed(2);
    const amt = bankDayAmount(d).toFixed(2);
    const notes = (d.manualEntries || []).map(e => `${e.note}(${e.minutes}m)`).join('; ');
    return [date, activeH, d.dayHours, otH, d.hourlyRate.toFixed(2), amt, `"${notes.replace(/"/g, '""')}"`].join(',');
  });
  return [header.join(','), ...rows].join('\n');
}

/* ── 双轨成长体系：12 级生涯总等级（永久累计）+ 月度赛季段位 + 成就勋章 + 专属光效 ── */

export const REGULAR_EXP_PER_HOUR = 25;
export const OVERTIME_EXP_PER_HOUR = 100;
export const CAREER_EXTRA_STEP_EXP = 12000;

export interface CareerLevelSpec {
  level: number;
  exp: number;
  growthTitle: string;
  auditTitle: string;
}

export const CAREER_LEVELS: CareerLevelSpec[] = [
  { level: 1, exp: 0, growthTitle: '萌芽', auditTitle: '盘点新秀' },
  { level: 2, exp: 300, growthTitle: '积跬步', auditTitle: '抽凭能手' },
  { level: 3, exp: 1000, growthTitle: '稳扎稳打', auditTitle: '函证猎人' },
  { level: 4, exp: 2500, growthTitle: '渐入佳境', auditTitle: '底稿工匠' },
  { level: 5, exp: 5000, growthTitle: '笃行者', auditTitle: '调账大师' },
  { level: 6, exp: 9000, growthTitle: '精进者', auditTitle: '项目经理' },
  { level: 7, exp: 15000, growthTitle: '破壁人', auditTitle: '质控守门人' },
  { level: 8, exp: 24000, growthTitle: '复利大师', auditTitle: '签字注师' },
  { level: 9, exp: 36000, growthTitle: '掌灯人', auditTitle: '授薪合伙人' },
  { level: 10, exp: 52000, growthTitle: '勤奋标杆', auditTitle: '权益合伙人' },
  { level: 11, exp: 72000, growthTitle: '定海针', auditTitle: '事务所支柱' },
  { level: 12, exp: 100000, growthTitle: '传奇行者', auditTitle: '行业泰斗' },
];

export interface SeasonTierSpec {
  id: SeasonTierId;
  rank: number;
  name: string;
  minExp: number;
  badgeClass: string;
  barClass: string;
}

export const SEASON_TIERS: SeasonTierSpec[] = [
  {
    id: 'novice',
    rank: 0,
    name: '见习',
    minExp: 0,
    badgeClass: 'bg-slate-500/20 text-slate-300 border-slate-500/40',
    barClass: 'from-slate-400 to-slate-300',
  },
  {
    id: 'bronze',
    rank: 1,
    name: '青铜',
    minExp: 1000,
    badgeClass: 'bg-orange-800/30 text-orange-300 border-orange-500/40',
    barClass: 'from-orange-600 to-amber-500',
  },
  {
    id: 'silver',
    rank: 2,
    name: '白银',
    minExp: 2500,
    badgeClass: 'bg-slate-300/20 text-slate-200 border-slate-300/45',
    barClass: 'from-slate-300 to-sky-200',
  },
  {
    id: 'gold',
    rank: 3,
    name: '黄金',
    minExp: 4500,
    badgeClass: 'bg-amber-500/20 text-amber-300 border-amber-400/50',
    barClass: 'from-amber-400 to-yellow-300',
  },
  {
    id: 'platinum',
    rank: 4,
    name: '铂金',
    minExp: 7000,
    badgeClass: 'bg-cyan-500/20 text-cyan-200 border-cyan-400/50',
    barClass: 'from-cyan-400 to-teal-300',
  },
  {
    id: 'diamond',
    rank: 5,
    name: '钻石',
    minExp: 10000,
    badgeClass: 'bg-indigo-500/25 text-indigo-200 border-indigo-400/55',
    barClass: 'from-sky-400 via-indigo-400 to-purple-400',
  },
  {
    id: 'king',
    rank: 6,
    name: '王者',
    minExp: 14000,
    badgeClass: 'bg-rose-500/25 text-rose-200 border-rose-400/60',
    barClass: 'from-amber-400 via-rose-400 to-fuchsia-400',
  },
];

export interface ProgressGlowSpec {
  id: ProgressGlowId;
  label: string;
  requirement: string;
  normalBarClass: string;
  overtimeBarClass: string;
  swatchClass: string;
}

export const PROGRESS_GLOWS: Record<ProgressGlowId, ProgressGlowSpec> = {
  ocean: {
    id: 'ocean',
    label: '默认海蓝',
    requirement: 'Lv.1 自带',
    normalBarClass: 'bg-gradient-to-r from-sky-500 via-cyan-400 to-amber-400',
    overtimeBarClass: 'bg-gradient-to-r from-amber-500 via-orange-400 to-rose-400',
    swatchClass: 'from-sky-500 to-amber-400',
  },
  aurora: {
    id: 'aurora',
    label: '极光青翠',
    requirement: '生涯 Lv.3 或任意月白银解锁',
    normalBarClass: 'bg-gradient-to-r from-emerald-500 via-teal-400 to-cyan-300',
    overtimeBarClass: 'bg-gradient-to-r from-teal-400 via-emerald-400 to-lime-300',
    swatchClass: 'from-emerald-500 to-cyan-300',
  },
  nebula: {
    id: 'nebula',
    label: '星云紫韵',
    requirement: '生涯 Lv.6 或任意月黄金解锁',
    normalBarClass: 'bg-gradient-to-r from-indigo-500 via-violet-400 to-fuchsia-400',
    overtimeBarClass: 'bg-gradient-to-r from-violet-500 via-fuchsia-400 to-pink-400',
    swatchClass: 'from-indigo-500 to-fuchsia-400',
  },
  crimson: {
    id: 'crimson',
    label: '赤金荣耀',
    requirement: '生涯 Lv.9 或任意月钻石解锁',
    normalBarClass: 'bg-gradient-to-r from-amber-400 via-orange-500 to-rose-500',
    overtimeBarClass: 'bg-gradient-to-r from-yellow-300 via-amber-400 to-rose-500',
    swatchClass: 'from-amber-400 to-rose-500',
  },
};

export interface DayExpBreakdown {
  regularSeconds: number;
  overtimeSeconds: number;
  regularExp: number;
  overtimeExp: number;
  totalExp: number;
}

export function bankDayExp(day?: Pick<DayRecord, 'activeSeconds' | 'dayHours'> | null): DayExpBreakdown {
  if (!day || typeof day.activeSeconds !== 'number' || typeof day.dayHours !== 'number') {
    return { regularSeconds: 0, overtimeSeconds: 0, regularExp: 0, overtimeExp: 0, totalExp: 0 };
  }
  const active = Math.max(0, day.activeSeconds);
  const planSec = Math.max(0, day.dayHours * 3600);
  const regularSeconds = Math.min(active, planSec);
  const overtimeSeconds = Math.max(0, active - planSec);
  const regularExp = (regularSeconds * REGULAR_EXP_PER_HOUR) / 3600;
  const overtimeExp = (overtimeSeconds * OVERTIME_EXP_PER_HOUR) / 3600;
  return {
    regularSeconds,
    overtimeSeconds,
    regularExp,
    overtimeExp,
    totalExp: regularExp + overtimeExp,
  };
}

export interface CareerProfile {
  level: number;
  title: string;
  nextLevel: number;
  nextTitle: string;
  style: TitleStyle;
  totalExp: number;
  regularExp: number;
  overtimeExp: number;
  currentFloorExp: number;
  nextTargetExp: number;
  inLevelExp: number;
  spanExp: number;
  remainingExp: number;
  percent: number;
}

export function bankTitleStyle(settings?: Partial<BankSettings>): TitleStyle {
  return settings?.titleStyle === 'audit' ? 'audit' : 'growth';
}

export function bankProgressGlow(settings?: Partial<BankSettings>): ProgressGlowId {
  const v = settings?.progressGlow;
  return v && Object.prototype.hasOwnProperty.call(PROGRESS_GLOWS, v) ? v : 'ocean';
}

export function bankCareerProfile(
  days: Record<string, DayRecord>,
  style: TitleStyle = 'growth',
): CareerProfile {
  let regularExp = 0;
  let overtimeExp = 0;
  for (const entry of Object.values(days || {})) {
    const exp = bankDayExp(entry);
    regularExp += exp.regularExp;
    overtimeExp += exp.overtimeExp;
  }
  const totalExp = regularExp + overtimeExp;
  const titleOf = (spec: CareerLevelSpec) => (style === 'audit' ? spec.auditTitle : spec.growthTitle);
  const last = CAREER_LEVELS[CAREER_LEVELS.length - 1];

  let level: number;
  let title: string;
  let nextTitle: string;
  let floorExp: number;
  let nextTargetExp: number;

  if (totalExp >= last.exp) {
    const extra = Math.floor((totalExp - last.exp) / CAREER_EXTRA_STEP_EXP);
    level = last.level + extra;
    title = titleOf(last);
    nextTitle = titleOf(last);
    floorExp = last.exp + extra * CAREER_EXTRA_STEP_EXP;
    nextTargetExp = floorExp + CAREER_EXTRA_STEP_EXP;
  } else {
    let idx = 0;
    for (let i = CAREER_LEVELS.length - 1; i >= 0; i--) {
      if (totalExp >= CAREER_LEVELS[i].exp) {
        idx = i;
        break;
      }
    }
    level = CAREER_LEVELS[idx].level;
    title = titleOf(CAREER_LEVELS[idx]);
    nextTitle = titleOf(CAREER_LEVELS[idx + 1]);
    floorExp = CAREER_LEVELS[idx].exp;
    nextTargetExp = CAREER_LEVELS[idx + 1].exp;
  }

  const spanExp = Math.max(1, nextTargetExp - floorExp);
  const inLevelExp = Math.max(0, totalExp - floorExp);
  return {
    level,
    title,
    nextLevel: level + 1,
    nextTitle,
    style,
    totalExp,
    regularExp,
    overtimeExp,
    currentFloorExp: floorExp,
    nextTargetExp,
    inLevelExp,
    spanExp,
    remainingExp: Math.max(0, nextTargetExp - totalExp),
    percent: Math.max(0, Math.min(100, (inLevelExp / spanExp) * 100)),
  };
}

export interface SeasonProfile {
  month: string;
  tier: SeasonTierSpec;
  nextTier: SeasonTierSpec | null;
  monthExp: number;
  regularExp: number;
  overtimeExp: number;
  days: number;
  remainingExp: number;
  percent: number;
}

export function bankSeasonProfile(days: Record<string, DayRecord>, monthKey: string): SeasonProfile {
  let regularExp = 0;
  let overtimeExp = 0;
  let count = 0;
  for (const [key, entry] of Object.entries(days || {})) {
    if (key.substring(0, 7) !== monthKey) continue;
    const exp = bankDayExp(entry);
    regularExp += exp.regularExp;
    overtimeExp += exp.overtimeExp;
    if (bankRecordedWorkDay(entry)) count++;
  }
  const monthExp = regularExp + overtimeExp;
  let idx = 0;
  for (let i = SEASON_TIERS.length - 1; i >= 0; i--) {
    if (monthExp >= SEASON_TIERS[i].minExp) {
      idx = i;
      break;
    }
  }
  const tier = SEASON_TIERS[idx];
  const nextTier = idx + 1 < SEASON_TIERS.length ? SEASON_TIERS[idx + 1] : null;
  const remainingExp = nextTier ? Math.max(0, nextTier.minExp - monthExp) : 0;
  const percent = nextTier
    ? Math.max(0, Math.min(100, ((monthExp - tier.minExp) / Math.max(1, nextTier.minExp - tier.minExp)) * 100))
    : 100;

  return {
    month: monthKey,
    tier,
    nextTier,
    monthExp,
    regularExp,
    overtimeExp,
    days: count,
    remainingExp,
    percent,
  };
}

export function bankAllSeasons(days: Record<string, DayRecord>, currentMonthKey?: string): SeasonProfile[] {
  const months = new Set<string>();
  if (currentMonthKey && bankValidMonth(currentMonthKey)) months.add(currentMonthKey);
  for (const key of Object.keys(days || {})) {
    const m = key.substring(0, 7);
    if (bankValidMonth(m)) months.add(m);
  }
  return Array.from(months)
    .sort()
    .reverse()
    .map(m => bankSeasonProfile(days, m));
}

export function bankUnlockedGlows(
  careerLevel: number,
  seasons: SeasonProfile[],
): Record<ProgressGlowId, { unlocked: boolean; requirement: string }> {
  const maxRank = seasons.reduce((best, s) => Math.max(best, s.tier.rank), 0);
  return {
    ocean: { unlocked: true, requirement: PROGRESS_GLOWS.ocean.requirement },
    aurora: {
      unlocked: careerLevel >= 3 || maxRank >= 2,
      requirement: PROGRESS_GLOWS.aurora.requirement,
    },
    nebula: {
      unlocked: careerLevel >= 6 || maxRank >= 3,
      requirement: PROGRESS_GLOWS.nebula.requirement,
    },
    crimson: {
      unlocked: careerLevel >= 9 || maxRank >= 5,
      requirement: PROGRESS_GLOWS.crimson.requirement,
    },
  };
}

export interface AchievementBadge {
  id: string;
  name: string;
  description: string;
  unlocked: boolean;
  progressText: string;
}

export function bankMaxFullDayStreak(days: Record<string, DayRecord>): { maxStreak: number; fullDays: number } {
  const fullDates = Object.entries(days || {})
    .filter(([k, d]) => bankValidDate(k) && d.dayHours > 0 && d.activeSeconds >= d.dayHours * 3600 - 0.5)
    .map(([k]) => k)
    .sort();
  if (fullDates.length === 0) return { maxStreak: 0, fullDays: 0 };

  let maxStreak = 1;
  let current = 1;
  for (let i = 1; i < fullDates.length; i++) {
    const prev = bankHistoryDate(fullDates[i - 1]);
    const curr = bankHistoryDate(fullDates[i]);
    if (prev && curr) {
      const diffDays = Math.round((curr.getTime() - prev.getTime()) / 86_400_000);
      if (diffDays === 1) {
        current += 1;
        if (current > maxStreak) maxStreak = current;
      } else if (diffDays > 1) {
        current = 1;
      }
    }
  }
  return { maxStreak, fullDays: fullDates.length };
}

export function bankAchievements(
  days: Record<string, DayRecord>,
  settings: Partial<BankSettings>,
  career: CareerProfile,
  seasons: SeasonProfile[],
): AchievementBadge[] {
  const { maxStreak, fullDays } = bankMaxFullDayStreak(days);
  const maxTierRank = seasons.reduce((best, s) => Math.max(best, s.tier.rank), 0);
  const restAck = Math.max(0, Number(settings.restAckCount) || 0);
  const signOff = Math.max(0, Number(settings.signOffCount) || 0);

  return [
    {
      id: 'first-full-day',
      name: '首日满工时',
      description: '完成首个满计划工时的工作日',
      unlocked: fullDays >= 1,
      progressText: `${Math.min(fullDays, 1)}/1 天`,
    },
    {
      id: 'streak-3',
      name: '三日连击',
      description: '连续 3 天完成计划工时',
      unlocked: maxStreak >= 3,
      progressText: `最长 ${Math.min(maxStreak, 3)}/3 天`,
    },
    {
      id: 'streak-5',
      name: '全勤一周',
      description: '连续 5 天完成计划工时',
      unlocked: maxStreak >= 5,
      progressText: `最长 ${Math.min(maxStreak, 5)}/5 天`,
    },
    {
      id: 'streak-10',
      name: '铁人十连',
      description: '连续 10 天完成计划工时',
      unlocked: maxStreak >= 10,
      progressText: `最长 ${Math.min(maxStreak, 10)}/10 天`,
    },
    {
      id: 'season-gold',
      name: '月度黄金',
      description: '单月赛季段位达到黄金（4,500 EXP）',
      unlocked: maxTierRank >= 3,
      progressText: maxTierRank >= 3 ? '已达成' : '未达成',
    },
    {
      id: 'season-diamond',
      name: '忙季钻石',
      description: '单月赛季段位达到钻石（10,000 EXP）',
      unlocked: maxTierRank >= 5,
      progressText: maxTierRank >= 5 ? '已达成' : '未达成',
    },
    {
      id: 'career-lv5',
      name: '生涯五阶',
      description: '生涯总等级达到 Lv.5',
      unlocked: career.level >= 5,
      progressText: `Lv.${career.level}/5`,
    },
    {
      id: 'career-lv9',
      name: '掌灯前辈',
      description: '生涯总等级达到 Lv.9',
      unlocked: career.level >= 9,
      progressText: `Lv.${career.level}/9`,
    },
    {
      id: 'eye-care',
      name: '护眼标兵',
      description: '按时响应护眼休息提醒满 3 次',
      unlocked: restAck >= 3,
      progressText: `${Math.min(restAck, 3)}/3 次`,
    },
    {
      id: 'sign-off-pro',
      name: '签章达人',
      description: '完成「今日收工 · 签章」满 5 次',
      unlocked: signOff >= 5,
      progressText: `${Math.min(signOff, 5)}/5 次`,
    },
  ];
}

/* ── 皮肤路径解析（修复 warm-assistant / armored-whale 无 whale- 前缀问题） ── */

export function bankPetSpriteUrl(
  skin: PetSkinId | undefined,
  pose: string,
  customImage?: string | null,
): string {
  const safePose = pose || 'character';
  if (skin === 'custom' && customImage) {
    return customImage;
  }
  const safeSkin: PetSkinId = skin && skin in PET_SKINS ? skin : 'default';
  if (safeSkin !== 'default' && safeSkin !== 'custom') {
    return `${PET_SKINS[safeSkin].basePath}/${safePose}.webp`;
  }
  return `/assets/whale-${safePose}.webp`;
}

export function bankPetAvatarUrl(
  skin: PetSkinId | undefined,
  customImage?: string | null,
): string {
  if (skin === 'custom' && customImage) {
    return customImage;
  }
  const safe: PetSkinId = skin && skin in PET_SKINS ? skin : 'default';
  if (safe === 'default') {
    return '/assets/whale-character.webp';
  }
  return `${PET_SKINS[safe].basePath}/character.webp`;
}

export function bankPetScale(settings?: Partial<BankSettings>): 0.8 | 1 | 1.25 {
  const s = settings?.petScale;
  if (s === 0.8 || s === 1.25) return s;
  return 1;
}

export function bankNextPetScale(scale: 0.8 | 1 | 1.25): 0.8 | 1 | 1.25 {
  return scale === 0.8 ? 1 : scale === 1 ? 1.25 : 0.8;
}

/* ── 发薪日倒计时 ── */

export interface PaydayInfo {
  enabled: boolean;
  isPayday: boolean;
  daysLeft: number;
  label: string;
}

export function bankPaydayCountdown(todayKey: string, paydayDay?: number): PaydayInfo {
  const dayNum = Math.floor(Number(paydayDay) || 0);
  if (dayNum < 1 || dayNum > 31) {
    return { enabled: false, isPayday: false, daysLeft: 0, label: '' };
  }
  const today = bankHistoryDate(todayKey);
  if (!today) {
    return { enabled: false, isPayday: false, daysLeft: 0, label: '' };
  }
  const y = today.getFullYear();
  const m = today.getMonth();
  const lastDayThisMonth = new Date(y, m + 1, 0).getDate();
  const targetThisMonth = new Date(y, m, Math.min(dayNum, lastDayThisMonth));

  if (targetThisMonth.getTime() === today.getTime()) {
    return { enabled: true, isPayday: true, daysLeft: 0, label: '今天发薪日' };
  }
  let target = targetThisMonth;
  if (target.getTime() < today.getTime()) {
    const lastDayNextMonth = new Date(y, m + 2, 0).getDate();
    target = new Date(y, m + 1, Math.min(dayNum, lastDayNextMonth));
  }
  const daysLeft = Math.max(0, Math.round((target.getTime() - today.getTime()) / 86_400_000));
  return {
    enabled: true,
    isPayday: false,
    daysLeft,
    label: `距发薪 ${daysLeft} 天`,
  };
}

/* ── 调休核销台账（独立扣减剩余参考调休，不改写历史工时与经验） ── */

export interface CompLeaveSummary {
  earnedDays: number;
  usedDays: number;
  remainingDays: number;
}

export function bankCompLeaveSummary(
  totalOvertimeSeconds: number,
  dayHours: number,
  entries?: CompLeaveEntry[],
): CompLeaveSummary {
  const safeDayHours = Math.max(0.5, Number(dayHours) || 8);
  const earnedDays = Math.max(0, totalOvertimeSeconds) / 3600 / safeDayHours;
  const usedDays = (entries || []).reduce(
    (sum, item) => sum + Math.max(0, Number(item.days) || 0),
    0,
  );
  return {
    earnedDays,
    usedDays,
    remainingDays: Math.max(0, earnedDays - usedDays),
  };
}

/* ── 账本导入与智能合并 ── */

export function bankMergeLedgers(
  current: WorkBank,
  incomingRaw: Partial<WorkBank>,
  mode: 'merge' | 'replace',
): { merged: WorkBank; addedDays: number; updatedDays: number } {
  const incomingDays = incomingRaw.days && typeof incomingRaw.days === 'object' ? incomingRaw.days : {};
  const incomingComp = Array.isArray(incomingRaw.compLeaveEntries)
    ? incomingRaw.compLeaveEntries
    : [];

  if (mode === 'replace') {
    const cleanDays: Record<string, DayRecord> = {};
    let count = 0;
    for (const [k, v] of Object.entries(incomingDays)) {
      if (bankValidDate(k) && v && typeof v.activeSeconds === 'number') {
        cleanDays[k] = v;
        count++;
      }
    }
    return {
      merged: {
        version: incomingRaw.version ?? 1,
        settings: { ...defaultSettings(), ...(incomingRaw.settings ?? {}) },
        days: cleanDays,
        compLeaveEntries: incomingComp,
      },
      addedDays: count,
      updatedDays: 0,
    };
  }

  // Smart merge: preserve existing dates, keep longer activeSeconds on overlap, combine manual entries
  const nextDays: Record<string, DayRecord> = { ...current.days };
  let addedDays = 0;
  let updatedDays = 0;

  for (const [k, inc] of Object.entries(incomingDays)) {
    if (!bankValidDate(k) || !inc || typeof inc.activeSeconds !== 'number') continue;
    const cur = nextDays[k];
    if (!cur) {
      nextDays[k] = inc;
      addedDays++;
    } else {
      const mergedNotes = [...(cur.manualEntries ?? [])];
      const existingKeys = new Set(mergedNotes.map(n => `${n.time ?? ''}|${n.minutes}|${n.note}`));
      let addedNote = false;
      for (const n of inc.manualEntries ?? []) {
        const sig = `${n.time ?? ''}|${n.minutes}|${n.note}`;
        if (!existingKeys.has(sig)) {
          existingKeys.add(sig);
          mergedNotes.push(n);
          addedNote = true;
        }
      }
      if (inc.activeSeconds > cur.activeSeconds + 0.5) {
        nextDays[k] = {
          ...inc,
          manualEntries: mergedNotes.length > 0 ? mergedNotes : undefined,
        };
        updatedDays++;
      } else if (addedNote) {
        nextDays[k] = {
          ...cur,
          manualEntries: mergedNotes,
        };
        updatedDays++;
      }
    }
  }

  const mergedComp = [...(current.compLeaveEntries ?? [])];
  const compIds = new Set(mergedComp.map(c => c.id));
  for (const c of incomingComp) {
    if (c && c.id && !compIds.has(c.id)) {
      mergedComp.push(c);
      compIds.add(c.id);
    }
  }

  return {
    merged: {
      ...current,
      days: nextDays,
      compLeaveEntries: mergedComp,
    },
    addedDays,
    updatedDays,
  };
}

/* ── 桌宠好运签、摸头语录与分时段问候 ── */

export interface FortuneSlip {
  rank: '上上签' | '上吉签' | '中吉签';
  good: string;
  avoid: string;
  quote: string;
}

export const FORTUNE_SLIPS: FortuneSlip[] = [
  { rank: '上上签', good: '底稿一次过审、函证秒回', avoid: '临下班改口径', quote: '今天思路清透，复杂勾稽一眼看穿！' },
  { rank: '上上签', good: '准点收工、喝杯好咖啡', avoid: '过度内耗', quote: '节奏在你手里，稳稳推进就已经赢了大半。' },
  { rank: '上上签', good: '顺手搞定最难的表', avoid: '忘记按 Ctrl+S', quote: '难啃的硬骨头今天会自动裂开一条缝！' },
  { rank: '上吉签', good: '先清核心大事再回杂讯', avoid: '同时开十个表乱切', quote: '专注一件事，效率翻倍不是说说而已。' },
  { rank: '上吉签', good: '和对方提前对齐需求', avoid: '闷头死磕半小时', quote: '多确认一句，少返工两小时。' },
  { rank: '上吉签', good: '午休小眯十五分钟', avoid: '空腹硬撑开会', quote: '充好电再战，下午灵感更顺滑。' },
  { rank: '上吉签', good: '把大任务拆成三小步', avoid: '完美主义卡开头', quote: '先完成 60 分初稿，剩下的自然顺水推舟。' },
  { rank: '上吉签', good: '整理桌面与清晰命名文件', avoid: '到处存“最终版2”', quote: '清爽的工作区，会带来一整天的好心情。' },
  { rank: '中吉签', good: '起身伸懒腰、补杯温水', avoid: '久坐忘记护眼', quote: '身体舒服了，状态和情绪才会一起在线。' },
  { rank: '中吉签', good: '复核一遍合计与公式', avoid: '盲信手输数字', quote: '多看一眼小数点，稳稳避开所有小坑。' },
  { rank: '中吉签', good: '奖励自己一顿热乎晚饭', avoid: '把焦虑带进被窝', quote: '今天已经做得够好了，记得温柔善待自己。' },
  { rank: '上上签', good: '灵感突发、一气呵成', avoid: '怀疑自己的专业判断', quote: '你积累的经验正在悄悄复利，放手去干！' },
];

export const HEADPAT_QUOTES: string[] = [
  '呜哇~ 摸头充电完成，干劲 +100%！',
  '蹭蹭你~ 今天也要顺顺利利哦！',
  '被夸啦！小鲸陪你一起把难关敲掉！',
  '好舒服~ 顺手提醒你放松一下肩膀！',
  '贴贴！每一分钟的认真我都替你记着呢。',
];

export const RAPID_POKE_QUOTES: string[] = [
  '别戳啦别戳啦，底稿要写不完啦！',
  '哎呀好痒！给你变个满血冲刺 buff！',
  '五连拍触发！今天注定一路开挂！',
  '被你戳醒啦，立刻进入全神贯注模式！',
];

export function bankDrawFortune(seed?: number): FortuneSlip {
  const idx =
    typeof seed === 'number' && Number.isFinite(seed)
      ? Math.abs(Math.floor(seed)) % FORTUNE_SLIPS.length
      : Math.floor(Math.random() * FORTUNE_SLIPS.length);
  return FORTUNE_SLIPS[idx];
}

export function bankMorningGreeting(todayKey: string, paydayLabel?: string): string {
  const date = bankHistoryDate(todayKey);
  const weekNames = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const dow = date ? date.getDay() : 1;
  const weekLabel = weekNames[dow];
  let extra = '';
  if (paydayLabel) {
    extra = ` · ${paydayLabel}`;
  } else if (dow === 5) {
    extra = ' · 今天周五，胜利在望！';
  } else if (dow >= 1 && dow <= 4) {
    extra = ` · 距周末还有 ${5 - dow} 天`;
  } else {
    extra = ' · 辛苦加班啦，注意劳逸结合';
  }
  return `早安！${weekLabel}开工顺利${extra}`;
}

/* ── AI Token 算力监控（只读本地 CC-Switch，独立于工时与薪资核算） ── */

export const DEFAULT_USD_TO_CNY_RATE = 7.2;

export interface AiWindowStats {
  requests: number;
  totalTokens: number;
  uncachedInputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheCreationTokens: number;
  costUsd: number;
}

export interface AiHourlyBucket {
  hour: number;
  requests: number;
  totalTokens: number;
  costUsd: number;
}

export interface AiBreakdownItem {
  name: string;
  requests: number;
  totalTokens: number;
  costUsd: number;
}

export type AiHeatLevel = 'calm' | 'warm' | 'sprint' | 'overheat';
export type AiHeatSensitivity = 'gentle' | 'standard' | 'intense';

export const AI_HEAT_THRESHOLDS: Record<
  AiHeatSensitivity,
  {
    warm15m: number;
    sprint15m: number;
    overheat15m: number;
    warm1h: number;
    sprint1h: number;
    overheat1h: number;
    label: string;
    hint: string;
  }
> = {
  gentle: {
    warm15m: 1_500_000,
    sprint15m: 5_000_000,
    overheat15m: 12_000_000,
    warm1h: 5_000_000,
    sprint1h: 15_000_000,
    overheat1h: 35_000_000,
    label: '轻柔',
    hint: '15m 1.5/5/12M · 1h 5/15/35M',
  },
  standard: {
    warm15m: 5_000_000,
    sprint15m: 15_000_000,
    overheat15m: 30_000_000,
    warm1h: 15_000_000,
    sprint1h: 45_000_000,
    overheat1h: 90_000_000,
    label: '标准',
    hint: '15m 5/15/30M · 1h 15/45/90M',
  },
  intense: {
    warm15m: 12_000_000,
    sprint15m: 30_000_000,
    overheat15m: 60_000_000,
    warm1h: 35_000_000,
    sprint1h: 90_000_000,
    overheat1h: 160_000_000,
    label: '硬核',
    hint: '15m 12/30/60M · 1h 35/90/160M',
  },
};

export const AI_HEAT_META: Record<AiHeatLevel, { label: string; emoji: string; index: number }> = {
  calm: { label: '平稳', emoji: '🧊', index: 0 },
  warm: { label: '运转', emoji: '⚡', index: 1 },
  sprint: { label: '冲刺', emoji: '🏃', index: 2 },
  overheat: { label: '过载', emoji: '🔥', index: 3 },
};

export const AI_OVERHEAT_QUOTES: string[] = [
  'Token 烧起来啦，小鲸快跑冒烟了💦',
  '火力全开！这波算力拉满，稳住节奏🔥',
  '显卡和算力一起起飞，小鲸全力跟跑中⚡',
  '大单子来啦！小鲸擦把汗陪你冲过去💦',
];

export const AI_TODAY_MILESTONES: { tokens: number; label: string }[] = [
  { tokens: 100_000_000, label: 'AI 破 100M 🔥' },
  { tokens: 500_000_000, label: 'AI 破 500M 🚀' },
  { tokens: 1_000_000_000, label: 'AI 破 1B 👑' },
];

export interface AiTokenSnapshot {
  available: boolean;
  dbPath: string;
  error: string | null;
  updatedAtMs: number;
  today: AiWindowStats;
  last5m: AiWindowStats;
  last15m: AiWindowStats;
  last1h: AiWindowStats;
  last5h: AiWindowStats;
  hourly: AiHourlyBucket[];
  topApps: AiBreakdownItem[];
  topModels: AiBreakdownItem[];
  liveDeltaTokens?: number;
}

export interface AiDailyBucket {
  date: string;
  requests: number;
  totalTokens: number;
  costUsd: number;
}

export interface AiPeriodSummary {
  available: boolean;
  dbPath: string;
  error: string | null;
  startDate: string;
  endDate: string;
  activeDays: number;
  totals: AiWindowStats;
  daily?: AiDailyBucket[];
  topApps: AiBreakdownItem[];
  topModels: AiBreakdownItem[];
}

export function bankAiTokenEnabled(settings?: Partial<BankSettings>): boolean {
  return settings?.aiTokenEnabled !== false;
}

export function bankAiPetReaction(settings?: Partial<BankSettings>): boolean {
  return settings?.aiPetReaction !== false;
}

export function bankAiAutoArmor(settings?: Partial<BankSettings>): boolean {
  return settings?.aiAutoArmor !== false;
}

export function bankAiRealtimeTail(settings?: Partial<BankSettings>): boolean {
  return settings?.aiRealtimeTail !== false;
}

/**
 * Resolves effective pet skin & hand-drawn pose for AI burn-rate states.
 * When `autoArmor` is enabled on everyday skins, high burn auto-equips
 * Stage 1 (`cyber-whale` ai-busy) on sprint and Stage 2 (`mecha-whale` ai-overheat) on overheat.
 */
export function bankResolveAiPetVisual(
  baseSkin: PetSkinId,
  basePose: string,
  heat: AiHeatLevel,
  reactionOn: boolean,
  autoArmorOn: boolean,
  allowAiPose: boolean,
): { skin: PetSkinId; pose: string } {
  if (!reactionOn || !allowAiPose || baseSkin === 'custom') {
    return { skin: baseSkin, pose: basePose };
  }
  const isEverydaySkin =
    baseSkin === 'default' || baseSkin === 'warm-assistant' || baseSkin === 'armored-whale';
  if (heat === 'overheat') {
    return {
      skin: autoArmorOn && isEverydaySkin ? 'mecha-whale' : baseSkin,
      pose: 'ai-overheat',
    };
  }
  if (heat === 'sprint') {
    return {
      skin: autoArmorOn && isEverydaySkin ? 'cyber-whale' : baseSkin,
      pose: 'ai-busy',
    };
  }
  return { skin: baseSkin, pose: basePose };
}

export function bankAiHeatSensitivity(settings?: Partial<BankSettings>): AiHeatSensitivity {
  const s = settings?.aiHeatSensitivity;
  return s === 'gentle' || s === 'intense' ? s : 'standard';
}

function classifyHeatWindow(value: number, warm: number, sprint: number, overheat: number): number {
  const n = Math.max(0, Number(value) || 0);
  if (n >= overheat) return 3;
  if (n >= sprint) return 2;
  if (n >= warm) return 1;
  return 0;
}

const HEAT_BY_RANK: AiHeatLevel[] = ['calm', 'warm', 'sprint', 'overheat'];

/** Dual-window heat level: takes the higher tier of 15-minute burst and 1-hour sustained load. */
export function bankAiHeatLevel(
  last15mTokens: number,
  last1hTokens: number = 0,
  sensitivity: AiHeatSensitivity = 'standard',
): AiHeatLevel {
  const t = AI_HEAT_THRESHOLDS[sensitivity] ?? AI_HEAT_THRESHOLDS.standard;
  const r15m = classifyHeatWindow(last15mTokens, t.warm15m, t.sprint15m, t.overheat15m);
  const r1h = classifyHeatWindow(last1hTokens, t.warm1h, t.sprint1h, t.overheat1h);
  return HEAT_BY_RANK[Math.max(r15m, r1h)];
}

export function bankAiTodayMilestoneIndex(todayTokens: number): number {
  const n = Math.max(0, Number(todayTokens) || 0);
  let count = 0;
  for (const m of AI_TODAY_MILESTONES) {
    if (n >= m.tokens) count++;
  }
  return count;
}

export function bankUsdToCnyRate(settings?: Partial<BankSettings>): number {
  const n = Number(settings?.usdToCnyRate);
  if (!Number.isFinite(n) || n < 1 || n > 50) return DEFAULT_USD_TO_CNY_RATE;
  return Math.round(n * 100) / 100;
}

export function bankFormatTokens(tokens: number): string {
  const n = Math.max(0, Number(tokens) || 0);
  if (n < 1_000) return `${Math.round(n)}`;
  if (n < 1_000_000) return `${(n / 1_000).toFixed(1)}K`;
  if (n < 1_000_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  return `${(n / 1_000_000_000).toFixed(2)}B`;
}

export function bankFormatUsd(amount: number, mode: MaskMode): string {
  if (mode === 'full') return '$ ****';
  const safe = Math.max(0, Number(amount) || 0);
  return `$${safe.toFixed(2)}`;
}

export function bankAiCacheHitRate(
  stats?: Pick<AiWindowStats, 'uncachedInputTokens' | 'cacheReadTokens'> | null,
): number {
  if (!stats) return 0;
  const uncached = Math.max(0, Number(stats.uncachedInputTokens) || 0);
  const cached = Math.max(0, Number(stats.cacheReadTokens) || 0);
  const denom = uncached + cached;
  if (denom <= 0) return 0;
  return Math.max(0, Math.min(100, (cached / denom) * 100));
}

export function bankAiBurnRatePerHour(last5hTokens: number): number {
  return Math.max(0, Number(last5hTokens) || 0) / 5;
}

export function bankAiLeverageRatio(
  costUsd: number,
  todayEarnedCny: number,
  usdToCnyRate: number = DEFAULT_USD_TO_CNY_RATE,
): number | null {
  const usd = Math.max(0, Number(costUsd) || 0);
  const cny = Number(todayEarnedCny) || 0;
  const rate = Number.isFinite(usdToCnyRate) && usdToCnyRate > 0 ? usdToCnyRate : DEFAULT_USD_TO_CNY_RATE;
  if (usd <= 0 || cny < 1) return null;
  return (usd * rate) / cny;
}

export function bankFormatAiAppLabel(appType: string): string {
  const key = (appType || '').trim().toLowerCase();
  switch (key) {
    case 'agy':
      return 'Antigravity';
    case 'claude':
      return 'Claude Code';
    case 'claude-desktop':
      return 'Claude Desktop';
    case 'codex':
      return 'Codex';
    case 'workbuddy':
      return 'WorkBuddy';
    case 'gemini':
      return 'Gemini CLI';
    case 'dsh':
      return 'DSH';
    default:
      return (appType || 'unknown').trim() || 'unknown';
  }
}
