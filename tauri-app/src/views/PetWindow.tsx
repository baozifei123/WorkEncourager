import React, { useEffect, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import {
  ENCOURAGEMENT_QUOTES,
  MiniMode,
  PET_SKINS,
  PetSkinId,
  ThemeMode,
} from '../lib/bankCore';

export interface PetSnapshot {
  moneyText: string;
  activeText: string;
  progress: number;
  active: boolean;
  tracking: boolean;
  overtime: boolean;
  locked?: boolean;
  pose: string;
  skin: PetSkinId;
  customImage?: string | null;
  miniMode?: MiniMode;
  miniInfo: boolean;
  bubble: string;
  theme?: ThemeMode;
}

const DEFAULT_SNAP: PetSnapshot = {
  moneyText: '¥ ****',
  activeText: '00:00:00',
  progress: 0,
  active: true,
  tracking: true,
  overtime: false,
  locked: false,
  pose: 'working',
  skin: 'default',
  customImage: null,
  miniMode: 'always',
  miniInfo: true,
  bubble: '',
  theme: 'deep',
};

const MINI_MODE_LABELS: Record<MiniMode, string> = {
  always: '常显',
  hover: '悬停',
  hidden: '隐藏',
};

export const PetWindow: React.FC = () => {
  const [snap, setSnap] = useState<PetSnapshot>(DEFAULT_SNAP);
  const [blinking, setBlinking] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [clickBubble, setClickBubble] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);

  const quoteIndexRef = useRef(0);
  const bubbleTimerRef = useRef<number | null>(null);
  const clickTimerRef = useRef<number | null>(null);
  const dragStartRef = useRef<{ x: number; y: number; dragged: boolean } | null>(null);
  const moveDebounceRef = useRef<number | null>(null);
  const mountedAtRef = useRef<number>(Date.now());

  const persistPetPosition = async () => {
    try {
      const pos = await invoke<{ x: number; y: number } | null>('get_pet_position');
      const action = pos ? `pet-moved:${pos.x},${pos.y}` : 'pet-moved';
      await invoke('trigger_action_from_pet', { action });
    } catch {
      void invoke('trigger_action_from_pet', { action: 'pet-moved' }).catch(() => {});
    }
  };

  useEffect(() => {
    document.body.classList.add('pet-mode');

    const unlistenSnap = listen<PetSnapshot>('workbank:pet-snapshot', event => {
      setSnap(prev => ({ ...prev, ...event.payload }));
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
          // Ignore initial startup positioning within the first 1.2s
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
      // Running outside Tauri runtime (e.g., browser preview)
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
      if (clickTimerRef.current) window.clearTimeout(clickTimerRef.current);
      if (moveDebounceRef.current) window.clearTimeout(moveDebounceRef.current);
      if (unlistenMove) unlistenMove();
      void unlistenSnap.then(fn => fn());
    };
  }, []);

  const showClickEncouragement = () => {
    const pool = [...ENCOURAGEMENT_QUOTES];
    if (snap.overtime) {
      pool.unshift('辛苦啦！加班成长值在上涨，但更要早点休息。');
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

  const handlePetMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0 || menuOpen) return;
    dragStartRef.current = { x: e.clientX, y: e.clientY, dragged: false };
  };

  const handlePetMouseMove = (e: React.MouseEvent) => {
    const start = dragStartRef.current;
    if (!start || start.dragged) return;
    if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 4) {
      start.dragged = true;
      try {
        void getCurrentWindow()
          .startDragging()
          .then(() => {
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
    if (!start || start.dragged || menuOpen) return;

    if (clickTimerRef.current) {
      window.clearTimeout(clickTimerRef.current);
      clickTimerRef.current = null;
      return;
    }
    clickTimerRef.current = window.setTimeout(() => {
      clickTimerRef.current = null;
      showClickEncouragement();
    }, 210);
  };

  const handleDoubleClick = () => {
    if (clickTimerRef.current) {
      window.clearTimeout(clickTimerRef.current);
      clickTimerRef.current = null;
    }
    setMenuOpen(false);
    void handleToggleMain();
  };

  const runMenuAction = (fn: () => void) => {
    setMenuOpen(false);
    fn();
  };

  const effectiveMiniMode: MiniMode =
    snap.miniMode ?? (snap.miniInfo === false ? 'hidden' : 'always');
  const showMiniBar =
    effectiveMiniMode === 'always' || (effectiveMiniMode === 'hover' && hovered);

  const isCustomSkin = snap.skin === 'custom' && !!snap.customImage;
  const skinBase =
    snap.skin !== 'custom' && PET_SKINS[snap.skin]?.basePath
      ? PET_SKINS[snap.skin].basePath
      : '/assets';
  const poseName = blinking ? 'blink' : snap.pose || 'character';
  const imgSrc = isCustomSkin ? snap.customImage! : `${skinBase}/whale-${poseName}.png`;

  const displayBubble = clickBubble || snap.bubble;
  const skinLabel = PET_SKINS[snap.skin]?.label ?? '默认小鲸';

  return (
    <div
      className="relative w-full h-full flex flex-col items-center justify-end pb-1 select-none"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onContextMenu={e => {
        e.preventDefault();
        setMenuOpen(prev => !prev);
      }}
      title="拖动移动 · 单击听鼓励 · 双击打开/收起面板 · 右键菜单"
    >
      {/* Speech Bubble */}
      {displayBubble && !menuOpen && (
        <div className="mb-1 px-2.5 py-1 rounded-2xl bg-slate-900/90 border border-sky-400/45 text-[10px] leading-snug text-sky-100 shadow-lg max-w-[188px] text-center">
          {displayBubble}
        </div>
      )}

      {/* Pet Character */}
      <div
        className="relative flex items-center justify-center pet-float cursor-grab active:cursor-grabbing"
        onMouseDown={handlePetMouseDown}
        onMouseMove={handlePetMouseMove}
        onMouseUp={handlePetMouseUp}
        onDoubleClick={handleDoubleClick}
      >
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

      {/* Mini Info Bar */}
      <div className="h-[28px] flex items-center justify-center">
        {showMiniBar && (
          <button
            type="button"
            onClick={() => void handleToggleMain()}
            className="mt-0.5 px-3 py-1 rounded-full bg-slate-900/90 hover:bg-slate-800/95 border border-slate-600/60 text-[11px] text-slate-100 shadow-md flex items-center gap-1.5 cursor-pointer transition-opacity"
          >
            <span
              className={`w-2 h-2 rounded-full ${
                snap.locked
                  ? 'bg-rose-400'
                  : snap.overtime
                    ? 'bg-amber-400'
                    : snap.active && snap.tracking
                      ? 'bg-emerald-400'
                      : 'bg-slate-400'
              }`}
            />
            <span className="font-semibold tabular-nums">{snap.moneyText}</span>
            <span className="text-[10px] text-slate-400 tabular-nums">{snap.progress}%</span>
          </button>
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
            className="w-[174px] rounded-xl bg-slate-900/95 border border-slate-600/70 shadow-2xl p-1.5 text-[11px] text-slate-100 backdrop-blur"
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
              <span className="text-[10px] text-slate-400">金额</span>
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
              <span className="text-[10px] text-sky-300 truncate max-w-[66px]">{skinLabel}</span>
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
