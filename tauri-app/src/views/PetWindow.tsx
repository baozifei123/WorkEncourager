import React, { useEffect, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import {
  AI_HEAT_META,
  AiHeatLevel,
  ENCOURAGEMENT_QUOTES,
  FortuneSlip,
  HEADPAT_QUOTES,
  MaskMode,
  MiniMode,
  PetSkinId,
  ProgressGlowId,
  RAPID_POKE_QUOTES,
  ThemeMode,
  bankDrawFortune,
} from '../lib/bankCore';
import { getPetThemeTokens, getProgressBarClass, resolveSkinPoseSrc } from '../components/theme';

export interface PetReminder {
  kind: 'rest' | 'endTime' | 'overtime2h';
  title: string;
  body: string;
}

export interface PetSnapshot {
  moneyText: string;
  maskMode?: MaskMode;
  activeText: string;
  overtimeText?: string;
  progress: number;
  active: boolean;
  tracking: boolean;
  overtime: boolean;
  locked?: boolean;
  motion?: boolean;
  pose: string;
  skin: PetSkinId;
  customImage?: string | null;
  miniMode?: MiniMode;
  miniInfo: boolean;
  petScale?: 0.8 | 1 | 1.25;
  petEdgeHide?: boolean;
  bubble: string;
  theme?: ThemeMode;
  countdownText?: string;
  paydayText?: string;
  isPayday?: boolean;
  nextGoalText?: string;
  todayExpText?: string;
  expWholeCount?: number;
  level?: number;
  levelTitle?: string;
  nextLevel?: number;
  nextLevelTitle?: string;
  levelProgress?: number;
  remainingExpText?: string;
  diligence?: number;
  seasonTierName?: string;
  progressGlow?: ProgressGlowId;
  sprintActive?: boolean;
  sprintRemainingText?: string;
  aiTodayText?: string;
  aiLast1hText?: string;
  aiLast15mText?: string;
  aiHeatLevel?: AiHeatLevel;
  aiPetReaction?: boolean;
  aiPreviewActive?: boolean;
  aiMilestoneEvent?: { label: string; seq: number } | null;
  aiOverheatBubbleEvent?: { text: string; seq: number } | null;
  petReminder?: PetReminder | null;
  milestoneSeq?: number;
  levelUpEvent?: { level: number; title: string; seq: number } | null;
}

const DEFAULT_SNAP: PetSnapshot = {
  moneyText: '¥ ****',
  maskMode: 'partial',
  activeText: '00:00:00',
  overtimeText: '00:00:00',
  progress: 0,
  active: true,
  tracking: true,
  overtime: false,
  locked: false,
  motion: true,
  pose: 'working',
  skin: 'default',
  customImage: null,
  miniMode: 'always',
  miniInfo: true,
  petScale: 1,
  petEdgeHide: false,
  bubble: '',
  theme: 'deep',
  countdownText: '',
  paydayText: '',
  isPayday: false,
  nextGoalText: '',
  todayExpText: '+0.00 EXP',
  expWholeCount: 0,
  level: 1,
  levelTitle: '萌芽',
  nextLevel: 2,
  nextLevelTitle: '积跬步',
  levelProgress: 0,
  remainingExpText: '300.0 EXP',
  diligence: 50,
  seasonTierName: '见习',
  progressGlow: 'ocean',
  sprintActive: false,
  sprintRemainingText: '',
  aiTodayText: '',
  aiLast1hText: '',
  aiLast15mText: '',
  aiHeatLevel: 'calm',
  aiPetReaction: true,
  aiMilestoneEvent: null,
  aiOverheatBubbleEvent: null,
  petReminder: null,
  milestoneSeq: 0,
  levelUpEvent: null,
};

const MASK_MODE_TITLES: Record<MaskMode, string> = {
  full: '当前全遮 · 点击切至尾数',
  partial: '当前半隐 · 点击切至明文',
  none: '当前明文 · 点击切至全遮',
};

interface FloatingParticle {
  id: number;
  label: string;
  tone: 'exp' | 'heart' | 'spark';
  offsetX: number;
}

export const PetWindow: React.FC = () => {
  const [snap, setSnap] = useState<PetSnapshot>(DEFAULT_SNAP);
  const [blinking, setBlinking] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [hoverCardVisible, setHoverCardVisible] = useState(false);
  const [bouncing, setBouncing] = useState(false);
  const [sparkling, setSparkling] = useState(false);
  const [tempPose, setTempPose] = useState<{ pose: string; until: number } | null>(null);
  const [levelUpBubble, setLevelUpBubble] = useState('');
  const [clickBubble, setClickBubble] = useState('');
  const [activeFortune, setActiveFortune] = useState<FortuneSlip | null>(null);
  const [particles, setParticles] = useState<FloatingParticle[]>([]);
  const [dockedSide, setDockedSide] = useState<'left' | 'right' | null>(null);
  const [isTucked, setIsTucked] = useState(false);

  const quoteIndexRef = useRef(0);
  const headpatIndexRef = useRef(0);
  const rapidPokeTimesRef = useRef<number[]>([]);
  const bubbleTimerRef = useRef<number | null>(null);
  const hoverTimerRef = useRef<number | null>(null);
  const tuckTimerRef = useRef<number | null>(null);
  const clickTimerRef = useRef<number | null>(null);
  const bounceTimerRef = useRef<number | null>(null);
  const sparkleTimerRef = useRef<number | null>(null);
  const tempPoseTimerRef = useRef<number | null>(null);
  const dragStartRef = useRef<{ x: number; y: number; relY: number; dragged: boolean } | null>(null);
  const ignoreNextClickUntilRef = useRef<number>(0);
  const moveDebounceRef = useRef<number | null>(null);
  const mountedAtRef = useRef<number>(Date.now());
  const prevExpWholeRef = useRef<number | null>(null);
  const prevMilestoneSeqRef = useRef<number | null>(null);
  const prevLevelUpSeqRef = useRef<number | null>(null);
  const prevAiMilestoneSeqRef = useRef<number | null>(null);
  const prevAiOverheatSeqRef = useRef<number | null>(null);
  const particleSeqRef = useRef<number>(1);
  const expandedRef = useRef<boolean>(false);
  const snapRef = useRef<PetSnapshot>(snap);
  snapRef.current = snap;
  const dockedSideRef = useRef<'left' | 'right' | null>(dockedSide);
  dockedSideRef.current = dockedSide;
  const isTuckedRef = useRef<boolean>(isTucked);
  isTuckedRef.current = isTucked;

  const spawnParticle = (label: string, tone: FloatingParticle['tone'], offsetX = 0) => {
    if (snapRef.current.motion === false) return;
    const id = particleSeqRef.current++;
    setParticles(curr => [...curr.slice(-4), { id, label, tone, offsetX }]);
    window.setTimeout(() => {
      setParticles(curr => curr.filter(item => item.id !== id));
    }, 2200);
  };

  const setTemporaryPose = (pose: string, durationMs: number) => {
    if (tempPoseTimerRef.current) window.clearTimeout(tempPoseTimerRef.current);
    setTempPose({ pose, until: Date.now() + durationMs });
    tempPoseTimerRef.current = window.setTimeout(() => {
      setTempPose(null);
      tempPoseTimerRef.current = null;
    }, durationMs);
  };

  const showBubbleText = (text: string, durationMs = 4200) => {
    setClickBubble(text);
    if (bubbleTimerRef.current) window.clearTimeout(bubbleTimerRef.current);
    bubbleTimerRef.current = window.setTimeout(() => {
      setClickBubble('');
      bubbleTimerRef.current = null;
    }, durationMs);
  };

  const triggerPetBounce = () => {
    if (snapRef.current.motion === false) return;
    if (bounceTimerRef.current) window.clearTimeout(bounceTimerRef.current);
    setBouncing(false);
    window.requestAnimationFrame(() => {
      setBouncing(true);
      bounceTimerRef.current = window.setTimeout(() => {
        setBouncing(false);
        bounceTimerRef.current = null;
      }, 500);
    });
  };

  const triggerSparkle = () => {
    if (sparkleTimerRef.current) window.clearTimeout(sparkleTimerRef.current);
    setSparkling(true);
    sparkleTimerRef.current = window.setTimeout(() => {
      setSparkling(false);
      sparkleTimerRef.current = null;
    }, 2200);
  };

  const handleDrawFortune = () => {
    setHoverCardVisible(false);
    triggerPetBounce();
    setTemporaryPose('celebrate', 2400);
    spawnParticle('✨', 'spark', -18);
    spawnParticle('🎲', 'spark', 18);
    setActiveFortune(bankDrawFortune());
  };

  const handleFeedPet = (kind: 'fish' | 'coffee') => {
    setHoverCardVisible(false);
    setActiveFortune(null);
    triggerPetBounce();
    setTemporaryPose('celebrate', 3200);
    if (kind === 'coffee') {
      spawnParticle('☕', 'heart', -14);
      spawnParticle('💛', 'heart', 14);
      showBubbleText('咕嘟咕嘟~ 冰美式超提神，陪你一口气冲到底！', 4200);
    } else {
      spawnParticle('🐟', 'heart', -14);
      spawnParticle('💛', 'heart', 14);
      showBubbleText('嗷呜~ 小鱼干真香！元气满格，今天一定顺顺利利！', 4200);
    }
  };

  const persistPetPosition = async () => {
    if (isTuckedRef.current || expandedRef.current) return;
    try {
      const pos = await invoke<{ x: number; y: number } | null>('get_pet_position');
      const action = pos ? `pet-moved:${pos.x},${pos.y}` : 'pet-moved';
      await invoke('trigger_action_from_pet', { action });
    } catch {
      void invoke('trigger_action_from_pet', { action: 'pet-moved' }).catch(() => {});
    }
    if (snapRef.current.petEdgeHide) {
      try {
        const side = await invoke<string | null>('check_pet_edge_dock');
        setDockedSide(side === 'left' || side === 'right' ? side : null);
      } catch {
        setDockedSide(null);
      }
    } else {
      setDockedSide(null);
    }
  };

  const petScale = snap.petScale === 0.8 || snap.petScale === 1.25 ? snap.petScale : 1;
  const needsExpanded = Boolean(snap.petReminder || activeFortune);

  useEffect(() => {
    if (expandedRef.current === needsExpanded) return;
    expandedRef.current = needsExpanded;
    void invoke('set_pet_expanded', { expanded: needsExpanded, scale: petScale }).catch(() => {});
  }, [needsExpanded, petScale]);

  useEffect(() => {
    if ((!snap.petEdgeHide || needsExpanded) && isTucked && dockedSide) {
      setIsTucked(false);
      void invoke('set_pet_edge_tucked', { side: dockedSide, tucked: false }).catch(() => {});
      if (!snap.petEdgeHide) setDockedSide(null);
    }
  }, [snap.petEdgeHide, needsExpanded, isTucked, dockedSide]);

  useEffect(() => {
    document.body.classList.add('pet-mode');

    const unlistenSnap = listen<PetSnapshot>('workbank:pet-snapshot', event => {
      const payload = event.payload;
      setSnap(prev => ({ ...prev, ...payload }));

      if (typeof payload.expWholeCount === 'number') {
        if (prevExpWholeRef.current !== null && payload.expWholeCount > prevExpWholeRef.current) {
          if (payload.overtime && payload.active && payload.tracking && payload.motion !== false) {
            const diff = payload.expWholeCount - prevExpWholeRef.current;
            spawnParticle(`+${diff} EXP`, 'exp', 0);
          }
        }
        prevExpWholeRef.current = payload.expWholeCount;
      }

      if (typeof payload.milestoneSeq === 'number') {
        if (prevMilestoneSeqRef.current !== null && payload.milestoneSeq > prevMilestoneSeqRef.current) {
          if (payload.motion !== false) triggerSparkle();
        }
        prevMilestoneSeqRef.current = payload.milestoneSeq;
      }

      if (payload.levelUpEvent && payload.levelUpEvent.seq > 0) {
        if (prevLevelUpSeqRef.current !== null && payload.levelUpEvent.seq > prevLevelUpSeqRef.current) {
          const msg = `升级！Lv.${payload.levelUpEvent.level} ${payload.levelUpEvent.title}`;
          setLevelUpBubble(msg);
          setTemporaryPose('celebrate', 4200);
          if (payload.motion !== false) triggerSparkle();
          window.setTimeout(() => {
            setLevelUpBubble(curr => (curr === msg ? '' : curr));
          }, 4200);
        }
        prevLevelUpSeqRef.current = payload.levelUpEvent.seq;
      } else if (prevLevelUpSeqRef.current === null) {
        prevLevelUpSeqRef.current = 0;
      }

      if (payload.aiMilestoneEvent && payload.aiMilestoneEvent.seq > 0) {
        if (
          prevAiMilestoneSeqRef.current !== null &&
          payload.aiMilestoneEvent.seq > prevAiMilestoneSeqRef.current
        ) {
          if (payload.aiPetReaction !== false) {
            triggerPetBounce();
            if (payload.motion !== false) triggerSparkle();
            spawnParticle(payload.aiMilestoneEvent.label, 'exp', 0);
          }
        }
        prevAiMilestoneSeqRef.current = payload.aiMilestoneEvent.seq;
      } else if (prevAiMilestoneSeqRef.current === null) {
        prevAiMilestoneSeqRef.current = 0;
      }

      if (payload.aiOverheatBubbleEvent && payload.aiOverheatBubbleEvent.seq > 0) {
        if (
          prevAiOverheatSeqRef.current !== null &&
          payload.aiOverheatBubbleEvent.seq > prevAiOverheatSeqRef.current
        ) {
          if (payload.aiPetReaction !== false && !payload.petReminder) {
            showBubbleText(payload.aiOverheatBubbleEvent.text, 4800);
          }
        }
        prevAiOverheatSeqRef.current = payload.aiOverheatBubbleEvent.seq;
      } else if (prevAiOverheatSeqRef.current === null) {
        prevAiOverheatSeqRef.current = 0;
      }
    });

    const unlistenInteract = listen<string>('workbank:pet-interact', event => {
      if (event.payload === 'fortune') {
        handleDrawFortune();
      } else if (event.payload === 'feed-fish') {
        handleFeedPet('fish');
      } else if (event.payload === 'feed-coffee') {
        handleFeedPet('coffee');
      }
    });

    const blinkTimer = window.setInterval(() => {
      setBlinking(true);
      window.setTimeout(() => setBlinking(false), 240);
    }, 5200);

    let unlistenMove: (() => void) | null = null;
    try {
      const win = getCurrentWindow();
      void win
        .onMoved(() => {
          if (Date.now() - mountedAtRef.current < 1200 || isTuckedRef.current || expandedRef.current) {
            return;
          }
          if (moveDebounceRef.current) window.clearTimeout(moveDebounceRef.current);
          moveDebounceRef.current = window.setTimeout(() => {
            moveDebounceRef.current = null;
            void persistPetPosition();
          }, 420);
        })
        .then(fn => {
          unlistenMove = fn;
        })
        .catch(() => {});
    } catch {
      // outside Tauri runtime
    }

    return () => {
      document.body.classList.remove('pet-mode');
      window.clearInterval(blinkTimer);
      if (bubbleTimerRef.current) window.clearTimeout(bubbleTimerRef.current);
      if (hoverTimerRef.current) window.clearTimeout(hoverTimerRef.current);
      if (tuckTimerRef.current) window.clearTimeout(tuckTimerRef.current);
      if (clickTimerRef.current) window.clearTimeout(clickTimerRef.current);
      if (bounceTimerRef.current) window.clearTimeout(bounceTimerRef.current);
      if (sparkleTimerRef.current) window.clearTimeout(sparkleTimerRef.current);
      if (tempPoseTimerRef.current) window.clearTimeout(tempPoseTimerRef.current);
      if (moveDebounceRef.current) window.clearTimeout(moveDebounceRef.current);
      if (unlistenMove) unlistenMove();
      void unlistenSnap.then(fn => fn());
      void unlistenInteract.then(fn => fn());
    };
  }, []);

  const handleMouseEnter = () => {
    setHovered(true);
    if (tuckTimerRef.current) {
      window.clearTimeout(tuckTimerRef.current);
      tuckTimerRef.current = null;
    }
    if (isTuckedRef.current && dockedSideRef.current) {
      setIsTucked(false);
      void invoke('set_pet_edge_tucked', { side: dockedSideRef.current, tucked: false }).catch(() => {});
    }
    if (hoverTimerRef.current) window.clearTimeout(hoverTimerRef.current);
    hoverTimerRef.current = window.setTimeout(() => {
      setHoverCardVisible(true);
      hoverTimerRef.current = null;
    }, 380);
  };

  const handleMouseLeave = () => {
    setHovered(false);
    if (hoverTimerRef.current) {
      window.clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    setHoverCardVisible(false);

    if (snapRef.current.petEdgeHide && !expandedRef.current) {
      if (tuckTimerRef.current) window.clearTimeout(tuckTimerRef.current);
      tuckTimerRef.current = window.setTimeout(async () => {
        tuckTimerRef.current = null;
        try {
          const side =
            dockedSideRef.current ??
            (await invoke<string | null>('check_pet_edge_dock'));
          if (side === 'left' || side === 'right') {
            setDockedSide(side);
            setIsTucked(true);
            await invoke('set_pet_edge_tucked', { side, tucked: true });
          }
        } catch {
          // ignore
        }
      }, 650);
    }
  };

  const handlePetSingleTap = (relY: number) => {
    const now = Date.now();
    rapidPokeTimesRef.current = [...rapidPokeTimesRef.current.filter(t => now - t < 2000), now];

    if (rapidPokeTimesRef.current.length >= 5) {
      rapidPokeTimesRef.current = [];
      triggerPetBounce();
      setTemporaryPose('fight', 3000);
      spawnParticle('✨', 'spark', -20);
      spawnParticle('⚡', 'spark', 0);
      spawnParticle('✨', 'spark', 20);
      const text = RAPID_POKE_QUOTES[quoteIndexRef.current % RAPID_POKE_QUOTES.length];
      quoteIndexRef.current += 1;
      showBubbleText(text, 4000);
      return;
    }

    if (relY < 0.46) {
      triggerPetBounce();
      setTemporaryPose('celebrate', 2200);
      spawnParticle('💛', 'heart', -12);
      spawnParticle('✨', 'spark', 14);
      const text = HEADPAT_QUOTES[headpatIndexRef.current % HEADPAT_QUOTES.length];
      headpatIndexRef.current += 1;
      showBubbleText(text, 3800);
      return;
    }

    triggerPetBounce();
    const cur = snapRef.current;
    const pool = [...ENCOURAGEMENT_QUOTES];
    if (cur.isPayday) {
      pool.unshift('今天是发薪日！辛苦付出都有回报，犒劳一下自己吧！');
    } else if (cur.sprintActive && cur.sprintRemainingText) {
      pool.unshift(`专注冲刺进行中（剩余 ${cur.sprintRemainingText}），稳住节奏！`);
    } else if (cur.overtime) {
      pool.unshift(`加班成长中！今日已攒 ${cur.todayExpText || '+0 EXP'}，记得早点休息。`);
    } else if (cur.progress >= 100) {
      pool.unshift('今日计划工时已满，太棒了，准备收工吧！');
    } else if (!cur.tracking) {
      pool.unshift('计时已暂停，双击我随时打开工时面板。');
    }
    const text = pool[quoteIndexRef.current % pool.length];
    quoteIndexRef.current += 1;
    showBubbleText(text, 4200);
  };

  const handleToggleMain = async () => {
    try {
      await invoke('toggle_main_window');
      await invoke('snap_main_near_pet').catch(() => {});
    } catch {
      // ignore
    }
  };

  const sendAction = (action: string) => {
    void invoke('trigger_action_from_pet', { action }).catch(() => {});
  };

  const handleCycleMaskFromMini = (e: React.MouseEvent) => {
    e.stopPropagation();
    sendAction('cycle-mask');
  };

  const handlePetMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const relY = rect.height > 0 ? (e.clientY - rect.top) / rect.height : 0.5;
    dragStartRef.current = { x: e.clientX, y: e.clientY, relY, dragged: false };
  };

  const handlePetMouseMove = (e: React.MouseEvent) => {
    const start = dragStartRef.current;
    if (!start || start.dragged) return;
    if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 5) {
      start.dragged = true;
      setHoverCardVisible(false);
      setIsTucked(false);
      ignoreNextClickUntilRef.current = Date.now() + 450;
      try {
        void getCurrentWindow()
          .startDragging()
          .then(() => {
            ignoreNextClickUntilRef.current = Date.now() + 350;
            if (moveDebounceRef.current) window.clearTimeout(moveDebounceRef.current);
            moveDebounceRef.current = window.setTimeout(() => {
              moveDebounceRef.current = null;
              void persistPetPosition();
            }, 220);
          })
          .catch(() => {});
      } catch {
        // ignore
      }
    }
  };

  const handlePetMouseUp = () => {
    const start = dragStartRef.current;
    dragStartRef.current = null;
    if (!start || start.dragged || Date.now() < ignoreNextClickUntilRef.current) {
      return;
    }

    const relY = start.relY;
    if (clickTimerRef.current) {
      window.clearTimeout(clickTimerRef.current);
      clickTimerRef.current = null;
      return;
    }
    clickTimerRef.current = window.setTimeout(() => {
      clickTimerRef.current = null;
      handlePetSingleTap(relY);
    }, 220);
  };

  const handleDoubleClick = () => {
    if (clickTimerRef.current) {
      window.clearTimeout(clickTimerRef.current);
      clickTimerRef.current = null;
    }
    setHoverCardVisible(false);
    void handleToggleMain();
  };

  const handleOpenNativeContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    setHoverCardVisible(false);
    const cur = snapRef.current;
    const mode: MiniMode = cur.miniMode ?? (cur.miniInfo === false ? 'hidden' : 'always');
    void invoke('show_pet_context_menu', {
      state: {
        tracking: cur.tracking,
        skin: cur.skin ?? 'default',
        has_custom_skin: Boolean(cur.customImage),
        theme: cur.theme ?? 'deep',
        pet_scale: cur.petScale === 0.8 || cur.petScale === 1.25 ? cur.petScale : 1,
        mini_mode: mode,
        pet_edge_hide: Boolean(cur.petEdgeHide),
        sprint_active: Boolean(cur.sprintActive),
        sprint_remaining: cur.sprintRemainingText ?? '',
      },
    }).catch(() => {});
  };

  const themeMode: ThemeMode = snap.theme ?? 'deep';
  const isLight = themeMode === 'cream';
  const petTheme = getPetThemeTokens(themeMode);
  const motionEnabled = snap.motion !== false;
  const imgW = Math.round(144 * petScale);
  const imgH = Math.round(160 * petScale);

  const effectiveMiniMode: MiniMode =
    snap.miniMode ?? (snap.miniInfo === false ? 'hidden' : 'always');
  const showMiniBar =
    effectiveMiniMode === 'always' || (effectiveMiniMode === 'hover' && hovered);

  const isCustomSkin = snap.skin === 'custom' && !!snap.customImage;
  const activeTempPose = tempPose && tempPose.until > Date.now() ? tempPose.pose : null;
  const poseName = activeTempPose
    ? activeTempPose
    : snap.petReminder?.kind === 'rest'
      ? 'wave'
      : blinking
        ? 'blink'
        : snap.pose || 'character';

  const imgSrc = resolveSkinPoseSrc(snap.skin, poseName, snap.customImage);

  const displayBubble = levelUpBubble || clickBubble || snap.bubble;
  const activeReminder = snap.petReminder;
  const showHoverSummary =
    hoverCardVisible && !activeReminder && !activeFortune && !levelUpBubble && !clickBubble;
  const currentMaskMode: MaskMode = snap.maskMode ?? 'partial';

  const rawAiHeat: AiHeatLevel = snap.aiHeatLevel ?? 'calm';
  const aiReactionAllowed =
    snap.aiPreviewActive ||
    (snap.aiPetReaction !== false &&
      snap.tracking &&
      !snap.locked &&
      !activeReminder &&
      !activeFortune);
  const effectiveAiHeat: AiHeatLevel = aiReactionAllowed ? rawAiHeat : 'calm';

  // Periodic subtle sweat/fire spark during sustained overheat
  useEffect(() => {
    if (effectiveAiHeat !== 'overheat' || !motionEnabled) return;
    let toggle = false;
    const timer = window.setInterval(() => {
      if (snapRef.current.motion === false) return;
      toggle = !toggle;
      spawnParticle(toggle ? '🔥' : '💦', 'spark', toggle ? 18 : -16);
    }, 9500);
    return () => window.clearInterval(timer);
  }, [effectiveAiHeat, motionEnabled]);

  const petAnimClass = bouncing
    ? 'pet-bounce'
    : !motionEnabled
      ? ''
      : effectiveAiHeat === 'overheat'
        ? 'pet-overheat-run'
        : effectiveAiHeat === 'sprint'
          ? 'pet-sprint-run'
          : effectiveAiHeat === 'warm'
            ? 'pet-jog'
            : 'pet-float';

  const aiHeatMeta = AI_HEAT_META[rawAiHeat] ?? AI_HEAT_META.calm;

  const isOvertime = Boolean(snap.overtime);
  const isRunningActive = snap.active && snap.tracking && !snap.locked;
  const railPct = isOvertime
    ? Math.max(4, Math.min(100, Math.round(snap.levelProgress ?? 0)))
    : Math.max(0, Math.min(100, Math.round(snap.progress ?? 0)));

  const railGradient = isRunningActive
    ? getProgressBarClass(snap.progressGlow, isOvertime, isLight)
    : petTheme.railIdle;

  const tailPalette =
    levelUpBubble
      ? isLight
        ? { fill: '#fbf0da', stroke: '#d59944' }
        : themeMode === 'glass'
          ? { fill: 'rgba(69, 26, 3, 0.90)', stroke: 'rgba(252, 211, 77, 0.65)' }
          : { fill: '#2b1f10', stroke: 'rgba(234, 182, 101, 0.75)' }
      : isLight
        ? { fill: '#fffdf8', stroke: '#d8cab3' }
        : themeMode === 'glass'
          ? { fill: 'rgba(15, 23, 42, 0.82)', stroke: 'rgba(255, 255, 255, 0.24)' }
          : { fill: '#142239', stroke: '#314a6f' };

  const PointerTail = () => (
    <svg
      width="12"
      height="6"
      viewBox="0 0 12 6"
      className="pointer-events-none absolute left-1/2 -translate-x-1/2 -bottom-[5.5px]"
    >
      <path d="M0 0 L6 5.5 L12 0 Z" fill={tailPalette.fill} />
      <path
        d="M0.5 0 L6 5.2 L11.5 0"
        fill="none"
        stroke={tailPalette.stroke}
        strokeWidth="1"
      />
    </svg>
  );

  const secondaryCardBtn = isLight
    ? 'bg-[#efe6d6] hover:bg-[#e5d8c2] text-[#2c2620]'
    : 'bg-white/10 hover:bg-white/18 text-slate-200';

  return (
    <div
      className="relative w-full h-full flex flex-col items-center justify-end pb-2.5 select-none"
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onContextMenu={handleOpenNativeContextMenu}
      title="摸头贴贴 · 轻拍听鼓励 · 连拍5次彩蛋 · 双击开面板 · 右键菜单"
    >
      {/* Top Overlay Area: Theme-Synced Interactive Reminder / Fortune Slip / Hover Card / Speech Bubble */}
      <div className="w-full px-2.5 min-h-[46px] flex flex-col items-center justify-end mb-1.5">
        {activeReminder ? (
          <div
            className={`relative w-full max-w-[244px] px-3 py-2.5 rounded-2xl border text-[11px] leading-snug space-y-2 ${petTheme.hoverCard}`}
          >
            <div className={`font-bold ${isLight ? 'text-[#1c6441]' : 'text-emerald-300'}`}>
              {activeReminder.title}
            </div>
            <div className={`leading-relaxed ${petTheme.hoverSub}`}>{activeReminder.body}</div>
            <div className="flex gap-1.5 pt-0.5">
              {activeReminder.kind === 'rest' && (
                <>
                  <button
                    type="button"
                    onClick={() => sendAction('rest-ack')}
                    className="flex-1 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold cursor-pointer transition"
                  >
                    喝口水休息
                  </button>
                  <button
                    type="button"
                    onClick={() => sendAction('rest-snooze')}
                    className={`px-2.5 py-1.5 rounded-lg cursor-pointer transition ${secondaryCardBtn}`}
                  >
                    延后10分
                  </button>
                </>
              )}
              {activeReminder.kind === 'endTime' && (
                <>
                  <button
                    type="button"
                    onClick={() => sendAction('end-signoff')}
                    className="flex-1 py-1.5 rounded-lg bg-[#b9382c] hover:bg-[#a12f24] text-white font-semibold cursor-pointer transition"
                  >
                    收工签章
                  </button>
                  <button
                    type="button"
                    onClick={() => sendAction('dismiss-reminder')}
                    className={`px-2.5 py-1.5 rounded-lg cursor-pointer transition ${secondaryCardBtn}`}
                  >
                    再忙一会
                  </button>
                </>
              )}
              {activeReminder.kind === 'overtime2h' && (
                <button
                  type="button"
                  onClick={() => sendAction('dismiss-reminder')}
                  className="w-full py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-semibold cursor-pointer transition"
                >
                  收到，注意休息
                </button>
              )}
            </div>
            <PointerTail />
          </div>
        ) : activeFortune ? (
          <div
            className={`relative w-full max-w-[244px] px-3 py-2.5 rounded-2xl border text-[11px] leading-snug space-y-1.5 ${petTheme.hoverCard}`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className={`font-ledger-serif font-bold ${petTheme.hoverOvertime}`}>
                🎲 今日好运签
              </span>
              <span
                className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${
                  isLight
                    ? 'bg-[#fae3e1] border-[#e09d97] text-[#a32c22]'
                    : 'bg-rose-500/20 border-rose-400/50 text-rose-200'
                }`}
              >
                {activeFortune.rank}
              </span>
            </div>
            <div className={`text-[10.5px] ${isLight ? 'text-[#1c6441]' : 'text-emerald-300'}`}>
              <span className="font-semibold">宜：</span>
              {activeFortune.good}
            </div>
            <div className={`text-[10.5px] ${isLight ? 'text-[#a32c22]' : 'text-rose-300'}`}>
              <span className="font-semibold">忌：</span>
              {activeFortune.avoid}
            </div>
            <div className={`text-[10.5px] pt-0.5 ${petTheme.hoverSub}`}>{activeFortune.quote}</div>
            <div className="flex gap-1.5 pt-1">
              <button
                type="button"
                onClick={handleDrawFortune}
                className={`flex-1 py-1 rounded-lg text-[10.5px] cursor-pointer transition ${secondaryCardBtn}`}
              >
                再抽一签
              </button>
              <button
                type="button"
                onClick={() => setActiveFortune(null)}
                className="flex-1 py-1 rounded-lg bg-[#b9382c] hover:bg-[#a12f24] text-white text-[10.5px] font-semibold cursor-pointer transition"
              >
                收下好运
              </button>
            </div>
            <PointerTail />
          </div>
        ) : showHoverSummary ? (
          <div
            className={`relative w-full max-w-[214px] px-2.5 py-1.5 rounded-xl border text-[10px] leading-relaxed ${petTheme.hoverCard}`}
          >
            {snap.sprintActive && snap.sprintRemainingText && (
              <div
                className={`font-semibold flex justify-between ${
                  isLight ? 'text-[#b5372b]' : 'text-rose-300'
                }`}
              >
                <span>专注冲刺中</span>
                <span className="font-ledger-mono">{snap.sprintRemainingText}</span>
              </div>
            )}
            {isOvertime ? (
              <>
                <div className={`flex items-center justify-between gap-1 font-semibold ${petTheme.hoverOvertime}`}>
                  <span>加班 {snap.overtimeText || '00:00:00'}</span>
                  <span className="font-ledger-mono">{snap.todayExpText || '+0.00 EXP'}</span>
                </div>
                <div className={`truncate ${petTheme.hoverSub}`}>
                  Lv.{snap.level ?? 1} ·{' '}
                  {snap.seasonTierName ? `本月${snap.seasonTierName}` : `超${snap.diligence ?? 50}%`} · 差{' '}
                  {snap.remainingExpText || '0 EXP'}
                </div>
              </>
            ) : (
              <>
                <div className={`flex items-center justify-between gap-1 font-semibold ${petTheme.hoverPrimary}`}>
                  <span>活跃 {snap.activeText}</span>
                  <span className="font-ledger-mono truncate">{snap.countdownText || `${snap.progress}%`}</span>
                </div>
                {snap.nextGoalText && (
                  <div className={`truncate ${petTheme.hoverSub}`}>{snap.nextGoalText}</div>
                )}
              </>
            )}
            {snap.paydayText && (
              <div className={`truncate font-medium ${petTheme.hoverOvertime}`}>{snap.paydayText}</div>
            )}
            {snap.aiTodayText && (
              <div className={`truncate font-ledger-mono ${petTheme.hoverSub}`}>
                {rawAiHeat !== 'calm'
                  ? snap.aiLast15mText && snap.aiLast15mText !== '0'
                    ? `${aiHeatMeta.emoji} ${aiHeatMeta.label} · 15m ${snap.aiLast15mText} · 今日 ${snap.aiTodayText}`
                    : `${aiHeatMeta.emoji} ${aiHeatMeta.label} · 1h ${snap.aiLast1hText || '0'} · 今日 ${snap.aiTodayText}`
                  : `AI 今日 ${snap.aiTodayText} · 近1h ${snap.aiLast1hText || '0'}`}
              </div>
            )}
            <PointerTail />
          </div>
        ) : (
          displayBubble && (
            <div
              className={`relative px-2.5 py-1 rounded-2xl border text-[10px] leading-snug max-w-[206px] text-center ${
                levelUpBubble ? petTheme.bubbleLevelUp : petTheme.bubble
              }`}
            >
              {displayBubble}
              <PointerTail />
            </div>
          )
        )}
      </div>

      {/* Pet Character + Theme-Synced Hover Side Quick Buttons + Floating Particles */}
      <div className="relative flex items-center justify-center">
        {hovered && !needsExpanded && !isTucked && (
          <div className="absolute -right-7 top-1/2 -translate-y-1/2 z-30 flex flex-col gap-1.5">
            <button
              type="button"
              onClick={e => {
                e.stopPropagation();
                handleDrawFortune();
              }}
              title="抽今日好运签"
              className={`w-7 h-7 rounded-full border text-sm flex items-center justify-center cursor-pointer transition-transform hover:scale-110 ${petTheme.bubble}`}
            >
              🎲
            </button>
            <button
              type="button"
              onClick={e => {
                e.stopPropagation();
                handleFeedPet('fish');
              }}
              title="投喂小鱼干"
              className={`w-7 h-7 rounded-full border text-sm flex items-center justify-center cursor-pointer transition-transform hover:scale-110 ${petTheme.bubble}`}
            >
              🐟
            </button>
          </div>
        )}

        <div
          className={`relative flex items-center justify-center cursor-grab active:cursor-grabbing ${petAnimClass}`}
          onMouseDown={handlePetMouseDown}
          onMouseMove={handlePetMouseMove}
          onMouseUp={handlePetMouseUp}
          onDoubleClick={handleDoubleClick}
        >
          {/* Comic diagonal speed lines when AI burn rate hits sprint or overheat */}
          {motionEnabled && (effectiveAiHeat === 'sprint' || effectiveAiHeat === 'overheat') && (
            <svg
              width="34"
              height="68"
              viewBox="0 0 34 68"
              className="pointer-events-none absolute -left-3 top-1/2 -translate-y-1/2 z-10 overflow-visible"
              aria-hidden="true"
            >
              <line
                x1="8"
                y1="14"
                x2="32"
                y2="12"
                stroke={effectiveAiHeat === 'overheat' ? '#fb923c' : '#38bdf8'}
                strokeWidth="2"
                strokeLinecap="round"
                className="ai-speed-line"
              />
              <line
                x1="2"
                y1="34"
                x2="30"
                y2="32"
                stroke={effectiveAiHeat === 'overheat' ? '#f59e0b' : '#7dd3fc'}
                strokeWidth="2.2"
                strokeLinecap="round"
                className="ai-speed-line"
                style={{ animationDelay: '0.22s' }}
              />
              <line
                x1="10"
                y1="54"
                x2="32"
                y2="52"
                stroke={effectiveAiHeat === 'overheat' ? '#fb7185' : '#38bdf8'}
                strokeWidth="1.8"
                strokeLinecap="round"
                className="ai-speed-line"
                style={{ animationDelay: '0.44s' }}
              />
            </svg>
          )}

          {/* Subtle rising steam wisps above hair frills during overheat (hidden when hover card open) */}
          {motionEnabled && effectiveAiHeat === 'overheat' && !showHoverSummary && (
            <svg
              width="40"
              height="20"
              viewBox="0 0 40 20"
              className="pointer-events-none absolute top-3.5 left-1/2 -translate-x-1/2 z-20 overflow-visible"
              aria-hidden="true"
            >
              <path
                d="M12 18 C9.5 13, 14.5 9, 12 4"
                fill="none"
                stroke={isLight ? 'rgba(180, 83, 9, 0.52)' : 'rgba(254, 215, 170, 0.68)'}
                strokeWidth="1.8"
                strokeLinecap="round"
                className="ai-steam-rise"
              />
              <path
                d="M26 19 C23.5 14, 28.5 10, 26 5"
                fill="none"
                stroke={isLight ? 'rgba(194, 65, 12, 0.48)' : 'rgba(253, 186, 116, 0.62)'}
                strokeWidth="1.8"
                strokeLinecap="round"
                className="ai-steam-rise"
                style={{ animationDelay: '0.8s' }}
              />
            </svg>
          )}

          {/* Anime sweat droplets tucked beside temple during overheat */}
          {effectiveAiHeat === 'overheat' && (
            <svg
              width="22"
              height="28"
              viewBox="0 0 28 36"
              className="pointer-events-none absolute top-11 right-4 z-20 overflow-visible"
              aria-hidden="true"
            >
              <g className={motionEnabled ? 'ai-sweat-drop' : ''}>
                <path
                  d="M12 2 C12 2 18 10 18 14 A6 6 0 0 1 6 14 C6 10 12 2 12 2 Z"
                  fill="#38bdf8"
                  stroke="#e0f2fe"
                  strokeWidth="1.2"
                />
                <circle cx="10.2" cy="13" r="1.4" fill="#ffffff" opacity="0.85" />
              </g>
              {motionEnabled && (
                <g className="ai-sweat-drop" style={{ animationDelay: '0.68s' }}>
                  <path
                    d="M22 8 C22 8 26 13.5 26 16.5 A4 4 0 0 1 18 16.5 C18 13.5 22 8 22 8 Z"
                    fill="#7dd3fc"
                    stroke="#f0f9ff"
                    strokeWidth="1"
                  />
                </g>
              )}
            </svg>
          )}

          {particles.map(item => (
            <span
              key={item.id}
              style={{ marginLeft: `${item.offsetX}px` }}
              className={`exp-float-up pointer-events-none absolute top-2 left-1/2 z-20 whitespace-nowrap ${
                item.tone === 'exp'
                  ? `px-2 py-0.5 rounded-full border font-ledger-mono text-[10px] font-bold ${petTheme.expBadge}`
                  : 'text-base drop-shadow-[0_2px_6px_rgba(0,0,0,0.35)]'
              }`}
            >
              {item.label}
            </span>
          ))}

          <img
            src={imgSrc}
            alt="工时小鲸"
            draggable={false}
            style={{ width: `${imgW}px`, height: `${imgH}px` }}
            className={`object-contain drop-shadow-[0_3px_6px_rgba(0,0,0,0.16)] ${
              isCustomSkin ? 'rounded-2xl' : ''
            }`}
            onError={e => {
              (e.currentTarget as HTMLImageElement).src = '/assets/whale-character.png';
            }}
          />
        </div>
      </div>

      {/* Simplified Theme-Synced Mini Info Pill with Crisp 2px Bottom Hairline */}
      <div className="h-[34px] w-full px-1.5 flex items-center justify-center">
        {showMiniBar && (
          <div
            className={`relative overflow-hidden rounded-full border text-[11px] flex items-stretch max-w-[214px] transition-all ${
              isOvertime || snap.sprintActive ? petTheme.pillOvertime : petTheme.pill
            } ${sparkling && motionEnabled ? 'progress-sparkle' : ''} ${
              effectiveAiHeat === 'overheat' && motionEnabled ? 'pill-overheat-glow' : ''
            }`}
          >
            <div className={`pointer-events-none absolute bottom-[1px] inset-x-3 h-[2px] rounded-full overflow-hidden ${petTheme.trackBg}`}>
              <div
                className={`relative h-full rounded-full transition-all duration-500 ${railGradient} ${
                  motionEnabled && isRunningActive ? 'progress-shimmer' : ''
                } ${motionEnabled && isOvertime && isRunningActive ? 'progress-overtime-pulse' : ''}`}
                style={{ width: `${railPct}%` }}
              />
            </div>

            <button
              type="button"
              onClick={handleCycleMaskFromMini}
              title={MASK_MODE_TITLES[currentMaskMode]}
              className={`relative z-10 pl-2.5 pr-2 py-1.5 flex items-center gap-1.5 cursor-pointer transition-colors ${petTheme.pillHover}`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  snap.locked || snap.sprintActive
                    ? 'bg-rose-500'
                    : isOvertime
                      ? 'bg-amber-500'
                      : snap.active && snap.tracking
                        ? 'bg-emerald-500'
                        : 'bg-slate-400'
                }`}
              />
              <span className={`font-ledger-num font-semibold whitespace-nowrap ${petTheme.moneyText}`}>
                {snap.moneyText}
              </span>
            </button>

            <div className={`relative z-10 w-[1px] my-1.5 ${petTheme.divider}`} />

            <button
              type="button"
              onClick={() => void handleToggleMain()}
              title={
                snap.sprintActive
                  ? `专注冲刺中（剩余 ${snap.sprintRemainingText}）· 点击打开主面板`
                  : isOvertime
                    ? `Lv.${snap.level ?? 1} ${snap.levelTitle ?? ''}（升级进度 ${railPct}%）· 点击打开主面板`
                    : `今日计划进度 ${snap.progress}% · 点击打开主面板`
              }
              className={`relative z-10 pl-2 pr-2.5 py-1.5 flex items-center cursor-pointer transition-colors ${petTheme.pillHover}`}
            >
              {snap.sprintActive && snap.sprintRemainingText ? (
                <span
                  className={`font-ledger-mono text-[10px] font-bold whitespace-nowrap ${
                    isLight ? 'text-[#b5372b]' : 'text-rose-300'
                  }`}
                >
                  {snap.sprintRemainingText}
                </span>
              ) : isOvertime ? (
                <span className={`font-ledger-mono text-[10px] font-bold whitespace-nowrap ${petTheme.expText}`}>
                  {snap.todayExpText || '+0.00 EXP'}
                </span>
              ) : (
                <span className={`font-ledger-mono text-[10px] font-medium whitespace-nowrap ${petTheme.pctText}`}>
                  {snap.progress}%
                </span>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
