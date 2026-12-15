import React, { useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { Check, Copy, Download, Stamp, X } from 'lucide-react';
import {
  DayRecord,
  MaskMode,
  ThemeMode,
  bankDayAmount,
  bankDayExp,
  bankFormatDuration,
  bankFormatMoney,
  bankFormatTokens,
  bankFormatUsd,
  bankManualMinutes,
  bankOvertime,
} from '../lib/bankCore';

export interface ReceiptAiSummary {
  totalTokens: number;
  requests: number;
  costUsd: number;
}

interface ReceiptModalProps {
  open: boolean;
  dateKey: string;
  day: DayRecord;
  monthAmount: number;
  maskMode: MaskMode;
  theme: ThemeMode;
  motionEnabled?: boolean;
  careerLabel?: string;
  seasonLabel?: string;
  aiTodaySummary?: ReceiptAiSummary | null;
  aiHeadline?: string;
  petSpriteSrc?: string;
  storageWarning: boolean;
  onClose: () => void;
  onNotify?: (msg: string) => void;
}

function loadCanvasImage(src?: string): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise(resolve => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

async function renderReceiptCardBase64(opts: {
  dateKey: string;
  activeText: string;
  planHours: number;
  overtimeText: string;
  todayMoney: string;
  monthMoney: string;
  expText: string;
  aiText?: string;
  aiHeadline?: string;
  petSpriteSrc?: string;
  careerLabel: string;
  seasonLabel: string;
  theme: ThemeMode;
  notes: { time?: string; minutes: number; note: string }[];
}): Promise<string> {
  const width = 880;
  const aiExtraH = opts.aiText ? 84 : 0;
  const headlineExtraH = opts.aiHeadline ? 58 : 0;
  const notesExtraH = Math.min(opts.notes.length, 4) * 38 + (opts.notes.length > 0 ? 52 : 0);
  const spriteExtraH = opts.petSpriteSrc ? 72 : 0;
  const height = 980 + aiExtraH + headlineExtraH + notesExtraH + spriteExtraH;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  const isCream = opts.theme === 'cream';
  const bgGrad = ctx.createLinearGradient(0, 0, width, height);
  if (isCream) {
    bgGrad.addColorStop(0, '#f7f0e2');
    bgGrad.addColorStop(1, '#ede3cf');
  } else {
    bgGrad.addColorStop(0, '#0d1626');
    bgGrad.addColorStop(1, '#172640');
  }
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  const pad = 44;
  ctx.fillStyle = isCream ? '#fffdf8' : '#142138';
  ctx.strokeStyle = isCream ? '#d6c8b0' : '#2d4366';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(pad, pad, width - pad * 2, height - pad * 2, 28);
  ctx.fill();
  ctx.stroke();

  const textMain = isCream ? '#2c2620' : '#f2ece1';
  const textSub = isCream ? '#766a5c' : '#92a4be';
  const accent = isCream ? '#a35110' : '#eab665';
  const lineColor = isCream ? '#dfd2bb' : '#2c4163';

  ctx.fillStyle = textSub;
  ctx.font = 'bold 20px Consolas, "Segoe UI", monospace';
  ctx.fillText('WHALE PULSE / DAILY SIGN-OFF SLIP', 84, 120);

  ctx.fillStyle = textMain;
  ctx.font = 'bold 46px "Songti SC", "SimSun", "Microsoft YaHei", serif';
  ctx.fillText('今日收工凭证', 84, 180);

  ctx.fillStyle = textSub;
  ctx.font = '24px "Microsoft YaHei UI", "Segoe UI", sans-serif';
  ctx.fillText(`${opts.careerLabel}  ·  ${opts.seasonLabel}`, 84, 224);

  // Vermilion Circular Seal Stamp
  ctx.save();
  ctx.translate(width - 172, 170);
  ctx.rotate(-0.2);
  ctx.strokeStyle = 'rgba(185, 56, 44, 0.88)';
  ctx.fillStyle = 'rgba(185, 56, 44, 0.92)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(0, 0, 74, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([6, 4]);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, 62, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.textAlign = 'center';
  ctx.font = 'bold 26px "Songti SC", "SimSun", "Microsoft YaHei", serif';
  ctx.fillText('已收工', 0, 6);
  ctx.font = '18px Consolas, monospace';
  ctx.fillText(opts.dateKey.slice(5), 0, 34);
  ctx.restore();

  const rows: [string, string, string?][] = [
    ['记录日期', opts.dateKey],
    ['活跃工时', `${opts.activeText}（计划 ${opts.planHours}h）`],
    ['其中加班', opts.overtimeText],
    ['今日参考金额', opts.todayMoney, accent],
    ['本月累计参考', opts.monthMoney],
    ['今日成长经验', opts.expText, isCream ? '#1c6b45' : '#6ee7b7'],
  ];
  if (opts.aiText) {
    rows.push(['今日 AI 算力', opts.aiText, isCream ? '#2c5470' : '#7dd3fc']);
  }

  let y = 308;
  for (const [label, value, color] of rows) {
    ctx.strokeStyle = lineColor;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.moveTo(84, y + 24);
    ctx.lineTo(width - 84, y + 24);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = textSub;
    ctx.textAlign = 'left';
    ctx.font = '26px "Microsoft YaHei UI", "Segoe UI", sans-serif';
    ctx.fillText(label, 84, y);

    ctx.fillStyle = color || textMain;
    ctx.textAlign = 'right';
    ctx.font = 'bold 30px "Bahnschrift", Consolas, monospace';
    ctx.fillText(value, width - 84, y);
    y += 84;
  }

  if (opts.aiHeadline) {
    ctx.save();
    ctx.fillStyle = isCream ? 'rgba(163, 81, 16, 0.10)' : 'rgba(234, 182, 101, 0.14)';
    ctx.strokeStyle = isCream ? 'rgba(163, 81, 16, 0.35)' : 'rgba(234, 182, 101, 0.42)';
    ctx.lineWidth = 1.5;
    const pillW = opts.petSpriteSrc ? width - 310 : width - 168;
    ctx.beginPath();
    ctx.roundRect(84, y - 16, pillW, 44, 12);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.textAlign = 'left';
    ctx.font = 'bold 21px "Microsoft YaHei UI", "Segoe UI", sans-serif';
    ctx.fillText(opts.aiHeadline.slice(0, 32), 102, y + 13);
    ctx.restore();
    y += 58;
  }

  if (opts.notes.length > 0) {
    ctx.textAlign = 'left';
    ctx.fillStyle = textSub;
    ctx.font = 'bold 22px "Microsoft YaHei UI", "Segoe UI", sans-serif';
    ctx.fillText('今日手动备注（独立于活跃工时与金额）', 84, y + 12);
    y += 48;
    ctx.font = '22px "Microsoft YaHei UI", "Segoe UI", sans-serif';
    for (const item of opts.notes.slice(0, 4)) {
      ctx.fillStyle = textMain;
      const line = `${item.time ? `[${item.time}] ` : ''}${item.note} (${item.minutes}m)`;
      ctx.fillText(line.slice(0, 26), 84, y);
      y += 38;
    }
  }

  const petImg = await loadCanvasImage(opts.petSpriteSrc);
  if (petImg && petImg.naturalWidth > 0 && petImg.naturalHeight > 0) {
    const maxW = 164;
    const maxH = 216;
    const scale = Math.min(maxW / petImg.naturalWidth, maxH / petImg.naturalHeight);
    const drawW = petImg.naturalWidth * scale;
    const drawH = petImg.naturalHeight * scale;
    const drawX = width - 74 - drawW;
    const drawY = height - 74 - drawH;
    ctx.save();
    ctx.shadowColor = isCream ? 'rgba(74, 57, 38, 0.16)' : 'rgba(0, 0, 0, 0.35)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 4;
    ctx.drawImage(petImg, drawX, drawY, drawW, drawH);
    ctx.restore();
  }

  ctx.textAlign = 'left';
  ctx.fillStyle = textSub;
  ctx.font = '20px "Microsoft YaHei UI", "Segoe UI", sans-serif';
  ctx.fillText('人已下班，未完的事明天再说。', 84, height - 114);
  ctx.font = '18px "Microsoft YaHei UI", "Segoe UI", sans-serif';
  ctx.fillText('数据 100% 离线保存在本机 · 鲸脉签发', 84, height - 84);

  const dataUrl = canvas.toDataURL('image/png');
  return dataUrl.replace(/^data:image\/png;base64,/, '');
}

export const ReceiptModal: React.FC<ReceiptModalProps> = ({
  open,
  dateKey,
  day,
  monthAmount,
  maskMode,
  theme,
  motionEnabled = true,
  careerLabel = '工时银行',
  seasonLabel = '本月赛季',
  aiTodaySummary = null,
  aiHeadline = '',
  petSpriteSrc,
  storageWarning,
  onClose,
  onNotify,
}) => {
  const [copied, setCopied] = useState(false);
  const [savingPng, setSavingPng] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const todayEarned = bankDayAmount(day);
  const overtimeSec = bankOvertime(day);
  const expGained = bankDayExp(day).totalExp;
  const manualNotes = day.manualEntries ?? [];
  const manualMins = bankManualMinutes(day);
  const hasAiSummary = Boolean(aiTodaySummary && aiTodaySummary.totalTokens > 0);
  const aiRowText = hasAiSummary
    ? `${bankFormatTokens(aiTodaySummary!.totalTokens)} · ${bankFormatUsd(aiTodaySummary!.costUsd, maskMode)}`
    : '';

  const summaryLines = [
    `【鲸脉 · 今日收工签章】${dateKey}`,
    `活跃工时：${bankFormatDuration(day.activeSeconds)}（计划 ${day.dayHours}h）`,
    `其中加班：${bankFormatDuration(overtimeSec)}`,
    `今日参考：${bankFormatMoney(todayEarned, 2, maskMode)}`,
    `本月累计：${bankFormatMoney(monthAmount, 2, maskMode)}`,
    `今日成长：+${expGained.toFixed(1)} EXP（${careerLabel} · ${seasonLabel}）`,
  ];
  if (hasAiSummary) {
    summaryLines.push(
      `今日 AI 算力：${bankFormatTokens(aiTodaySummary!.totalTokens)}（${aiTodaySummary!.requests} 次 · ${bankFormatUsd(aiTodaySummary!.costUsd, maskMode)}）`,
    );
  }
  if (manualNotes.length > 0) {
    summaryLines.push(
      `手动备注（${manualMins}m）：${manualNotes
        .map(n => `${n.time ? `[${n.time}] ` : ''}${n.note}(${n.minutes}m)`)
        .join('；')}`,
    );
  }
  const summaryText = summaryLines.join('\n');

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(summaryText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = summaryText;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleSavePng = async () => {
    setSavingPng(true);
    try {
      const base64Data = await renderReceiptCardBase64({
        dateKey,
        activeText: bankFormatDuration(day.activeSeconds),
        planHours: day.dayHours,
        overtimeText: bankFormatDuration(overtimeSec),
        todayMoney: bankFormatMoney(todayEarned, 2, maskMode),
        monthMoney: bankFormatMoney(monthAmount, 2, maskMode),
        expText: `+${expGained.toFixed(1)} EXP`,
        aiText: hasAiSummary ? aiRowText : undefined,
        aiHeadline: aiHeadline || undefined,
        petSpriteSrc,
        careerLabel,
        seasonLabel,
        theme,
        notes: manualNotes,
      });
      const saved = await invoke<string | null>('save_binary_file', {
        defaultName: `收工凭证_${dateKey}.png`,
        filterName: 'PNG 图片',
        extension: 'png',
        base64Data,
      });
      if (saved && onNotify) {
        onNotify(`已保存收工战报图：${saved}`);
      }
    } catch (err) {
      if (onNotify) onNotify(`保存战报图失败：${String(err)}`);
    } finally {
      setSavingPng(false);
    }
  };

  const slipClass =
    theme === 'cream'
      ? 'bg-[#fbf5e8] text-[#2e2720] border-[#d9ccb4]'
      : 'bg-[#f4f7fb] text-[#222d3d] border-[#ccd7e6]';

  const rowBorder = theme === 'cream' ? 'border-[#dfd2bb]' : 'border-[#d3deec]';
  const mutedText = theme === 'cream' ? 'text-[#7c7060]' : 'text-[#617185]';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-[2px] p-4 rounded-[18px]"
      onClick={onClose}
    >
      <div
        className={`relative w-full max-w-[404px] rounded-2xl border shadow-[0_18px_46px_rgba(0,0,0,0.38)] p-5 paper-grain paper-grain-light ${slipClass} ${
          motionEnabled ? 'slip-pop-in' : ''
        }`}
        onClick={e => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="关闭收工凭证"
          className="absolute top-3 right-3 z-20 p-1 rounded-lg hover:bg-black/10 cursor-pointer transition"
        >
          <X size={15} />
        </button>

        {/* Celebratory Vermilion Circular Seal Stamp */}
        <div
          className={`pointer-events-none absolute top-6 right-10 border-2 border-[#b9382c]/85 text-[#b9382c]/90 rounded-full w-[72px] h-[72px] flex flex-col items-center justify-center shadow-xs ${
            motionEnabled ? 'stamp-land' : '-rotate-12'
          }`}
        >
          <div className="border border-dashed border-[#b9382c]/55 rounded-full w-[62px] h-[62px] flex flex-col items-center justify-center">
            <Stamp size={12} className="mb-0.5" />
            <span className="font-ledger-serif text-[11px] font-bold tracking-widest">已收工</span>
            <span className="font-ledger-mono text-[8px] opacity-85">{dateKey.slice(5)}</span>
          </div>
        </div>

        <div className={`relative z-10 font-ledger-mono text-[10px] font-bold tracking-[0.22em] ${mutedText}`}>
          WHALE PULSE / DAILY SLIP
        </div>
        <h3 className="relative z-10 font-ledger-serif text-xl font-bold mt-1 mb-0.5 tracking-wide">
          今日收工凭证
        </h3>
        <div className={`relative z-10 text-[11px] mb-3 ${mutedText}`}>
          {careerLabel} · {seasonLabel}
        </div>

        <table className="relative z-10 w-full text-xs border-collapse">
          <tbody>
            <tr className={`border-b border-dashed ${rowBorder}`}>
              <td className="py-2">日期</td>
              <td className="py-2 text-right font-ledger-mono font-semibold">{dateKey}</td>
            </tr>
            <tr className={`border-b border-dashed ${rowBorder}`}>
              <td className="py-2">活跃工时</td>
              <td className="py-2 text-right font-ledger-mono font-semibold">
                {bankFormatDuration(day.activeSeconds)}
              </td>
            </tr>
            <tr className={`border-b border-dashed ${rowBorder}`}>
              <td className="py-2">其中加班</td>
              <td className="py-2 text-right font-ledger-mono font-semibold">
                {bankFormatDuration(overtimeSec)}
              </td>
            </tr>
            <tr className={`border-b border-dashed ${rowBorder}`}>
              <td className="py-2">今日赚到（参考）</td>
              <td className="py-2 text-right font-ledger-num text-[15px] font-bold text-[#a35110]">
                {bankFormatMoney(todayEarned, 2, maskMode)}
              </td>
            </tr>
            <tr className={`border-b border-dashed ${rowBorder}`}>
              <td className="py-2">本月累计（参考）</td>
              <td className="py-2 text-right font-ledger-mono font-semibold">
                {bankFormatMoney(monthAmount, 2, maskMode)}
              </td>
            </tr>
            <tr className={`border-b border-dashed ${rowBorder}`}>
              <td className="py-2">今日成长经验</td>
              <td className="py-2 text-right font-ledger-mono font-semibold text-[#1c6b45]">
                +{expGained.toFixed(1)} EXP
              </td>
            </tr>
            {hasAiSummary && (
              <tr className={`border-b border-dashed ${rowBorder}`}>
                <td className="py-2">今日 AI 算力</td>
                <td className="py-2 text-right font-ledger-mono font-semibold text-[#2c5470]">
                  {aiRowText}
                </td>
              </tr>
            )}
          </tbody>
        </table>

        {aiHeadline && (
          <div
            className={`relative z-10 mt-2.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-medium flex items-center justify-between gap-2 ${
              theme === 'cream'
                ? 'bg-[#f4e6ce]/80 border-[#dfb474] text-[#8a420d]'
                : 'bg-[#e6eef8] border-[#b7cbe2] text-[#24486b]'
            }`}
          >
            <span className="truncate">{aiHeadline}</span>
            {petSpriteSrc && (
              <img
                src={petSpriteSrc}
                alt="今日陪伴小鲸"
                className="w-7 h-7 object-contain shrink-0 -my-1"
              />
            )}
          </div>
        )}

        {manualNotes.length > 0 && (
          <div className="relative z-10 mt-3">
            <div className={`text-[11px] font-semibold mb-1 ${mutedText}`}>
              今日手动备注（共 {manualMins} 分钟，不计入金额）
            </div>
            <ul className="max-h-24 overflow-y-auto space-y-1 text-[11px]">
              {manualNotes.map((item, idx) => (
                <li
                  key={item.id ?? idx}
                  className="flex justify-between gap-2 px-2 py-1 rounded bg-black/[0.04]"
                >
                  <span className="truncate">
                    {item.time ? `[${item.time}] ` : ''}
                    {item.note}
                  </span>
                  <span className="shrink-0 font-ledger-mono">{item.minutes}m</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <p className={`relative z-10 mt-3 text-[11px] leading-relaxed ${mutedText}`}>
          {storageWarning
            ? '注意：本机保存曾出现异常，请确认账本目录写入权限后再关闭。'
            : '人已下班，未完的事明天再说。战报图自动遵循当前隐私遮罩，绝不泄密。'}
        </p>

        <div className="relative z-10 mt-4 flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            disabled={savingPng}
            onClick={() => void handleSavePng()}
            className="px-2.5 py-1.5 rounded-xl bg-[#2c4b62] hover:bg-[#223c50] disabled:opacity-50 text-white text-xs flex items-center gap-1 cursor-pointer transition"
          >
            <Download size={13} />
            <span>{savingPng ? '生成中…' : '保存战报图'}</span>
          </button>
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="px-2.5 py-1.5 rounded-xl bg-[#273649] hover:bg-[#1e2a3a] text-white text-xs flex items-center gap-1 cursor-pointer transition"
          >
            {copied ? <Check size={13} /> : <Copy size={13} />}
            <span>{copied ? '已复制' : '复制摘要'}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-xl bg-[#b9382c] hover:bg-[#a12f24] text-white text-xs font-semibold cursor-pointer transition"
          >
            收好凭证
          </button>
        </div>
      </div>
    </div>
  );
};
