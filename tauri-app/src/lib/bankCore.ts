/* 纯计算逻辑：与 HTA 版 bank-core 100% 保持一致；时间以秒为单位，金额不提前四舍五入。 */

export type CalculationMode = 'hours' | 'days';
export type MaskMode = 'full' | 'partial' | 'none';
export type ThemeMode = 'deep' | 'cream' | 'glass';
export type PetSkinId = 'default' | 'warm-assistant' | 'armored-whale';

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
  miniMode?: string;
  miniInfo?: boolean;
  autoStart?: boolean;
  autoLaunch?: boolean;
  startHidden?: boolean;
  lockMode?: 'off' | 'manual' | 'auto';
  maskTimeoutSeconds?: number;
  restReminderMinutes?: number;
  customGoals?: string;
  theme?: ThemeMode;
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

export interface PeriodTotals {
  amount: number;
  activeSeconds: number;
  overtimeSeconds: number;
  days: number;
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

export const PET_SKINS: Record<PetSkinId, { label: string; basePath: string }> = {
  default: { label: '默认小鲸', basePath: '/assets' },
  'warm-assistant': { label: '暖色伪装', basePath: '/assets/skins/warm-assistant' },
  'armored-whale': { label: '紫翼伪装', basePath: '/assets/skins/armored-whale' },
};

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
    miniInfo: true,
    restReminderMinutes: 45,
    theme: 'deep',
    alwaysOnTop: false,
    petOnTop: true,
    petSkin: 'default',
  };
}

export function defaultBank(): WorkBank {
  return { version: 1, settings: defaultSettings(), days: {} };
}

export function bankDayAmount(day: Pick<DayRecord, 'activeSeconds' | 'dayHours' | 'hourlyRate'>): number {
  return Math.min(day.activeSeconds / 3600, day.dayHours) * day.hourlyRate;
}

export function bankOvertime(day: Pick<DayRecord, 'activeSeconds' | 'dayHours'>): number {
  return Math.max(0, day.activeSeconds - day.dayHours * 3600);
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
    if (day.activeSeconds > 0 || (!day.manualOnly && (!day.manualEntries || !day.manualEntries.length))) {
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
