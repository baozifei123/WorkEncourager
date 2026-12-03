const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', '上班鼓励器.hta'), 'utf8');
const match = source.match(/<script id="bank-core"[^>]*>([\s\S]*?)<\/script>/);
assert.ok(match, 'HTA must contain the work-bank core');
const core = {};
vm.runInNewContext(match[1], core);

function day(hours, rate, planned) {
  return { activeSeconds: hours * 3600, hourlyRate: rate, dayHours: planned };
}
function close(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 0.000001, `${actual} != ${expected}`);
}

test('day-based mode uses month-specific paid days and weekly or date-specific hours', () => {
  const s = { salary: 8000, monthHours: 174, dayHours: 8, endTime: '18:00', calculationMode: 'days',
    paidDaysByMonth: { '2026-11': 20, '2026-12': 21.75 },
    weekHours: [0, 8, 8, 6, 8, 8, 0], dayOverrides: { '2026-11-08': 6, '2026-11-09': 0 } };
  const mondayOff = core.bankSnapshotForDate(s, '2026-11-09');
  assert.equal(mondayOff.dayHours, 0);
  assert.equal(mondayOff.hourlyRate, 0);
  assert.equal(core.bankDayAmount({ ...mondayOff, activeSeconds: 3600 }), 0);
  assert.equal(core.bankOvertime({ ...mondayOff, activeSeconds: 3600 }), 3600);
  const sundayShift = core.bankSnapshotForDate(s, '2026-11-08');
  assert.equal(sundayShift.dayHours, 6);
  close(sundayShift.hourlyRate, 400 / 6);
  close(core.bankDayAmount({ ...sundayShift, activeSeconds: 6 * 3600 }), 400);
  close(core.bankDayAmount({ ...sundayShift, activeSeconds: 7 * 3600 }), 400);
  const wed = core.bankSnapshotForDate(s, '2026-11-11');
  assert.equal(wed.dayHours, 6);
  close(wed.hourlyRate, 400 / 6);
  const december = core.bankSnapshotForDate(s, '2026-12-01');
  assert.equal(december.dayHours, 8);
  close(december.hourlyRate, 8000 / 21.75 / 8);
  assert.equal(core.bankSnapshotForDate(s, '2027-01-01'), null, 'an unconfigured month must never invent a rate');
});

test('legacy hour mode keeps existing daily snapshots and ignores day mode templates', () => {
  const s = { salary: 8000, monthHours: 174, dayHours: 8, endTime: '18:00',
    weekHours: [0, 6, 6, 6, 6, 6, 0], dayOverrides: { '2026-11-08': 0 } };
  const snapshot = core.bankSnapshotForDate(s, '2026-11-08');
  assert.equal(snapshot.dayHours, 8);
  close(snapshot.hourlyRate, 8000 / 174);
  assert.equal(core.bankIsRestDay(snapshot), false);
  assert.equal(core.bankCalcMode(s), 'hours');
});

test('daily plan and monthly day inputs are strictly validated', () => {
  assert.equal(core.bankValidMonth('2026-11'), true);
  assert.equal(core.bankValidMonth('2026-13'), false);
  assert.equal(core.bankValidPaidDays(21.75), true);
  assert.equal(core.bankValidPaidDays(0), false);
  assert.equal(core.bankValidPaidDays(32), false);
  assert.equal(core.bankValidPlanHours(0), true);
  assert.equal(core.bankValidPlanHours(24), true);
  assert.equal(core.bankValidPlanHours(24.01), false);
});

test('daily investment is capped while overtime only records hours', () => {
  const rate = 8000 / 174;
  close(core.bankDayAmount(day(8, rate, 8)), 367.816091954023);
  close(core.bankDayAmount(day(9.2, rate, 8)), 367.816091954023);
  close(core.bankOvertime(day(9.2, rate, 8)) / 3600, 1.2);
  close(core.bankOvertime(day(7, rate, 8)), 0);
});

test('monthly totals use each day’s own rate and cap, never fabricated days', () => {
  const days = {
    '2026-11-01': day(9, 50, 8),
    '2026-11-02': day(5, 40, 6),
    '2026-10-31': day(12, 999, 8),
    '2026-12-01': day(12, 999, 8)
  };
  const result = core.bankMonth(days, '2026-11');
  close(result.amount, 600);
  close(result.activeSeconds, 14 * 3600);
  close(result.overtimeSeconds, 3600);
  assert.equal(result.days, 2);
  assert.equal(core.bankMonth({}, '2026-11').amount, 0);
});

test('history ranges use Monday weeks and calendar months across boundaries and leap years', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(core.bankWeekRange('2026-11-04'))),
    { type: 'week', start: '2026-11-02', end: '2026-11-09' });
  assert.deepEqual(JSON.parse(JSON.stringify(core.bankWeekRange('2023-01-01'))),
    { type: 'week', start: '2022-12-26', end: '2023-01-02' });
  assert.deepEqual(JSON.parse(JSON.stringify(core.bankWeekRange('2024-02-29'))),
    { type: 'week', start: '2024-02-26', end: '2024-03-04' });
  assert.deepEqual(JSON.parse(JSON.stringify(core.bankMonthRange('2024-02'))),
    { type: 'month', start: '2024-02-01', end: '2024-03-01' });
  assert.deepEqual(JSON.parse(JSON.stringify(core.bankMonthRange('2025-02'))),
    { type: 'month', start: '2025-02-01', end: '2025-03-01' });
  assert.deepEqual(JSON.parse(JSON.stringify(core.bankMonthRange('2024-12'))),
    { type: 'month', start: '2024-12-01', end: '2025-01-01' });
  assert.equal(core.bankWeekRange('2024-02-30'), null);
  assert.equal(core.bankMonthRange('2024-13'), null);
});

test('period totals, previous-period comparisons and weekday averages use saved daily entries', () => {
  const days = {
    '2026-10-26': day(1, 10, 8),
    '2026-11-02': day(0, 50, 8),
    '2026-11-03': day(2, 50, 1),
    '2026-11-04': day(3, 40, 8),
    '2026-11-06': { ...day(0, 0, 0), manualOnly: true, manualEntries: [{ minutes: 30, kind: '会议' }] },
    '2026-11-09': day(10, 999, 8)
  };
  const range = core.bankWeekRange('2026-11-04');
  const totals = core.bankPeriodTotals(days, range);
  close(totals.amount, 170);
  close(totals.activeSeconds, 5 * 3600);
  close(totals.overtimeSeconds, 3600);
  assert.equal(totals.days, 3);
  const comparison = core.bankPeriodComparison(days, range);
  assert.deepEqual(JSON.parse(JSON.stringify(comparison.previousRange)),
    { type: 'week', start: '2026-10-26', end: '2026-11-02' });
  close(comparison.previous.amount, 10);
  close(comparison.previous.activeSeconds, 3600);
  assert.equal(comparison.previous.days, 1);
  const weekdays = JSON.parse(JSON.stringify(core.bankWeekdayAverages(days, range)));
  assert.deepEqual(weekdays.map(item => item.weekday), [1, 2, 3, 4, 5, 6, 0]);
  assert.deepEqual(weekdays.map(item => item.days), [1, 1, 1, 0, 0, 0, 0]);
  assert.deepEqual(weekdays.map(item => item.averageActiveSeconds), [0, 7200, 10800, 0, 0, 0, 0]);
  const empty = core.bankPeriodComparison({}, core.bankMonthRange('2026-11'));
  assert.equal(empty.current.days, 0);
  assert.equal(empty.current.amount, 0);
  assert.equal(empty.previous.days, 0);
  assert.equal(core.bankPeriodTotals(days, { start: '2026-11-09', end: '2026-11-02' }).days, 0);
});

test('missing dates differ from saved zero-work days without inventing intraday activity', () => {
  const days = {
    '2026-11-02': day(0, 50, 8),
    '2026-11-04': day(4, 50, 8)
  };
  const original = JSON.stringify(days);
  const range = core.bankWeekRange('2026-11-05');
  const totals = core.bankPeriodTotals(days, range);
  const weekdays = JSON.parse(JSON.stringify(core.bankWeekdayAverages(days, range)));
  assert.equal(totals.days, 2, 'the saved zero-work Monday counts, while the missing Tuesday does not');
  assert.deepEqual(weekdays[0], { weekday: 1, activeSeconds: 0, days: 1, averageActiveSeconds: 0 });
  assert.deepEqual(weekdays[1], { weekday: 2, activeSeconds: 0, days: 0, averageActiveSeconds: 0 });
  assert.deepEqual(weekdays[2], { weekday: 3, activeSeconds: 4 * 3600, days: 1, averageActiveSeconds: 4 * 3600 });
  assert.deepEqual(Object.keys(weekdays[2]).sort(), ['activeSeconds', 'averageActiveSeconds', 'days', 'weekday']);
  assert.deepEqual(Object.keys(totals).sort(), ['activeSeconds', 'amount', 'days', 'overtimeSeconds']);
  assert.equal(JSON.stringify(days), original, 'analytics do not modify daily ledger entries');
});

test('idle periods and resumed input do not add inactive time', () => {
  const ranges = core.bankActiveRanges(120000, 125000, 0, 123000, 120000);
  assert.equal(JSON.stringify(ranges), JSON.stringify([{ start: 123000, end: 125000 }]));
  assert.equal(core.bankActiveRanges(120000, 125000, 0, 0, 120000).length, 0);
});

test('overlapping activity windows are merged instead of counted twice', () => {
  const ranges = core.bankActiveRanges(100000, 125000, 0, 110000, 120000);
  assert.equal(JSON.stringify(ranges), JSON.stringify([{ start: 100000, end: 125000 }]));
});

test('cross-midnight activity is split into local calendar days', () => {
  const start = new Date(2026, 10, 3, 23, 59, 59, 500).getTime();
  const end = new Date(2026, 10, 4, 0, 0, 0, 500).getTime();
  const parts = core.bankSplitByDay(start, end);
  assert.equal(parts.length, 2);
  assert.equal(parts[0].date, '2026-11-03');
  assert.equal(parts[0].end - parts[0].start, 500);
  assert.equal(parts[1].date, '2026-11-04');
  assert.equal(parts[1].end - parts[1].start, 500);
});

test('financial formatting and settings validation reject invalid input', () => {
  assert.equal(core.bankValidSettings({ salary: 8000, monthHours: 174, dayHours: 8, endTime: '18:00' }), true);
  assert.equal(core.bankValidSettings({ salary: 8000, monthHours: 0, dayHours: 8, endTime: '18:00' }), false);
  assert.equal(core.bankValidSettings({ salary: 8000, monthHours: 174, dayHours: 25, endTime: '18:00' }), false);
  assert.equal(core.bankValidSettings({ salary: 8000, monthHours: 174, dayHours: 8, endTime: '25:00' }), false);
  assert.equal(core.bankValidSettings({ salary: 8000, monthHours: 174, dayHours: 8, endTime: '18:00',
    autoLaunch: false, lockMode: 'manual', maskTimeoutSeconds: 30, restReminderMinutes: 60 }), true);
  assert.equal(core.bankValidSettings({ salary: 8000, monthHours: 174, dayHours: 8, endTime: '18:00', lockMode: 'unknown' }), false);
  assert.equal(core.bankValidSettings({ salary: 8000, monthHours: 174, dayHours: 8, endTime: '18:00', maskTimeoutSeconds: 15 }), false);
});

test('rest reminders count only valid active time and never emit a burst', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(core.bankReminderProgress(3500, 99, 60))), { seconds: 3599, notify: false });
  assert.deepEqual(JSON.parse(JSON.stringify(core.bankReminderProgress(3599, 2, 60))), { seconds: 1, notify: true });
  assert.deepEqual(JSON.parse(JSON.stringify(core.bankReminderProgress(3580, 7600, 60))), { seconds: 380, notify: true });
  assert.deepEqual(JSON.parse(JSON.stringify(core.bankReminderProgress(200, 500, 0))), { seconds: 0, notify: false });
  assert.deepEqual(JSON.parse(JSON.stringify(core.bankReminderProgress(200, 0, 60))), { seconds: 0, notify: false });
  assert.equal(core.bankReminderSnoozeProgress(900, 0), 900, 'paused and idle seconds do not reduce a snooze');
  assert.equal(core.bankReminderSnoozeProgress(900, 899), 1);
  assert.equal(core.bankReminderSnoozeProgress(900, 901), 0);
});

test('three-state privacy formatting hides higher digits with a single ellipsis and migrates legacy settings', () => {
  assert.equal(core.bankFormatMoney(0, 4, 'partial'), '¥ …00.0000');
  assert.equal(core.bankFormatMoney(5.3712, 4, 'partial'), '¥ …05.3712');
  assert.equal(core.bankFormatMoney(48.3712, 4, 'partial'), '¥ …48.3712');
  assert.equal(core.bankFormatMoney(248.3712, 4, 'partial'), '¥ …48.3712');
  assert.equal(core.bankFormatMoney(1248.37, 2, 'partial'), '¥ …48.37');
  assert.equal(core.bankFormatMoney(12345.67, 2, 'partial'), '¥ …45.67');
  assert.equal(core.bankFormatMoney(248.3712, 4, 'full'), '¥ ****');
  assert.equal(core.bankFormatMoney(248.3712, 4, 'none'), '¥ 248.3712');
  assert.equal(core.bankFormatMoney(248.3712, 2, 'none'), '¥ 248.37');

  assert.equal(core.bankDefaultMaskMode(null), 'partial', 'fresh installs default to partial masking');
  assert.equal(core.bankDefaultMaskMode({ maskByDefault: true }), 'full', 'legacy masked ledgers stay fully masked');
  assert.equal(core.bankDefaultMaskMode({ maskByDefault: false }), 'none', 'legacy unmasked ledgers stay visible');
  assert.equal(core.bankDefaultMaskMode({ maskMode: 'partial', maskByDefault: true }), 'partial');

  assert.equal(core.bankNextMaskMode('partial'), 'none');
  assert.equal(core.bankNextMaskMode('none'), 'full');
  assert.equal(core.bankNextMaskMode('full'), 'partial');

  assert.equal(core.bankAutoMaskTarget({ maskMode: 'full' }), 'full');
  assert.equal(core.bankAutoMaskTarget({ maskMode: 'partial' }), 'partial');
  assert.equal(core.bankAutoMaskTarget({ maskMode: 'none' }), 'partial');
  assert.equal(core.bankStartHidden({ startHidden: false }), false);
  assert.equal(core.bankStartHidden({ startHidden: true }), true);
  assert.equal(core.bankStartHidden({}), true);
  assert.equal(core.bankValidSettings({ salary: 8000, monthHours: 174, dayHours: 8, endTime: '18:00', maskMode: 'partial', startHidden: false }), true);
  assert.equal(core.bankValidSettings({ salary: 8000, monthHours: 174, dayHours: 8, endTime: '18:00', maskMode: 'bogus' }), false);
});

test('growth exp, cumulative levels, offline diligence percentile, and history context preserve capped earnings', () => {
  const workday = { calculationMode: 'hours', dayHours: 8, hourlyRate: 50, activeSeconds: 8 * 3600 - 10 };
  assert.equal(core.bankIsOvertimeMode(workday, true), false);
  const capped = { calculationMode: 'hours', dayHours: 8, hourlyRate: 50, activeSeconds: 8 * 3600 + 900 };
  assert.equal(core.bankIsOvertimeMode(capped, false), true);
  assert.equal(core.bankDayAmount(capped), 400, 'capped daily amount stays unchanged');
  const restIdle = { calculationMode: 'days', dayHours: 0, hourlyRate: 0, activeSeconds: 0 };
  assert.equal(core.bankIsOvertimeMode(restIdle, false), false);
  assert.equal(core.bankIsOvertimeMode(restIdle, true), true);
  const restWorked = { calculationMode: 'days', dayHours: 0, hourlyRate: 0, activeSeconds: 1800 };
  assert.equal(core.bankIsOvertimeMode(restWorked, false), true);

  close(core.bankGrowthExp(3600), 100);
  close(core.bankGrowthExp(900), 25);
  assert.equal(core.bankFormatGrowthExp(25), '25.00');

  const days = {
    '2026-11-28': { activeSeconds: 10 * 3600, dayHours: 8, hourlyRate: 50 },
    '2026-12-01': { activeSeconds: 9 * 3600, dayHours: 8, hourlyRate: 50 },
    '2026-12-02': { activeSeconds: 0, dayHours: 0, hourlyRate: 0, manualOnly: true, manualEntries: [{ minutes: 60, kind: '会议' }] },
    '2026-12-05': { activeSeconds: 8.5 * 3600, dayHours: 8, hourlyRate: 50 }
  };
  assert.equal(core.bankTotalOvertimeSeconds(days), 3.5 * 3600);
  assert.equal(core.bankTotalOvertimeSeconds(days, '2026-12-05', { activeSeconds: 9 * 3600, dayHours: 8 }), 4 * 3600);

  const lv1 = core.bankGrowthProfile(1800);
  assert.equal(lv1.level, 1);
  assert.equal(lv1.title, '萌芽');
  assert.equal(Math.round(lv1.percent), 50);
  assert.equal(Math.ceil(lv1.remainingExp), 50);

  const lv2 = core.bankGrowthProfile(3600);
  assert.equal(lv2.level, 2);
  assert.equal(lv2.title, '积跬步');
  assert.equal(Math.round(lv2.percent), 0);

  const lv4 = core.bankGrowthProfile(6 * 3600 + 2 * 3600);
  assert.equal(lv4.level, 4);
  assert.equal(lv4.title, '渐入佳境');
  assert.equal(Math.round(lv4.percent), 50);

  const lv9 = core.bankGrowthProfile(50 * 3600);
  assert.equal(lv9.level, 9);
  assert.equal(lv9.title, '传奇卷王');
  assert.equal(Math.round(lv9.percent), 0);

  const lv11 = core.bankGrowthProfile(90 * 3600 + 10 * 3600);
  assert.equal(lv11.level, 11);
  assert.equal(lv11.title, '传奇卷王');
  assert.equal(Math.round(lv11.percent), 50);

  assert.equal(core.bankDiligencePercentile(0), 50);
  assert.equal(core.bankDiligencePercentile(900), 62);
  assert.equal(core.bankDiligencePercentile(1800), 72);
  assert.equal(core.bankDiligencePercentile(3600), 82);
  assert.equal(core.bankDiligencePercentile(7200), 92);
  assert.equal(core.bankDiligencePercentile(10800), 97);
  assert.equal(core.bankDiligencePercentile(14400), 99);
  assert.equal(core.bankDiligencePercentile(30000), 99);

  const histBelow = core.bankGrowthHistoryContext(days, '2026-12-05', 3000);
  assert.equal(histBelow.hasPriorMonthOvertime, true);
  assert.equal(histBelow.monthBestPriorSeconds, 3600);
  assert.equal(histBelow.beatsMonthRecord, false);
  assert.equal(histBelow.beatsRecentAvg, false);

  const histRecord = core.bankGrowthHistoryContext(days, '2026-12-05', 4000);
  assert.equal(histRecord.beatsMonthRecord, true);
  assert.equal(histRecord.beatsRecentAvg, false);

  const avgDays = {
    '2026-11-20': { activeSeconds: 8.5 * 3600, dayHours: 8, hourlyRate: 50 },
    '2026-11-25': { activeSeconds: 8.5 * 3600, dayHours: 8, hourlyRate: 50 },
    '2026-12-01': { activeSeconds: 10 * 3600, dayHours: 8, hourlyRate: 50 }
  };
  const histAvg = core.bankGrowthHistoryContext(avgDays, '2026-12-05', 4500);
  assert.equal(histAvg.beatsMonthRecord, false);
  assert.equal(histAvg.beatsRecentAvg, true);
});
