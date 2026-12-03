import React, { useState } from 'react';
import { Check, Copy, Stamp, X } from 'lucide-react';
import {
  DayRecord,
  MaskMode,
  ThemeMode,
  bankDayAmount,
  bankFormatDuration,
  bankFormatMoney,
  bankGrowthExp,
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
  storageWarning: boolean;
  onClose: () => void;
}

export const ReceiptModal: React.FC<ReceiptModalProps> = ({
  open,
  dateKey,
  day,
  monthAmount,
  maskMode,
  theme,
  storageWarning,
  onClose,
}) => {
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const todayEarned = bankDayAmount(day);
  const overtimeSec = bankOvertime(day);
  const expGained = bankGrowthExp(overtimeSec);
  const manualNotes = day.manualEntries ?? [];
  const manualMins = bankManualMinutes(day);

  const summaryLines = [
    `【上班鼓励器 · 今日收工签章】${dateKey}`,
    `活跃工时：${bankFormatDuration(day.activeSeconds)}（计划 ${day.dayHours}h）`,
    `其中加班：${bankFormatDuration(overtimeSec)}`,
    `今日参考：${bankFormatMoney(todayEarned, 2, maskMode)}`,
    `本月累计：${bankFormatMoney(monthAmount, 2, maskMode)}`,
    `今日成长：+${expGained.toFixed(1)} EXP`,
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
      // Fallback textarea copy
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
        className={`relative w-full max-w-[400px] rounded-2xl border shadow-2xl p-5 ${slipClass}`}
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
        <h3 className="text-xl font-bold mt-1 mb-3 tracking-wide">今日收工凭证</h3>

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
            : '人已下班，未完的事明天再说。记录只保存在本机。'}
        </p>

        <div className="mt-4 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs flex items-center gap-1.5 cursor-pointer"
          >
            {copied ? <Check size={13} /> : <Copy size={13} />}
            <span>{copied ? '已复制摘要' : '复制收工摘要'}</span>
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
