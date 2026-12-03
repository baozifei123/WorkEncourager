import { describe, expect, it } from 'vitest';
import {
  bankDayAmount,
  bankDiligencePercentile,
  bankFormatMoney,
  bankGrowthProfile,
  bankMonth,
  bankOvertime,
  bankSnapshotForDate,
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
});
