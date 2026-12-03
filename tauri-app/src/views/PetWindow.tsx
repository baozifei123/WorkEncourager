import React, { useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { PET_SKINS, PetSkinId } from '../lib/bankCore';

interface PetSnapshot {
  moneyText: string;
  activeText: string;
  progress: number;
  active: boolean;
  tracking: boolean;
  overtime: boolean;
  pose: string;
  skin: PetSkinId;
  miniInfo: boolean;
  bubble: string;
}

const DEFAULT_SNAP: PetSnapshot = {
  moneyText: '¥ ****',
  activeText: '00:00:00',
  progress: 0,
  active: true,
  tracking: true,
  overtime: false,
  pose: 'working',
  skin: 'default',
  miniInfo: true,
  bubble: '',
};

export const PetWindow: React.FC = () => {
  const [snap, setSnap] = useState<PetSnapshot>(DEFAULT_SNAP);
  const [blinking, setBlinking] = useState(false);

  useEffect(() => {
    document.body.classList.add('pet-mode');
    const unlistenPromise = listen<PetSnapshot>('workbank:pet-snapshot', event => {
      setSnap(event.payload);
    });
    const blinkTimer = window.setInterval(() => {
      setBlinking(true);
      window.setTimeout(() => setBlinking(false), 260);
    }, 5200);
    return () => {
      document.body.classList.remove('pet-mode');
      window.clearInterval(blinkTimer);
      void unlistenPromise.then(fn => fn());
    };
  }, []);

  const skinBase = PET_SKINS[snap.skin]?.basePath ?? '/assets';
  const poseName = blinking ? 'blink' : snap.pose || 'character';
  const imgSrc = `${skinBase}/whale-${poseName}.png`;

  return (
    <div
      data-tauri-drag-region
      className="w-full h-full flex flex-col items-center justify-end pb-1 select-none"
      onDoubleClick={() => void invoke('toggle_main_window')}
      onContextMenu={e => {
        e.preventDefault();
        void invoke('trigger_action_from_pet', { action: 'cycle-mask' });
      }}
      title="拖动移动 · 双击展开/隐藏工时面板 · 右键切换隐私遮罩"
    >
      {snap.bubble && (
        <div
          data-tauri-drag-region
          className="mb-1 px-2.5 py-1 rounded-full bg-slate-900/85 border border-sky-400/40 text-[10px] text-sky-100 shadow-lg max-w-[188px] truncate"
        >
          {snap.bubble}
        </div>
      )}

      <div data-tauri-drag-region className="relative flex items-center justify-center pet-float">
        <img
          data-tauri-drag-region
          src={imgSrc}
          alt="工时小鲸"
          draggable={false}
          className="w-[148px] h-[165px] object-contain drop-shadow-[0_8px_14px_rgba(0,0,0,0.45)] cursor-grab active:cursor-grabbing"
          onError={e => {
            (e.currentTarget as HTMLImageElement).src = '/assets/whale-character.png';
          }}
        />
      </div>

      {snap.miniInfo && (
        <button
          onClick={() => void invoke('toggle_main_window')}
          className="mt-0.5 px-3 py-1 rounded-full bg-slate-900/88 hover:bg-slate-800/95 border border-slate-600/60 text-[11px] text-slate-100 shadow-md flex items-center gap-1.5 cursor-pointer"
        >
          <span
            className={`w-2 h-2 rounded-full ${
              snap.overtime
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
  );
};
