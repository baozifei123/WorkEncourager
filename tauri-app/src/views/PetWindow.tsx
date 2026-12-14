import React, { useEffect, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import {
  ENCOURAGEMENT_QUOTES,
  MaskMode,
  MiniMode,
  PET_SKINS,
  PetSkinId,
  ThemeMode,
} from '../lib/bankCore';
import { getPetThemeTokens, resolveSkinPoseSrc } from '../components/theme';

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

  const petTheme = getPetThemeTokens(snap.theme ?? 'deep');
  const motionEnabled = snap.motion !== false;
  const effectiveMiniMode: MiniMode =
    snap.miniMode ?? (snap.miniInfo === false ? 'hidden' : 'always');
  const showMiniBar =
    effectiveMiniMode === 'always' || (effectiveMiniMode === 'hover' && hovered);

  const isCustomSkin = snap.skin === 'custom' && !!snap.customImage;
  const celebratingNow = celebrateUntil > Date.now();
  const poseName = celebratingNow ? 'celebrate' : blinking ? 'blink' : snap.pose || 'character';
  const imgSrc = resolveSkinPoseSrc(snap.skin, poseName, snap.customImage);

  const displayBubble = levelUpBubble || clickBubble || snap.bubble;
  const showHoverSummary = hoverCardVisible && !menuOpen && !levelUpBubble && !clickBubble;
  const skinLabel = PET_SKINS[snap.skin]?.label ?? '默认小鲸';
  const currentMaskMode: MaskMode = snap.maskMode ?? 'partial';

  const isOvertime = Boolean(snap.overtime);
  const isRunningActive = snap.active && snap.tracking && !snap.locked;
  const railPct = isOvertime
    ? Math.max(4, Math.min(100, Math.round(snap.levelProgress ?? 0)))
    : Math.max(0, Math.min(100, Math.round(snap.progress ?? 0)));

  const railGradient = isOvertime
    ? petTheme.railOvertime
    : isRunningActive
      ? petTheme.railNormal
      : petTheme.railIdle;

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
      {/* Top Overlay Area: Hover Summary Card OR Speech Bubble with Pointer Tail */}
      <div className="w-full px-1.5 min-h-[46px] flex flex-col items-center justify-end mb-1">
        {showHoverSummary ? (
          <div
            className={`relative w-full max-w-[210px] px-2.5 py-1.5 rounded-xl border text-[10px] leading-relaxed ${petTheme.hoverCard}`}
          >
            {isOvertime ? (
              <>
                <div className={`flex items-center justify-between gap-1 font-semibold ${petTheme.hoverOvertime}`}>
                  <span>加班 {snap.overtimeText || '00:00:00'}</span>
                  <span className="font-ledger-mono">{snap.todayExpText || '+0.00 EXP'}</span>
                </div>
                <div className={`truncate ${petTheme.hoverSub}`}>
                  Lv.{snap.level ?? 1}→{snap.nextLevel ?? 2} 差 {snap.remainingExpText || '0 EXP'} · 超{' '}
                  {snap.diligence ?? 50}%
                </div>
              </>
            ) : (
              <>
                <div className={`flex items-center justify-between gap-1 font-semibold ${petTheme.hoverPrimary}`}>
                  <span>活跃 {snap.activeText}</span>
                  <span className="font-ledger-mono truncate">{snap.countdownText || `${snap.progress}%`}</span>
                </div>
                {snap.nextGoalText && <div className={`truncate ${petTheme.hoverSub}`}>{snap.nextGoalText}</div>}
              </>
            )}
            <span
              className={`pointer-events-none absolute left-1/2 -translate-x-1/2 -bottom-[4.5px] w-2 h-2 rotate-45 border-r border-b ${petTheme.hoverCardTail}`}
            />
          </div>
        ) : (
          displayBubble &&
          !menuOpen && (
            <div
              className={`relative px-2.5 py-1 rounded-2xl border text-[10px] leading-snug max-w-[206px] text-center ${
                levelUpBubble ? petTheme.bubbleLevelUp : petTheme.bubble
              }`}
            >
              {displayBubble}
              <span
                className={`pointer-events-none absolute left-1/2 -translate-x-1/2 -bottom-[4.5px] w-2 h-2 rotate-45 border-r border-b ${
                  levelUpBubble ? petTheme.bubbleLevelUpTail : petTheme.bubbleTail
                }`}
              />
            </div>
          )
        )}
      </div>

      {/* Pet Character + Floating +1 EXP Particles */}
      <div
        className={`relative flex items-center justify-center cursor-grab active:cursor-grabbing ${
          bouncing ? 'pet-bounce' : motionEnabled ? 'pet-float' : ''
        }`}
        onMouseDown={handlePetMouseDown}
        onMouseMove={handlePetMouseMove}
        onMouseUp={handlePetMouseUp}
        onDoubleClick={handleDoubleClick}
      >
        {floatingExps.map(item => (
          <span
            key={item.id}
            className={`exp-float-up pointer-events-none absolute top-2 left-1/2 z-20 px-2 py-0.5 rounded-full border font-ledger-mono text-[10px] font-bold whitespace-nowrap ${petTheme.expBadge}`}
          >
            {item.label}
          </span>
        ))}

        <img
          src={imgSrc}
          alt="工时小鲸"
          draggable={false}
          className={`w-[144px] h-[160px] object-contain drop-shadow-[0_8px_14px_rgba(0,0,0,0.34)] ${
            isCustomSkin ? 'rounded-2xl' : ''
          }`}
          onError={e => {
            (e.currentTarget as HTMLImageElement).src = '/assets/whale-character.png';
          }}
        />
      </div>

      {/* Simplified Theme-Synced Mini Info Pill with 2px Bottom Progress Hairline */}
      <div className="h-[34px] w-full px-1.5 flex items-center justify-center">
        {showMiniBar && (
          <div
            className={`relative overflow-hidden rounded-full border text-[11px] flex items-stretch max-w-[212px] transition-all ${
              isOvertime ? petTheme.pillOvertime : petTheme.pill
            } ${sparkling && motionEnabled ? 'progress-sparkle' : ''}`}
          >
            {/* Clean 2px bottom progress hairline */}
            <div className={`pointer-events-none absolute bottom-0 inset-x-0 h-[2px] overflow-hidden ${petTheme.trackBg}`}>
              <div
                className={`relative h-full transition-all duration-500 ${railGradient} ${
                  motionEnabled && isRunningActive ? 'progress-shimmer' : ''
                } ${motionEnabled && isOvertime && isRunningActive ? 'progress-overtime-pulse' : ''}`}
                style={{ width: `${railPct}%` }}
              />
            </div>

            {/* LEFT ZONE: Click Money to Cycle Mask */}
            <button
              type="button"
              onClick={handleCycleMaskFromMini}
              title={MASK_MODE_TITLES[currentMaskMode]}
              className={`relative z-10 pl-2.5 pr-2 py-1.5 flex items-center gap-1.5 cursor-pointer transition-colors ${petTheme.pillHover}`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  snap.locked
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

            {/* RIGHT ZONE: Progress % OR Live +EXP -> Click to Open/Snap Main Panel */}
            <button
              type="button"
              onClick={() => void handleToggleMain()}
              title={
                isOvertime
                  ? `Lv.${snap.level ?? 1} ${snap.levelTitle ?? ''}（升级进度 ${railPct}%）· 点击打开主面板`
                  : `今日计划进度 ${snap.progress}% · 点击打开主面板`
              }
              className={`relative z-10 pl-2 pr-2.5 py-1.5 flex items-center cursor-pointer transition-colors ${petTheme.pillHover}`}
            >
              {isOvertime ? (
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

      {/* Theme-Synced Compact Floating Context Menu */}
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
            className={`w-[186px] rounded-xl border p-1.5 text-[11px] ${petTheme.menu}`}
          >
            <button
              type="button"
              onClick={() => runMenuAction(() => void handleToggleMain())}
              className={`w-full text-left px-2.5 py-1.5 rounded-lg flex items-center justify-between cursor-pointer transition ${petTheme.menuItemHover}`}
            >
              <span>打开 / 收起面板</span>
              <span className={`text-[10px] ${petTheme.menuSub}`}>双击</span>
            </button>
            <button
              type="button"
              onClick={() =>
                runMenuAction(() => {
                  void invoke('trigger_action_from_pet', { action: 'cycle-mask' });
                })
              }
              className={`w-full text-left px-2.5 py-1.5 rounded-lg flex items-center justify-between cursor-pointer transition ${petTheme.menuItemHover}`}
            >
              <span>切换隐私遮罩</span>
              <span className={`text-[10px] ${petTheme.menuSub}`}>点金额</span>
            </button>
            <button
              type="button"
              onClick={() =>
                runMenuAction(() => {
                  void invoke('trigger_action_from_pet', { action: 'toggle-tracking' });
                })
              }
              className={`w-full text-left px-2.5 py-1.5 rounded-lg flex items-center justify-between cursor-pointer transition ${petTheme.menuItemHover}`}
            >
              <span>{snap.tracking ? '暂停计时' : '开始计时'}</span>
              <span
                className={`text-[10px] font-medium ${snap.tracking ? 'text-emerald-500' : 'text-amber-500'}`}
              >
                {snap.tracking ? '运行中' : '已暂停'}
              </span>
            </button>
            <div className={`my-1 border-t border-dashed ${petTheme.menuDivider}`} />
            <button
              type="button"
              onClick={() =>
                runMenuAction(() => {
                  void invoke('trigger_action_from_pet', { action: 'cycle-skin' });
                })
              }
              className={`w-full text-left px-2.5 py-1.5 rounded-lg flex items-center justify-between cursor-pointer transition ${petTheme.menuItemHover}`}
            >
              <span>切换皮肤</span>
              <span className={`text-[10px] font-medium truncate max-w-[74px] ${petTheme.menuAccent}`}>
                {skinLabel}
              </span>
            </button>
            <button
              type="button"
              onClick={() =>
                runMenuAction(() => {
                  void invoke('trigger_action_from_pet', { action: 'cycle-mini' });
                })
              }
              className={`w-full text-left px-2.5 py-1.5 rounded-lg flex items-center justify-between cursor-pointer transition ${petTheme.menuItemHover}`}
            >
              <span>迷你条模式</span>
              <span className={`text-[10px] font-medium ${petTheme.menuAccent}`}>
                {MINI_MODE_LABELS[effectiveMiniMode]}
              </span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
