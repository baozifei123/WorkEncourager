import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import {
  Activity,
  Award,
  Calendar,
  CheckCircle2,
  Eye,
  EyeOff,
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
  BankSettings,
  CompLeaveEntry,
  DayRecord,
  MaskMode,
  PET_SKINS,
  PROGRESS_GLOWS,
  PetSkinId,
  ThemeMode,
  WorkBank,
  bankAchievements,
  bankAllSeasons,
  bankAutoMaskTarget,
  bankCareerProfile,
  bankCompLeaveSummary,
  bankDate,
  bankDayAmount,
  bankDayExp,
  bankDefaultMaskMode,
  bankDiligencePercentile,
  bankFormatDuration,
  bankFormatMoney,
  bankGoalProgress,
  bankGrowthHistoryContext,
  bankIsOvertimeMode,
  bankIsRestDay,
  bankLockMode,
  bankMaskTimeout,
  bankMergeLedgers,
  bankMiniMode,
  bankMonth,
  bankMorningGreeting,
  bankNextMaskMode,
  bankNextMiniMode,
  bankNextPetScale,
  bankOvertime,
  bankPaydayCountdown,
  bankPetAvatarUrl,
  bankPetScale,
  bankProgressGlow,
  bankProgressPercent,
  bankRestReminder,
  bankSeasonProfile,
  bankSnapshotForDate,
  bankThemeAlpha,
  bankTitleStyle,
  bankToCsv,
  bankTotalOvertimeSeconds,
  bankUnlockedGlows,
  defaultBank,
  defaultSettings,
} from '../lib/bankCore';
import type { PetReminder } from './PetWindow';
import { GrowthTab } from '../components/GrowthTab';
import { HistoryTab } from '../components/HistoryTab';
import { ReceiptModal } from '../components/ReceiptModal';
import { SettingsTab } from '../components/SettingsTab';
import { THEME_LABELS, getThemeBackgroundStyle, getThemeTokens } from '../components/theme';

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

  // Manual note input
  const [noteMinutes, setNoteMinutes] = useState<string>('30');
  const [noteText, setNoteText] = useState<string>('');

  // Rest reminder state + Pet interactive reminder + Focus sprint timer
  const [restSeconds, setRestSeconds] = useState<number>(0);
  const [restAlert, setRestAlert] = useState<boolean>(false);
  const [petReminder, setPetReminder] = useState<PetReminder | null>(null);
  const [sprintEndsAt, setSprintEndsAt] = useState<number | null>(null);
  const [sprintsToday, setSprintsToday] = useState<number>(0);
  const petReminderRef = useRef<PetReminder | null>(petReminder);
  petReminderRef.current = petReminder;
  const sprintEndsAtRef = useRef<number | null>(sprintEndsAt);
  sprintEndsAtRef.current = sprintEndsAt;
  const restSnoozeUntilRef = useRef<number>(0);
  const endReminderDayRef = useRef<string>('');
  const ot2hReminderDayRef = useRef<string>('');
  const morningGreetDayRef = useRef<string>('');
  const lunchGreetDayRef = useRef<string>('');
  const lateNightGreetDayRef = useRef<string>('');
  const wasLongIdleRef = useRef<boolean>(false);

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
      const monthKeyNow = todayKeyNow.substring(0, 7);
      const day = currentBank.days[todayKeyNow];
      const earned = day ? bankDayAmount(day) : 0;
      const pct = bankProgressPercent(day);
      const overtimeSec = day ? bankOvertime(day) : 0;
      const overtimeMode = bankIsOvertimeMode(day, activeNow);
      const lockMode = bankLockMode(currentBank.settings);
      const styleNow = bankTitleStyle(currentBank.settings);
      const careerNow = bankCareerProfile(currentBank.days, styleNow);
      const seasonNow = bankSeasonProfile(currentBank.days, monthKeyNow);
      const todayExpInfo = bankDayExp(day);
      const todayExp = todayExpInfo.totalExp;
      const todayOtExp = todayExpInfo.overtimeExp;
      const diligenceNow = bankDiligencePercentile(overtimeSec);
      const goalNow = bankGoalProgress(earned, currentBank.settings.customGoals);

      // Detect reaching 100% planned hours once per day
      if (pct >= 100 && activeNow && trackingRef.current && reachedFullDayRef.current !== todayKeyNow) {
        reachedFullDayRef.current = todayKeyNow;
        milestoneSeqRef.current += 1;
        triggerBarSparkle();
      }

      // Detect cumulative career level-up while actively tracking
      if (seenLevelRef.current === null) {
        seenLevelRef.current = careerNow.level;
      } else if (careerNow.level > seenLevelRef.current) {
        seenLevelRef.current = careerNow.level;
        if (trackingRef.current && activeNow) {
          const nextSeq = (levelUpEventRef.current?.seq ?? 0) + 1;
          levelUpEventRef.current = {
            level: careerNow.level,
            title: careerNow.title,
            seq: nextSeq,
          };
          triggerBarSparkle();
        }
      } else {
        seenLevelRef.current = careerNow.level;
      }

      const sprintEnd = sprintEndsAtRef.current;
      const sprintRemSec = sprintEnd ? Math.max(0, Math.ceil((sprintEnd - now) / 1000)) : 0;
      const sprintActive = sprintEnd !== null && sprintRemSec > 0;
      const sprintRemainingText = sprintActive
        ? `${String(Math.floor(sprintRemSec / 60)).padStart(2, '0')}:${String(sprintRemSec % 60).padStart(2, '0')}`
        : '';
      const paydayInfo = bankPaydayCountdown(todayKeyNow, currentBank.settings.paydayDay);

      let pose = 'character';
      if (lockedRef.current && lockMode !== 'off') pose = 'tired';
      else if (!trackingRef.current) pose = signedOffRef.current ? 'celebrate' : 'tired';
      else if (sprintActive) pose = 'fight';
      else if (paydayInfo.isPayday && pct < 100) pose = 'celebrate';
      else if (overtimeMode) pose = 'sprint';
      else if (pct >= 100) pose = 'celebrate';
      else if (activeNow) pose = 'working';
      else pose = 'wave';

      let bubble = '';
      if (celebrateBubbleRef.current.until > now) {
        bubble = celebrateBubbleRef.current.text;
      } else if (lockedRef.current && lockMode !== 'off') {
        bubble = '已锁屏，计时暂停中';
      } else if (sprintActive) {
        bubble = `专注冲刺中 · 剩余 ${sprintRemainingText}`;
      } else if (overtimeMode) {
        bubble = `加班成长中 · 今日 +${todayExp.toFixed(2)} EXP`;
      } else if (paydayInfo.isPayday) {
        bubble = '今天发薪日，辛苦付出都有回报！';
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
          petScale: bankPetScale(currentBank.settings),
          petEdgeHide: Boolean(currentBank.settings.petEdgeHide),
          bubble,
          theme: currentBank.settings.theme ?? 'deep',
          countdownText: formatEndCountdown(currentBank.settings.endTime, trackingRef.current),
          paydayText: paydayInfo.enabled ? paydayInfo.label : '',
          isPayday: paydayInfo.isPayday,
          nextGoalText,
          todayExpText: `+${todayExp.toFixed(2)} EXP`,
          expWholeCount: Math.floor(todayOtExp),
          level: careerNow.level,
          levelTitle: careerNow.title,
          nextLevel: careerNow.nextLevel,
          nextLevelTitle: careerNow.nextTitle,
          levelProgress: Math.round(careerNow.percent),
          remainingExpText: `${careerNow.remainingExp.toFixed(1)} EXP`,
          diligence: diligenceNow,
          seasonTierName: seasonNow.tier.name,
          progressGlow: bankProgressGlow(currentBank.settings),
          sprintActive,
          sprintRemainingText,
          petReminder: petReminderRef.current,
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
        // If today was previously unconfigured in days mode and is now valid, refresh today's snapshot only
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
      if (patch.petScale) {
        void invoke('set_pet_scale', { scale: patch.petScale }).catch(() => {});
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
            compLeaveEntries: Array.isArray(parsed.compLeaveEntries)
              ? parsed.compLeaveEntries
              : [],
          };
          setBank(merged);
          setMaskMode(bankDefaultMaskMode(merged.settings));
          const savedScale = bankPetScale(merged.settings);
          if (savedScale !== 1) {
            void invoke('set_pet_scale', { scale: savedScale }).catch(() => {});
          }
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

      // Load optional custom pet image & auto-launch status
      try {
        const img = await invoke<string | null>('get_custom_pet_image');
        if (mounted && img) setCustomPetImage(img);
      } catch {
        // ignore if command not ready
      }
      try {
        const enabled = await invoke<boolean>('get_auto_launch');
        if (mounted) setAutoLaunch(Boolean(enabled));
      } catch {
        // ignore if command not ready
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
      } else if (action.startsWith('set-skin:')) {
        const skin = action.slice('set-skin:'.length) as PetSkinId;
        if (skin in PET_SKINS) {
          updateSettings({ petSkin: skin });
          showToast(`桌宠皮肤已切换：${PET_SKINS[skin].label}`);
        }
      } else if (action.startsWith('set-scale:')) {
        const val = Number(action.slice('set-scale:'.length));
        if (val === 0.8 || val === 1 || val === 1.25) {
          updateSettings({ petScale: val });
          showToast(`桌宠尺寸已切至 ${Math.round(val * 100)}%`);
        }
      } else if (action.startsWith('set-mini:')) {
        const m = action.slice('set-mini:'.length);
        if (m === 'always' || m === 'hover' || m === 'hidden') {
          updateSettings({ miniMode: m, miniInfo: m !== 'hidden' });
        }
      } else if (action === 'cycle-scale') {
        const nextScale = bankNextPetScale(bankPetScale(bankRef.current.settings));
        updateSettings({ petScale: nextScale });
        showToast(`桌宠尺寸已切至 ${Math.round(nextScale * 100)}%`);
      } else if (action === 'toggle-edge-hide') {
        const nextVal = !bankRef.current.settings.petEdgeHide;
        updateSettings({ petEdgeHide: nextVal });
        showToast(nextVal ? '已开启贴边半藏（拖到屏幕左右边缘生效）' : '已关闭贴边半藏');
      } else if (action === 'rest-ack') {
        setRestAlert(false);
        setPetReminder(null);
        setRestSeconds(0);
        updateSettings({ restAckCount: (bankRef.current.settings.restAckCount ?? 0) + 1 });
        celebrateBubbleRef.current = { text: '眼睛休息一下，干劲更足！', until: Date.now() + 3500 };
      } else if (action === 'rest-snooze') {
        setRestAlert(false);
        setPetReminder(null);
        restSnoozeUntilRef.current = Date.now() + 10 * 60 * 1000;
        celebrateBubbleRef.current = { text: '好的，10 分钟后再提醒你喝水~', until: Date.now() + 3200 };
      } else if (action === 'end-signoff') {
        setPetReminder(null);
        setTracking(false);
        setSignedOff(true);
        setReceiptOpen(true);
        updateSettings({ signOffCount: (bankRef.current.settings.signOffCount ?? 0) + 1 });
        void invoke('show_main_window').catch(() => {});
      } else if (action === 'dismiss-reminder') {
        setPetReminder(null);
      } else if (action === 'start-sprint-25' || action === 'start-sprint-45') {
        const mins = action === 'start-sprint-45' ? 45 : 25;
        setSprintEndsAt(Date.now() + mins * 60 * 1000);
        setTracking(true);
        setSignedOff(false);
        celebrateBubbleRef.current = {
          text: `${mins} 分钟专注冲刺开始，加油！`,
          until: Date.now() + 3500,
        };
        showToast(`已开启 ${mins} 分钟专注冲刺`);
      } else if (action === 'stop-sprint') {
        setSprintEndsAt(null);
        showToast('已结束当前专注冲刺');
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

  // Main 1-second sampling loop using native Rust GetLastInputInfo + lock-screen detection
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

      // Lock-screen handling (off / manual / auto)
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
        if (sample && sample.idle_ms >= 15 * 60 * 1000) {
          wasLongIdleRef.current = true;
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
        if (remindMin > 0 && now >= restSnoozeUntilRef.current) {
          setRestSeconds(prev => {
            const next = prev + dtSec;
            if (next >= remindMin * 60) {
              setRestAlert(true);
              setPetReminder({
                kind: 'rest',
                title: '护眼休息提醒',
                body: `已连续专注 ${remindMin} 分钟，起来喝口水、远眺 2 分钟吧！`,
              });
              return 0;
            }
            return next;
          });
        }

        // End-of-day gentle pet reminder (once per day when crossing endTime)
        const endMatch = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(currentBank.settings.endTime || '');
        if (endMatch && endReminderDayRef.current !== todayKey && !signedOffRef.current) {
          const nowDate = new Date(now);
          const endDate = new Date(
            nowDate.getFullYear(),
            nowDate.getMonth(),
            nowDate.getDate(),
            Number(endMatch[1]),
            Number(endMatch[2]),
            0,
          );
          const diffMs = now - endDate.getTime();
          if (diffMs >= 0 && diffMs < 15 * 60 * 1000) {
            endReminderDayRef.current = todayKey;
            setPetReminder(prev =>
              prev ?? {
                kind: 'endTime',
                title: `到下班点啦（${currentBank.settings.endTime}）`,
                body: '今日辛苦了，要现在签章收工吗？',
              },
            );
          }
        }

        // Track long idle (> 15 min) for welcome-back wave
        if (wasLongIdleRef.current) {
          wasLongIdleRef.current = false;
          celebrateBubbleRef.current = {
            text: '欢迎回来！小鲸一直在等你，继续稳稳推进~',
            until: now + 5000,
          };
        }

        // Morning greeting (once per day on first active moment)
        if (morningGreetDayRef.current !== todayKey) {
          morningGreetDayRef.current = todayKey;
          const pd = bankPaydayCountdown(todayKey, currentBank.settings.paydayDay);
          celebrateBubbleRef.current = {
            text: bankMorningGreeting(todayKey, pd.enabled ? pd.label : undefined),
            until: now + 6000,
          };
        }

        // Lunch gentle nudge (12:00 - 12:35, once per day)
        const nowHour = new Date(now).getHours();
        const nowMin = new Date(now).getMinutes();
        if (nowHour === 12 && nowMin <= 35 && lunchGreetDayRef.current !== todayKey) {
          lunchGreetDayRef.current = todayKey;
          celebrateBubbleRef.current = {
            text: '到午饭点啦，记得吃顿热乎的再继续！',
            until: now + 6000,
          };
        }

        // Late-night gentle companionship (21:00+, once per day)
        if (nowHour >= 21 && lateNightGreetDayRef.current !== todayKey) {
          lateNightGreetDayRef.current = todayKey;
          celebrateBubbleRef.current = {
            text: '夜深了还在坚持，小鲸陪你收尾，早点休息哦~',
            until: now + 6500,
          };
        }

        // 2-hour overtime gentle care reminder (once per day)
        const otNow = bankOvertime(nextDay);
        if (otNow >= 7200 && ot2hReminderDayRef.current !== todayKey) {
          ot2hReminderDayRef.current = todayKey;
          setPetReminder(prev =>
            prev ?? {
              kind: 'overtime2h',
              title: '已连续加班 2 小时',
              body: '经验涨了不少，但也记得活动肩颈、早点收工！',
            },
          );
        }
      }

      // Focus Sprint completion check
      if (sprintEndsAtRef.current !== null && now >= sprintEndsAtRef.current) {
        sprintEndsAtRef.current = null;
        setSprintEndsAt(null);
        setSprintsToday(c => c + 1);
        milestoneSeqRef.current += 1;
        triggerBarSparkle();
        celebrateBubbleRef.current = {
          text: '专注冲刺完成！站起来喝口水放松 5 分钟吧！',
          until: now + 6500,
        };
        showToast('恭喜完成一轮专注冲刺！');
      }

      // Broadcast live snapshot to transparent Pet window
      pushPetSnapshot(currentBank, activeNow, now);
    }, 1000);

    return () => window.clearInterval(timer);
  }, [showToast, pushPetSnapshot]);

  // Immediate zero-latency push to PetWindow whenever user toggles mask/tracking/skin/mini/theme/motion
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
    bank.settings.petScale,
    bank.settings.petEdgeHide,
    bank.settings.paydayDay,
    petReminder,
    sprintEndsAt,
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
  const titleStyle = bankTitleStyle(bank.settings);
  const progressGlow = bankProgressGlow(bank.settings);
  const glowSpec = PROGRESS_GLOWS[progressGlow] || PROGRESS_GLOWS.ocean;
  const career = useMemo(() => bankCareerProfile(bank.days, titleStyle), [bank.days, titleStyle]);
  const allSeasons = useMemo(() => bankAllSeasons(bank.days, monthKey), [bank.days, monthKey]);
  const currentSeason = allSeasons.find(s => s.month === monthKey) ?? bankSeasonProfile(bank.days, monthKey);
  const pastSeasons = useMemo(() => allSeasons.filter(s => s.month !== monthKey), [allSeasons, monthKey]);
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
    updateSettings({ signOffCount: (bankRef.current.settings.signOffCount ?? 0) + 1 });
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

  const handleImportLedger = async (mode: 'merge' | 'replace') => {
    try {
      const raw = await invoke<string | null>('pick_import_ledger_file');
      if (!raw) return;
      const incoming = JSON.parse(raw) as Partial<WorkBank>;
      const { merged, addedDays, updatedDays } = bankMergeLedgers(bankRef.current, incoming, mode);
      setBank(merged);
      setMaskMode(bankDefaultMaskMode(merged.settings));
      dirtyRef.current = true;
      await persistNow(merged);
      showToast(
        mode === 'replace'
          ? `已覆盖恢复账本（共 ${addedDays} 天记录，原账本已留 .bak 备份）`
          : `智能合并完成：新增 ${addedDays} 天，更新 ${updatedDays} 天`,
      );
    } catch (err) {
      showToast(`导入账本失败：${String(err)}`);
    }
  };

  const handleAddCompLeave = (days: number, note: string) => {
    const entry: CompLeaveEntry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      date: todayKey,
      days,
      note,
    };
    setBank(prev => {
      const next: WorkBank = {
        ...prev,
        compLeaveEntries: [...(prev.compLeaveEntries ?? []), entry],
      };
      dirtyRef.current = true;
      void persistNow(next);
      return next;
    });
    showToast(`已核销调休 ${days} 天`);
  };

  const handleRemoveCompLeave = (id: string) => {
    setBank(prev => {
      const next: WorkBank = {
        ...prev,
        compLeaveEntries: (prev.compLeaveEntries ?? []).filter(e => e.id !== id),
      };
      dirtyRef.current = true;
      void persistNow(next);
      return next;
    });
    showToast('已撤销该条调休核销');
  };

  const startFocusSprint = (mins: number) => {
    setSprintEndsAt(Date.now() + mins * 60 * 1000);
    setTracking(true);
    setSignedOff(false);
    celebrateBubbleRef.current = { text: `${mins} 分钟专注冲刺开始，加油！`, until: Date.now() + 3500 };
    showToast(`已开启 ${mins} 分钟专注冲刺`);
  };

  const activeSkin = bank.settings.petSkin ?? 'default';
  const headerAvatarSrc = bankPetAvatarUrl(activeSkin, customPetImage);

  const statusText =
    isLocked && bankLockMode(bank.settings) !== 'off'
      ? 'Windows 锁屏暂停'
      : !tracking
        ? signedOff
          ? '今日已收工'
          : '已暂停计时'
        : isActive
          ? '键鼠活跃计时中'
          : '短暂空闲（不计入）';

  const statusPill =
    isLocked && bankLockMode(bank.settings) !== 'off'
      ? { label: '锁屏暂停', cls: 'bg-rose-500/20 text-rose-400' }
      : !tracking
        ? { label: signedOff ? '已收工' : '已暂停', cls: 'bg-slate-500/20 text-slate-400' }
        : isActive
          ? { label: '活跃中', cls: 'bg-emerald-500/20 text-emerald-400' }
          : { label: '空闲待机', cls: 'bg-amber-500/20 text-amber-400' };

  const etaNextGoalText = useMemo(() => {
    if (!goalProgress.nextGoal || todayDay.hourlyRate <= 0) return '';
    const mins = Math.max(
      1,
      Math.ceil((goalProgress.remainingToNext / todayDay.hourlyRate) * 60),
    );
    return mins >= 60 ? `${Math.floor(mins / 60)}小时${mins % 60}分` : `${mins}分钟`;
  }, [goalProgress.nextGoal, goalProgress.remainingToNext, todayDay.hourlyRate]);

  const motionEnabled = bank.settings.motion !== false;
  const overtimeModeNow = bankIsOvertimeMode(todayDay, isActive && tracking);
  const todayExpBreakdown = bankDayExp(todayDay);
  const todayExpNow = todayExpBreakdown.totalExp;
  const mainBarActive = tracking && isActive && !(isLocked && bankLockMode(bank.settings) !== 'off');

  return (
    <div
      data-theme={theme}
      className={`flex flex-col h-full transition-colors ${themeClasses.root}`}
      style={getThemeBackgroundStyle(theme, themeAlpha)}
    >
      {/* Top Header Bar */}
      <header className={`px-3.5 pt-3 pb-2 space-y-2 border-b ${themeClasses.border}`}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <img
              src={headerAvatarSrc}
              alt="logo"
              className="w-8 h-8 rounded-lg object-contain bg-sky-500/15 p-0.5 shrink-0"
              onError={e => {
                (e.currentTarget as HTMLImageElement).src = '/assets/whale-face.png';
              }}
            />
            <div className="min-w-0">
              <h1 className="text-sm font-bold leading-tight truncate">上班鼓励器 · 工时银行</h1>
              <p className={`text-[11px] truncate ${themeClasses.sub}`}>
                {todayKey} · {statusText}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              title="切换隐私遮罩（全遮 / 尾数 / 明文）"
              onClick={() => setMaskMode(prev => bankNextMaskMode(prev))}
              className={`px-2 py-1.5 rounded-lg text-[11px] flex items-center gap-1 cursor-pointer ${themeClasses.btn}`}
            >
              {maskMode === 'none' ? <Eye size={13} /> : <EyeOff size={13} />}
              <span>{maskMode === 'full' ? '全遮' : maskMode === 'partial' ? '尾数' : '明文'}</span>
            </button>
            <button
              type="button"
              title={tracking ? '暂停采样' : '开始采样'}
              onClick={handleToggleTracking}
              className={`p-1.5 rounded-lg cursor-pointer ${
                tracking
                  ? 'bg-emerald-600/85 hover:bg-emerald-500 text-white'
                  : 'bg-amber-600/85 hover:bg-amber-500 text-white'
              }`}
            >
              {tracking ? <Pause size={14} /> : <Play size={14} />}
            </button>
            <button
              type="button"
              title={bank.settings.alwaysOnTop ? '取消置顶窗口' : '置顶窗口'}
              onClick={() => updateSettings({ alwaysOnTop: !bank.settings.alwaysOnTop })}
              className={`p-1.5 rounded-lg cursor-pointer ${
                bank.settings.alwaysOnTop
                  ? 'bg-sky-600 text-white'
                  : themeClasses.btn
              }`}
            >
              <Pin size={14} />
            </button>
            <button
              type="button"
              title="收起到桌面小鲸"
              onClick={() => void invoke('hide_main_window').catch(() => {})}
              className={`p-1.5 rounded-lg cursor-pointer ${themeClasses.btn}`}
            >
              <Minimize2 size={14} />
            </button>
          </div>
        </div>

        {/* Theme Quick-Switcher Strip */}
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <div className={`inline-flex rounded-lg p-0.5 ${themeClasses.subtleBg}`}>
            {(['deep', 'cream', 'glass'] as const).map(t => (
              <button
                key={t}
                type="button"
                onClick={() => updateSettings({ theme: t })}
                className={`px-2 py-0.5 rounded-md cursor-pointer transition ${
                  theme === t ? 'bg-sky-600 text-white font-semibold' : themeClasses.sub
                }`}
              >
                {THEME_LABELS[t]}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2 min-w-0">
            {paydayInfo.enabled && (
              <span
                className={`px-1.5 py-0.5 rounded-md text-[10px] font-medium shrink-0 ${
                  paydayInfo.isPayday
                    ? 'bg-amber-500/25 text-amber-300'
                    : `${themeClasses.subtleBg} ${themeClasses.accent}`
                }`}
              >
                {paydayInfo.label}
              </span>
            )}
            <span className={`tabular-nums truncate ${themeClasses.sub}`}>
              {formatEndCountdown(bank.settings.endTime, tracking)}
            </span>
          </div>
        </div>
      </header>

      {/* Fatal storage protection banner */}
      {fatalError && (
        <div className="mx-3.5 mt-2.5 p-3 rounded-xl bg-red-900/40 border border-red-500/60 text-xs text-red-200">
          <strong>数据保护已触发：</strong>
          {fatalError}
        </div>
      )}

      {/* Rest reminder banner */}
      {restAlert && (
        <div className="mx-3.5 mt-2.5 p-2.5 rounded-xl bg-emerald-900/40 border border-emerald-500/50 text-xs flex items-center justify-between gap-2 text-emerald-100">
          <span>
            已连续专注 {bank.settings.restReminderMinutes} 分钟，起来喝口水、远眺 2 分钟吧！
          </span>
          <button
            type="button"
            onClick={() => {
              setRestAlert(false);
              setPetReminder(null);
              updateSettings({ restAckCount: (bankRef.current.settings.restAckCount ?? 0) + 1 });
            }}
            className="px-2 py-1 rounded bg-emerald-600/70 hover:bg-emerald-600 text-white cursor-pointer shrink-0"
          >
            知道了
          </button>
        </div>
      )}

      {/* Goal unlock celebration banner */}
      {goalCelebration && (
        <div className="mx-3.5 mt-2.5 p-2.5 rounded-xl bg-amber-500/20 border border-amber-400/50 text-xs flex items-center justify-between gap-2 text-amber-200">
          <span className="flex items-center gap-1.5 font-medium">
            <Trophy size={14} className="text-amber-300 shrink-0" />
            {goalCelebration}
          </span>
          <button
            type="button"
            onClick={() => setGoalCelebration('')}
            className="text-[11px] opacity-80 hover:opacity-100 cursor-pointer"
          >
            关闭
          </button>
        </div>
      )}

      {/* Main Scroll Area */}
      <main className="flex-1 overflow-y-auto px-3.5 py-3 space-y-3">
        {tab === 'today' && (
          <>
            {/* Unconfigured Days Mode Alert */}
            {todayDay.unconfigured && (
              <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-400/40 text-xs flex items-center justify-between gap-2">
                <span>当前为计薪日模式，本月（{monthKey}）尚未配置计薪天数。</span>
                <button
                  type="button"
                  onClick={() => setTab('settings')}
                  className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-white shrink-0 cursor-pointer"
                >
                  去设置
                </button>
              </div>
            )}

            {/* Hero Earnings Card */}
            <section className={`rounded-2xl border p-4 ${themeClasses.card}`}>
              <div className="flex items-center justify-between gap-2">
                <span className={`text-xs ${themeClasses.sub}`}>
                  {bankIsRestDay(todayDay)
                    ? '今日休息日（活跃时间仅计入加班与成长）'
                    : '今日参考金额（点击切换隐私遮罩）'}
                </span>
                <span
                  className={`text-[11px] px-2 py-0.5 rounded-full flex items-center gap-1 ${statusPill.cls}`}
                >
                  {isLocked && bankLockMode(bank.settings) !== 'off' && <Lock size={10} />}
                  {statusPill.label}
                </span>
              </div>

              <button
                type="button"
                onClick={() => setMaskMode(prev => bankNextMaskMode(prev))}
                title="点击切换隐私遮罩"
                className={`block text-left text-3xl font-bold tracking-tight mt-1 tabular-nums cursor-pointer ${themeClasses.accent}`}
              >
                {bankFormatMoney(todayEarned, 4, maskMode)}
              </button>

              <div className="mt-3">
                <div className="flex justify-between text-xs mb-1">
                  <span className={themeClasses.sub}>
                    计划进度（{bankFormatDuration(todayDay.activeSeconds)} / {todayDay.dayHours}h）
                  </span>
                  <span className="font-medium tabular-nums">{todayPct.toFixed(1)}%</span>
                </div>
                <div
                  className={`relative h-2.5 rounded-full bg-slate-500/25 overflow-hidden ${
                    barSparkle && motionEnabled ? 'progress-sparkle' : ''
                  }`}
                >
                  {/* Milestone quarter ticks */}
                  {[25, 50, 75].map(mark => (
                    <span
                      key={mark}
                      className="pointer-events-none absolute top-0 bottom-0 w-[1px] bg-white/15 z-10"
                      style={{ left: `${mark}%` }}
                    />
                  ))}
                  <div
                    className={`relative h-full rounded-full transition-all duration-500 ${
                      overtimeModeNow
                        ? glowSpec.overtimeBarClass
                        : mainBarActive
                          ? glowSpec.normalBarClass
                          : 'bg-slate-500/70'
                    } ${motionEnabled && mainBarActive ? 'progress-shimmer' : ''} ${
                      motionEnabled && overtimeModeNow && mainBarActive
                        ? 'progress-overtime-pulse'
                        : ''
                    }`}
                    style={{ width: `${todayPct}%` }}
                  >
                    {motionEnabled && mainBarActive && todayPct > 2 && todayPct < 100 && (
                      <span className="progress-glow-dot absolute right-0 top-1/2 w-2 h-2 rounded-full bg-white shadow-[0_0_8px_2px_rgba(255,255,255,0.9)]" />
                    )}
                  </div>
                </div>
              </div>

              {/* Live Overtime Growth Strip (auto-expands in overtime mode) */}
              {overtimeModeNow && (
                <div className="mt-3 rounded-xl border border-amber-400/40 bg-amber-500/10 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-amber-300 flex items-center gap-1.5">
                      <Sparkles size={13} /> 加班成长实况 · Lv.{career.level} {career.title} · 本月{currentSeason.tier.name}
                    </span>
                    <span className="text-xs font-bold text-amber-200 tabular-nums shrink-0">
                      今日 +{todayExpNow.toFixed(2)} EXP
                    </span>
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className={themeClasses.sub}>
                        距 Lv.{career.nextLevel}（{career.nextTitle}）还差 {career.remainingExp.toFixed(1)} EXP
                      </span>
                      <span className="text-amber-300 font-medium tabular-nums">
                        {career.percent.toFixed(1)}%
                      </span>
                    </div>
                    <div className="relative h-2 rounded-full bg-amber-950/50 overflow-hidden">
                      <div
                        className={`relative h-full rounded-full transition-all duration-500 ${glowSpec.overtimeBarClass} ${
                          motionEnabled && mainBarActive
                            ? 'progress-shimmer progress-overtime-pulse'
                            : ''
                        }`}
                        style={{ width: `${Math.max(3, career.percent)}%` }}
                      />
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-amber-200/90">
                    <span>
                      今日勤奋超过 <strong>{diligence}%</strong> 同行
                      {growthHistory.beatsMonthRecord
                        ? ' · 已破本月纪录'
                        : growthHistory.beatsRecentAvg
                          ? ' · 高于近30天均值'
                          : ''}
                    </span>
                    <span className={themeClasses.sub}>记得适时休息</span>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-3 gap-2 mt-3.5">
                <div className={`rounded-xl p-2.5 ${themeClasses.subtleBg}`}>
                  <div className={`text-[11px] ${themeClasses.sub}`}>今日加班</div>
                  <div className="text-sm font-semibold tabular-nums mt-0.5">
                    {bankFormatDuration(todayOvertime)}
                  </div>
                </div>
                <div className={`rounded-xl p-2.5 ${themeClasses.subtleBg}`}>
                  <div className={`text-[11px] ${themeClasses.sub}`}>本月赛季</div>
                  <div className="text-sm font-semibold mt-0.5 truncate">
                    {currentSeason.tier.name} · {currentSeason.monthExp.toFixed(0)}
                  </div>
                </div>
                <div className={`rounded-xl p-2.5 ${themeClasses.subtleBg}`}>
                  <div className={`text-[11px] ${themeClasses.sub}`}>生涯等级</div>
                  <div className="text-sm font-semibold mt-0.5 truncate">
                    Lv.{career.level} {career.title}
                  </div>
                </div>
              </div>

              <div className="mt-3.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  {sprintEndsAt && sprintEndsAt > nowMs ? (
                    <button
                      type="button"
                      onClick={() => setSprintEndsAt(null)}
                      className="px-2 py-1 rounded-lg bg-rose-500/20 border border-rose-400/40 text-rose-300 text-[11px] flex items-center gap-1 cursor-pointer tabular-nums"
                      title="点击结束当前专注冲刺"
                    >
                      <Timer size={12} />
                      <span>
                        冲刺{' '}
                        {String(Math.floor(Math.max(0, Math.ceil((sprintEndsAt - nowMs) / 1000)) / 60)).padStart(2, '0')}
                        :
                        {String(Math.max(0, Math.ceil((sprintEndsAt - nowMs) / 1000)) % 60).padStart(2, '0')}
                      </span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => startFocusSprint(25)}
                      className={`px-2 py-1 rounded-lg text-[11px] flex items-center gap-1 cursor-pointer ${themeClasses.btn}`}
                      title="开启 25 分钟专注冲刺（右键小鲸可选 45 分钟）"
                    >
                      <Timer size={12} />
                      <span>冲刺 25m{sprintsToday > 0 ? ` (${sprintsToday})` : ''}</span>
                    </button>
                  )}
                  <span className={`text-[11px] truncate ${themeClasses.sub}`}>
                    {bankMaskTimeout(bank.settings) > 0 && maskMode === 'none'
                      ? `${bankMaskTimeout(bank.settings)}s后重遮`
                      : bank.settings.calculationMode === 'days'
                        ? '计薪日'
                        : '月工时'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleSignOff}
                  className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-amber-600 to-rose-600 hover:from-amber-500 hover:to-rose-500 text-white text-xs font-semibold shadow-sm flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <Stamp size={13} /> 今日收工 · 签章
                </button>
              </div>
            </section>

            {/* Milestone Goals Progress Card */}
            <section className={`rounded-2xl border p-3.5 space-y-2.5 ${themeClasses.card}`}>
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xs font-semibold flex items-center gap-1.5">
                  <Target size={14} className="text-amber-400" />
                  今日里程碑进度
                  {goalProgress.isCustom && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300 font-normal">
                      自定义
                    </span>
                  )}
                </h2>
                <span className={`text-[11px] tabular-nums ${themeClasses.sub}`}>
                  已解锁 {goalProgress.unlocked.length}/{goalProgress.goals.length}
                </span>
              </div>

              {goalProgress.nextGoal ? (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span>
                      下一目标：<strong>{goalProgress.nextGoal.name}</strong>
                      <span className={`ml-1 font-mono ${themeClasses.sub}`}>
                        (¥{goalProgress.nextGoal.value})
                      </span>
                    </span>
                    <span className="tabular-nums font-medium">
                      {goalProgress.percentToNext.toFixed(0)}%
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-500/25 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-amber-400 transition-all duration-300"
                      style={{ width: `${goalProgress.percentToNext}%` }}
                    />
                  </div>
                  <div className={`text-[11px] ${themeClasses.sub}`}>
                    还差 {bankFormatMoney(goalProgress.remainingToNext, 2, maskMode)}
                    {etaNextGoalText ? `（约 ${etaNextGoalText}）` : ''}
                  </div>
                </div>
              ) : (
                <div className="text-xs text-emerald-400 font-medium flex items-center gap-1.5">
                  <Trophy size={14} /> 今日全部里程碑目标均已达成！
                </div>
              )}

              {/* Goal Chips */}
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {goalProgress.goals.map(g => {
                  const done = todayEarned >= g.value - 1e-6;
                  return (
                    <span
                      key={`${g.name}-${g.value}`}
                      className={`px-2 py-0.5 rounded-full text-[10px] flex items-center gap-1 border ${
                        done
                          ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-300 font-medium'
                          : `${themeClasses.subtleBg} ${themeClasses.border} ${themeClasses.sub}`
                      }`}
                    >
                      {done && <CheckCircle2 size={10} />}
                      <span>{g.name}</span>
                      <span className="font-mono opacity-80">¥{g.value}</span>
                    </span>
                  );
                })}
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
                  type="button"
                  onClick={addManualNote}
                  className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <Plus size={13} /> 记一笔
                </button>
              </div>
              {(todayDay.manualEntries?.length ?? 0) > 0 && (
                <ul className="mt-2.5 space-y-1">
                  {todayDay.manualEntries!.map((item, idx) => (
                    <li
                      key={item.id ?? idx}
                      className={`text-xs flex items-center justify-between gap-2 px-2 py-1 rounded ${themeClasses.subtleBg} ${themeClasses.sub}`}
                    >
                      <span className="truncate">
                        {item.time ? `[${item.time}] ` : ''}
                        {item.note}
                      </span>
                      <span className="flex items-center gap-2 shrink-0">
                        <span className="font-mono">{item.minutes} 分钟</span>
                        <button
                          type="button"
                          onClick={() => removeManualNote(item.id, idx)}
                          className="text-rose-400/80 hover:text-rose-400 cursor-pointer"
                          title="删除备注"
                        >
                          <Trash2 size={12} />
                        </button>
                      </span>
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
            unlockedGlows={unlockedGlows}
            onUpdateSettings={updateSettings}
            onTogglePetVisible={visible => {
              setPetVisible(visible);
              void invoke('set_pet_visible', { visible }).catch(() => {});
            }}
            onToggleAutoLaunch={enabled => void handleToggleAutoLaunch(enabled)}
            onImportCustomPetImage={() => void handleImportCustomPetImage()}
            onClearCustomPetImage={() => void handleClearCustomPetImage()}
            onImportLedger={mode => void handleImportLedger(mode)}
            onOpenDataDir={() => void invoke('open_data_dir').catch(() => {})}
          />
        )}
      </main>

      {/* Toast */}
      {statusNotice && (
        <div className="mx-3.5 mb-2 px-3 py-1.5 rounded-lg bg-sky-600/95 text-white text-xs text-center shadow">
          {statusNotice}
        </div>
      )}

      {/* Bottom Tab Bar */}
      <nav className={`grid grid-cols-4 border-t ${themeClasses.border} ${themeClasses.subtleBg}`}>
        {(
          [
            ['today', '今日', Activity],
            ['growth', '成长', Award],
            ['history', '每天都算数', Calendar],
            ['settings', '设置', Settings],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`py-2.5 flex flex-col items-center gap-0.5 text-[11px] cursor-pointer transition ${
              tab === id ? `${themeClasses.accent} font-semibold` : themeClasses.sub
            }`}
          >
            <Icon size={15} />
            <span>{label}</span>
          </button>
        ))}
      </nav>

      {/* Celebratory Daily Sign-Off Receipt Modal */}
      <ReceiptModal
        open={receiptOpen}
        dateKey={todayKey}
        day={todayDay}
        monthAmount={monthTotals.amount}
        maskMode={maskMode}
        theme={theme}
        careerLabel={`Lv.${career.level} ${career.title}`}
        seasonLabel={`${currentSeason.month} ${currentSeason.tier.name}`}
        storageWarning={Boolean(fatalError)}
        onClose={() => setReceiptOpen(false)}
        onNotify={showToast}
      />
    </div>
  );
};
