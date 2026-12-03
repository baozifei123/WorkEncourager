import React, { useEffect, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import {
  Activity,
  Award,
  Calendar,
  Download,
  Eye,
  EyeOff,
  FolderOpen,
  Pause,
  Play,
  Plus,
  Settings,
  Sparkles,
} from 'lucide-react';
import {
  BankSettings,
  DayRecord,
  MaskMode,
  PET_SKINS,
  PetSkinId,
  ThemeMode,
  WorkBank,
  bankDate,
  bankDayAmount,
  bankDefaultMaskMode,
  bankDiligencePercentile,
  bankFormatDuration,
  bankFormatMoney,
  bankGrowthProfile,
  bankIsOvertimeMode,
  bankMonth,
  bankNextMaskMode,
  bankOvertime,
  bankProgressPercent,
  bankSnapshotForDate,
  bankToCsv,
  bankTotalOvertimeSeconds,
  defaultBank,
  defaultSettings,
} from '../lib/bankCore';

interface InputSample {
  now_ms: number;
  idle_ms: number;
  last_input_ms: number;
}

interface LedgerReadResult {
  path: string;
  content: string | null;
  from_backup: boolean;
  error: string | null;
}

const IDLE_LIMIT_MS = 60_000;

type TabId = 'today' | 'growth' | 'history' | 'settings';

export const MainPanel: React.FC = () => {
  const [bank, setBank] = useState<WorkBank>(defaultBank());
  const [tab, setTab] = useState<TabId>('today');
  const [maskMode, setMaskMode] = useState<MaskMode>('partial');
  const [tracking, setTracking] = useState<boolean>(true);
  const [isActive, setIsActive] = useState<boolean>(true);
  const [fatalError, setFatalError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string>('');
  const [ledgerPath, setLedgerPath] = useState<string>('');
  const [petVisible, setPetVisible] = useState<boolean>(true);

  // Manual note input
  const [noteMinutes, setNoteMinutes] = useState<string>('30');
  const [noteText, setNoteText] = useState<string>('');

  // Rest reminder state
  const [restSeconds, setRestSeconds] = useState<number>(0);
  const [restAlert, setRestAlert] = useState<boolean>(false);

  const bankRef = useRef<WorkBank>(bank);
  bankRef.current = bank;
  const trackingRef = useRef<boolean>(tracking);
  trackingRef.current = tracking;
  const maskModeRef = useRef<MaskMode>(maskMode);
  maskModeRef.current = maskMode;
  const dirtyRef = useRef<boolean>(false);
  const fatalRef = useRef<boolean>(false);
  const lastTickRef = useRef<number>(Date.now());

  const showToast = (msg: string) => {
    setStatusNotice(msg);
    window.setTimeout(() => setStatusNotice(prev => (prev === msg ? '' : prev)), 2800);
  };

  // Initial load from %LOCALAPPDATA%\上班鼓励器\workbank.json
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const res = await invoke<LedgerReadResult>('load_ledger');
        if (!mounted) return;
        setLedgerPath(res.path);
        if (res.error) {
          fatalRef.current = true;
          setFatalError(res.error);
          return;
        }
        if (res.content) {
          const parsed = JSON.parse(res.content) as Partial<WorkBank>;
          const merged: WorkBank = {
            version: parsed.version ?? 1,
            settings: { ...defaultSettings(), ...(parsed.settings ?? {}) },
            days: parsed.days ?? {},
          };
          setBank(merged);
          setMaskMode(bankDefaultMaskMode(merged.settings));
          if (typeof merged.settings.petOnTop === 'boolean') {
            void invoke('set_pet_always_on_top', { onTop: merged.settings.petOnTop });
          }
          if (typeof merged.settings.alwaysOnTop === 'boolean') {
            void invoke('set_main_always_on_top', { onTop: merged.settings.alwaysOnTop });
          }
          if (res.from_backup) {
            showToast('主账本已从 .bak 备份安全恢复');
          }
        }
      } catch (err) {
        if (mounted) {
          fatalRef.current = true;
          setFatalError(String(err));
        }
      }
    })();

    const unlistenPromise = listen<string>('workbank:pet-action', event => {
      if (event.payload === 'cycle-mask') {
        setMaskMode(prev => bankNextMaskMode(prev));
      } else if (event.payload === 'toggle-tracking') {
        setTracking(prev => !prev);
      }
    });

    return () => {
      mounted = false;
      void unlistenPromise.then(fn => fn());
    };
  }, []);

  // Periodic save (every 5s if dirty)
  const persistNow = async (snapshot: WorkBank) => {
    if (fatalRef.current) return;
    try {
      await invoke('save_ledger', { content: JSON.stringify(snapshot, null, 2) });
      dirtyRef.current = false;
    } catch (err) {
      showToast(`保存失败：${String(err)}`);
    }
  };

  useEffect(() => {
    const saveTimer = window.setInterval(() => {
      if (dirtyRef.current && !fatalRef.current) {
        void persistNow(bankRef.current);
      }
    }, 5000);
    return () => window.clearInterval(saveTimer);
  }, []);

  // Main 1-second sampling loop using native Rust GetLastInputInfo
  useEffect(() => {
    lastTickRef.current = Date.now();
    const timer = window.setInterval(async () => {
      if (fatalRef.current) return;
      const now = Date.now();
      const dtSec = Math.min(3, Math.max(0, (now - lastTickRef.current) / 1000));
      lastTickRef.current = now;

      let activeNow = false;
      if (trackingRef.current) {
        try {
          const sample = await invoke<InputSample>('get_last_input_sample');
          activeNow = sample.idle_ms < IDLE_LIMIT_MS;
        } catch {
          activeNow = true;
        }
      }
      setIsActive(activeNow);

      const todayKey = bankDate(now);
      let currentBank = bankRef.current;

      if (activeNow && dtSec > 0) {
        const existing = currentBank.days[todayKey];
        let nextDay: DayRecord;
        if (existing) {
          nextDay = { ...existing, activeSeconds: existing.activeSeconds + dtSec };
        } else {
          const snap = bankSnapshotForDate(currentBank.settings, todayKey);
          nextDay = snap
            ? { activeSeconds: dtSec, ...snap }
            : { activeSeconds: dtSec, dayHours: currentBank.settings.dayHours, hourlyRate: 0, unconfigured: true };
        }
        currentBank = {
          ...currentBank,
          days: { ...currentBank.days, [todayKey]: nextDay },
        };
        dirtyRef.current = true;
        setBank(currentBank);

        const remindMin = currentBank.settings.restReminderMinutes ?? 0;
        if (remindMin > 0) {
          setRestSeconds(prev => {
            const next = prev + dtSec;
            if (next >= remindMin * 60) {
              setRestAlert(true);
              return 0;
            }
            return next;
          });
        }
      }

      // Broadcast live snapshot to transparent Pet window
      const day = currentBank.days[todayKey];
      const earned = day ? bankDayAmount(day) : 0;
      const pct = bankProgressPercent(day);
      const overtimeMode = bankIsOvertimeMode(day, activeNow);
      let pose: string = 'character';
      if (!trackingRef.current) pose = 'tired';
      else if (overtimeMode) pose = 'sprint';
      else if (pct >= 100) pose = 'celebrate';
      else if (activeNow) pose = 'working';
      else pose = 'wave';

      void invoke('broadcast_pet_snapshot', {
        payload: {
          moneyText: bankFormatMoney(earned, 2, maskModeRef.current),
          activeText: bankFormatDuration(day?.activeSeconds ?? 0),
          progress: Math.min(100, Math.round(pct)),
          active: activeNow,
          tracking: trackingRef.current,
          overtime: overtimeMode,
          pose,
          skin: currentBank.settings.petSkin ?? 'default',
          miniInfo: currentBank.settings.miniInfo !== false,
          bubble: overtimeMode
            ? '进入加班成长模式，注意休息！'
            : pct >= 100
              ? '今日计划工时已满，太棒了！'
              : '',
        },
      });
    }, 1000);

    return () => window.clearInterval(timer);
  }, []);

  const todayKey = bankDate(Date.now());
  const todayDay: DayRecord = bank.days[todayKey] ?? {
    activeSeconds: 0,
    ...(bankSnapshotForDate(bank.settings, todayKey) ?? {
      calculationMode: bank.settings.calculationMode,
      dayHours: bank.settings.dayHours,
      hourlyRate: bank.settings.salary / Math.max(1, bank.settings.monthHours),
    }),
  };

  const todayEarned = bankDayAmount(todayDay);
  const todayOvertime = bankOvertime(todayDay);
  const todayPct = Math.min(100, bankProgressPercent(todayDay));
  const monthKey = todayKey.substring(0, 7);
  const monthTotals = bankMonth(bank.days, monthKey);
  const totalOvertime = bankTotalOvertimeSeconds(bank.days);
  const growth = bankGrowthProfile(totalOvertime);
  const diligence = bankDiligencePercentile(todayOvertime);
  const compLeaveDays = (totalOvertime / 3600 / Math.max(1, bank.settings.dayHours)).toFixed(2);

  const theme: ThemeMode = bank.settings.theme ?? 'deep';
  const themeClasses =
    theme === 'cream'
      ? {
          root: 'bg-[#f8f5ef] text-[#292524]',
          card: 'bg-white border-[#e7e0d4]',
          sub: 'text-[#78716c]',
          input: 'bg-[#faf7f2] border-[#d6cfc2] text-[#292524]',
          accent: 'text-amber-700',
          btn: 'bg-[#f1ebe0] hover:bg-[#e5dccb] text-[#292524]',
        }
      : theme === 'glass'
        ? {
            root: 'bg-gradient-to-br from-slate-900 via-slate-800 to-indigo-950 text-slate-100',
            card: 'bg-white/10 border-white/15 backdrop-blur',
            sub: 'text-slate-300',
            input: 'bg-slate-900/60 border-white/20 text-slate-100',
            accent: 'text-sky-300',
            btn: 'bg-white/10 hover:bg-white/20 text-slate-100',
          }
        : {
            root: 'bg-[#0b1120] text-slate-100',
            card: 'bg-[#131d33] border-slate-700/60',
            sub: 'text-slate-400',
            input: 'bg-[#0b1120] border-slate-700 text-slate-100',
            accent: 'text-amber-400',
            btn: 'bg-slate-800 hover:bg-slate-700 text-slate-100',
          };

  const updateSettings = (patch: Partial<BankSettings>) => {
    setBank(prev => {
      const next: WorkBank = {
        ...prev,
        settings: { ...prev.settings, ...patch },
      };
      dirtyRef.current = true;
      void persistNow(next);
      return next;
    });
    if (typeof patch.petOnTop === 'boolean') {
      void invoke('set_pet_always_on_top', { onTop: patch.petOnTop });
    }
    if (typeof patch.alwaysOnTop === 'boolean') {
      void invoke('set_main_always_on_top', { onTop: patch.alwaysOnTop });
    }
    if (patch.maskMode) {
      setMaskMode(patch.maskMode);
    }
  };

  const addManualNote = () => {
    const mins = Math.max(0, Math.min(1440, Number(noteMinutes) || 0));
    const trimmed = noteText.trim();
    if (!trimmed) return;
    setBank(prev => {
      const existing = prev.days[todayKey] ?? {
        activeSeconds: 0,
        ...(bankSnapshotForDate(prev.settings, todayKey) ?? {
          dayHours: prev.settings.dayHours,
          hourlyRate: prev.settings.salary / Math.max(1, prev.settings.monthHours),
        }),
        manualOnly: true,
      };
      const entries = [
        ...(existing.manualEntries ?? []),
        {
          id: String(Date.now()),
          time: new Date().toTimeString().slice(0, 5),
          minutes: mins,
          note: trimmed,
        },
      ];
      const next: WorkBank = {
        ...prev,
        days: { ...prev.days, [todayKey]: { ...existing, manualEntries: entries } },
      };
      dirtyRef.current = true;
      void persistNow(next);
      return next;
    });
    setNoteText('');
    showToast('已记入手动备注（不虚增活跃工时与金额）');
  };

  const handleExportCsv = async () => {
    const saved = await invoke<string | null>('export_text_file', {
      defaultName: `工时银行_${todayKey}.csv`,
      filterName: 'CSV 表格',
      extension: 'csv',
      content: bankToCsv(bank.days),
    });
    if (saved) showToast(`已导出 CSV：${saved}`);
  };

  const handleExportJson = async () => {
    const saved = await invoke<string | null>('export_text_file', {
      defaultName: `workbank_backup_${todayKey}.json`,
      filterName: 'JSON 账本备份',
      extension: 'json',
      content: JSON.stringify(bank, null, 2),
    });
    if (saved) showToast(`已导出 JSON：${saved}`);
  };

  const historyKeys = Object.keys(bank.days).sort().reverse().slice(0, 60);

  return (
    <div className={`flex flex-col h-full ${themeClasses.root}`}>
      {/* Header */}
      <header className="px-4 pt-3 pb-2 flex items-center justify-between border-b border-slate-700/40">
        <div className="flex items-center gap-2.5">
          <img
            src={`${PET_SKINS[bank.settings.petSkin ?? 'default'].basePath}/whale-face.png`}
            alt="logo"
            className="w-8 h-8 rounded-lg object-contain bg-sky-500/15 p-0.5"
            onError={e => {
              (e.currentTarget as HTMLImageElement).src = '/assets/whale-face.png';
            }}
          />
          <div>
            <h1 className="text-sm font-bold leading-tight">上班鼓励器 · 工时银行</h1>
            <p className={`text-[11px] ${themeClasses.sub}`}>
              {todayKey} · {tracking ? (isActive ? '键鼠活跃计时中' : '短暂空闲（不计入）') : '已暂停计时'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            title="切换隐私遮罩（完全/尾数/明文）"
            onClick={() => setMaskMode(prev => bankNextMaskMode(prev))}
            className={`p-1.5 rounded-lg text-xs flex items-center gap-1 cursor-pointer ${themeClasses.btn}`}
          >
            {maskMode === 'none' ? <Eye size={14} /> : <EyeOff size={14} />}
            <span>{maskMode === 'full' ? '全遮' : maskMode === 'partial' ? '尾数' : '明文'}</span>
          </button>
          <button
            title={tracking ? '暂停采样' : '继续采样'}
            onClick={() => setTracking(t => !t)}
            className={`p-1.5 rounded-lg cursor-pointer ${themeClasses.btn}`}
          >
            {tracking ? <Pause size={14} /> : <Play size={14} />}
          </button>
        </div>
      </header>

      {/* Fatal storage protection banner */}
      {fatalError && (
        <div className="mx-4 mt-3 p-3 rounded-xl bg-red-900/40 border border-red-500/60 text-xs text-red-200">
          <strong>数据保护已触发：</strong>
          {fatalError}
        </div>
      )}

      {/* Rest reminder banner */}
      {restAlert && (
        <div className="mx-4 mt-3 p-2.5 rounded-xl bg-emerald-900/40 border border-emerald-500/50 text-xs flex items-center justify-between text-emerald-100">
          <span>已连续专注 {bank.settings.restReminderMinutes} 分钟，起来喝口水、远眺 2 分钟吧！</span>
          <button
            onClick={() => setRestAlert(false)}
            className="px-2 py-1 rounded bg-emerald-600/60 hover:bg-emerald-600 text-white cursor-pointer"
          >
            知道了
          </button>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
        {tab === 'today' && (
          <>
            <section className={`rounded-2xl border p-4 ${themeClasses.card}`}>
              <div className="flex items-center justify-between">
                <span className={`text-xs ${themeClasses.sub}`}>今日参考金额（不含加班虚算）</span>
                <span
                  className={`text-[11px] px-2 py-0.5 rounded-full ${
                    isActive && tracking
                      ? 'bg-emerald-500/20 text-emerald-400'
                      : 'bg-slate-500/20 text-slate-400'
                  }`}
                >
                  {isActive && tracking ? '● 活跃中' : '○ 待机'}
                </span>
              </div>
              <div className={`text-3xl font-bold tracking-tight mt-1 tabular-nums ${themeClasses.accent}`}>
                {bankFormatMoney(todayEarned, 4, maskMode)}
              </div>

              <div className="mt-3">
                <div className="flex justify-between text-xs mb-1">
                  <span className={themeClasses.sub}>
                    计划进度（{bankFormatDuration(todayDay.activeSeconds)} / {todayDay.dayHours}h）
                  </span>
                  <span className="font-medium tabular-nums">{todayPct.toFixed(1)}%</span>
                </div>
                <div className="h-2 rounded-full bg-slate-700/40 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-sky-500 to-amber-400 transition-all duration-300"
                    style={{ width: `${todayPct}%` }}
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 mt-4">
                <div className="rounded-xl bg-black/15 p-2.5">
                  <div className={`text-[11px] ${themeClasses.sub}`}>今日加班</div>
                  <div className="text-sm font-semibold tabular-nums mt-0.5">
                    {bankFormatDuration(todayOvertime)}
                  </div>
                </div>
                <div className="rounded-xl bg-black/15 p-2.5">
                  <div className={`text-[11px] ${themeClasses.sub}`}>本月累计参考</div>
                  <div className="text-sm font-semibold tabular-nums mt-0.5">
                    {bankFormatMoney(monthTotals.amount, 2, maskMode)}
                  </div>
                </div>
                <div className="rounded-xl bg-black/15 p-2.5">
                  <div className={`text-[11px] ${themeClasses.sub}`}>成长等级</div>
                  <div className="text-sm font-semibold mt-0.5">
                    Lv.{growth.level} {growth.title}
                  </div>
                </div>
              </div>
            </section>

            {/* Manual Note */}
            <section className={`rounded-2xl border p-3.5 ${themeClasses.card}`}>
              <div className="flex items-center justify-between mb-2">
                <h2 className="text-xs font-semibold">手动补记（会议/外出备注，独立于活跃工时）</h2>
              </div>
              <div className="flex gap-2">
                <input
                  type="number"
                  min={0}
                  max={1440}
                  value={noteMinutes}
                  onChange={e => setNoteMinutes(e.target.value)}
                  className={`w-16 px-2 py-1.5 rounded-lg border text-xs ${themeClasses.input}`}
                  placeholder="分钟"
                />
                <input
                  type="text"
                  value={noteText}
                  onChange={e => setNoteText(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && addManualNote()}
                  className={`flex-1 px-2.5 py-1.5 rounded-lg border text-xs ${themeClasses.input}`}
                  placeholder="如：现场盘点 / 客户访谈"
                />
                <button
                  onClick={addManualNote}
                  className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs flex items-center gap-1 cursor-pointer"
                >
                  <Plus size={13} /> 记一笔
                </button>
              </div>
              {(todayDay.manualEntries?.length ?? 0) > 0 && (
                <ul className="mt-2.5 space-y-1">
                  {todayDay.manualEntries!.map((item, idx) => (
                    <li
                      key={item.id ?? idx}
                      className={`text-xs flex justify-between px-2 py-1 rounded bg-black/10 ${themeClasses.sub}`}
                    >
                      <span>
                        {item.time ? `[${item.time}] ` : ''}
                        {item.note}
                      </span>
                      <span>{item.minutes} 分钟</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <p className={`text-[11px] text-center ${themeClasses.sub}`}>
              * 显示金额为按设置折算的参考值，不是实际工资；加班只记录投入与成长，不虚增金额。
            </p>
          </>
        )}

        {tab === 'growth' && (
          <section className={`rounded-2xl border p-4 space-y-4 ${themeClasses.card}`}>
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs text-amber-400 font-semibold flex items-center gap-1">
                  <Sparkles size={13} /> 工时成长档案
                </div>
                <div className="text-2xl font-bold mt-0.5">
                  Lv.{growth.level} · {growth.title}
                </div>
              </div>
              <div className="text-right">
                <div className={`text-xs ${themeClasses.sub}`}>总成长经验</div>
                <div className="text-lg font-bold tabular-nums">{growth.totalExp.toFixed(1)} EXP</div>
              </div>
            </div>
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className={themeClasses.sub}>
                  距下一级 Lv.{growth.nextLevel}（{growth.nextTitle}）还差 {growth.remainingExp.toFixed(1)} EXP
                </span>
                <span>{growth.percent.toFixed(1)}%</span>
              </div>
              <div className="h-2.5 rounded-full bg-slate-700/40 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-amber-500 to-rose-500"
                  style={{ width: `${growth.percent}%` }}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl bg-black/15 p-3">
                <div className={`text-xs ${themeClasses.sub}`}>累计加班时长</div>
                <div className="text-lg font-bold tabular-nums mt-0.5">
                  {(totalOvertime / 3600).toFixed(2)} 小时
                </div>
                <div className={`text-[11px] mt-0.5 ${themeClasses.sub}`}>折合参考调休 {compLeaveDays} 天</div>
              </div>
              <div className="rounded-xl bg-black/15 p-3">
                <div className={`text-xs ${themeClasses.sub}`}>今日勤奋分位</div>
                <div className="text-lg font-bold tabular-nums mt-0.5">超过 {diligence}% 同行</div>
                <div className={`text-[11px] mt-0.5 ${themeClasses.sub}`}>
                  距下次护眼休息提醒 {Math.max(0, Math.round((bank.settings.restReminderMinutes || 0) * 60 - restSeconds))}s
                </div>
              </div>
            </div>
          </section>
        )}

        {tab === 'history' && (
          <section className={`rounded-2xl border p-4 space-y-3 ${themeClasses.card}`}>
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold">{monthKey} 月度汇总</h2>
                <p className={`text-xs ${themeClasses.sub}`}>
                  记录 {monthTotals.days} 天 · 活跃 {(monthTotals.activeSeconds / 3600).toFixed(1)}h · 加班{' '}
                  {(monthTotals.overtimeSeconds / 3600).toFixed(1)}h
                </p>
              </div>
              <div className="flex gap-1.5">
                <button
                  onClick={handleExportCsv}
                  className={`px-2.5 py-1.5 rounded-lg text-xs flex items-center gap-1 cursor-pointer ${themeClasses.btn}`}
                >
                  <Download size={13} /> CSV
                </button>
                <button
                  onClick={handleExportJson}
                  className={`px-2.5 py-1.5 rounded-lg text-xs flex items-center gap-1 cursor-pointer ${themeClasses.btn}`}
                >
                  <Download size={13} /> JSON
                </button>
              </div>
            </div>

            <div className="max-h-96 overflow-y-auto border border-slate-700/40 rounded-xl">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-slate-900/90 text-slate-400">
                  <tr>
                    <th className="text-left px-3 py-2">日期</th>
                    <th className="text-right px-2 py-2">活跃</th>
                    <th className="text-right px-2 py-2">加班</th>
                    <th className="text-right px-3 py-2">参考金额</th>
                  </tr>
                </thead>
                <tbody>
                  {historyKeys.length === 0 ? (
                    <tr>
                      <td colSpan={4} className={`text-center py-6 ${themeClasses.sub}`}>
                        暂无历史记录
                      </td>
                    </tr>
                  ) : (
                    historyKeys.map(k => {
                      const d = bank.days[k];
                      return (
                        <tr key={k} className="border-t border-slate-700/30">
                          <td className="px-3 py-1.5 font-mono">{k}</td>
                          <td className="px-2 py-1.5 text-right tabular-nums">
                            {(d.activeSeconds / 3600).toFixed(2)}h
                          </td>
                          <td className="px-2 py-1.5 text-right tabular-nums">
                            {(bankOvertime(d) / 3600).toFixed(2)}h
                          </td>
                          <td className="px-3 py-1.5 text-right tabular-nums">
                            {bankFormatMoney(bankDayAmount(d), 2, maskMode)}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {tab === 'settings' && (
          <section className={`rounded-2xl border p-4 space-y-3 text-xs ${themeClasses.card}`}>
            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1">
                <span className={themeClasses.sub}>月薪参考（元）</span>
                <input
                  type="number"
                  value={bank.settings.salary}
                  onChange={e => updateSettings({ salary: Math.max(1, Number(e.target.value) || 1) })}
                  className={`w-full px-2.5 py-1.5 rounded-lg border ${themeClasses.input}`}
                />
              </label>
              <label className="space-y-1">
                <span className={themeClasses.sub}>月计划工时（小时）</span>
                <input
                  type="number"
                  value={bank.settings.monthHours}
                  onChange={e => updateSettings({ monthHours: Math.max(1, Number(e.target.value) || 174) })}
                  className={`w-full px-2.5 py-1.5 rounded-lg border ${themeClasses.input}`}
                />
              </label>
              <label className="space-y-1">
                <span className={themeClasses.sub}>每日计划工时（小时）</span>
                <input
                  type="number"
                  step="0.5"
                  value={bank.settings.dayHours}
                  onChange={e => updateSettings({ dayHours: Math.max(0.5, Number(e.target.value) || 8) })}
                  className={`w-full px-2.5 py-1.5 rounded-lg border ${themeClasses.input}`}
                />
              </label>
              <label className="space-y-1">
                <span className={themeClasses.sub}>护眼休息提醒</span>
                <select
                  value={bank.settings.restReminderMinutes ?? 0}
                  onChange={e => updateSettings({ restReminderMinutes: Number(e.target.value) })}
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
                  onChange={e => updateSettings({ theme: e.target.value as ThemeMode })}
                  className={`w-full px-2.5 py-1.5 rounded-lg border ${themeClasses.input}`}
                >
                  <option value="deep">深海暗色</option>
                  <option value="cream">暖纸护眼</option>
                  <option value="glass">星云通透</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className={themeClasses.sub}>桌宠皮肤</span>
                <select
                  value={bank.settings.petSkin ?? 'default'}
                  onChange={e => updateSettings({ petSkin: e.target.value as PetSkinId })}
                  className={`w-full px-2.5 py-1.5 rounded-lg border ${themeClasses.input}`}
                >
                  {Object.entries(PET_SKINS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="flex flex-wrap gap-3 pt-2">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={petVisible}
                  onChange={e => {
                    setPetVisible(e.target.checked);
                    void invoke('set_pet_visible', { visible: e.target.checked });
                  }}
                />
                <span>显示桌面小鲸宠物</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={bank.settings.petOnTop !== false}
                  onChange={e => updateSettings({ petOnTop: e.target.checked })}
                />
                <span>桌宠置顶</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={bank.settings.miniInfo !== false}
                  onChange={e => updateSettings({ miniInfo: e.target.checked })}
                />
                <span>桌宠底部显示金额条</span>
              </label>
            </div>

            <div className="pt-2 border-t border-slate-700/40 flex items-center justify-between gap-2">
              <span className={`truncate text-[11px] ${themeClasses.sub}`} title={ledgerPath}>
                账本：{ledgerPath || '%LOCALAPPDATA%\\上班鼓励器\\workbank.json'}
              </span>
              <button
                onClick={() => void invoke('open_data_dir')}
                className={`px-2.5 py-1.5 rounded-lg flex items-center gap-1 shrink-0 cursor-pointer ${themeClasses.btn}`}
              >
                <FolderOpen size={13} /> 打开目录
              </button>
            </div>
          </section>
        )}
      </main>

      {/* Toast */}
      {statusNotice && (
        <div className="mx-4 mb-2 px-3 py-1.5 rounded-lg bg-sky-600/90 text-white text-xs text-center">
          {statusNotice}
        </div>
      )}

      {/* Bottom Tab Bar */}
      <nav className="grid grid-cols-4 border-t border-slate-700/40 bg-black/15">
        {(
          [
            ['today', '今日', Activity],
            ['growth', '成长', Award],
            ['history', '历史', Calendar],
            ['settings', '设置', Settings],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`py-2.5 flex flex-col items-center gap-0.5 text-[11px] cursor-pointer transition ${
              tab === id ? themeClasses.accent + ' font-semibold' : themeClasses.sub
            }`}
          >
            <Icon size={15} />
            <span>{label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
};
