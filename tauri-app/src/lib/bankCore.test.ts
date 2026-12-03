import { describe, expect, it } from 'vitest';
import {
  DEFAULT_GOALS,
  PET_SKINS,
  THEME_DEFAULT_ALPHA,
  bankAutoMaskTarget,
  bankDayAmount,
  bankDiligencePercentile,
  bankFormatMoney,
  bankGoalProgress,
  bankGrowthHistoryContext,
  bankGrowthProfile,
  bankMiniMode,
  bankMonth,
  bankMonthRange,
  bankOvertime,
  bankParseCustomGoals,
  bankPeriodComparison,
  bankPeriodTotals,
  bankPreviousRange,
  bankSnapshotForDate,
  bankThemeAlpha,
  bankWeekRange,
  bankWeekdayAverages,
  defaultSettings,
} from './bankCore';

describe('bankCore', () => {
  it('caps daily amount at planned dayHours and records overtime separately', () => {
    const day = { activeSeconds: 10 * 3600, dayHours: 8, hourlyRate: 100 };
    expect(bankDayAmount(day)).toBeCloseTo(800, 6);
    expect(bankOvertime(day)).toBe(2 * 3600);
  });

  it('returns null snapshot for unconfigured month in days mode', () => {
    const settings = { ...defaultSettings(), calculationMode: 'days' as const, paidDaysByMonth: {} };
    expect(bankSnapshotForDate(settings, '2026-12-03')).toBeNull();
  });

  it('aggregates monthly totals across saved day snapshots', () => {
    const m = bankMonth(
      {
        '2026-12-01': { activeSeconds: 3600 * 4, dayHours: 8, hourlyRate: 100 },
        '2026-12-02': { activeSeconds: 3600 * 9, dayHours: 8, hourlyRate: 200 },
        '2026-11-30': { activeSeconds: 3600 * 8, dayHours: 8, hourlyRate: 500 },
      },
      '2026-12',
    );
    expect(m.days).toBe(2);
    expect(m.amount).toBeCloseTo(400 + 1600, 6);
    expect(m.overtimeSeconds).toBe(3600);
  });

  it('formats privacy masks properly', () => {
    expect(bankFormatMoney(1234.56, 2, 'full')).toBe('¥ ****');
    expect(bankFormatMoney(1234.56, 2, 'partial')).toBe('¥ …34.56');
    expect(bankFormatMoney(1234.56, 2, 'none')).toBe('¥ 1234.56');
  });

  it('computes growth profile and diligence percentile', () => {
    const g = bankGrowthProfile(3600 * 3); // 300 EXP => level 3
    expect(g.level).toBe(3);
    expect(g.title).toBe('稳扎稳打');
    expect(bankDiligencePercentile(3600)).toBe(82);
  });

  describe('period ranges and comparisons', () => {
    it('computes Monday-to-Monday week range and handles Sunday correctly', () => {
      // 2026-12-03 is Thursday
      expect(bankWeekRange('2026-12-03')).toEqual({
        type: 'week',
        start: '2026-11-30',
        end: '2026-12-07',
      });
      // 2026-12-06 is Sunday -> still belongs to 2026-11-30 week
      expect(bankWeekRange('2026-12-06')).toEqual({
        type: 'week',
        start: '2026-11-30',
        end: '2026-12-07',
      });
      expect(bankWeekRange('bad-date')).toBeNull();
    });

    it('computes month range including year rollover', () => {
      expect(bankMonthRange('2026-12')).toEqual({
        type: 'month',
        start: '2026-12-01',
        end: '2027-01-01',
      });
      expect(bankMonthRange('2026-13')).toBeNull();
    });

    it('computes previous week and previous month ranges', () => {
      const jan = bankMonthRange('2026-01');
      expect(bankPreviousRange(jan)).toEqual({
        type: 'month',
        start: '2025-12-01',
        end: '2026-01-01',
      });
      const wk = bankWeekRange('2026-12-03');
      expect(bankPreviousRange(wk)).toEqual({
        type: 'week',
        start: '2026-11-23',
        end: '2026-11-30',
      });
      expect(bankPreviousRange(null)).toBeNull();
    });

    it('aggregates period totals and compares against previous period', () => {
      const days = {
        '2026-11-24': { activeSeconds: 3600 * 8, dayHours: 8, hourlyRate: 100 },
        '2026-11-25': { activeSeconds: 3600 * 9, dayHours: 8, hourlyRate: 100 },
        '2026-12-01': { activeSeconds: 3600 * 10, dayHours: 8, hourlyRate: 100 },
        '2026-12-02': {
          activeSeconds: 0,
          dayHours: 8,
          hourlyRate: 100,
          manualOnly: true,
          manualEntries: [{ minutes: 30, note: '外出' }],
        },
      };
      const range = bankWeekRange('2026-12-01')!;
      const totals = bankPeriodTotals(days, range);
      expect(totals.days).toBe(1);
      expect(totals.activeSeconds).toBe(3600 * 10);
      expect(totals.overtimeSeconds).toBe(3600 * 2);
      expect(totals.amount).toBeCloseTo(800, 6);

      const cmp = bankPeriodComparison(days, range);
      expect(cmp.current.days).toBe(1);
      expect(cmp.previous?.days).toBe(2);
      expect(cmp.previous?.overtimeSeconds).toBe(3600);
      expect(cmp.previousRange?.start).toBe('2026-11-23');
    });

    it('computes Monday-Sunday weekday averages while excluding manualOnly days', () => {
      const range = bankMonthRange('2026-12')!;
      const days = {
        // 2026-12-01 Tuesday (index 1)
        '2026-12-01': { activeSeconds: 3600 * 6, dayHours: 8, hourlyRate: 100 },
        // 2026-12-08 Tuesday (index 1)
        '2026-12-08': { activeSeconds: 3600 * 10, dayHours: 8, hourlyRate: 100 },
        // 2026-12-06 Sunday (index 6, weekday 0)
        '2026-12-06': { activeSeconds: 3600 * 4, dayHours: 8, hourlyRate: 100 },
        // 2026-12-07 Monday manualOnly should be ignored
        '2026-12-07': {
          activeSeconds: 0,
          dayHours: 8,
          hourlyRate: 100,
          manualOnly: true,
          manualEntries: [{ minutes: 20, note: '开会' }],
        },
      };
      const avgs = bankWeekdayAverages(days, range);
      expect(avgs).toHaveLength(7);
      expect(avgs[0].weekday).toBe(1); // Monday
      expect(avgs[0].days).toBe(0);
      expect(avgs[1].weekday).toBe(2); // Tuesday
      expect(avgs[1].days).toBe(2);
      expect(avgs[1].averageActiveSeconds).toBe(3600 * 8);
      expect(avgs[6].weekday).toBe(0); // Sunday
      expect(avgs[6].days).toBe(1);
      expect(avgs[6].averageActiveSeconds).toBe(3600 * 4);
    });
  });

  describe('growth history context', () => {
    it('detects beating month record and recent 30-day average', () => {
      const days = {
        '2026-11-15': { activeSeconds: 3600 * 9, dayHours: 8, hourlyRate: 100 }, // 1h OT (within 30d)
        '2026-12-01': { activeSeconds: 3600 * 10, dayHours: 8, hourlyRate: 100 }, // 2h OT (same month)
        '2026-12-05': { activeSeconds: 3600 * 12, dayHours: 8, hourlyRate: 100 }, // future, ignored
      };
      // 3h OT today -> beats month record (2h)
      const ctxRecord = bankGrowthHistoryContext(days, '2026-12-03', 3600 * 3);
      expect(ctxRecord.hasPriorMonthOvertime).toBe(true);
      expect(ctxRecord.monthBestPriorSeconds).toBe(3600 * 2);
      expect(ctxRecord.avg30Days).toBe(2);
      expect(ctxRecord.avg30OvertimeSeconds).toBe(3600 * 1.5);
      expect(ctxRecord.beatsMonthRecord).toBe(true);
      expect(ctxRecord.beatsRecentAvg).toBe(false);

      // 1.8h OT today -> does not beat month record (2h), but beats 30d avg (1.5h)
      const ctxAvg = bankGrowthHistoryContext(days, '2026-12-03', 3600 * 1.8);
      expect(ctxAvg.beatsMonthRecord).toBe(false);
      expect(ctxAvg.beatsRecentAvg).toBe(true);
    });
  });

  describe('custom goals and goal progress', () => {
    it('parses custom goals with validation, fullwidth equals, and 3-item threshold', () => {
      const tooFew = bankParseCustomGoals('奶茶=20\n午饭＝45');
      expect(tooFew.goals).toHaveLength(2);
      expect(tooFew.active).toBe(false);

      const text = [
        '奶茶=20',
        '这个名字太长了超过十二个字=30',
        '冰美式=21', // within ¥2 of 20 -> merged in mergedGoals
        '午饭＝50',
        '无效行',
        '火锅=180',
        '重复金额=50',
      ].join('\n');
      const parsed = bankParseCustomGoals(text);
      expect(parsed.goals).toHaveLength(4); // 奶茶, 冰美式, 午饭, 火锅
      expect(parsed.ignored).toBe(3); // too long, invalid, duplicate value
      expect(parsed.mergedCount).toBe(1); // 21 merged with 20
      expect(parsed.mergedGoals.map(g => g.name)).toEqual(['奶茶', '午饭', '火锅']);
      expect(parsed.active).toBe(true);
    });

    it('computes goal progress with built-in defaults and custom override', () => {
      const def = bankGoalProgress(50, '');
      expect(def.isCustom).toBe(false);
      expect(def.goals.length).toBe(DEFAULT_GOALS.length);
      expect(def.unlocked.map(g => g.name)).toEqual(['一杯冰美式', '一份正经午饭']);
      expect(def.nextGoal?.name).toBe('一杯手冲咖啡');
      expect(def.remainingToNext).toBeCloseTo(18, 4);

      const custom = bankGoalProgress(100, '早餐=15\n咖啡=35\n大餐=200');
      expect(custom.isCustom).toBe(true);
      expect(custom.unlocked.map(g => g.name)).toEqual(['早餐', '咖啡']);
      expect(custom.nextGoal?.name).toBe('大餐');
      expect(custom.percentToNext).toBeCloseTo(((100 - 35) / (200 - 35)) * 100, 4);
    });
  });

  describe('skins, theme alpha, and settings helpers', () => {
    it('supports custom skin and clamps theme alpha', () => {
      expect(PET_SKINS.custom.label).toBe('自定义图片');
      expect(bankThemeAlpha(undefined)).toEqual(THEME_DEFAULT_ALPHA);
      expect(bankThemeAlpha({ themeAlpha: { deep: 40, cream: 120, glass: 88 } })).toEqual({
        deep: 60,
        cream: 100,
        glass: 88,
      });
      expect(bankMiniMode({ miniMode: 'hover' })).toBe('hover');
      expect(bankMiniMode({ miniInfo: false })).toBe('hidden');
      expect(bankAutoMaskTarget({ maskMode: 'none' })).toBe('partial');
      expect(bankAutoMaskTarget({ maskMode: 'full' })).toBe('full');
    });
  });
});
