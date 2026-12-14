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
  Trash2,
  Trophy,
} from 'lucide-react';
import {
  BankSettings,
  DayRecord,
  MaskMode,
  PET_SKINS,
  PetSkinId,
  ThemeMode,
  WorkBank,
  bankAutoMaskTarget,
  bankDate,
  bankDayAmount,
  bankDefaultMaskMode,
  bankDiligencePercentile,
  bankFormatDuration,
  bankFormatMoney,
  bankGoalProgress,
  bankGrowthExp,
  bankGrowthHistoryContext,
  bankGrowthProfile,
  bankIsOvertimeMode,
  bankIsRestDay,
  bankLockMode,
  bankMaskTimeout,
  bankMiniMode,
  bankMonth,
  bankNextMaskMode,
  bankNextMiniMode,
  bankOvertime,
  bankProgressPercent,
  bankRestReminder,
  bankSnapshotForDate,
  bankThemeAlpha,
  bankToCsv,
  bankTotalOvertimeSeconds,
  defaultBank,
  defaultSettings,
} from '../lib/bankCore';
import { HistoryTab } from '../components/HistoryTab';
import { ReceiptModal } from '../components/ReceiptModal';
import { SettingsTab } from '../components/SettingsTab';
import {
  getThemeBackgroundStyle,
  getThemeTokens,
  resolveSkinAvatarSrc,
} from '../components/theme';

interface InputSample {
  now_ms: number;
  idle_ms: number;
  last_input_ms: number;
  is_locked?: boolean;
}

interface LedgerReadResult {
  path: string;
  content: string | null;
  from_backup: boolean;
  error: string | null;
}

const IDLE_LIMIT_MS = 60_000;
const SKIN_ORDER: PetSkinId[] = ['default', 'warm-assistant', 'armored-whale', 'custom'];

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

  // Collapsible secondary blocks on Today view for single-screen focus
  const [goalsExpanded, setGoalsExpanded] = useState<boolean>(false);
  const [noteComposerOpen, setNoteComposerOpen] = useState<boolean>(false);

  // Manual note input
  const [noteMinutes, setNoteMinutes] = useState<string>('30');
  const [noteText, setNoteText] = useState<string>('');

  // Rest reminder state
  const [restSeconds, setRestSeconds] = useState<number>(0);
  const [restAlert, setRestAlert] = useState<boolean>(false);

  // Refs to prevent stale closures inside timers/listeners
  const bankRef = useRef<WorkBank>(bank);
  bankRef.current = bank;
  const trackingRef = useRef<boolean>(tracking);
  trackingRef.current = tracking;
  const maskModeRef = useRef<MaskMode>(maskMode);
  maskModeRef.current = maskMode;
  const customImageRef = useRef<string | null>(customPetImage);
  customImageRef.current = customPetImage;
  const lockedRef = useRef<boolean>(isLocked);
  lockedRef.current = isLocked;
  const lockPausedTrackingRef = useRef<boolean>(false);
  const signedOffRef = useRef<boolean>(signedOff);
  signedOffRef.current = signedOff;
  const dirtyRef = useRef<boolean>(false);
  const fatalRef = useRef<boolean>(false);
  const lastTickRef = useRef<number>(Date.now());
  const autoMaskTimerRef = useRef<number | null>(null);
  const celebrateBubbleRef = useRef<{ text: string; until: number }>({ text: '', until: 0 });
  const seenGoalsRef = useRef<{ day: string; count: number } | null>(null);
  const activeRef = useRef<boolean>(isActive);
  activeRef.current = isActive;
  const milestoneSeqRef = useRef<number>(0);
  const seenLevelRef = useRef<number | null>(null);
  const levelUpEventRef = useRef<{ level: number; title: string; seq: number } | null>(null);
  const reachedFullDayRef = useRef<string>('');
  const [barSparkle, setBarSparkle] = useState<boolean>(false);
  const barSparkleTimerRef = useRef<number | null>(null);

  const triggerBarSparkle = useCallback(() => {
    if (barSparkleTimerRef.current) window.clearTimeout(barSparkleTimerRef.current);
    setBarSparkle(true);
    barSparkleTimerRef.current = window.setTimeout(() => {
      setBarSparkle(false);
      barSparkleTimerRef.current = null;
    }, 2200);
  }, []);

  const pushPetSnapshot = useCallback(
    (currentBank: WorkBank, activeNow: boolean, now: number) => {
      const todayKeyNow = bankDate(now);
      const day = currentBank.days[todayKeyNow];
      const earned = day ? bankDayAmount(day) : 0;
      const pct = bankProgressPercent(day);
      const overtimeSec = day ? bankOvertime(day) : 0;
      const overtimeMode = bankIsOvertimeMode(day, activeNow);
      const lockMode = bankLockMode(currentBank.settings);
      const totalOt = bankTotalOvertimeSeconds(currentBank.days);
      const growthNow = bankGrowthProfile(totalOt);
      const todayExp = bankGrowthExp(overtimeSec);
      const diligenceNow = bankDiligencePercentile(overtimeSec);
      const goalNow = bankGoalProgress(earned, currentBank.settings.customGoals);

      if (pct >= 100 && activeNow && trackingRef.current && reachedFullDayRef.current !== todayKeyNow) {
        reachedFullDayRef.current = todayKeyNow;
        milestoneSeqRef.current += 1;
        triggerBarSparkle();
      }

      if (seenLevelRef.current === null) {
        seenLevelRef.current = growthNow.level;
      } else if (growthNow.level > seenLevelRef.current) {
        seenLevelRef.current = growthNow.level;
        if (trackingRef.current && activeNow) {
          const nextSeq = (levelUpEventRef.current?.seq ?? 0) + 1;
          levelUpEventRef.current = {
            level: growthNow.level,
            title: growthNow.title,
            seq: nextSeq,
          };
          triggerBarSparkle();
        }
      } else {
        seenLevelRef.current = growthNow.level;
      }

      let pose = 'character';
      if (lockedRef.current && lockMode !== 'off') pose = 'tired';
      else if (!trackingRef.current) pose = signedOffRef.current ? 'celebrate' : 'tired';
      else if (overtimeMode) pose = 'sprint';
      else if (pct >= 100) pose = 'celebrate';
      else if (activeNow) pose = 'working';
      else pose = 'wave';

      let bubble = '';
      if (celebrateBubbleRef.current.until > now) {
        bubble = celebrateBubbleRef.current.text;
      } else if (lockedRef.current && lockMode !== 'off') {
        bubble = '已锁屏，计时暂停中';
      } else if (overtimeMode) {
        bubble = `加班成长中 · 今日 +${todayExp.toFixed(2)} EXP`;
      } else if (pct >= 100) {
        bubble = '今日计划工时已满，太棒了！';
      }

      const nextGoalText = goalNow.nextGoal
        ? `下个目标：${goalNow.nextGoal.name}（差 ${bankFormatMoney(goalNow.remainingToNext, 2, maskModeRef.current)}）`
        : '今日所有里程碑均已达成！';

      const miniMode = bankMiniMode(currentBank.settings);
      void invoke('broadcast_pet_snapshot', {
        payload: {
          moneyText: bankFormatMoney(earned, 2, maskModeRef.current),
          maskMode: maskModeRef.current,
          activeText: bankFormatDuration(day?.activeSeconds ?? 0),
          overtimeText: bankFormatDuration(overtimeSec),
          progress: Math.min(100, Math.round(pct)),
          active: activeNow,
          tracking: trackingRef.current,
          overtime: overtimeMode,
          locked: lockedRef.current && lockMode !== 'off',
          motion: currentBank.settings.motion !== false,
          pose,
          skin: currentBank.settings.petSkin ?? 'default',
          customImage: customImageRef.current,
          miniMode,
          miniInfo: miniMode !== 'hidden',
          bubble,
          theme: currentBank.settings.theme ?? 'deep',
          countdownText: formatEndCountdown(currentBank.settings.endTime, trackingRef.current),
          nextGoalText,
          todayExpText: `+${todayExp.toFixed(2)} EXP`,
          expWholeCount: Math.floor(todayExp),
          level: growthNow.level,
          levelTitle: growthNow.title,
          nextLevel: growthNow.nextLevel,
          nextLevelTitle: growthNow.nextTitle,
          levelProgress: Math.round(growthNow.percent),
          remainingExpText: `${growthNow.remainingExp.toFixed(1)} EXP`,
          diligence: diligenceNow,
          milestoneSeq: milestoneSeqRef.current,
          levelUpEvent: levelUpEventRef.current,
        },
      }).catch(() => {});
    },
    [triggerBarSparkle],
  );

  const showToast = useCallback((msg: string) => {
    setStatusNotice(msg);
    window.setTimeout(() => setStatusNotice(prev => (prev === msg ? '' : prev)), 3200);
  }, []);

  const persistNow = useCallback(
    async (snapshot: WorkBank) => {
      if (fatalRef.current) return;
      try {
        await invoke('save_ledger', { content: JSON.stringify(snapshot, null, 2) });
        dirtyRef.current = false;
      } catch (err) {
        showToast(`保存失败：${String(err)}`);
      }
    },
    [showToast],
  );

  const updateSettings = useCallback(
    (patch: Partial<BankSettings>) => {
      setBank(prev => {
        const nextSettings: BankSettings = { ...prev.settings, ...patch };
        const nextDays = { ...prev.days };
        const today = bankDate(Date.now());
        const existingToday = nextDays[today];
        if (existingToday && existingToday.unconfigured) {
          const snap = bankSnapshotForDate(nextSettings, today);
          if (snap) {
            nextDays[today] = {
              ...existingToday,
              ...snap,
              unconfigured: false,
            };
          }
        }
        const next: WorkBank = { ...prev, settings: nextSettings, days: nextDays };
        dirtyRef.current = true;
        void persistNow(next);
        return next;
      });

      if (typeof patch.petOnTop === 'boolean') {
        void invoke('set_pet_always_on_top', { onTop: patch.petOnTop }).catch(() => {});
      }
      if (typeof patch.alwaysOnTop === 'boolean') {
        void invoke('set_main_always_on_top', { onTop: patch.alwaysOnTop }).catch(() => {});
      }
      if (patch.maskMode) {
        setMaskMode(patch.maskMode);
      }
    },
    [persistNow],
  );

  // Auto-mask timer when privacy mask is revealed ('none')
  useEffect(() => {
    if (autoMaskTimerRef.current) {
      window.clearTimeout(autoMaskTimerRef.current);
      autoMaskTimerRef.current = null;
    }
    const timeoutSec = bankMaskTimeout(bank.settings);
    if (maskMode !== 'none' || timeoutSec <= 0) return;

    autoMaskTimerRef.current = window.setTimeout(() => {
      autoMaskTimerRef.current = null;
      const target = bankAutoMaskTarget(bankRef.current.settings);
      setMaskMode(target);
      showToast(`已自动恢复隐私遮罩（${target === 'full' ? '全遮' : '尾数'}）`);
    }, timeoutSec * 1000);

    return () => {
      if (autoMaskTimerRef.current) {
        window.clearTimeout(autoMaskTimerRef.current);
        autoMaskTimerRef.current = null;
      }
    };
  }, [maskMode, bank.settings.maskTimeoutSeconds, bank.settings.maskMode, showToast]);

  // Initial load: ledger, custom pet image, auto-launch, saved pet position, and pet action listener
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
          const mergedSettings: BankSettings = {
            ...defaultSettings(),
            ...(parsed.settings ?? {}),
            themeAlpha: bankThemeAlpha(parsed.settings),
          };
          const merged: WorkBank = {
            version: parsed.version ?? 1,
            settings: mergedSettings,
            days: parsed.days ?? {},
          };
          setBank(merged);
          setMaskMode(bankDefaultMaskMode(merged.settings));
          if (typeof merged.settings.petOnTop === 'boolean') {
            void invoke('set_pet_always_on_top', { onTop: merged.settings.petOnTop }).catch(
              () => {},
            );
          }
          if (typeof merged.settings.alwaysOnTop === 'boolean') {
            void invoke('set_main_always_on_top', { onTop: merged.settings.alwaysOnTop }).catch(
              () => {},
            );
          }
          if (
            typeof merged.settings.petX === 'number' &&
            Number.isFinite(merged.settings.petX) &&
            typeof merged.settings.petY === 'number' &&
            Number.isFinite(merged.settings.petY)
          ) {
            void invoke('position_pet_window', {
              x: Math.round(merged.settings.petX),
              y: Math.round(merged.settings.petY),
            }).catch(() => {});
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
    })();

    const unlistenPromise = listen<string>('workbank:pet-action', async event => {
      const action = event.payload || '';
      if (action === 'cycle-mask') {
        setMaskMode(prev => bankNextMaskMode(prev));
      } else if (action === 'toggle-tracking') {
        setTracking(prev => {
          const next = !prev;
          if (next) setSignedOff(false);
          return next;
        });
      } else if (action === 'cycle-skin') {
        const available = customImageRef.current
          ? SKIN_ORDER
          : SKIN_ORDER.filter(s => s !== 'custom');
        const current = bankRef.current.settings.petSkin ?? 'default';
        const idx = available.indexOf(current);
        const nextSkin = available[(idx + 1) % available.length];
        updateSettings({ petSkin: nextSkin });
        showToast(`桌宠皮肤已切换：${PET_SKINS[nextSkin].label}`);
      } else if (action === 'cycle-mini') {
        const nextMini = bankNextMiniMode(bankMiniMode(bankRef.current.settings));
        updateSettings({ miniMode: nextMini, miniInfo: nextMini !== 'hidden' });
      } else if (action === 'pet-moved' || action.startsWith('pet-moved:')) {
        let x: number | null = null;
        let y: number | null = null;
        if (action.startsWith('pet-moved:')) {
          const parts = action.slice('pet-moved:'.length).split(',').map(Number);
          if (parts.length === 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1])) {
            x = Math.round(parts[0]);
            y = Math.round(parts[1]);
          }
        }
        if (x === null || y === null) {
          try {
            const pos = await invoke<{ x: number; y: number } | null>('get_pet_position');
            if (pos && Number.isFinite(pos.x) && Number.isFinite(pos.y)) {
              x = Math.round(pos.x);
              y = Math.round(pos.y);
            }
          } catch {
            // ignore
          }
        }
        if (x !== null && y !== null) {
          updateSettings({ petX: x, petY: y });
        }
      }
    });

    return () => {
      mounted = false;
      void unlistenPromise.then(fn => fn());
    };
  }, [showToast, updateSettings]);

  // Periodic save (every 5s if dirty)
  useEffect(() => {
    const saveTimer = window.setInterval(() => {
      if (dirtyRef.current && !fatalRef.current) {
        void persistNow(bankRef.current);
      }
    }, 5000);
    return () => window.clearInterval(saveTimer);
  }, [persistNow]);

  // Main 1-second sampling loop
  useEffect(() => {
    lastTickRef.current = Date.now();
    const timer = window.setInterval(async () => {
      if (fatalRef.current) return;
      const now = Date.now();
      setNowMs(now);
      const dtSec = Math.min(3, Math.max(0, (now - lastTickRef.current) / 1000));
      lastTickRef.current = now;

      let sample: InputSample | null = null;
      try {
        sample = await invoke<InputSample>('get_last_input_sample');
      } catch {
        sample = null;
      }

      const lockMode = bankLockMode(bankRef.current.settings);
      const sampleLocked = Boolean(sample?.is_locked);
      if (lockMode !== 'off') {
        if (sampleLocked && !lockedRef.current) {
          lockedRef.current = true;
          setIsLocked(true);
          lockPausedTrackingRef.current = trackingRef.current;
          if (trackingRef.current) {
            trackingRef.current = false;
            setTracking(false);
          }
        } else if (!sampleLocked && lockedRef.current) {
          lockedRef.current = false;
          setIsLocked(false);
          const shouldResume = lockPausedTrackingRef.current;
          lockPausedTrackingRef.current = false;
          if (shouldResume) {
            if (lockMode === 'auto') {
              trackingRef.current = true;
              setTracking(true);
              showToast('Windows 已解锁，小鲸自动继续记录（锁屏期间不补算）');
            } else {
              showToast('Windows 已解锁，计时仍暂停，确认后请手动继续');
            }
          }
        }
      } else if (lockedRef.current) {
        lockedRef.current = false;
        setIsLocked(false);
        lockPausedTrackingRef.current = false;
      }

      let activeNow = false;
      if (trackingRef.current && !(lockMode !== 'off' && lockedRef.current)) {
        activeNow = sample ? sample.idle_ms < IDLE_LIMIT_MS : true;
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
            : {
                activeSeconds: dtSec,
                calculationMode: currentBank.settings.calculationMode,
                dayHours: currentBank.settings.dayHours,
                hourlyRate: 0,
                unconfigured: true,
              };
        }
        currentBank = {
          ...currentBank,
          days: { ...currentBank.days, [todayKey]: nextDay },
        };
        dirtyRef.current = true;
        setBank(currentBank);

        const remindMin = bankRestReminder(currentBank.settings);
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

      pushPetSnapshot(currentBank, activeNow, now);
    }, 1000);

    return () => window.clearInterval(timer);
  }, [showToast, pushPetSnapshot]);

  // Immediate zero-latency push to PetWindow on state/settings changes
  useEffect(() => {
    pushPetSnapshot(bank, activeRef.current, Date.now());
  }, [
    maskMode,
    tracking,
    bank.settings.petSkin,
    bank.settings.miniMode,
    bank.settings.miniInfo,
    bank.settings.theme,
    bank.settings.motion,
    bank.settings.endTime,
    customPetImage,
    pushPetSnapshot,
    bank,
  ]);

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
  const growth = useMemo(() => bankGrowthProfile(totalOvertime), [totalOvertime]);
  const diligence = bankDiligencePercentile(todayOvertime);
  const growthHistory = useMemo(
    () => bankGrowthHistoryContext(bank.days, todayKey, todayOvertime),
    [bank.days, todayKey, todayOvertime],
  );
  const goalProgress = useMemo(
    () => bankGoalProgress(todayEarned, bank.settings.customGoals),
    [todayEarned, bank.settings.customGoals],
  );
  const compLeaveDays = (totalOvertime / 3600 / Math.max(1, bank.settings.dayHours)).toFixed(2);

  // Celebrate newly unlocked milestone goals
  useEffect(() => {
    const count = goalProgress.unlocked.length;
    const prev = seenGoalsRef.current;
    if (!prev || prev.day !== todayKey) {
      seenGoalsRef.current = { day: todayKey, count };
      return;
    }
    if (count > prev.count && tracking) {
      const newlyUnlocked = goalProgress.unlocked[count - 1];
      const msg = `${newlyUnlocked.name}（¥${newlyUnlocked.value}），已赚到！`;
      milestoneSeqRef.current += 1;
      triggerBarSparkle();
      setGoalCelebration(msg);
      showToast(msg);
      celebrateBubbleRef.current = { text: msg, until: Date.now() + 6500 };
      window.setTimeout(() => {
        setGoalCelebration(curr => (curr === msg ? '' : curr));
      }, 6500);
    }
    seenGoalsRef.current = { day: todayKey, count };
  }, [goalProgress.unlocked, todayKey, tracking, showToast, triggerBarSparkle]);

  const theme: ThemeMode = bank.settings.theme ?? 'deep';
  const themeClasses = getThemeTokens(theme);
  const themeAlpha = bankThemeAlpha(bank.settings)[theme];

  const handleToggleTracking = () => {
    if (isLocked && bankLockMode(bank.settings) !== 'off') {
      showToast('Windows 处于锁屏状态，解锁后再开始记录');
      return;
    }
    setTracking(prev => {
      const next = !prev;
      if (next) setSignedOff(false);
      return next;
    });
  };

  const handleSignOff = () => {
    setTracking(false);
    setSignedOff(true);
    setReceiptOpen(true);
    celebrateBubbleRef.current = {
      text: '今日已收工签章，辛苦啦！',
      until: Date.now() + 6000,
    };
    void persistNow(bankRef.current);
  };

  const addManualNote = () => {
    const mins = Math.max(0, Math.min(1440, Number(noteMinutes) || 0));
    const trimmed = noteText.trim();
    if (!trimmed) return;
    setBank(prev => {
      const existing = prev.days[todayKey] ?? {
        activeSeconds: 0,
        ...(bankSnapshotForDate(prev.settings, todayKey) ?? {
          calculationMode: prev.settings.calculationMode,
          dayHours: prev.settings.dayHours,
          hourlyRate:
            prev.settings.calculationMode === 'days'
              ? 0
              : prev.settings.salary / Math.max(1, prev.settings.monthHours),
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
    setNoteComposerOpen(false);
    showToast('已记入手动备注（不虚增活跃工时与金额）');
  };

  const removeManualNote = (noteId: string | undefined, idx: number) => {
    setBank(prev => {
      const existing = prev.days[todayKey];
      if (!existing?.manualEntries) return prev;
      const entries = existing.manualEntries.filter((e, i) =>
        noteId ? e.id !== noteId : i !== idx,
      );
      const next: WorkBank = {
        ...prev,
        days: { ...prev.days, [todayKey]: { ...existing, manualEntries: entries } },
      };
      dirtyRef.current = true;
      void persistNow(next);
      return next;
    });
  };

  const handleExportCsv = async () => {
    try {
      const saved = await invoke<string | null>('export_text_file', {
        defaultName: `工时银行_${todayKey}.csv`,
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
        updateSettings({ petSkin: 'custom' });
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
      if (bank.settings.petSkin === 'custom') {
        updateSettings({ petSkin: 'default' });
      }
      showToast('已清除自定义桌宠图片');
    } catch (err) {
      showToast(`清除图片失败：${String(err)}`);
    }
  };

  const activeSkin = bank.settings.petSkin ?? 'default';
  const headerAvatar = resolveSkinAvatarSrc(activeSkin, customPetImage);

  const statusPill =
    isLocked && bankLockMode(bank.settings) !== 'off'
      ? { label: '锁屏暂停', cls: themeClasses.dangerPill, dot: 'bg-rose-500' }
      : !tracking
        ? {
            label: signedOff ? '今日已收工' : '计时暂停',
            cls: signedOff ? themeClasses.stampBorder + ' ' + themeClasses.stampText : themeClasses.neutralPill,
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
  const todayExpNow = bankGrowthExp(todayOvertime);
  const mainBarActive = tracking && isActive && !(isLocked && bankLockMode(bank.settings) !== 'off');
  const countdownText = formatEndCountdown(bank.settings.endTime, tracking);
  const manualEntries = todayDay.manualEntries ?? [];

  return (
    <div className="w-full h-full p-1.5 bg-transparent">
      <div
        className={`relative flex flex-col h-full rounded-[20px] border overflow-hidden transition-colors paper-grain ${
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
                  (e.currentTarget as HTMLImageElement).src = '/assets/whale-face.png';
                }}
              />
            </div>
            <div data-tauri-drag-region className="min-w-0">
              <div data-tauri-drag-region className="flex items-center gap-1.5">
                <h1
                  data-tauri-drag-region
                  className="text-[13px] font-bold tracking-wide leading-tight truncate"
                >
                  工时银行
                </h1>
                <span
                  data-tauri-drag-region
                  className={`font-ledger-mono text-[9px] tracking-[0.14em] uppercase ${themeClasses.muted}`}
                >
                  TIME BANK
                </span>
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
              onClick={() => setMaskMode(prev => bankNextMaskMode(prev))}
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
              title="收起到桌面小鲸"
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
              onClick={() => setRestAlert(false)}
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

        {/* Main Content Scroll Area */}
        <main className="relative z-10 flex-1 overflow-y-auto ledger-scroll px-3.5 py-3 space-y-2.5">
          {tab === 'today' && (
            <>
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
                {/* Ledger Eyebrow + Status Stamp */}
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
                    onClick={() => setMaskMode(prev => bankNextMaskMode(prev))}
                    title="点击切换隐私遮罩"
                    className={`text-left font-ledger-num text-[34px] leading-none font-bold tracking-tight cursor-pointer transition-opacity hover:opacity-85 ${themeClasses.accent}`}
                  >
                    {bankFormatMoney(todayEarned, 4, maskMode)}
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
                    className={`relative h-2 rounded-full overflow-hidden ${themeClasses.trackBg} ${
                      barSparkle && motionEnabled ? 'progress-sparkle' : ''
                    }`}
                  >
                    {[25, 50, 75].map(mark => (
                      <span
                        key={mark}
                        className={`pointer-events-none absolute top-0 bottom-0 w-[1px] z-10 ${
                          themeClasses.isLight ? 'bg-white/65' : 'bg-white/15'
                        }`}
                        style={{ left: `${mark}%` }}
                      />
                    ))}
                    <div
                      className={`relative h-full rounded-full transition-all duration-500 ${
                        overtimeModeNow
                          ? themeClasses.barOvertime
                          : mainBarActive
                            ? themeClasses.barNormal
                            : themeClasses.barIdle
                      } ${motionEnabled && mainBarActive ? 'progress-shimmer' : ''} ${
                        motionEnabled && overtimeModeNow && mainBarActive
                          ? 'progress-overtime-pulse'
                          : ''
                      }`}
                      style={{ width: `${todayPct}%` }}
                    />
                  </div>
                </div>

                {/* Live Overtime Growth Strip (auto-expands only in overtime mode) */}
                {overtimeModeNow && (
                  <div className={`mt-3 rounded-xl border p-2.5 space-y-1.5 ${themeClasses.accentSoft}`}>
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-semibold flex items-center gap-1">
                        <Sparkles size={12} /> 加班成长 · Lv.{growth.level} {growth.title}
                      </span>
                      <span className="font-ledger-mono font-bold">
                        +{todayExpNow.toFixed(2)} EXP
                      </span>
                    </div>
                    <div className={`relative h-1.5 rounded-full overflow-hidden ${themeClasses.trackBg}`}>
                      <div
                        className={`relative h-full rounded-full transition-all duration-500 ${themeClasses.barOvertime} ${
                          motionEnabled && mainBarActive ? 'progress-shimmer progress-overtime-pulse' : ''
                        }`}
                        style={{ width: `${Math.max(3, growth.percent)}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[10px] opacity-90">
                      <span>
                        距 Lv.{growth.nextLevel} 差 {growth.remainingExp.toFixed(1)} EXP · 超{' '}
                        <strong>{diligence}%</strong> 同行
                        {growthHistory.beatsMonthRecord ? ' · 破本月纪录' : ''}
                      </span>
                      <span>记得适时休息</span>
                    </div>
                  </div>
                )}

                {/* Dashed Ledger Separator */}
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
                    <div className={`text-[10px] ${themeClasses.sub}`}>本月累计</div>
                    <div className="font-ledger-num text-[14px] font-semibold mt-0.5 truncate">
                      {bankFormatMoney(monthTotals.amount, 2, maskMode)}
                    </div>
                  </div>
                  <div className={`rounded-xl px-2.5 py-2 ${themeClasses.subtleBg}`}>
                    <div className={`text-[10px] ${themeClasses.sub}`}>成长等级</div>
                    <div className="text-[13px] font-semibold mt-0.5 truncate">
                      Lv.{growth.level} {growth.title}
                    </div>
                  </div>
                </div>

                {/* Ledger Footer & Sign-Off Seal CTA */}
                <div className="mt-3.5 flex items-center justify-between gap-2">
                  <span className={`font-ledger-mono text-[10px] ${themeClasses.muted}`}>
                    {bank.settings.calculationMode === 'days' ? 'MODE · 计薪日' : 'MODE · 月工时'}
                  </span>
                  <button
                    type="button"
                    onClick={handleSignOff}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition ${themeClasses.signOffBtn}`}
                  >
                    <Stamp size={13} /> 今日收工 · 签章
                  </button>
                </div>
              </section>

              {/* Compact Next-Milestone Card (Click to expand all chips) */}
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
                            done ? themeClasses.positivePill + ' font-medium' : themeClasses.neutralPill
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

              <p className={`text-[10px] text-center pt-0.5 ${themeClasses.muted}`}>
                * 参考金额按设置折算，非实际工资；加班仅计入投入与成长经验。
              </p>
            </>
          )}

          {tab === 'growth' && (
            <div className="space-y-3">
              {/* Growth Passport Hero Card */}
              <section className={`rounded-2xl border p-4 space-y-3.5 ${themeClasses.heroCard}`}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div
                      className={`font-ledger-mono text-[10px] tracking-[0.18em] uppercase flex items-center gap-1.5 ${themeClasses.accentText}`}
                    >
                      <Sparkles size={11} /> GROWTH PASSPORT
                    </div>
                    <div className="flex items-baseline gap-2 mt-1">
                      <span className="font-ledger-num text-2xl font-bold tracking-tight">
                        Lv.{growth.level}
                      </span>
                      <span className="font-ledger-serif text-lg font-bold tracking-wide">
                        {growth.title}
                      </span>
                    </div>
                  </div>

                  {/* Mini Seal Stamp for Total EXP */}
                  <div
                    className={`rounded-xl border px-3 py-1.5 text-right ${themeClasses.accentSoft}`}
                  >
                    <div className="font-ledger-mono text-[9px] tracking-wider uppercase opacity-80">
                      TOTAL EXP
                    </div>
                    <div className="font-ledger-num text-base font-bold leading-tight">
                      {growth.totalExp.toFixed(1)}
                    </div>
                  </div>
                </div>

                {/* EXP Progress Rail */}
                <div>
                  <div className="flex justify-between text-[11px] mb-1.5">
                    <span className={themeClasses.sub}>
                      下一职级 Lv.{growth.nextLevel}（{growth.nextTitle}）· 还差{' '}
                      <span className="font-ledger-mono font-medium">
                        {growth.remainingExp.toFixed(1)} EXP
                      </span>
                    </span>
                    <span className="font-ledger-mono font-semibold">
                      {growth.percent.toFixed(1)}%
                    </span>
                  </div>
                  <div className={`h-2 rounded-full overflow-hidden ${themeClasses.trackBg}`}>
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${themeClasses.barOvertime}`}
                      style={{ width: `${Math.max(2, growth.percent)}%` }}
                    />
                  </div>
                </div>

                <div className={`border-t border-dashed ${themeClasses.dashedDivider}`} />

                <div className="grid grid-cols-2 gap-2.5">
                  <div className={`rounded-xl p-3 ${themeClasses.subtleBg}`}>
                    <div className={`text-[11px] ${themeClasses.sub}`}>累计加班时长</div>
                    <div className="font-ledger-num text-lg font-bold mt-0.5">
                      {(totalOvertime / 3600).toFixed(2)}h
                    </div>
                    <div className={`text-[10px] mt-0.5 ${themeClasses.muted}`}>
                      折合参考调休 {compLeaveDays} 天
                    </div>
                  </div>
                  <div className={`rounded-xl p-3 ${themeClasses.subtleBg}`}>
                    <div className={`text-[11px] ${themeClasses.sub}`}>今日勤奋分位</div>
                    <div className="font-ledger-num text-lg font-bold mt-0.5">
                      超 {diligence}% 同行
                    </div>
                    <div className={`text-[10px] mt-0.5 ${themeClasses.muted}`}>
                      {bankRestReminder(bank.settings) > 0
                        ? `距护眼提醒 ${Math.max(
                            0,
                            Math.round(bankRestReminder(bank.settings) * 60 - restSeconds),
                          )}s`
                        : '护眼休息提醒未开启'}
                    </div>
                  </div>
                </div>
              </section>

              {/* Historical Overtime Benchmarks */}
              <section className={`rounded-2xl border p-4 space-y-2.5 ${themeClasses.card}`}>
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold flex items-center gap-1.5">
                    <Trophy size={13} className={themeClasses.accentText} /> 历史加班印记
                  </h3>
                  <span className={`font-ledger-mono text-[10px] ${themeClasses.muted}`}>
                    BENCHMARKS
                  </span>
                </div>

                {growthHistory.beatsMonthRecord && (
                  <div className={`px-3 py-2 rounded-xl border text-xs font-medium ${themeClasses.warnPill}`}>
                    今日加班已刷新本月单日最高记录（原纪录{' '}
                    <span className="font-ledger-mono">
                      {bankFormatDuration(growthHistory.monthBestPriorSeconds)}
                    </span>
                    ），记得早点收工休息。
                  </div>
                )}
                {growthHistory.beatsRecentAvg && (
                  <div className={`px-3 py-2 rounded-xl border text-xs font-medium ${themeClasses.infoPill}`}>
                    今日加班高于近 30 天加班日均值（
                    <span className="font-ledger-mono">
                      {bankFormatDuration(growthHistory.avg30OvertimeSeconds)}
                    </span>
                    ），注意劳逸结合。
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className={`rounded-xl p-3 ${themeClasses.subtleBg}`}>
                    <div className={`text-[11px] ${themeClasses.sub}`}>本月此前单日最高</div>
                    <div className="font-ledger-num text-base font-bold mt-1">
                      {growthHistory.hasPriorMonthOvertime
                        ? bankFormatDuration(growthHistory.monthBestPriorSeconds)
                        : '暂无记录'}
                    </div>
                  </div>
                  <div className={`rounded-xl p-3 ${themeClasses.subtleBg}`}>
                    <div className={`text-[11px] ${themeClasses.sub}`}>
                      近 30 天日均（{growthHistory.avg30Days} 天）
                    </div>
                    <div className="font-ledger-num text-base font-bold mt-1">
                      {growthHistory.avg30Days > 0
                        ? bankFormatDuration(growthHistory.avg30OvertimeSeconds)
                        : '暂无记录'}
                    </div>
                  </div>
                </div>
              </section>
            </div>
          )}

          {tab === 'history' && (
            <HistoryTab
              days={bank.days}
              todayKey={todayKey}
              maskMode={maskMode}
              themeClasses={themeClasses}
              onExportCsv={() => void handleExportCsv()}
              onExportJson={() => void handleExportJson()}
            />
          )}

          {tab === 'settings' && (
            <SettingsTab
              settings={bank.settings}
              todayKey={todayKey}
              themeClasses={themeClasses}
              petVisible={petVisible}
              autoLaunch={autoLaunch}
              customPetImage={customPetImage}
              ledgerPath={ledgerPath}
              onUpdateSettings={updateSettings}
              onTogglePetVisible={visible => {
                setPetVisible(visible);
                void invoke('set_pet_visible', { visible }).catch(() => {});
              }}
              onToggleAutoLaunch={enabled => void handleToggleAutoLaunch(enabled)}
              onImportCustomPetImage={() => void handleImportCustomPetImage()}
              onClearCustomPetImage={() => void handleClearCustomPetImage()}
              onOpenDataDir={() => void invoke('open_data_dir').catch(() => {})}
            />
          )}
        </main>

        {/* Floating Toast */}
        {statusNotice && (
          <div
            className={`relative z-20 mx-3.5 mb-2 px-3 py-1.5 rounded-xl text-xs text-center shadow-md ${themeClasses.toastBg}`}
          >
            {statusNotice}
          </div>
        )}

        {/* Bottom Tab Bar (4 Balanced 2-Character Labels) */}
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
          storageWarning={Boolean(fatalError)}
          onClose={() => setReceiptOpen(false)}
        />
      </div>
    </div>
  );
};
