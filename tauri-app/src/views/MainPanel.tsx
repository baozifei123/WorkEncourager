import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import {
  Award,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Eye,
  EyeOff,
  FilePlus2,
  Lock,
  Minimize2,
  Pause,
  Pin,
  Play,
  Plus,
  Settings,
  Sparkles,
  Stamp,
  Target,
  Timer,
  Trash2,
  Trophy,
} from 'lucide-react';
import {
  AiHeatLevel,
  AiTokenSnapshot,
  BankSettings,
  DayRecord,
  MaskMode,
  PetSkinId,
  ThemeMode,
  WorkBank,
  bankAchievements,
  bankAiAutoArmor,
  bankAiHeatSensitivity,
  bankAiLeverageRatio,
  bankAiTokenEnabled,
  bankAllSeasons,
  bankCareerProfile,
  bankCompLeaveSummary,
  bankDate,
  bankDayAmount,
  bankDayExp,
  bankDiligencePercentile,
  bankFormatDuration,
  bankFormatMoney,
  bankGoalProgress,
  bankGrowthHistoryContext,
  bankIsOvertimeMode,
  bankIsRestDay,
  bankLockMode,
  bankMaskTimeout,
  bankMonth,
  bankOvertime,
  bankPaydayCountdown,
  bankProgressGlow,
  bankProgressPercent,
  bankResolveEffectiveTheme,
  bankRestReminder,
  bankSeasonProfile,
  bankSnapshotForDate,
  bankThemeAlpha,
  bankTitleStyle,
  bankToCsv,
  bankTotalOvertimeSeconds,
  bankUnlockedGlows,
  bankUsdToCnyRate,
  defaultBank,
  defaultSettings,
} from '../lib/bankCore';
import { AiFuelCard } from '../components/AiFuelCard';
import { GrowthTab } from '../components/GrowthTab';
import { HistoryTab } from '../components/HistoryTab';
import { ReceiptModal } from '../components/ReceiptModal';
import { SettingsTab } from '../components/SettingsTab';
import {
  getProgressBarClass,
  getThemeBackgroundStyle,
  getThemeTokens,
  resolveSkinAvatarSrc,
  resolveSkinPoseSrc,
} from '../components/theme';

interface EngineFrontendState {
  bank: WorkBank;
  ledgerPath: string;
  fromBackup: boolean;
  fatalError: string | null;
  tracking: boolean;
  isActive: boolean;
  isLocked: boolean;
  signedOff: boolean;
  maskMode: MaskMode;
  petVisible: boolean;
  restSeconds: number;
  restAlert: boolean;
  sprintEndsAt: number | null;
  sprintsToday: number;
  aiSnapshot: AiTokenSnapshot | null;
  aiPreviewHeat: string | null;
  goalCelebration: string;
  statusNotice: string;
  statusNoticeSeq: number;
  barSparkleSeq: number;
  openReceiptSeq: number;
  nowMs: number;
}

type TabId = 'today' | 'growth' | 'history' | 'settings';

function formatEndCountdown(endTime: string, tracking: boolean): string {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(endTime || '18:00');
  if (!match) return '计划下班 18:00';
  if (!tracking) return `计划下班 ${endTime}`;
  const now = new Date();
  const target = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    Number(match[1]),
    Number(match[2]),
    0,
    0,
  ).getTime();
  const diffSec = Math.floor((target - now.getTime()) / 1000);
  if (diffSec > 0) return `距下班 ${bankFormatDuration(diffSec)}`;
  return `已过下班 ${bankFormatDuration(-diffSec)}`;
}

function normalizeWorkBank(raw: WorkBank): WorkBank {
  return {
    version: raw.version ?? 1,
    settings: {
      ...defaultSettings(),
      ...(raw.settings ?? {}),
      themeAlpha: bankThemeAlpha(raw.settings),
    },
    days: raw.days ?? {},
    compLeaveEntries: Array.isArray(raw.compLeaveEntries) ? raw.compLeaveEntries : [],
  };
}

export const MainPanel: React.FC = () => {
  const [bank, setBank] = useState<WorkBank>(defaultBank());
  const [tab, setTab] = useState<TabId>('today');
  const [maskMode, setMaskMode] = useState<MaskMode>('partial');
  const [tracking, setTracking] = useState<boolean>(true);
  const [isActive, setIsActive] = useState<boolean>(true);
  const [isLocked, setIsLocked] = useState<boolean>(false);
  const [signedOff, setSignedOff] = useState<boolean>(false);
  const [receiptOpen, setReceiptOpen] = useState<boolean>(false);
  const [fatalError, setFatalError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string>('');
  const [ledgerPath, setLedgerPath] = useState<string>('');
  const [petVisible, setPetVisible] = useState<boolean>(true);
  const [autoLaunch, setAutoLaunch] = useState<boolean>(false);
  const [customPetImage, setCustomPetImage] = useState<string | null>(null);
  const [goalCelebration, setGoalCelebration] = useState<string>('');
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [restSeconds, setRestSeconds] = useState<number>(0);
  const [restAlert, setRestAlert] = useState<boolean>(false);
  const [sprintEndsAt, setSprintEndsAt] = useState<number | null>(null);
  const [sprintsToday, setSprintsToday] = useState<number>(0);
  const [aiSnapshot, setAiSnapshot] = useState<AiTokenSnapshot | null>(null);
  const [aiLoading, setAiLoading] = useState<boolean>(false);
  const [defaultCcSwitchDbPath, setDefaultCcSwitchDbPath] = useState<string>('');

  // Collapsible secondary blocks on Today view
  const [goalsExpanded, setGoalsExpanded] = useState<boolean>(false);
  const [noteComposerOpen, setNoteComposerOpen] = useState<boolean>(false);
  const [aiFuelExpanded, setAiFuelExpanded] = useState<boolean>(false);
  const [onboardingOpen, setOnboardingOpen] = useState<boolean>(false);

  // Manual note input
  const [noteMinutes, setNoteMinutes] = useState<string>('30');
  const [noteText, setNoteText] = useState<string>('');

  const [barSparkle, setBarSparkle] = useState<boolean>(false);
  const barSparkleTimerRef = useRef<number | null>(null);
  const noticeTimerRef = useRef<number | null>(null);
  const lastNoticeSeqRef = useRef<number>(0);
  const lastSparkleSeqRef = useRef<number>(0);
  const lastReceiptSeqRef = useRef<number>(0);
  const hydratedRef = useRef<boolean>(false);
  const mainScrollRef = useRef<HTMLElement | null>(null);

  const showToast = useCallback((msg: string) => {
    if (!msg) return;
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    setStatusNotice(msg);
    noticeTimerRef.current = window.setTimeout(() => {
      setStatusNotice(prev => (prev === msg ? '' : prev));
      noticeTimerRef.current = null;
    }, 3200);
  }, []);

  const triggerBarSparkle = useCallback(() => {
    if (barSparkleTimerRef.current) window.clearTimeout(barSparkleTimerRef.current);
    setBarSparkle(true);
    barSparkleTimerRef.current = window.setTimeout(() => {
      setBarSparkle(false);
      barSparkleTimerRef.current = null;
    }, 2200);
  }, []);

  const applyEngineState = useCallback(
    (s: EngineFrontendState) => {
      setBank(normalizeWorkBank(s.bank));
      setLedgerPath(s.ledgerPath);
      setFatalError(s.fatalError);
      setTracking(s.tracking);
      setIsActive(s.isActive);
      setIsLocked(s.isLocked);
      setSignedOff(s.signedOff);
      setMaskMode(s.maskMode);
      setPetVisible(s.petVisible);
      setRestSeconds(s.restSeconds);
      setRestAlert(s.restAlert);
      setSprintEndsAt(s.sprintEndsAt);
      setSprintsToday(s.sprintsToday);
      setAiSnapshot(s.aiSnapshot);
      setGoalCelebration(s.goalCelebration || '');
      setNowMs(s.nowMs || Date.now());

      if (!hydratedRef.current) {
        hydratedRef.current = true;
        lastNoticeSeqRef.current = s.statusNoticeSeq;
        lastSparkleSeqRef.current = s.barSparkleSeq;
        lastReceiptSeqRef.current = s.openReceiptSeq;
        if (
          !s.bank.settings.onboardingDismissed &&
          Object.keys(s.bank.days || {}).length === 0 &&
          s.bank.settings.salary === 15000
        ) {
          setOnboardingOpen(true);
        }
        if (s.fromBackup && s.statusNotice) {
          showToast(s.statusNotice);
        }
        return;
      }
      if (s.bank.settings.onboardingDismissed) {
        setOnboardingOpen(false);
      }

      if (s.statusNoticeSeq > lastNoticeSeqRef.current) {
        lastNoticeSeqRef.current = s.statusNoticeSeq;
        if (s.statusNotice) showToast(s.statusNotice);
      }
      if (s.barSparkleSeq > lastSparkleSeqRef.current) {
        lastSparkleSeqRef.current = s.barSparkleSeq;
        triggerBarSparkle();
      }
      if (s.openReceiptSeq > lastReceiptSeqRef.current) {
        lastReceiptSeqRef.current = s.openReceiptSeq;
        setReceiptOpen(true);
      }
    },
    [showToast, triggerBarSparkle],
  );

  // Hydrate immediately from Rust authoritative engine + listen for 1s live updates while open
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const state = await invoke<EngineFrontendState>('get_engine_state');
        if (mounted) applyEngineState(state);
      } catch (err) {
        if (mounted) setFatalError(String(err));
      }
      try {
        const img = await invoke<string | null>('get_custom_pet_image');
        if (mounted && img) setCustomPetImage(img);
      } catch {
        // ignore
      }
      try {
        const enabled = await invoke<boolean>('get_auto_launch');
        if (mounted) setAutoLaunch(Boolean(enabled));
      } catch {
        // ignore
      }
      try {
        const defDb = await invoke<string>('get_default_cc_switch_db_path');
        if (mounted && defDb) setDefaultCcSwitchDbPath(defDb);
      } catch {
        // ignore
      }
    })();

    const unlistenPromise = listen<EngineFrontendState>('workbank:engine-state', event => {
      if (mounted && event.payload) {
        applyEngineState(event.payload);
      }
    });

    return () => {
      mounted = false;
      void unlistenPromise.then(fn => fn());
    };
  }, [applyEngineState]);

  const dispatchAction = useCallback(
    async (action: string, payload?: Record<string, unknown>) => {
      try {
        const next = await invoke<EngineFrontendState>('engine_action', {
          action,
          payload: payload ?? null,
        });
        applyEngineState(next);
      } catch (err) {
        showToast(`操作失败：${String(err)}`);
      }
    },
    [applyEngineState, showToast],
  );

  const updateSettings = useCallback(
    (patch: Partial<BankSettings>) => {
      void invoke<EngineFrontendState>('update_settings_patch', { patch })
        .then(next => applyEngineState(next))
        .catch(err => showToast(`保存设置失败：${String(err)}`));
    },
    [applyEngineState, showToast],
  );

  useEffect(() => {
    if (mainScrollRef.current) {
      mainScrollRef.current.scrollTop = 0;
    }
  }, [tab]);

  // Global keyboard shortcuts (Ctrl+1..4 switch tabs, Ctrl+M cycle mask, Esc collapse drawers)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && !e.altKey && !e.shiftKey) {
        if (e.key === '1') {
          e.preventDefault();
          setTab('today');
        } else if (e.key === '2') {
          e.preventDefault();
          setTab('growth');
        } else if (e.key === '3') {
          e.preventDefault();
          setTab('history');
        } else if (e.key === '4') {
          e.preventDefault();
          setTab('settings');
        } else if (e.key.toLowerCase() === 'm') {
          e.preventDefault();
          void dispatchAction('cycle-mask');
        }
      } else if (e.key === 'Escape' && !receiptOpen) {
        setGoalsExpanded(false);
        setNoteComposerOpen(false);
        setAiFuelExpanded(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [receiptOpen, dispatchAction]);

  const aiTokenEnabled = bankAiTokenEnabled(bank.settings);
  const aiHeatSensitivity = bankAiHeatSensitivity(bank.settings);
  const ccSwitchDbPath = (bank.settings.ccSwitchDbPath || '').trim();
  const usdToCnyRate = bankUsdToCnyRate(bank.settings);

  const refreshAiSnapshot = useCallback(async () => {
    setAiLoading(true);
    try {
      await dispatchAction('refresh-ai');
    } finally {
      setAiLoading(false);
    }
  }, [dispatchAction]);

  const todayKey = bankDate(nowMs);
  const todayDay: DayRecord = useMemo(() => {
    const existing = bank.days[todayKey];
    if (existing) return existing;
    const snap = bankSnapshotForDate(bank.settings, todayKey);
    if (snap) return { activeSeconds: 0, ...snap };
    return {
      activeSeconds: 0,
      calculationMode: bank.settings.calculationMode,
      dayHours: bank.settings.calculationMode === 'days' ? 0 : bank.settings.dayHours,
      hourlyRate:
        bank.settings.calculationMode === 'days'
          ? 0
          : bank.settings.salary / Math.max(1, bank.settings.monthHours),
      unconfigured: bank.settings.calculationMode === 'days',
    };
  }, [bank.days, bank.settings, todayKey]);

  const todayEarned = bankDayAmount(todayDay);
  const todayOvertime = bankOvertime(todayDay);
  const todayPct = Math.min(100, bankProgressPercent(todayDay));
  const monthKey = todayKey.substring(0, 7);
  const monthTotals = useMemo(() => bankMonth(bank.days, monthKey), [bank.days, monthKey]);
  const totalOvertime = useMemo(() => bankTotalOvertimeSeconds(bank.days), [bank.days]);
  const titleStyle = bankTitleStyle(bank.settings);
  const progressGlow = bankProgressGlow(bank.settings);
  const career = useMemo(() => bankCareerProfile(bank.days, titleStyle), [bank.days, titleStyle]);
  const allSeasons = useMemo(() => bankAllSeasons(bank.days, monthKey), [bank.days, monthKey]);
  const currentSeason =
    allSeasons.find(s => s.month === monthKey) ?? bankSeasonProfile(bank.days, monthKey);
  const pastSeasons = useMemo(
    () => allSeasons.filter(s => s.month !== monthKey),
    [allSeasons, monthKey],
  );
  const unlockedGlows = useMemo(
    () => bankUnlockedGlows(career.level, allSeasons),
    [career.level, allSeasons],
  );
  const achievements = useMemo(
    () => bankAchievements(bank.days, bank.settings, career, allSeasons),
    [bank.days, bank.settings, career, allSeasons],
  );
  const diligence = bankDiligencePercentile(todayOvertime);
  const growthHistory = useMemo(
    () => bankGrowthHistoryContext(bank.days, todayKey, todayOvertime),
    [bank.days, todayKey, todayOvertime],
  );
  const goalProgress = useMemo(
    () => bankGoalProgress(todayEarned, bank.settings.customGoals),
    [todayEarned, bank.settings.customGoals],
  );
  const compLeaveSummary = useMemo(
    () => bankCompLeaveSummary(totalOvertime, bank.settings.dayHours, bank.compLeaveEntries),
    [totalOvertime, bank.settings.dayHours, bank.compLeaveEntries],
  );
  const paydayInfo = useMemo(
    () => bankPaydayCountdown(todayKey, bank.settings.paydayDay),
    [todayKey, bank.settings.paydayDay],
  );

  const theme: ThemeMode = bankResolveEffectiveTheme(bank.settings, nowMs);
  const themeClasses = getThemeTokens(theme);
  const themeAlpha = bankThemeAlpha(bank.settings)[theme];

  const handleToggleTracking = () => {
    void dispatchAction('toggle-tracking');
  };

  const handleSignOff = () => {
    void dispatchAction('sign-off');
  };

  const addManualNote = () => {
    const mins = Math.max(0, Math.min(1440, Number(noteMinutes) || 0));
    const trimmed = noteText.trim();
    if (!trimmed) return;
    void dispatchAction('add-manual-note', { minutes: mins, note: trimmed });
    setNoteText('');
    setNoteComposerOpen(false);
  };

  const removeManualNote = (noteId: string | undefined, idx: number) => {
    void dispatchAction('remove-manual-note', { id: noteId ?? null, idx });
  };

  const handleExportCsv = async () => {
    try {
      const saved = await invoke<string | null>('export_text_file', {
        defaultName: `鲸脉工时账本_${todayKey}.csv`,
        filterName: 'CSV 表格',
        extension: 'csv',
        content: bankToCsv(bank.days),
      });
      if (saved) showToast(`已导出 CSV：${saved}`);
    } catch (err) {
      showToast(`导出 CSV 失败：${String(err)}`);
    }
  };

  const handleExportJson = async () => {
    try {
      const saved = await invoke<string | null>('export_text_file', {
        defaultName: `workbank_backup_${todayKey}.json`,
        filterName: 'JSON 账本备份',
        extension: 'json',
        content: JSON.stringify(bank, null, 2),
      });
      if (saved) showToast(`已导出 JSON：${saved}`);
    } catch (err) {
      showToast(`导出 JSON 失败：${String(err)}`);
    }
  };

  const handleToggleAutoLaunch = async (enabled: boolean) => {
    try {
      const actual = await invoke<boolean>('set_auto_launch', { enabled });
      setAutoLaunch(actual);
      updateSettings({ autoLaunch: actual });
      showToast(actual ? '已开启开机自启' : '已关闭开机自启');
    } catch (err) {
      showToast(`开机自启设置失败：${String(err)}`);
    }
  };

  const handleImportCustomPetImage = async () => {
    try {
      const dataUrl = await invoke<string | null>('import_custom_pet_image');
      if (dataUrl) {
        setCustomPetImage(dataUrl);
        showToast('已导入自定义桌宠图片并应用');
      }
    } catch (err) {
      showToast(`导入图片失败：${String(err)}`);
    }
  };

  const handleClearCustomPetImage = async () => {
    try {
      await invoke('clear_custom_pet_image');
      setCustomPetImage(null);
      showToast('已清除自定义桌宠图片');
    } catch (err) {
      showToast(`清除图片失败：${String(err)}`);
    }
  };

  const handleImportLedger = async (mode: 'merge' | 'replace') => {
    try {
      const raw = await invoke<string | null>('pick_import_ledger_file');
      if (!raw) return;
      await dispatchAction('import-ledger', { mode, raw });
    } catch (err) {
      showToast(`导入账本失败：${String(err)}`);
    }
  };

  const handleAddCompLeave = (days: number, note: string) => {
    void dispatchAction('add-comp-leave', { days, note });
  };

  const handleRemoveCompLeave = (id: string) => {
    void dispatchAction('remove-comp-leave', { id });
  };

  const handlePickCcSwitchDbPath = async () => {
    try {
      const picked = await invoke<string | null>('pick_cc_switch_db_file');
      if (picked) {
        updateSettings({ ccSwitchDbPath: picked });
        showToast('已更新 CC-Switch 数据库路径');
      }
    } catch (err) {
      showToast(`选择数据库失败：${String(err)}`);
    }
  };

  const handlePreviewAiHeat = (level: Extract<AiHeatLevel, 'sprint' | 'overheat'>) => {
    void dispatchAction(`preview-ai-heat:${level}`);
  };

  const startFocusSprint = (mins: number) => {
    void dispatchAction(mins === 45 ? 'start-sprint-45' : 'start-sprint-25');
  };

  const receiptPetSpriteSrc = useMemo(() => {
    const baseSkin: PetSkinId = bank.settings.petSkin ?? 'default';
    if (baseSkin === 'custom' && customPetImage) return customPetImage;
    const aiUsed = aiTokenEnabled && aiSnapshot?.available && aiSnapshot.today.totalTokens > 0;
    const useArmor =
      aiUsed &&
      bankAiAutoArmor(bank.settings) &&
      (baseSkin === 'default' || baseSkin === 'warm-assistant' || baseSkin === 'armored-whale');
    const chosenSkin: PetSkinId = useArmor ? 'cyber-whale' : baseSkin;
    return resolveSkinPoseSrc(chosenSkin, 'celebrate', customPetImage);
  }, [bank.settings, customPetImage, aiTokenEnabled, aiSnapshot]);

  const receiptAiHeadline = useMemo(() => {
    if (!aiTokenEnabled || !aiSnapshot?.available || aiSnapshot.today.totalTokens <= 0) return '';
    const topModel = aiSnapshot.topModels[0]?.name;
    const lev = bankAiLeverageRatio(aiSnapshot.today.costUsd, todayEarned, usdToCnyRate);
    if (maskMode === 'full') {
      return topModel ? `今日 AI 主力：${topModel}` : '今日已启用 AI 算力协同';
    }
    const parts: string[] = [];
    if (lev !== null) parts.push(`今日算力杠杆 ${lev.toFixed(1)}×`);
    if (topModel) parts.push(`主力 ${topModel}`);
    return parts.join(' · ');
  }, [aiTokenEnabled, aiSnapshot, todayEarned, usdToCnyRate, maskMode]);

  const activeSkin = bank.settings.petSkin ?? 'default';
  const headerAvatar = resolveSkinAvatarSrc(activeSkin, customPetImage);

  const statusPill =
    isLocked && bankLockMode(bank.settings) !== 'off'
      ? { label: '锁屏暂停', cls: themeClasses.dangerPill, dot: 'bg-rose-500' }
      : !tracking
        ? {
            label: signedOff ? '今日已收工' : '计时暂停',
            cls: signedOff
              ? `${themeClasses.stampBorder} ${themeClasses.stampText}`
              : themeClasses.neutralPill,
            dot: signedOff ? 'bg-[#b5372b]' : 'bg-slate-400',
          }
        : isActive
          ? { label: '活跃计时中', cls: themeClasses.positivePill, dot: 'bg-emerald-500' }
          : { label: '短暂空闲', cls: themeClasses.warnPill, dot: 'bg-amber-500' };

  const etaNextGoalText = useMemo(() => {
    if (!goalProgress.nextGoal || todayDay.hourlyRate <= 0) return '';
    const mins = Math.max(
      1,
      Math.ceil((goalProgress.remainingToNext / todayDay.hourlyRate) * 60),
    );
    return mins >= 60 ? `${Math.floor(mins / 60)}h${mins % 60}m` : `${mins}分钟`;
  }, [goalProgress.nextGoal, goalProgress.remainingToNext, todayDay.hourlyRate]);

  const motionEnabled = bank.settings.motion !== false;
  const overtimeModeNow = bankIsOvertimeMode(todayDay, isActive && tracking);
  const todayExpNow = bankDayExp(todayDay).totalExp;
  const mainBarActive = tracking && isActive && !(isLocked && bankLockMode(bank.settings) !== 'off');
  const countdownText = formatEndCountdown(bank.settings.endTime, tracking);
  const manualEntries = todayDay.manualEntries ?? [];
  const normalProgressClass = getProgressBarClass(progressGlow, false, themeClasses.isLight, theme);
  const overtimeProgressClass = getProgressBarClass(progressGlow, true, themeClasses.isLight, theme);
  const formattedHeroMoney = bankFormatMoney(todayEarned, 4, maskMode);
  const heroMoneyParts = useMemo(() => {
    const m = /^(¥)\s+(.+\.\d{2})(\d{2})$/.exec(formattedHeroMoney);
    if (m) return { symbol: m[1], main: m[2], micro: m[3] };
    const masked = /^(¥)\s+(.+)$/.exec(formattedHeroMoney);
    if (masked) return { symbol: masked[1], main: masked[2], micro: '' };
    return { symbol: '', main: formattedHeroMoney, micro: '' };
  }, [formattedHeroMoney]);

  return (
    <div className="w-full h-full bg-transparent">
      <div
        data-theme={theme}
        className={`relative flex flex-col h-full rounded-[18px] border overflow-hidden transition-colors paper-grain ${
          themeClasses.isLight ? 'paper-grain-light' : ''
        } ${themeClasses.root} ${themeClasses.shellBorder}`}
        style={getThemeBackgroundStyle(theme, themeAlpha)}
      >
        {/* Single-Row Frameless Draggable Header */}
        <header
          className={`relative z-10 px-3.5 py-2.5 flex items-center justify-between gap-2 border-b ${themeClasses.border}`}
        >
          <div
            data-tauri-drag-region
            className="flex items-center gap-2.5 min-w-0 flex-1 cursor-grab active:cursor-grabbing"
          >
            <div
              data-tauri-drag-region
              className={`w-8 h-8 rounded-xl overflow-hidden border shrink-0 flex items-center justify-center ${themeClasses.border} ${themeClasses.subtleBg}`}
            >
              <img
                data-tauri-drag-region
                src={headerAvatar.src}
                alt="工时小鲸"
                draggable={false}
                className={
                  headerAvatar.cropTop
                    ? 'w-full h-full object-cover object-top scale-125 translate-y-0.5'
                    : 'w-full h-full object-contain p-0.5'
                }
                onError={e => {
                  (e.currentTarget as HTMLImageElement).src = '/assets/whale-character.webp';
                }}
              />
            </div>
            <div data-tauri-drag-region className="min-w-0">
              <div data-tauri-drag-region className="flex items-center gap-1.5">
                <h1
                  data-tauri-drag-region
                  className="text-[13px] font-bold tracking-wide leading-tight truncate"
                >
                  鲸脉
                </h1>
                {paydayInfo.enabled ? (
                  <span
                    data-tauri-drag-region
                    className={`px-1.5 py-0.5 rounded text-[9px] font-medium shrink-0 border ${
                      paydayInfo.isPayday ? themeClasses.accentSoft : themeClasses.neutralPill
                    }`}
                  >
                    {paydayInfo.label}
                  </span>
                ) : (
                  <span
                    data-tauri-drag-region
                    className={`font-ledger-mono text-[9px] tracking-[0.14em] uppercase ${themeClasses.muted}`}
                  >
                    WHALE PULSE
                  </span>
                )}
              </div>
              <p
                data-tauri-drag-region
                className={`font-ledger-mono text-[10px] leading-tight mt-0.5 truncate ${themeClasses.sub}`}
              >
                {todayKey} · {countdownText}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              title="切换隐私遮罩（全遮 / 尾数 / 明文）"
              onClick={() => void dispatchAction('cycle-mask')}
              className={`px-2 py-1.5 rounded-lg text-[11px] flex items-center gap-1 cursor-pointer transition ${themeClasses.btn}`}
            >
              {maskMode === 'none' ? <Eye size={12} /> : <EyeOff size={12} />}
              <span>{maskMode === 'full' ? '全遮' : maskMode === 'partial' ? '尾数' : '明文'}</span>
            </button>
            <button
              type="button"
              title={tracking ? '暂停采样' : '开始采样'}
              onClick={handleToggleTracking}
              className={`p-1.5 rounded-lg cursor-pointer transition ${
                tracking
                  ? 'bg-emerald-600/90 hover:bg-emerald-500 text-white'
                  : 'bg-amber-600/90 hover:bg-amber-500 text-white'
              }`}
            >
              {tracking ? <Pause size={13} /> : <Play size={13} />}
            </button>
            <button
              type="button"
              title={bank.settings.alwaysOnTop ? '取消置顶窗口' : '置顶窗口'}
              onClick={() => updateSettings({ alwaysOnTop: !bank.settings.alwaysOnTop })}
              className={`p-1.5 rounded-lg cursor-pointer transition ${
                bank.settings.alwaysOnTop ? themeClasses.btnActive : themeClasses.btn
              }`}
            >
              <Pin size={13} />
            </button>
            <button
              type="button"
              title="收起到桌面小鲸（释放主面板内存）"
              onClick={() => void invoke('hide_main_window').catch(() => {})}
              className={`p-1.5 rounded-lg cursor-pointer transition ${themeClasses.btn}`}
            >
              <Minimize2 size={13} />
            </button>
          </div>
        </header>

        {/* Contextual Alert Banners */}
        {fatalError && (
          <div className={`relative z-10 mx-3.5 mt-2.5 px-3 py-2 rounded-xl border text-xs ${themeClasses.dangerPill}`}>
            <strong>数据保护已触发：</strong>
            {fatalError}
          </div>
        )}

        {restAlert && (
          <div
            className={`relative z-10 mx-3.5 mt-2.5 px-3 py-2 rounded-xl border text-xs flex items-center justify-between gap-2 ${themeClasses.positivePill}`}
          >
            <span>
              已连续专注 {bank.settings.restReminderMinutes} 分钟，起来喝口水、远眺 2 分钟吧。
            </span>
            <button
              type="button"
              onClick={() => void dispatchAction('rest-ack')}
              className={`px-2 py-0.5 rounded-md text-[11px] font-medium cursor-pointer shrink-0 ${themeClasses.primaryBtn}`}
            >
              知道了
            </button>
          </div>
        )}

        {goalCelebration && (
          <div
            className={`relative z-10 mx-3.5 mt-2.5 px-3 py-2 rounded-xl border text-xs flex items-center justify-between gap-2 ${themeClasses.accentSoft}`}
          >
            <span className="flex items-center gap-1.5 font-medium">
              <Trophy size={13} className="shrink-0" />
              {goalCelebration}
            </span>
            <button
              type="button"
              onClick={() => setGoalCelebration('')}
              className="text-[11px] opacity-75 hover:opacity-100 cursor-pointer shrink-0"
            >
              关闭
            </button>
          </div>
        )}

        {/* Main Content Area */}
        <main ref={mainScrollRef} className="relative z-10 flex-1 overflow-y-auto px-3.5 py-3 space-y-2.5">
          {tab === 'today' && (
            <>
              {onboardingOpen && !bank.settings.onboardingDismissed && (
                  <section className={`rounded-2xl border p-3.5 space-y-2.5 text-xs ${themeClasses.card}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className={`font-ledger-mono text-[9px] tracking-[0.14em] uppercase ${themeClasses.accentText}`}>
                          QUICK SETUP · 15S ONBOARDING
                        </div>
                        <h3 className="font-semibold text-[13px] mt-0.5">欢迎使用鲸脉！3 步完成初始配置</h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setOnboardingOpen(false);
                          updateSettings({ onboardingDismissed: true });
                          showToast('已跳过引导，随时可在「设置」页调整');
                        }}
                        className={`text-[10px] px-2 py-0.5 rounded-md cursor-pointer shrink-0 transition ${themeClasses.btn}`}
                      >
                        跳过
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <label className="space-y-1">
                        <span className={`text-[10px] ${themeClasses.sub}`}>① 税后参考月薪（元）</span>
                        <input
                          type="number"
                          min={100}
                          step={500}
                          defaultValue={bank.settings.salary}
                          onBlur={e => {
                            const val = Math.max(100, Number(e.target.value) || 15000);
                            updateSettings({ salary: val });
                          }}
                          className={`w-full px-2 py-1 rounded-lg border font-ledger-mono text-xs ${themeClasses.input}`}
                        />
                      </label>
                      <label className="space-y-1">
                        <span className={`text-[10px] ${themeClasses.sub}`}>核算方式</span>
                        <select
                          value={bank.settings.calculationMode}
                          onChange={e =>
                            updateSettings({
                              calculationMode: e.target.value as 'hours' | 'days',
                            })
                          }
                          className={`w-full px-2 py-1 rounded-lg border text-xs ${themeClasses.input}`}
                        >
                          <option value="hours">按月工时（默认 174h）</option>
                          <option value="days">按日历计薪日（自动推算）</option>
                        </select>
                      </label>
                    </div>

                    <div className="space-y-1">
                      <span className={`text-[10px] block ${themeClasses.sub}`}>② 桌宠皮肤与主题</span>
                      <div className="flex flex-wrap gap-1">
                        {(
                          [
                            ['default', '默认小鲸'],
                            ['warm-assistant', '暖色'],
                            ['armored-whale', '紫翼'],
                            ['cyber-whale', '星核'],
                            ['mecha-whale', '重装'],
                          ] as const
                        ).map(([sId, label]) => (
                          <button
                            key={sId}
                            type="button"
                            onClick={() => updateSettings({ petSkin: sId })}
                            className={`px-2 py-1 rounded-lg text-[10px] cursor-pointer transition ${
                              activeSkin === sId ? themeClasses.btnActive : themeClasses.btn
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <span className={`text-[10px] block ${themeClasses.sub}`}>纸张主题</span>
                        <div className="grid grid-cols-3 gap-1">
                          {(
                            [
                              ['deep', '深海'],
                              ['cream', '围裙纸'],
                              ['glass', '海雾'],
                            ] as const
                          ).map(([tId, label]) => (
                            <button
                              key={tId}
                              type="button"
                              onClick={() => updateSettings({ theme: tId, autoThemeByTime: false })}
                              className={`py-1 rounded-lg text-[10px] cursor-pointer transition ${
                                theme === tId ? themeClasses.btnActive : themeClasses.btn
                              }`}
                            >
                              {label}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="space-y-1">
                        <span className={`text-[10px] block ${themeClasses.sub}`}>③ 默认隐私遮罩</span>
                        <div className="grid grid-cols-3 gap-1">
                          {(
                            [
                              ['partial', '半遮'],
                              ['full', '全遮'],
                              ['none', '明文'],
                            ] as const
                          ).map(([mId, label]) => (
                            <button
                              key={mId}
                              type="button"
                              onClick={() =>
                                updateSettings({
                                  maskMode: mId,
                                  maskByDefault: mId !== 'none',
                                })
                              }
                              className={`py-1 rounded-lg text-[10px] cursor-pointer transition ${
                                maskMode === mId ? themeClasses.btnActive : themeClasses.btn
                              }`}
                            >
                              {label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <span className={`text-[10px] ${themeClasses.muted}`}>
                        纯本地离线保存，绝不联网上传；更多选项见「设置」页
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setOnboardingOpen(false);
                          updateSettings({ onboardingDismissed: true });
                          showToast('初始配置已完成，祝今天工作顺心！');
                        }}
                        className={`px-3 py-1 rounded-lg text-[11px] font-medium cursor-pointer shrink-0 transition ${themeClasses.primaryBtn}`}
                      >
                        完成配置
                      </button>
                    </div>
                  </section>
                )}

              {todayDay.unconfigured && (
                <div
                  className={`px-3 py-2.5 rounded-xl border text-xs flex items-center justify-between gap-2 ${themeClasses.warnPill}`}
                >
                  <span>计薪日模式：本月（{monthKey}）尚未配置计薪天数。</span>
                  <button
                    type="button"
                    onClick={() => setTab('settings')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] shrink-0 cursor-pointer ${themeClasses.primaryBtn}`}
                  >
                    去设置
                  </button>
                </div>
              )}

              {/* Hero Time Bank Ledger Card */}
              <section className={`rounded-2xl border p-4 ${themeClasses.heroCard}`}>
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`font-ledger-mono text-[10px] tracking-[0.16em] uppercase ${themeClasses.muted}`}
                  >
                    {bankIsRestDay(todayDay) ? 'REST DAY · OVERTIME ONLY' : 'DAILY LEDGER · ESTIMATE'}
                  </span>
                  <span
                    className={`text-[10px] px-2 py-0.5 rounded-full border font-medium flex items-center gap-1.5 ${statusPill.cls}`}
                  >
                    {isLocked && bankLockMode(bank.settings) !== 'off' ? (
                      <Lock size={10} />
                    ) : (
                      <span className={`w-1.5 h-1.5 rounded-full ${statusPill.dot}`} />
                    )}
                    {statusPill.label}
                  </span>
                </div>

                {/* Hero Amount Readout */}
                <div className="mt-2 flex items-baseline justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => void dispatchAction('cycle-mask')}
                    title="点击切换隐私遮罩（快捷键 Ctrl+M）"
                    className={`text-left font-ledger-num leading-none font-bold tracking-tight cursor-pointer transition-opacity hover:opacity-85 flex items-baseline ${themeClasses.accent}`}
                  >
                    {heroMoneyParts.symbol && (
                      <span className="text-[22px] opacity-75 mr-1 font-semibold">
                        {heroMoneyParts.symbol}
                      </span>
                    )}
                    <span className="text-[34px]">{heroMoneyParts.main}</span>
                    {heroMoneyParts.micro && (
                      <span className="text-[19px] opacity-55 font-semibold">
                        {heroMoneyParts.micro}
                      </span>
                    )}
                  </button>
                  <span className={`text-[10px] shrink-0 ${themeClasses.muted}`}>
                    {bankIsRestDay(todayDay)
                      ? '休息日仅计成长'
                      : bankMaskTimeout(bank.settings) > 0 && maskMode === 'none'
                        ? `${bankMaskTimeout(bank.settings)}s后重遮`
                        : '点金额切遮罩'}
                  </span>
                </div>

                {/* Planned Hours Rail */}
                <div className="mt-3.5">
                  <div className="flex items-center justify-between text-[11px] mb-1.5">
                    <span className={themeClasses.sub}>
                      今日工时{' '}
                      <span className="font-ledger-mono font-medium">
                        {bankFormatDuration(todayDay.activeSeconds)}
                      </span>{' '}
                      / {todayDay.dayHours}h
                    </span>
                    <span className="font-ledger-mono font-semibold">{todayPct.toFixed(1)}%</span>
                  </div>
                  <div
                    className={`relative h-2.5 rounded-full overflow-hidden ${themeClasses.trackBg} ${
                      barSparkle && motionEnabled ? 'progress-sparkle' : ''
                    }`}
                  >
                    {[25, 50, 75].map(mark => {
                      const passed = todayPct >= mark;
                      return (
                        <span
                          key={mark}
                          className={`pointer-events-none absolute top-[1px] bottom-[1px] w-[1px] z-10 transition-colors ${
                            passed
                              ? themeClasses.isLight
                                ? 'bg-[#fffaf0]/80'
                                : 'bg-white/60'
                              : themeClasses.isLight
                                ? 'bg-[#8a7254]/30'
                                : 'bg-white/18'
                          }`}
                          style={{ left: `${mark}%` }}
                        />
                      );
                    })}
                    <div
                      className={`relative h-full rounded-full transition-all duration-500 ${
                        overtimeModeNow
                          ? overtimeProgressClass
                          : mainBarActive
                            ? normalProgressClass
                            : themeClasses.barIdle
                      } ${motionEnabled && mainBarActive ? 'progress-shimmer' : ''} ${
                        motionEnabled && overtimeModeNow && mainBarActive
                          ? 'progress-overtime-pulse'
                          : ''
                      }`}
                      style={{ width: `${todayPct}%` }}
                    >
                      {mainBarActive && todayPct > 2 && todayPct < 99.5 && (
                        <span className="pointer-events-none absolute right-0 top-0 bottom-0 w-3 rounded-r-full bg-gradient-to-l from-white/75 via-white/30 to-transparent" />
                      )}
                    </div>
                  </div>
                </div>

                {/* Live Overtime Growth Strip */}
                {overtimeModeNow && (
                  <div className={`mt-3 rounded-xl border p-2.5 space-y-1.5 ${themeClasses.accentSoft}`}>
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-semibold flex items-center gap-1 truncate">
                        <Sparkles size={12} className="shrink-0" />
                        <span className="truncate">
                          加班成长 · Lv.{career.level} {career.title} · {currentSeason.tier.name}
                        </span>
                      </span>
                      <span className="font-ledger-mono font-bold shrink-0">
                        +{todayExpNow.toFixed(2)} EXP
                      </span>
                    </div>
                    <div className={`relative h-2 rounded-full overflow-hidden ${themeClasses.trackBg}`}>
                      {[25, 50, 75].map(mark => {
                        const passed = career.percent >= mark;
                        return (
                          <span
                            key={mark}
                            className={`pointer-events-none absolute top-[1px] bottom-[1px] w-[1px] z-10 ${
                              passed
                                ? themeClasses.isLight
                                  ? 'bg-[#fffaf0]/80'
                                  : 'bg-white/60'
                                : themeClasses.isLight
                                  ? 'bg-[#8a7254]/28'
                                  : 'bg-white/18'
                            }`}
                            style={{ left: `${mark}%` }}
                          />
                        );
                      })}
                      <div
                        className={`relative h-full rounded-full transition-all duration-500 ${overtimeProgressClass} ${
                          motionEnabled && mainBarActive ? 'progress-shimmer progress-overtime-pulse' : ''
                        }`}
                        style={{ width: `${Math.max(3, career.percent)}%` }}
                      >
                        {mainBarActive && career.percent > 3 && career.percent < 99.5 && (
                          <span className="pointer-events-none absolute right-0 top-0 bottom-0 w-2.5 rounded-r-full bg-gradient-to-l from-white/75 via-white/30 to-transparent" />
                        )}
                      </div>
                    </div>
                    <div className="flex items-center justify-between text-[10px] opacity-90">
                      <span>
                        距 Lv.{career.nextLevel} 差 {career.remainingExp.toFixed(1)} EXP · 超{' '}
                        <strong>{diligence}%</strong> 同行
                        {growthHistory.beatsMonthRecord ? ' · 破本月纪录' : ''}
                      </span>
                      <span>记得适时休息</span>
                    </div>
                  </div>
                )}

                <div className={`my-3.5 border-t border-dashed ${themeClasses.dashedDivider}`} />

                {/* Compact 3-Column Ledger Strip */}
                <div className="grid grid-cols-3 gap-2">
                  <div className={`rounded-xl px-2.5 py-2 ${themeClasses.subtleBg}`}>
                    <div className={`text-[10px] ${themeClasses.sub}`}>今日加班</div>
                    <div className="font-ledger-num text-[14px] font-semibold mt-0.5">
                      {bankFormatDuration(todayOvertime)}
                    </div>
                  </div>
                  <div className={`rounded-xl px-2.5 py-2 ${themeClasses.subtleBg}`}>
                    <div className={`text-[10px] ${themeClasses.sub}`}>本月赛季</div>
                    <div className="text-[13px] font-semibold mt-0.5 truncate">
                      {currentSeason.tier.name}{' '}
                      <span className="font-ledger-mono text-[11px] opacity-80">
                        {currentSeason.monthExp.toFixed(0)}
                      </span>
                    </div>
                  </div>
                  <div className={`rounded-xl px-2.5 py-2 ${themeClasses.subtleBg}`}>
                    <div className={`text-[10px] ${themeClasses.sub}`}>生涯等级</div>
                    <div className="text-[13px] font-semibold mt-0.5 truncate">
                      Lv.{career.level} {career.title}
                    </div>
                  </div>
                </div>

                {/* Ledger Footer: Focus Sprint + Sign-Off Seal CTA */}
                <div className="mt-3.5 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    {sprintEndsAt && sprintEndsAt > nowMs ? (
                      <button
                        type="button"
                        onClick={() => void dispatchAction('stop-sprint')}
                        className={`px-2 py-1 rounded-lg border text-[11px] font-ledger-mono flex items-center gap-1 cursor-pointer transition ${themeClasses.dangerPill}`}
                        title="点击结束当前专注冲刺"
                      >
                        <Timer size={12} />
                        <span>
                          冲刺{' '}
                          {String(
                            Math.floor(Math.max(0, Math.ceil((sprintEndsAt - nowMs) / 1000)) / 60),
                          ).padStart(2, '0')}
                          :
                          {String(Math.max(0, Math.ceil((sprintEndsAt - nowMs) / 1000)) % 60).padStart(
                            2,
                            '0',
                          )}
                        </span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => startFocusSprint(25)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] flex items-center gap-1 cursor-pointer transition ${themeClasses.btn}`}
                        title="开启 25 分钟专注冲刺（右键小鲸可选 45 分钟）"
                      >
                        <Timer size={12} />
                        <span>冲刺 25m{sprintsToday > 0 ? ` (${sprintsToday})` : ''}</span>
                      </button>
                    )}
                    <span className={`font-ledger-mono text-[10px] truncate ${themeClasses.muted}`}>
                      {bank.settings.calculationMode === 'days' ? '计薪日' : '月工时'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleSignOff}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition shrink-0 ${themeClasses.signOffBtn}`}
                  >
                    <Stamp size={13} /> 今日收工 · 签章
                  </button>
                </div>
              </section>

              {/* Compact Next-Milestone Card */}
              <section className={`rounded-2xl border px-3.5 py-2.5 ${themeClasses.card}`}>
                <button
                  type="button"
                  onClick={() => setGoalsExpanded(prev => !prev)}
                  className="w-full text-left cursor-pointer space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0 text-xs">
                      <Target size={13} className={`shrink-0 ${themeClasses.accentText}`} />
                      {goalProgress.nextGoal ? (
                        <span className="truncate">
                          <span className={themeClasses.sub}>下一目标 </span>
                          <strong>{goalProgress.nextGoal.name}</strong>
                          <span className={`ml-1 font-ledger-mono text-[11px] ${themeClasses.sub}`}>
                            ¥{goalProgress.nextGoal.value}
                          </span>
                        </span>
                      ) : (
                        <span className={`font-medium flex items-center gap-1 ${themeClasses.accentText}`}>
                          <Trophy size={13} /> 今日里程碑已全部解锁！
                        </span>
                      )}
                    </div>
                    <span className={`flex items-center gap-1 text-[10px] shrink-0 ${themeClasses.sub}`}>
                      <span className="font-ledger-mono">
                        {goalProgress.unlocked.length}/{goalProgress.goals.length}
                      </span>
                      {goalsExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                    </span>
                  </div>

                  {goalProgress.nextGoal && (
                    <div className="flex items-center gap-2.5">
                      <div className={`flex-1 h-1.5 rounded-full overflow-hidden ${themeClasses.trackBg}`}>
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${themeClasses.barGoal}`}
                          style={{ width: `${goalProgress.percentToNext}%` }}
                        />
                      </div>
                      <span className={`font-ledger-mono text-[10px] shrink-0 ${themeClasses.sub}`}>
                        差 {bankFormatMoney(goalProgress.remainingToNext, 2, maskMode)}
                        {etaNextGoalText ? ` · ${etaNextGoalText}` : ''}
                      </span>
                    </div>
                  )}
                </button>

                {goalsExpanded && (
                  <div className={`mt-2.5 pt-2.5 border-t border-dashed flex flex-wrap gap-1.5 ${themeClasses.dashedDivider}`}>
                    {goalProgress.goals.map(g => {
                      const done = todayEarned >= g.value - 1e-6;
                      return (
                        <span
                          key={`${g.name}-${g.value}`}
                          className={`px-2 py-0.5 rounded-full text-[10px] flex items-center gap-1 border ${
                            done ? `${themeClasses.positivePill} font-medium` : themeClasses.neutralPill
                          }`}
                        >
                          {done && <CheckCircle2 size={10} />}
                          <span>{g.name}</span>
                          <span className="font-ledger-mono opacity-80">¥{g.value}</span>
                        </span>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Compact Manual Note Quick-Bar */}
              <section className={`rounded-2xl border px-3.5 py-2.5 ${themeClasses.card}`}>
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setNoteComposerOpen(prev => !prev)}
                    className="flex items-center gap-1.5 text-xs font-medium cursor-pointer flex-1 text-left"
                  >
                    <FilePlus2 size={13} className={themeClasses.sub} />
                    <span>手动补记（会议 / 外出）</span>
                    {manualEntries.length > 0 && (
                      <span
                        className={`font-ledger-mono text-[10px] px-1.5 py-0.5 rounded-full border ${themeClasses.neutralPill}`}
                      >
                        {manualEntries.length} 笔
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setNoteComposerOpen(prev => !prev)}
                    className={`px-2 py-0.5 rounded-lg text-[11px] flex items-center gap-0.5 cursor-pointer transition ${themeClasses.btn}`}
                  >
                    {noteComposerOpen ? (
                      <>
                        收起 <ChevronUp size={12} />
                      </>
                    ) : (
                      <>
                        <Plus size={12} /> 记一笔
                      </>
                    )}
                  </button>
                </div>

                {noteComposerOpen && (
                  <div className={`mt-2.5 pt-2.5 border-t border-dashed flex gap-1.5 ${themeClasses.dashedDivider}`}>
                    <input
                      type="number"
                      min={0}
                      max={1440}
                      value={noteMinutes}
                      onChange={e => setNoteMinutes(e.target.value)}
                      className={`w-16 px-2 py-1.5 rounded-lg border text-xs font-ledger-mono ${themeClasses.input}`}
                      placeholder="分钟"
                    />
                    <input
                      type="text"
                      value={noteText}
                      onChange={e => setNoteText(e.target.value)}
                      onKeyDown={e => e.key === 'Enter' && addManualNote()}
                      className={`flex-1 px-2.5 py-1.5 rounded-lg border text-xs ${themeClasses.input}`}
                      placeholder="如：现场盘点 / 客户访谈（不计金额）"
                    />
                    <button
                      type="button"
                      onClick={addManualNote}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1 cursor-pointer shrink-0 transition ${themeClasses.primaryBtn}`}
                    >
                      保存
                    </button>
                  </div>
                )}

                {manualEntries.length > 0 && (
                  <ul className={`mt-2 pt-2 border-t border-dashed space-y-1 ${themeClasses.dashedDivider}`}>
                    {manualEntries.map((item, idx) => (
                      <li
                        key={item.id ?? idx}
                        className={`text-[11px] flex items-center justify-between gap-2 px-2 py-1 rounded-lg ${themeClasses.subtleBg}`}
                      >
                        <span className="truncate">
                          {item.time && (
                            <span className={`font-ledger-mono mr-1.5 ${themeClasses.muted}`}>
                              {item.time}
                            </span>
                          )}
                          {item.note}
                        </span>
                        <span className="flex items-center gap-2 shrink-0">
                          <span className={`font-ledger-mono text-[10px] ${themeClasses.sub}`}>
                            {item.minutes}m
                          </span>
                          <button
                            type="button"
                            onClick={() => removeManualNote(item.id, idx)}
                            className={`cursor-pointer opacity-75 hover:opacity-100 ${themeClasses.stampText}`}
                            title="删除备注"
                          >
                            <Trash2 size={11} />
                          </button>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {/* Collapsible Local Read-Only AI Token Fuel Card */}
              {aiTokenEnabled && aiSnapshot?.available && (
                <AiFuelCard
                  snapshot={aiSnapshot}
                  sensitivity={aiHeatSensitivity}
                  expanded={aiFuelExpanded}
                  loading={aiLoading}
                  maskMode={maskMode}
                  todayEarnedCny={todayEarned}
                  usdToCnyRate={usdToCnyRate}
                  themeClasses={themeClasses}
                  onToggleExpand={() => {
                    setAiFuelExpanded(prev => {
                      const next = !prev;
                      if (next) void refreshAiSnapshot();
                      return next;
                    });
                  }}
                  onRefresh={() => void refreshAiSnapshot()}
                />
              )}

              <p className={`text-[10px] text-center pt-0.5 ${themeClasses.muted}`}>
                * 参考金额按设置折算，非实际工资；加班仅计入投入与成长经验。
              </p>
            </>
          )}

          {tab === 'growth' && (
            <GrowthTab
              career={career}
              currentSeason={currentSeason}
              pastSeasons={pastSeasons}
              achievements={achievements}
              totalOvertimeSeconds={totalOvertime}
              compLeaveSummary={compLeaveSummary}
              compLeaveEntries={bank.compLeaveEntries ?? []}
              onAddCompLeave={handleAddCompLeave}
              onRemoveCompLeave={handleRemoveCompLeave}
              diligence={diligence}
              restReminderMinutes={bankRestReminder(bank.settings)}
              restSeconds={restSeconds}
              growthHistory={growthHistory}
              titleStyle={titleStyle}
              progressGlow={progressGlow}
              onChangeTitleStyle={style => updateSettings({ titleStyle: style })}
              themeClasses={themeClasses}
            />
          )}

          {tab === 'history' && (
            <HistoryTab
              days={bank.days}
              todayKey={todayKey}
              settings={bank.settings}
              maskMode={maskMode}
              aiTokenEnabled={aiTokenEnabled}
              ccSwitchDbPath={ccSwitchDbPath}
              themeClasses={themeClasses}
              onExportCsv={() => void handleExportCsv()}
              onExportJson={() => void handleExportJson()}
            />
          )}

          {tab === 'settings' && (
            <SettingsTab
              settings={bank.settings}
              effectiveTheme={theme}
              todayKey={todayKey}
              themeClasses={themeClasses}
              petVisible={petVisible}
              autoLaunch={autoLaunch}
              customPetImage={customPetImage}
              ledgerPath={ledgerPath}
              defaultCcSwitchDbPath={defaultCcSwitchDbPath}
              aiTokenSnapshot={aiSnapshot}
              unlockedGlows={unlockedGlows}
              onUpdateSettings={updateSettings}
              onTogglePetVisible={visible => {
                setPetVisible(visible);
                void invoke('set_pet_visible', { visible }).catch(() => {});
              }}
              onResetPetPosition={() => {
                setPetVisible(true);
                void invoke('reset_pet_position')
                  .then(() => showToast('已将桌面小鲸召回主屏右下角！'))
                  .catch(() => {});
              }}
              onToggleAutoLaunch={enabled => void handleToggleAutoLaunch(enabled)}
              onImportCustomPetImage={() => void handleImportCustomPetImage()}
              onClearCustomPetImage={() => void handleClearCustomPetImage()}
              onImportLedger={mode => void handleImportLedger(mode)}
              onPickCcSwitchDbPath={() => void handlePickCcSwitchDbPath()}
              onRefreshAiTokens={() => {
                void refreshAiSnapshot().then(() => showToast('已刷新 CC-Switch 统计'));
              }}
              onPreviewAiHeat={handlePreviewAiHeat}
              onOpenDataDir={() => void invoke('open_data_dir').catch(() => {})}
            />
          )}
        </main>

        {/* Non-Layout-Shifting Floating Toast Pill */}
        {statusNotice && (
          <div
            className={`pointer-events-none absolute bottom-[62px] left-1/2 -translate-x-1/2 z-30 max-w-[88%] px-3.5 py-1.5 rounded-full text-xs text-center shadow-lg truncate ${themeClasses.toastBg}`}
          >
            {statusNotice}
          </div>
        )}

        {/* Bottom Tab Bar */}
        <nav className={`relative z-10 grid grid-cols-4 border-t ${themeClasses.border} ${themeClasses.navBg}`}>
          {(
            [
              ['today', '今日', Clock],
              ['growth', '成长', Award],
              ['history', '账本', BookOpen],
              ['settings', '设置', Settings],
            ] as const
          ).map(([id, label, Icon]) => {
            const active = tab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`relative py-2.5 flex flex-col items-center gap-0.5 text-[11px] cursor-pointer transition ${
                  active ? `${themeClasses.accent} font-semibold` : themeClasses.sub
                }`}
              >
                {active && (
                  <span className="absolute top-0 left-1/2 -translate-x-1/2 w-7 h-[2px] rounded-full bg-current" />
                )}
                <Icon size={15} />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>

        {/* Celebratory Daily Sign-Off Receipt Modal */}
        <ReceiptModal
          open={receiptOpen}
          dateKey={todayKey}
          day={todayDay}
          monthAmount={monthTotals.amount}
          maskMode={maskMode}
          theme={theme}
          motionEnabled={motionEnabled}
          careerLabel={`Lv.${career.level} ${career.title}`}
          seasonLabel={`${currentSeason.month} ${currentSeason.tier.name}`}
          aiTodaySummary={
            aiTokenEnabled && aiSnapshot?.available && aiSnapshot.today.totalTokens > 0
              ? {
                  totalTokens: aiSnapshot.today.totalTokens,
                  requests: aiSnapshot.today.requests,
                  costUsd: aiSnapshot.today.costUsd,
                }
              : null
          }
          aiHeadline={receiptAiHeadline}
          petSpriteSrc={receiptPetSpriteSrc}
          storageWarning={Boolean(fatalError)}
          onClose={() => setReceiptOpen(false)}
          onNotify={showToast}
        />
      </div>
    </div>
  );
};
