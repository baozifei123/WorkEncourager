import React, { useEffect, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import {
  ENCOURAGEMENT_QUOTES,
  MaskMode,
  MiniMode,
  PET_SKINS,
  PROGRESS_GLOWS,
  PetSkinId,
  ProgressGlowId,
  ThemeMode,
} from '../lib/bankCore';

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
  bubble: string;
  theme?: ThemeMode;
  countdownText?: string;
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
  bubble: '',
  theme: 'deep',
  countdownText: '',
  nextGoalText: '',
  todayExpText: '+0.00 EXP',
  expWholeCount: 0,
  level: 1,
  levelTitle: '萌芽',
  nextLevel: 2,
  nextLevelTitle: '积跬步',
  levelProgress: 0,
  remainingExpText: '100.0 EXP',
  diligence: 50,
  milestoneSeq: 0,
  levelUpEvent: null,
};

const MINI_MODE_LABELS: Record<MiniMode, string> = {
  always: '常显',
  hover: '悬停',
  hidden: '隐藏',
};

const MASK_MODE_TITLES: Record<MaskMode, string> = {
  full: '当前全遮 · 点击切至尾数',
  partial: '当前半隐 · 点击切至明文',
  none: '当前明文 · 点击切至全遮',
};

interface FloatingExp {
  id: number;
  label: string;
}

export const PetWindow: React.FC = () => {
  const [snap, setSnap] = useState<PetSnapshot>(DEFAULT_SNAP);
  const [blinking, setBlinking] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [hoverCardVisible, setHoverCardVisible] = useState(false);
  const [bouncing, setBouncing] = useState(false);
  const [sparkling, setSparkling] = useState(false);
  const [celebrateUntil, setCelebrateUntil] = useState<number>(0);
  const [levelUpBubble, setLevelUpBubble] = useState('');
  const [clickBubble, setClickBubble] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [floatingExps, setFloatingExps] = useState<FloatingExp[]>([]);

  const quoteIndexRef = useRef(0);
  const bubbleTimerRef = useRef<number | null>(null);
  const hoverTimerRef = useRef<number | null>(null);
  const clickTimerRef = useRef<number | null>(null);
  const bounceTimerRef = useRef<number | null>(null);
  const sparkleTimerRef = useRef<number | null>(null);
  const dragStartRef = useRef<{ x: number; y: number; dragged: boolean } | null>(null);
  const ignoreNextClickUntilRef = useRef<number>(0);
  const moveDebounceRef = useRef<number | null>(null);
  const mountedAtRef = useRef<number>(Date.now());
  const prevExpWholeRef = useRef<number | null>(null);
  const prevMilestoneSeqRef = useRef<number | null>(null);
  const prevLevelUpSeqRef = useRef<number | null>(null);
  const expParticleSeqRef = useRef<number>(1);

  const persistPetPosition = async () => {
    try {
      const pos = await invoke<{ x: number; y: number } | null>('get_pet_position');
      const action = pos ? `pet-moved:${pos.x},${pos.y}` : 'pet-moved';
      await invoke('trigger_action_from_pet', { action });
    } catch {
      void invoke('trigger_action_from_pet', { action: 'pet-moved' }).catch(() => {});
    }
  };

  const triggerSparkle = () => {
    if (sparkleTimerRef.current) window.clearTimeout(sparkleTimerRef.current);
    setSparkling(true);
    sparkleTimerRef.current = window.setTimeout(() => {
      setSparkling(false);
      sparkleTimerRef.current = null;
    }, 2200);
  };

  useEffect(() => {
    document.body.classList.add('pet-mode');

    const unlistenSnap = listen<PetSnapshot>('workbank:pet-snapshot', event => {
      const payload = event.payload;
      setSnap(prev => ({ ...prev, ...payload }));

      // Floating +1 EXP particle on every whole EXP integer gain during active overtime
      if (typeof payload.expWholeCount === 'number') {
        if (prevExpWholeRef.current !== null && payload.expWholeCount > prevExpWholeRef.current) {
          if (payload.overtime && payload.active && payload.tracking && payload.motion !== false) {
            const diff = payload.expWholeCount - prevExpWholeRef.current;
            const id = expParticleSeqRef.current++;
            setFloatingExps(curr => [...curr.slice(-2), { id, label: `+${diff} EXP` }]);
            window.setTimeout(() => {
              setFloatingExps(curr => curr.filter(item => item.id !== id));
            }, 2200);
          }
        }
        prevExpWholeRef.current = payload.expWholeCount;
      }

      // Milestone sparkle flash
      if (typeof payload.milestoneSeq === 'number') {
        if (prevMilestoneSeqRef.current !== null && payload.milestoneSeq > prevMilestoneSeqRef.current) {
          if (payload.motion !== false) triggerSparkle();
        }
        prevMilestoneSeqRef.current = payload.milestoneSeq;
      }

      // Level-up celebration (4s celebrate pose + golden bubble + sparkle)
      if (payload.levelUpEvent && payload.levelUpEvent.seq > 0) {
        if (prevLevelUpSeqRef.current !== null && payload.levelUpEvent.seq > prevLevelUpSeqRef.current) {
          const msg = `升级！Lv.${payload.levelUpEvent.level} ${payload.levelUpEvent.title}`;
          setLevelUpBubble(msg);
          setCelebrateUntil(Date.now() + 4200);
          if (payload.motion !== false) triggerSparkle();
          window.setTimeout(() => {
            setLevelUpBubble(curr => (curr === msg ? '' : curr));
          }, 4200);
        }
        prevLevelUpSeqRef.current = payload.levelUpEvent.seq;
      } else if (prevLevelUpSeqRef.current === null) {
        prevLevelUpSeqRef.current = 0;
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
          if (Date.now() - mountedAtRef.current < 1200) return;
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
      // Running outside Tauri runtime
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.classList.remove('pet-mode');
      window.clearInterval(blinkTimer);
      window.removeEventListener('keydown', onKeyDown);
      if (bubbleTimerRef.current) window.clearTimeout(bubbleTimerRef.current);
      if (hoverTimerRef.current) window.clearTimeout(hoverTimerRef.current);
      if (clickTimerRef.current) window.clearTimeout(clickTimerRef.current);
      if (bounceTimerRef.current) window.clearTimeout(bounceTimerRef.current);
      if (sparkleTimerRef.current) window.clearTimeout(sparkleTimerRef.current);
      if (moveDebounceRef.current) window.clearTimeout(moveDebounceRef.current);
      if (unlistenMove) unlistenMove();
      void unlistenSnap.then(fn => fn());
    };
  }, []);

  // Hover delay (~380ms) for privacy-safe summary card
  const handleMouseEnter = () => {
    setHovered(true);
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
  };

  const triggerPetBounce = () => {
    if (snap.motion === false) return;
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

  const showClickEncouragement = () => {
    triggerPetBounce();
    const pool = [...ENCOURAGEMENT_QUOTES];
    if (snap.overtime) {
      pool.unshift(`加班成长中！今日已攒 ${snap.todayExpText || '+0 EXP'}，记得早点休息。`);
    } else if (snap.progress >= 100) {
      pool.unshift('今日计划工时已满，太棒了，准备收工吧！');
    } else if (!snap.tracking) {
      pool.unshift('计时已暂停，双击我随时打开工时面板。');
    }
    const text = pool[quoteIndexRef.current % pool.length];
    quoteIndexRef.current += 1;
    setClickBubble(text);
    if (bubbleTimerRef.current) window.clearTimeout(bubbleTimerRef.current);
    bubbleTimerRef.current = window.setTimeout(() => {
      setClickBubble('');
      bubbleTimerRef.current = null;
    }, 4200);
  };

  const handleToggleMain = async () => {
    try {
      await invoke('toggle_main_window');
      await invoke('snap_main_near_pet').catch(() => {});
    } catch {
      // ignore
    }
  };

  const handleCycleMaskFromMini = (e: React.MouseEvent) => {
    e.stopPropagation();
    void invoke('trigger_action_from_pet', { action: 'cycle-mask' }).catch(() => {});
  };

  const handlePetMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0 || menuOpen) return;
    dragStartRef.current = { x: e.clientX, y: e.clientY, dragged: false };
  };

  const handlePetMouseMove = (e: React.MouseEvent) => {
    const start = dragStartRef.current;
    if (!start || start.dragged) return;
    if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 5) {
      start.dragged = true;
      setHoverCardVisible(false);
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
    if (!start || start.dragged || menuOpen || Date.now() < ignoreNextClickUntilRef.current) {
      return;
    }

    if (clickTimerRef.current) {
      window.clearTimeout(clickTimerRef.current);
      clickTimerRef.current = null;
      return;
    }
    clickTimerRef.current = window.setTimeout(() => {
      clickTimerRef.current = null;
      showClickEncouragement();
    }, 220);
  };

  const handleDoubleClick = () => {
    if (clickTimerRef.current) {
      window.clearTimeout(clickTimerRef.current);
      clickTimerRef.current = null;
    }
    setMenuOpen(false);
    setHoverCardVisible(false);
    void handleToggleMain();
  };

  const runMenuAction = (fn: () => void) => {
    setMenuOpen(false);
    fn();
  };

  const motionEnabled = snap.motion !== false;
  const effectiveMiniMode: MiniMode =
    snap.miniMode ?? (snap.miniInfo === false ? 'hidden' : 'always');
  const showMiniBar =
    effectiveMiniMode === 'always' || (effectiveMiniMode === 'hover' && hovered);

  const isCustomSkin = snap.skin === 'custom' && !!snap.customImage;
  const skinBase =
    snap.skin !== 'custom' && PET_SKINS[snap.skin]?.basePath
      ? PET_SKINS[snap.skin].basePath
      : '/assets';
  const celebratingNow = celebrateUntil > Date.now();
  const poseName = celebratingNow ? 'celebrate' : blinking ? 'blink' : snap.pose || 'character';
  const imgSrc = isCustomSkin ? snap.customImage! : `${skinBase}/whale-${poseName}.png`;

  const displayBubble = levelUpBubble || clickBubble || snap.bubble;
  const showHoverSummary = hoverCardVisible && !menuOpen && !levelUpBubble && !clickBubble;
  const skinLabel = PET_SKINS[snap.skin]?.label ?? '默认小鲸';
  const currentMaskMode: MaskMode = snap.maskMode ?? 'partial';

  // Liquid rail percentage & state styling
  const isOvertime = Boolean(snap.overtime);
  const isRunningActive = snap.active && snap.tracking && !snap.locked;
  const railPct = isOvertime
    ? Math.max(4, Math.min(100, Math.round(snap.levelProgress ?? 0)))
    : Math.max(0, Math.min(100, Math.round(snap.progress ?? 0)));

  const glowSpec = PROGRESS_GLOWS[snap.progressGlow ?? 'ocean'] || PROGRESS_GLOWS.ocean;
  const railGradient = isOvertime
    ? glowSpec.overtimeBarClass
    : isRunningActive
      ? glowSpec.normalBarClass
      : 'bg-slate-500/50';

  return (
    <div
      className="relative w-full h-full flex flex-col items-center justify-end pb-1.5 select-none"
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onContextMenu={e => {
        e.preventDefault();
        setHoverCardVisible(false);
        setMenuOpen(prev => !prev);
      }}
      title="拖动移动 · 单击听鼓励 · 双击展开面板 · 右键菜单"
    >
      {/* Top Overlay Area: Hover Summary Card OR Speech Bubble */}
      <div className="w-full px-1.5 min-h-[42px] flex flex-col items-center justify-end mb-0.5">
        {showHoverSummary ? (
          <div className="w-full max-w-[212px] px-2.5 py-1.5 rounded-xl bg-slate-950/92 border border-slate-600/70 text-[10px] leading-relaxed text-slate-200 shadow-xl backdrop-blur">
            {isOvertime ? (
              <>
                <div className="flex items-center justify-between gap-1 text-amber-300 font-semibold">
                  <span>加班 {snap.overtimeText || '00:00:00'}</span>
                  <span className="tabular-nums">{snap.todayExpText || '+0.00 EXP'}</span>
                </div>
                <div className="text-slate-300 truncate">
                  Lv.{snap.level ?? 1} · {snap.seasonTierName ? `本月${snap.seasonTierName}` : `超${snap.diligence ?? 50}%`} · 差 {snap.remainingExpText || '0 EXP'}
                </div>
              </>
            ) : (
              <>
                <div className="flex items-center justify-between gap-1 text-sky-300 font-medium">
                  <span>活跃 {snap.activeText}</span>
                  <span className="truncate">{snap.countdownText || `${snap.progress}%`}</span>
                </div>
                {snap.nextGoalText && (
                  <div className="text-slate-300 truncate">{snap.nextGoalText}</div>
                )}
              </>
            )}
          </div>
        ) : (
          displayBubble &&
          !menuOpen && (
            <div
              className={`px-2.5 py-1 rounded-2xl border text-[10px] leading-snug shadow-lg max-w-[208px] text-center ${
                levelUpBubble
                  ? 'bg-amber-950/92 border-amber-400/75 text-amber-100 font-semibold'
                  : 'bg-slate-900/90 border-sky-400/45 text-sky-100'
              }`}
            >
              {displayBubble}
            </div>
          )
        )}
      </div>

      {/* Pet Character + Floating +1 EXP particles */}
      <div
        className={`relative flex items-center justify-center cursor-grab active:cursor-grabbing ${
          bouncing ? 'pet-bounce' : motionEnabled ? 'pet-float' : ''
        }`}
        onMouseDown={handlePetMouseDown}
        onMouseMove={handlePetMouseMove}
        onMouseUp={handlePetMouseUp}
        onDoubleClick={handleDoubleClick}
      >
        {/* Floating +1 EXP golden micro-text */}
        {floatingExps.map(item => (
          <span
            key={item.id}
            className="exp-float-up pointer-events-none absolute top-2 left-1/2 z-20 px-2 py-0.5 rounded-full bg-amber-500/25 border border-amber-300/60 text-[11px] font-bold text-amber-200 shadow-md whitespace-nowrap"
          >
            {item.label}
          </span>
        ))}

        <img
          src={imgSrc}
          alt="工时小鲸"
          draggable={false}
          className={`w-[144px] h-[160px] object-contain drop-shadow-[0_8px_14px_rgba(0,0,0,0.45)] ${
            isCustomSkin ? 'rounded-2xl' : ''
          }`}
          onError={e => {
            (e.currentTarget as HTMLImageElement).src = '/assets/whale-character.png';
          }}
        />
      </div>

      {/* Split-Zone Mini Info Pill with Embedded Liquid Progress Rail */}
      <div className="h-[34px] w-full px-1.5 flex items-center justify-center">
        {showMiniBar && (
          <div
            className={`relative overflow-hidden rounded-full bg-slate-900/92 border text-[11px] text-slate-100 shadow-lg flex items-stretch max-w-[214px] transition-all ${
              isOvertime ? 'border-amber-400/60' : 'border-slate-600/70'
            } ${sparkling && motionEnabled ? 'progress-sparkle' : ''}`}
          >
            {/* Subtle full-height liquid tint fill */}
            <div
              className={`pointer-events-none absolute inset-y-0 left-0 opacity-20 transition-all duration-500 ${railGradient}`}
              style={{ width: `${railPct}%` }}
            />

            {/* Crisp animated bottom progress rail */}
            <div className="pointer-events-none absolute bottom-0 inset-x-0 h-[3px] bg-slate-800/80 overflow-hidden">
              <div
                className={`relative h-full transition-all duration-500 ${railGradient} ${
                  motionEnabled && isRunningActive ? 'progress-shimmer' : ''
                } ${motionEnabled && isOvertime && isRunningActive ? 'progress-overtime-pulse' : ''}`}
                style={{ width: `${railPct}%` }}
              >
                {motionEnabled && isRunningActive && railPct > 2 && railPct < 100 && (
                  <span className="progress-glow-dot absolute right-0 top-1/2 w-1.5 h-1.5 rounded-full bg-white shadow-[0_0_6px_2px_rgba(255,255,255,0.9)]" />
                )}
              </div>
            </div>

            {/* LEFT ZONE: Click Money to Cycle Mask (Full -> Partial -> None) */}
            <button
              type="button"
              onClick={handleCycleMaskFromMini}
              title={MASK_MODE_TITLES[currentMaskMode]}
              className="relative z-10 pl-2.5 pr-2 py-1.5 flex items-center gap-1.5 hover:bg-white/10 active:bg-white/15 cursor-pointer transition-colors"
            >
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  snap.locked
                    ? 'bg-rose-400'
                    : isOvertime
                      ? 'bg-amber-400'
                      : snap.active && snap.tracking
                        ? 'bg-emerald-400'
                        : 'bg-slate-400'
                }`}
              />
              <span className="font-semibold tabular-nums whitespace-nowrap">{snap.moneyText}</span>
            </button>

            <div className="relative z-10 w-[1px] my-1.5 bg-slate-600/50" />

            {/* RIGHT ZONE: Progress % OR Live +EXP (Overtime) -> Click to Open/Snap Main Panel */}
            <button
              type="button"
              onClick={() => void handleToggleMain()}
              title={
                isOvertime
                  ? `Lv.${snap.level ?? 1} ${snap.levelTitle ?? ''}（升级进度 ${railPct}%）· 点击打开主面板`
                  : `今日计划进度 ${snap.progress}% · 点击打开主面板`
              }
              className="relative z-10 pl-2 pr-2.5 py-1.5 flex items-center gap-1 hover:bg-white/10 active:bg-white/15 cursor-pointer transition-colors"
            >
              {isOvertime ? (
                <span className="text-[10px] font-bold text-amber-300 tabular-nums whitespace-nowrap">
                  {snap.todayExpText || '+0.00 EXP'}
                </span>
              ) : (
                <span className="text-[10px] text-slate-300 tabular-nums whitespace-nowrap">
                  {snap.progress}%
                </span>
              )}
              <span className="text-[9px] text-slate-400 leading-none">↗</span>
            </button>
          </div>
        )}
      </div>

      {/* Compact Floating Context Menu */}
      {menuOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/15"
          onClick={() => setMenuOpen(false)}
          onContextMenu={e => {
            e.preventDefault();
            setMenuOpen(false);
          }}
        >
          <div
            onClick={e => e.stopPropagation()}
            className="w-[186px] rounded-xl bg-slate-900/95 border border-slate-600/70 shadow-2xl p-1.5 text-[11px] text-slate-100 backdrop-blur"
          >
            <button
              type="button"
              onClick={() => runMenuAction(() => void handleToggleMain())}
              className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-sky-500/25 flex items-center justify-between cursor-pointer"
            >
              <span>打开 / 收起面板</span>
              <span className="text-[10px] text-slate-400">双击</span>
            </button>
            <button
              type="button"
              onClick={() =>
                runMenuAction(() => {
                  void invoke('trigger_action_from_pet', { action: 'cycle-mask' });
                })
              }
              className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-sky-500/25 flex items-center justify-between cursor-pointer"
            >
              <span>切换隐私遮罩</span>
              <span className="text-[10px] text-slate-400">点金额</span>
            </button>
            <button
              type="button"
              onClick={() =>
                runMenuAction(() => {
                  void invoke('trigger_action_from_pet', { action: 'toggle-tracking' });
                })
              }
              className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-sky-500/25 flex items-center justify-between cursor-pointer"
            >
              <span>{snap.tracking ? '暂停计时' : '开始计时'}</span>
              <span
                className={`text-[10px] ${snap.tracking ? 'text-emerald-400' : 'text-amber-300'}`}
              >
                {snap.tracking ? '运行中' : '已暂停'}
              </span>
            </button>
            <div className="my-1 border-t border-slate-700/70" />
            <button
              type="button"
              onClick={() =>
                runMenuAction(() => {
                  void invoke('trigger_action_from_pet', { action: 'cycle-skin' });
                })
              }
              className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-sky-500/25 flex items-center justify-between cursor-pointer"
            >
              <span>切换皮肤</span>
              <span className="text-[10px] text-sky-300 truncate max-w-[70px]">{skinLabel}</span>
            </button>
            <button
              type="button"
              onClick={() =>
                runMenuAction(() => {
                  void invoke('trigger_action_from_pet', { action: 'cycle-mini' });
                })
              }
              className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-sky-500/25 flex items-center justify-between cursor-pointer"
            >
              <span>迷你条模式</span>
              <span className="text-[10px] text-sky-300">{MINI_MODE_LABELS[effectiveMiniMode]}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
