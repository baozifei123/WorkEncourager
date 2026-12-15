import { describe, expect, it } from 'vitest';
import {
  DEFAULT_GOALS,
  PET_SKINS,
  THEME_DEFAULT_ALPHA,
  bankAchievements,
  bankAiAutoArmor,
  bankAiBurnRatePerHour,
  bankAiCacheHitRate,
  bankAiHeatLevel,
  bankAiHeatSensitivity,
  bankAiLeverageRatio,
  bankAiPetReaction,
  bankAiTodayMilestoneIndex,
  bankAiTokenEnabled,
  bankAllSeasons,
  bankAutoMaskTarget,
  bankAutoPaidDaysForMonth,
  bankCareerProfile,
  bankCompLeaveSummary,
  bankDayAmount,
  bankDayExp,
  bankDiligencePercentile,
  bankDrawFortune,
  bankFormatAiAppLabel,
  bankFormatMoney,
  bankFormatTokens,
  bankFormatUsd,
  bankGoalProgress,
  bankGrowthHistoryContext,
  bankGrowthProfile,
  bankMaxFullDayStreak,
  bankMergeLedgers,
  bankMiniMode,
  bankMonth,
  bankMonthRange,
  bankMorningGreeting,
  bankOvertime,
  bankParseCustomGoals,
  bankPaydayCountdown,
  bankPeriodComparison,
  bankPeriodTotals,
  bankPetAvatarUrl,
  bankPetSpriteUrl,
  bankPreviousRange,
  bankRecentEffectiveRate,
  bankResolveAiPetVisual,
  bankResolveEffectiveTheme,
  bankSeasonProfile,
  bankSnapshotForDate,
  bankThemeAlpha,
  bankUnlockedGlows,
  bankUsdToCnyRate,
  bankWeekRange,
  bankWeekdayAverages,
  defaultBank,
  defaultSettings,
} from './bankCore';

describe('bankCore', () => {
  it('caps daily amount at planned dayHours and records overtime separately', () => {
    const day = { activeSeconds: 10 * 3600, dayHours: 8, hourlyRate: 100 };
    expect(bankDayAmount(day)).toBeCloseTo(800, 6);
    expect(bankOvertime(day)).toBe(2 * 3600);
  });

  it('auto-derives calendar paid days in days mode and honors explicit overrides', () => {
    const settings = { ...defaultSettings(), calculationMode: 'days' as const, paidDaysByMonth: {} };
    // Dec 2026 has 23 Mon-Fri weekdays
    expect(bankAutoPaidDaysForMonth(settings, '2026-12')).toBe(23);
    const autoSnap = bankSnapshotForDate(settings, '2026-12-03');
    expect(autoSnap).not.toBeNull();
    expect(autoSnap?.paidDays).toBe(23);
    expect(autoSnap?.dailyAmount).toBeCloseTo(15000 / 23, 6);
    expect(autoSnap?.hourlyRate).toBeCloseTo(15000 / 23 / 8, 6);

    // Explicit monthly override takes precedence
    const overridden = { ...settings, paidDaysByMonth: { '2026-12': 21.75 } };
    const overrideSnap = bankSnapshotForDate(overridden, '2026-12-03');
    expect(overrideSnap?.paidDays).toBe(21.75);
    expect(overrideSnap?.dailyAmount).toBeCloseTo(15000 / 21.75, 6);

    // Single-day override adjusts auto-counted paid days
    const withHoliday = { ...settings, dayOverrides: { '2026-12-25': 0 } };
    expect(bankAutoPaidDaysForMonth(withHoliday, '2026-12')).toBe(22);

    // Falls back to 21.75 if all weekdays are configured as 0h
    const allRest = { ...settings, weekHours: [0, 0, 0, 0, 0, 0, 0] };
    expect(bankAutoPaidDaysForMonth(allRest, '2026-12')).toBe(21.75);
  });

  it('computes read-only 7-day real effective hourly rate without altering accounting', () => {
    const settings = { ...defaultSettings(), salary: 17400, monthHours: 174, dayHours: 8 };
    // Nominal hourly rate = 100
    const days = {
      '2026-12-01': { activeSeconds: 8 * 3600, dayHours: 8, hourlyRate: 100 }, // 800 / 8h
      '2026-12-02': { activeSeconds: 10 * 3600, dayHours: 8, hourlyRate: 100 }, // 800 / 10h
      '2026-12-03': { activeSeconds: 12 * 3600, dayHours: 8, hourlyRate: 100 }, // 800 / 12h
      // Manual-only day should be ignored
      '2026-12-04': { activeSeconds: 0, dayHours: 8, hourlyRate: 100, manualOnly: true },
      // Outside 7-day window (2026-11-26 is 9 days before 2026-12-05)
      '2026-11-26': { activeSeconds: 8 * 3600, dayHours: 8, hourlyRate: 100 },
    };
    const stats = bankRecentEffectiveRate(days, '2026-12-05', settings, 7);
    expect(stats.activeDays).toBe(3);
    expect(stats.avgActiveHours).toBeCloseTo(10, 6);
    expect(stats.totalEarned).toBeCloseTo(2400, 6);
    expect(stats.effectiveHourlyRate).toBeCloseTo(80, 6);
    expect(stats.nominalHourlyRate).toBeCloseTo(100, 6);
    expect(stats.ratioPercent).toBeCloseTo(80, 6);

    // Empty history gracefully returns 0 activeDays
    const emptyStats = bankRecentEffectiveRate({}, '2026-12-05', settings, 7);
    expect(emptyStats.activeDays).toBe(0);
    expect(emptyStats.effectiveHourlyRate).toBe(0);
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

  describe('dual-track 12-level career + monthly season + badges + glows', () => {
    it('awards 25 EXP/h for regular focus hours and 100 EXP/h for overtime hours', () => {
      const exp = bankDayExp({ activeSeconds: 10 * 3600, dayHours: 8 });
      expect(exp.regularExp).toBeCloseTo(200, 6);
      expect(exp.overtimeExp).toBeCloseTo(200, 6);
      expect(exp.totalExp).toBeCloseTo(400, 6);
    });

    it('computes 12-tier career profile in both growth and audit title styles', () => {
      // 1,200 EXP => Lv.3 (threshold 1,000)
      const days = {
        '2026-12-01': { activeSeconds: 10 * 3600, dayHours: 8, hourlyRate: 100 }, // 400
        '2026-12-02': { activeSeconds: 10 * 3600, dayHours: 8, hourlyRate: 100 }, // 400
        '2026-12-03': { activeSeconds: 10 * 3600, dayHours: 8, hourlyRate: 100 }, // 400
      };
      const g = bankCareerProfile(days, 'growth');
      expect(g.level).toBe(3);
      expect(g.title).toBe('稳扎稳打');
      expect(g.nextTitle).toBe('渐入佳境');

      const a = bankCareerProfile(days, 'audit');
      expect(a.level).toBe(3);
      expect(a.title).toBe('函证猎人');
      expect(a.nextTitle).toBe('底稿工匠');
    });

    it('computes monthly season tiers, archives past months, and unlocks glows & badges', () => {
      const days: Record<string, { activeSeconds: number; dayHours: number; hourlyRate: number }> = {
        // Nov 2026: 12 days * 400 EXP = 4,800 EXP => Gold (4,500+)
        ...Object.fromEntries(
          Array.from({ length: 12 }, (_, i) => [
            `2026-11-${String(i + 1).padStart(2, '0')}`,
            { activeSeconds: 10 * 3600, dayHours: 8, hourlyRate: 100 },
          ]),
        ),
        // Dec 2026: 3 days * 400 EXP = 1,200 EXP => Bronze (1,000+)
        '2026-12-01': { activeSeconds: 10 * 3600, dayHours: 8, hourlyRate: 100 },
        '2026-12-02': { activeSeconds: 10 * 3600, dayHours: 8, hourlyRate: 100 },
        '2026-12-03': { activeSeconds: 10 * 3600, dayHours: 8, hourlyRate: 100 },
      };

      const dec = bankSeasonProfile(days, '2026-12');
      expect(dec.tier.id).toBe('bronze');
      const seasons = bankAllSeasons(days, '2026-12');
      expect(seasons.map(s => `${s.month}:${s.tier.id}`)).toEqual([
        '2026-12:bronze',
        '2026-11:gold',
      ]);

      const career = bankCareerProfile(days, 'growth'); // 6,000 EXP => Lv.5
      expect(career.level).toBe(5);

      const glows = bankUnlockedGlows(career.level, seasons);
      expect(glows.ocean.unlocked).toBe(true);
      expect(glows.aurora.unlocked).toBe(true);
      expect(glows.nebula.unlocked).toBe(true); // unlocked via Nov Gold!
      expect(glows.crimson.unlocked).toBe(false);

      const streak = bankMaxFullDayStreak(days);
      expect(streak.maxStreak).toBe(12);
      expect(streak.fullDays).toBe(15);

      const badges = bankAchievements(days, { restAckCount: 3, signOffCount: 5 }, career, seasons);
      expect(badges).toHaveLength(10);
      expect(badges.find(b => b.id === 'streak-10')?.unlocked).toBe(true);
      expect(badges.find(b => b.id === 'season-gold')?.unlocked).toBe(true);
      expect(badges.find(b => b.id === 'career-lv5')?.unlocked).toBe(true);
      expect(badges.find(b => b.id === 'eye-care')?.unlocked).toBe(true);
      expect(badges.find(b => b.id === 'sign-off-pro')?.unlocked).toBe(true);
      expect(badges.find(b => b.id === 'season-diamond')?.unlocked).toBe(false);
    });
  });

  describe('skin sprite paths, payday countdown, comp-leave ledger, and ledger merge', () => {
    it('resolves exact sprite & avatar URLs for all skins without wrong whale- prefix', () => {
      expect(bankPetSpriteUrl('default', 'working')).toBe('/assets/whale-working.webp');
      expect(bankPetSpriteUrl('warm-assistant', 'working')).toBe('/assets/skins/warm-assistant/working.webp');
      expect(bankPetSpriteUrl('armored-whale', 'sprint')).toBe('/assets/skins/armored-whale/sprint.webp');
      expect(bankPetSpriteUrl('cyber-whale', 'ai-busy')).toBe('/assets/skins/cyber-whale/ai-busy.webp');
      expect(bankPetSpriteUrl('mecha-whale', 'ai-overheat')).toBe('/assets/skins/mecha-whale/ai-overheat.webp');
      expect(bankPetSpriteUrl('custom', 'working', 'data:image/png;base64,AAA')).toBe('data:image/png;base64,AAA');

      expect(bankPetAvatarUrl('default')).toBe('/assets/whale-character.webp');
      expect(bankPetAvatarUrl('warm-assistant')).toBe('/assets/skins/warm-assistant/character.webp');
      expect(bankPetAvatarUrl('armored-whale')).toBe('/assets/skins/armored-whale/character.webp');
      expect(bankPetAvatarUrl('cyber-whale')).toBe('/assets/skins/cyber-whale/character.webp');
      expect(bankPetAvatarUrl('mecha-whale')).toBe('/assets/skins/mecha-whale/character.webp');
    });

    it('computes payday countdown across month boundaries and short months', () => {
      expect(bankPaydayCountdown('2026-12-10', 10)).toMatchObject({ isPayday: true, daysLeft: 0 });
      expect(bankPaydayCountdown('2026-12-03', 10)).toMatchObject({ isPayday: false, daysLeft: 7 });
      // Past payday in Dec -> rolls to Jan 10
      expect(bankPaydayCountdown('2026-12-20', 10)).toMatchObject({ isPayday: false, daysLeft: 21 });
      // Payday 31 in Feb 2026 clamps to Feb 28
      expect(bankPaydayCountdown('2026-02-28', 31)).toMatchObject({ isPayday: true, daysLeft: 0 });
    });

    it('tracks comp-leave redemption without mutating overtime hours', () => {
      const sum = bankCompLeaveSummary(16 * 3600, 8, [
        { id: '1', date: '2026-12-02', days: 0.5, note: '半天调休' },
      ]);
      expect(sum.earnedDays).toBeCloseTo(2, 6);
      expect(sum.usedDays).toBeCloseTo(0.5, 6);
      expect(sum.remainingDays).toBeCloseTo(1.5, 6);
    });

    it('merges incoming ledger smartly preserving longer day records, missing dates, and unique manual notes', () => {
      const cur = defaultBank();
      cur.days = {
        '2026-12-01': { activeSeconds: 3600, dayHours: 8, hourlyRate: 100 },
        '2026-12-02': {
          activeSeconds: 7200,
          dayHours: 8,
          hourlyRate: 100,
          manualEntries: [{ time: '10:00', minutes: 30, note: '晨会' }],
        },
      };
      const inc = {
        days: {
          '2026-12-01': { activeSeconds: 5400, dayHours: 8, hourlyRate: 100 }, // longer -> updates
          '2026-12-02': {
            activeSeconds: 1800,
            dayHours: 8,
            hourlyRate: 100,
            manualEntries: [
              { time: '10:00', minutes: 30, note: '晨会' },
              { time: '14:00', minutes: 45, note: '外勤盘点' },
            ],
          }, // shorter seconds, but new unique manual note is preserved!
          '2026-11-30': { activeSeconds: 3600, dayHours: 8, hourlyRate: 100 }, // new -> added
        },
      };
      const res = bankMergeLedgers(cur, inc, 'merge');
      expect(res.addedDays).toBe(1);
      expect(res.updatedDays).toBe(2);
      expect(res.merged.days['2026-12-01'].activeSeconds).toBe(5400);
      expect(res.merged.days['2026-12-02'].activeSeconds).toBe(7200);
      expect(res.merged.days['2026-12-02'].manualEntries?.length).toBe(2);
      expect(res.merged.days['2026-11-30'].activeSeconds).toBe(3600);
    });

    it('draws deterministic fortune slips and formats morning greetings', () => {
      const slip = bankDrawFortune(0);
      expect(slip.rank).toBe('上上签');
      expect(slip.good.length).toBeGreaterThan(0);
      expect(slip.avoid.length).toBeGreaterThan(0);

      expect(bankMorningGreeting('2026-12-04')).toContain('周五');
      expect(bankMorningGreeting('2026-12-03', '距发薪 7 天')).toContain('距发薪 7 天');
    });
  });

  describe('AI token formatting, cache hit rate, burn rate, and leverage helpers', () => {
    it('formats token counts cleanly across raw, K, M, and B scales', () => {
      expect(bankFormatTokens(0)).toBe('0');
      expect(bankFormatTokens(842)).toBe('842');
      expect(bankFormatTokens(12_450)).toBe('12.4K');
      expect(bankFormatTokens(579_021_721)).toBe('579.0M');
      expect(bankFormatTokens(1_245_000_000)).toBe('1.25B');
      expect(bankFormatTokens(-100)).toBe('0');
    });

    it('masks USD cost only in full privacy mode while keeping partial/none readable', () => {
      expect(bankFormatUsd(314.951, 'none')).toBe('$314.95');
      expect(bankFormatUsd(314.951, 'partial')).toBe('$314.95');
      expect(bankFormatUsd(314.951, 'full')).toBe('$ ****');
    });

    it('computes cache hit rate, 5h burn rate, and non-deducting AI leverage ratio', () => {
      expect(bankAiCacheHitRate({ uncachedInputTokens: 47_590_545, cacheReadTokens: 527_006_151 })).toBeCloseTo(
        91.717,
        2,
      );
      expect(bankAiCacheHitRate({ uncachedInputTokens: 0, cacheReadTokens: 0 })).toBe(0);
      expect(bankAiBurnRatePerHour(258_409_572)).toBeCloseTo(51_681_914.4, 1);

      expect(bankAiLeverageRatio(100, 720, 7.2)).toBeCloseTo(1.0, 4);
      expect(bankAiLeverageRatio(300, 600, 7.2)).toBeCloseTo(3.6, 4);
      expect(bankAiLeverageRatio(0, 600, 7.2)).toBeNull();
      expect(bankAiLeverageRatio(50, 0.5, 7.2)).toBeNull(); // guards near-zero early day
    });

    it('normalizes AI settings defaults and friendly app labels', () => {
      expect(bankAiTokenEnabled(undefined)).toBe(true);
      expect(bankAiTokenEnabled({ aiTokenEnabled: false })).toBe(false);
      expect(bankUsdToCnyRate(undefined)).toBe(7.2);
      expect(bankUsdToCnyRate({ usdToCnyRate: 7.15 })).toBe(7.15);
      expect(bankUsdToCnyRate({ usdToCnyRate: 99 })).toBe(7.2);

      expect(bankFormatAiAppLabel('agy')).toBe('Antigravity');
      expect(bankFormatAiAppLabel('claude')).toBe('Claude Code');
      expect(bankFormatAiAppLabel('codex')).toBe('Codex');
      expect(bankFormatAiAppLabel('custom-agent')).toBe('custom-agent');
    });

    it('classifies dual-window (15m burst + 1h sustained) AI heat levels across presets and tracks milestones', () => {
      expect(bankAiPetReaction(undefined)).toBe(true);
      expect(bankAiPetReaction({ aiPetReaction: false })).toBe(false);
      expect(bankAiHeatSensitivity(undefined)).toBe('standard');
      expect(bankAiHeatSensitivity({ aiHeatSensitivity: 'gentle' })).toBe('gentle');

      // Standard preset: 15m (5/15/30M) OR 1h (15/45/90M), takes higher
      expect(bankAiHeatLevel(0, 0, 'standard')).toBe('calm');
      expect(bankAiHeatLevel(4_000_000, 14_000_000, 'standard')).toBe('calm');
      // 15m burst = 0 during CC-Switch 10m sync gap, but 1h = 44M stays 'warm' and 46M hits 'sprint'!
      expect(bankAiHeatLevel(0, 44_000_000, 'standard')).toBe('warm');
      expect(bankAiHeatLevel(0, 46_000_000, 'standard')).toBe('sprint');
      expect(bankAiHeatLevel(0, 95_000_000, 'standard')).toBe('overheat');
      // Immediate 15m burst overrides low 1h
      expect(bankAiHeatLevel(31_000_000, 31_000_000, 'standard')).toBe('overheat');

      // Gentle preset: 15m (1.5/5/12M) OR 1h (5/15/35M)
      expect(bankAiHeatLevel(2_000_000, 2_000_000, 'gentle')).toBe('warm');
      expect(bankAiHeatLevel(0, 16_000_000, 'gentle')).toBe('sprint');
      expect(bankAiHeatLevel(13_000_000, 13_000_000, 'gentle')).toBe('overheat');

      // Intense preset: 15m (12/30/60M) OR 1h (35/90/160M)
      expect(bankAiHeatLevel(10_000_000, 30_000_000, 'intense')).toBe('calm');
      expect(bankAiHeatLevel(35_000_000, 35_000_000, 'intense')).toBe('sprint');
      expect(bankAiHeatLevel(0, 165_000_000, 'intense')).toBe('overheat');

      // Today milestones: 100M / 500M / 1B
      expect(bankAiTodayMilestoneIndex(50_000_000)).toBe(0);
      expect(bankAiTodayMilestoneIndex(100_000_000)).toBe(1);
      expect(bankAiTodayMilestoneIndex(579_000_000)).toBe(2);
      expect(bankAiTodayMilestoneIndex(1_200_000_000)).toBe(3);
    });

    it('resolves Cyber/Mecha skins and 2-stage auto-armor transform cleanly', () => {
      expect(PET_SKINS['cyber-whale'].label).toBe('星核机能');
      expect(PET_SKINS['mecha-whale'].label).toBe('重装机甲');
      expect(bankAiAutoArmor(undefined)).toBe(true);
      expect(bankAiAutoArmor({ aiAutoArmor: false })).toBe(false);

      // Auto-armor ON with everyday skin: sprint -> cyber-whale ai-busy, overheat -> mecha-whale ai-overheat
      expect(bankResolveAiPetVisual('default', 'working', 'sprint', true, true, true)).toEqual({
        skin: 'cyber-whale',
        pose: 'ai-busy',
      });
      expect(bankResolveAiPetVisual('warm-assistant', 'working', 'overheat', true, true, true)).toEqual({
        skin: 'mecha-whale',
        pose: 'ai-overheat',
      });
      // Auto-armor OFF: stays in own outfit with bespoke ai-busy / ai-overheat pose
      expect(bankResolveAiPetVisual('default', 'working', 'overheat', true, false, true)).toEqual({
        skin: 'default',
        pose: 'ai-overheat',
      });
      // Already wearing cyber-whale with auto-armor ON: keeps cyber-whale own ai-overheat pose
      expect(bankResolveAiPetVisual('cyber-whale', 'working', 'overheat', true, true, true)).toEqual({
        skin: 'cyber-whale',
        pose: 'ai-overheat',
      });
      // Custom image or reaction disabled stays untouched
      expect(bankResolveAiPetVisual('custom', 'working', 'overheat', true, true, true)).toEqual({
        skin: 'custom',
        pose: 'working',
      });
      expect(bankResolveAiPetVisual('default', 'tired', 'overheat', true, true, false)).toEqual({
        skin: 'default',
        pose: 'tired',
      });
    });

    it('resolves day/night automatic theme schedule cleanly without hijacking manual mode', () => {
      const morning = new Date(2026, 11, 15, 9, 30).getTime();
      const dusk = new Date(2026, 11, 15, 18, 30).getTime();
      const early = new Date(2026, 11, 15, 7, 59).getTime();

      expect(bankResolveEffectiveTheme({ theme: 'glass', autoThemeByTime: false }, morning)).toBe('glass');
      expect(bankResolveEffectiveTheme({ theme: 'deep', autoThemeByTime: true }, morning)).toBe('cream');
      expect(bankResolveEffectiveTheme({ theme: 'cream', autoThemeByTime: true }, dusk)).toBe('deep');
      expect(bankResolveEffectiveTheme({ theme: 'cream', autoThemeByTime: true }, early)).toBe('deep');
    });
  });
});
