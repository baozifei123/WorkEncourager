/* 纯计算逻辑：与 HTA 版 bank-core 100% 保持一致；时间以秒为单位，金额不提前四舍五入。 */

export type CalculationMode = 'hours' | 'days';
export type MaskMode = 'full' | 'partial' | 'none';
export type ThemeMode = 'deep' | 'cream' | 'glass';
export type PetSkinId = 'default' | 'warm-assistant' | 'armored-whale' | 'custom';
export type MiniMode = 'always' | 'hover' | 'hidden';
export type LockMode = 'off' | 'manual' | 'auto';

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
  themeAlpha?: ThemeAlpha;
  alwaysOnTop?: boolean;
  petOnTop?: boolean;
  petSkin?: PetSkinId;
  petX?: number;
  petY?: number;
}

export interface WorkBank {
  version: number;
  settings: BankSettings;
  days: Record<string, DayRecord>;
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
    themeAlpha: { ...THEME_DEFAULT_ALPHA },
    alwaysOnTop: false,
    petOnTop: true,
    petSkin: 'default',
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
  const paid = settings.paidDaysByMonth?.[monthKey];
  if (typeof paid !== 'number' || !Number.isFinite(paid) || paid < 0.01 || paid > 31) {
    return null;
  }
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
