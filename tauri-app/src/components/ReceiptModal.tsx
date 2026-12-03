import React, { useState } from 'react';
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
  bankManualMinutes,
  bankOvertime,
} from '../lib/bankCore';

interface ReceiptModalProps {
  open: boolean;
  dateKey: string;
  day: DayRecord;
  monthAmount: number;
  maskMode: MaskMode;
  theme: ThemeMode;
  careerLabel?: string;
  seasonLabel?: string;
  storageWarning: boolean;
  onClose: () => void;
  onNotify?: (msg: string) => void;
}

function renderReceiptCardBase64(opts: {
  dateKey: string;
  activeText: string;
  planHours: number;
  overtimeText: string;
  todayMoney: string;
  monthMoney: string;
  expText: string;
  careerLabel: string;
  seasonLabel: string;
  theme: ThemeMode;
  notes: { time?: string; minutes: number; note: string }[];
}): string {
  const width = 880;
  const extraH = Math.min(opts.notes.length, 4) * 38 + (opts.notes.length > 0 ? 52 : 0);
  const height = 980 + extraH;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  const isCream = opts.theme === 'cream';
  // Background
  const bgGrad = ctx.createLinearGradient(0, 0, width, height);
  if (isCream) {
    bgGrad.addColorStop(0, '#faf4e6');
    bgGrad.addColorStop(1, '#f0e6d2');
  } else {
    bgGrad.addColorStop(0, '#0f172a');
    bgGrad.addColorStop(1, '#1e293b');
  }
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // Inner Card
  const pad = 44;
  ctx.fillStyle = isCream ? '#fffdf8' : '#131d33';
  ctx.strokeStyle = isCream ? '#d8cbb2' : '#334155';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(pad, pad, width - pad * 2, height - pad * 2, 28);
  ctx.fill();
  ctx.stroke();

  const textMain = isCream ? '#292524' : '#f1f5f9';
  const textSub = isCream ? '#78716c' : '#94a3b8';
  const accent = isCream ? '#b45309' : '#fbbf24';
  const lineColor = isCream ? '#e7e0d4' : '#26344f';

  // Header
  ctx.fillStyle = textSub;
  ctx.font = 'bold 20px "Segoe UI", "Microsoft YaHei", sans-serif';
  ctx.fillText('TIME BANK / DAILY SIGN-OFF SLIP', 84, 120);

  ctx.fillStyle = textMain;
  ctx.font = 'bold 46px "Segoe UI", "Microsoft YaHei", sans-serif';
  ctx.fillText('今日收工凭证', 84, 180);

  ctx.fillStyle = textSub;
  ctx.font = '24px "Segoe UI", "Microsoft YaHei", sans-serif';
  ctx.fillText(`${opts.careerLabel}  ·  ${opts.seasonLabel}`, 84, 224);

  // Circular Red Stamp
  ctx.save();
  ctx.translate(width - 172, 170);
  ctx.rotate(-0.2);
  ctx.strokeStyle = 'rgba(225, 29, 72, 0.85)';
  ctx.fillStyle = 'rgba(225, 29, 72, 0.9)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(0, 0, 74, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, 62, 0, Math.PI * 2);
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.font = 'bold 26px "Segoe UI", "Microsoft YaHei", sans-serif';
  ctx.fillText('已收工', 0, 6);
  ctx.font = '18px monospace';
  ctx.fillText(opts.dateKey.slice(5), 0, 34);
  ctx.restore();

  // Key-value rows
  const rows: [string, string, string?][] = [
    ['记录日期', opts.dateKey],
    ['活跃工时', `${opts.activeText}（计划 ${opts.planHours}h）`],
    ['其中加班', opts.overtimeText],
    ['今日参考金额', opts.todayMoney, accent],
    ['本月累计参考', opts.monthMoney],
    ['今日成长经验', opts.expText, isCream ? '#047857' : '#34d399'],
  ];

  let y = 308;
  for (const [label, value, color] of rows) {
    ctx.strokeStyle = lineColor;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(84, y + 24);
    ctx.lineTo(width - 84, y + 24);
    ctx.stroke();

    ctx.fillStyle = textSub;
    ctx.textAlign = 'left';
    ctx.font = '26px "Segoe UI", "Microsoft YaHei", sans-serif';
    ctx.fillText(label, 84, y);

    ctx.fillStyle = color || textMain;
    ctx.textAlign = 'right';
    ctx.font = 'bold 30px Consolas, "Segoe UI", monospace';
    ctx.fillText(value, width - 84, y);
    y += 84;
  }

  if (opts.notes.length > 0) {
    ctx.textAlign = 'left';
    ctx.fillStyle = textSub;
    ctx.font = 'bold 22px "Segoe UI", "Microsoft YaHei", sans-serif';
    ctx.fillText('今日手动备注（独立于活跃工时与金额）', 84, y + 12);
    y += 48;
    ctx.font = '22px "Segoe UI", "Microsoft YaHei", sans-serif';
    for (const item of opts.notes.slice(0, 4)) {
      ctx.fillStyle = textMain;
      const line = `${item.time ? `[${item.time}] ` : ''}${item.note} (${item.minutes}m)`;
      ctx.fillText(line.slice(0, 34), 84, y);
      y += 38;
    }
  }

  // Footer
  ctx.textAlign = 'left';
  ctx.fillStyle = textSub;
  ctx.font = '21px "Segoe UI", "Microsoft YaHei", sans-serif';
  ctx.fillText('人已下班，未完的事明天再说。数据 100% 离线保存在本机。', 84, height - 92);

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
  careerLabel = '工时银行',
  seasonLabel = '本月赛季',
  storageWarning,
  onClose,
  onNotify,
}) => {
  const [copied, setCopied] = useState(false);
  const [savingPng, setSavingPng] = useState(false);

  if (!open) return null;

  const todayEarned = bankDayAmount(day);
  const overtimeSec = bankOvertime(day);
  const expGained = bankDayExp(day).totalExp;
  const manualNotes = day.manualEntries ?? [];
  const manualMins = bankManualMinutes(day);

  const summaryLines = [
    `【上班鼓励器 · 今日收工签章】${dateKey}`,
    `活跃工时：${bankFormatDuration(day.activeSeconds)}（计划 ${day.dayHours}h）`,
    `其中加班：${bankFormatDuration(overtimeSec)}`,
    `今日参考：${bankFormatMoney(todayEarned, 2, maskMode)}`,
    `本月累计：${bankFormatMoney(monthAmount, 2, maskMode)}`,
    `今日成长：+${expGained.toFixed(1)} EXP（${careerLabel} · ${seasonLabel}）`,
  ];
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
      const base64Data = renderReceiptCardBase64({
        dateKey,
        activeText: bankFormatDuration(day.activeSeconds),
        planHours: day.dayHours,
        overtimeText: bankFormatDuration(overtimeSec),
        todayMoney: bankFormatMoney(todayEarned, 2, maskMode),
        monthMoney: bankFormatMoney(monthAmount, 2, maskMode),
        expText: `+${expGained.toFixed(1)} EXP`,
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
      ? 'bg-[#f8f1df] text-[#3a382f] border-[#ded2ba]'
      : 'bg-[#eef4fb] text-[#283344] border-[#cfdae7]';

  const rowBorder = theme === 'cream' ? 'border-[#ded2ba]' : 'border-[#cfdae7]';
  const mutedText = theme === 'cream' ? 'text-[#7c7464]' : 'text-[#627386]';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        className={`relative w-full max-w-[408px] rounded-2xl border shadow-2xl p-5 ${slipClass}`}
        onClick={e => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="关闭收工凭证"
          className="absolute top-3 right-3 p-1 rounded-lg hover:bg-black/10 cursor-pointer"
        >
          <X size={16} />
        </button>

        {/* Circular celebratory stamp */}
        <div className="pointer-events-none absolute top-11 right-5 -rotate-12 border-2 border-rose-600/80 text-rose-600/85 rounded-full w-20 h-20 flex flex-col items-center justify-center shadow-xs">
          <div className="border border-rose-600/50 rounded-full w-[70px] h-[70px] flex flex-col items-center justify-center">
            <Stamp size={14} className="mb-0.5" />
            <span className="text-[11px] font-bold tracking-wider">已收工</span>
            <span className="text-[8px] font-mono opacity-80">{dateKey.slice(5)}</span>
          </div>
        </div>

        <div className={`text-[10px] font-mono font-bold tracking-[0.22em] ${mutedText}`}>
          TIME BANK / DAILY SLIP
        </div>
        <h3 className="text-xl font-bold mt-1 mb-1 tracking-wide">今日收工凭证</h3>
        <div className={`text-[11px] mb-3 ${mutedText}`}>
          {careerLabel} · {seasonLabel}
        </div>

        <table className="w-full text-xs border-collapse">
          <tbody>
            <tr className={`border-b ${rowBorder}`}>
              <td className="py-2">日期</td>
              <td className="py-2 text-right font-mono font-semibold">{dateKey}</td>
            </tr>
            <tr className={`border-b ${rowBorder}`}>
              <td className="py-2">活跃工时</td>
              <td className="py-2 text-right font-mono font-semibold">
                {bankFormatDuration(day.activeSeconds)}
              </td>
            </tr>
            <tr className={`border-b ${rowBorder}`}>
              <td className="py-2">其中加班</td>
              <td className="py-2 text-right font-mono font-semibold">
                {bankFormatDuration(overtimeSec)}
              </td>
            </tr>
            <tr className={`border-b ${rowBorder}`}>
              <td className="py-2">今日赚到（参考）</td>
              <td className="py-2 text-right font-mono font-bold text-amber-700">
                {bankFormatMoney(todayEarned, 2, maskMode)}
              </td>
            </tr>
            <tr className={`border-b ${rowBorder}`}>
              <td className="py-2">本月累计（参考）</td>
              <td className="py-2 text-right font-mono font-semibold">
                {bankFormatMoney(monthAmount, 2, maskMode)}
              </td>
            </tr>
            <tr className={`border-b ${rowBorder}`}>
              <td className="py-2">今日成长经验</td>
              <td className="py-2 text-right font-mono font-semibold text-emerald-700">
                +{expGained.toFixed(1)} EXP
              </td>
            </tr>
          </tbody>
        </table>

        {manualNotes.length > 0 && (
          <div className="mt-3">
            <div className={`text-[11px] font-semibold mb-1 ${mutedText}`}>
              今日手动备注（共 {manualMins} 分钟，不计入金额）
            </div>
            <ul className="max-h-24 overflow-y-auto space-y-1 text-[11px]">
              {manualNotes.map((item, idx) => (
                <li
                  key={item.id ?? idx}
                  className="flex justify-between gap-2 px-2 py-1 rounded bg-black/5"
                >
                  <span className="truncate">
                    {item.time ? `[${item.time}] ` : ''}
                    {item.note}
                  </span>
                  <span className="shrink-0 font-mono">{item.minutes}m</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <p className={`mt-3 text-[11px] leading-relaxed ${mutedText}`}>
          {storageWarning
            ? '注意：本机保存曾出现异常，请确认账本目录写入权限后再关闭。'
            : '人已下班，未完的事明天再说。战报图自动遵循当前隐私遮罩，绝不泄密。'}
        </p>

        <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            disabled={savingPng}
            onClick={() => void handleSavePng()}
            className="px-2.5 py-1.5 rounded-lg bg-sky-700 hover:bg-sky-600 disabled:opacity-50 text-white text-xs flex items-center gap-1 cursor-pointer"
          >
            <Download size={13} />
            <span>{savingPng ? '生成中…' : '保存战报图'}</span>
          </button>
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs flex items-center gap-1 cursor-pointer"
          >
            {copied ? <Check size={13} /> : <Copy size={13} />}
            <span>{copied ? '已复制' : '复制摘要'}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-medium cursor-pointer"
          >
            收好凭证
          </button>
        </div>
      </div>
    </div>
  );
};
