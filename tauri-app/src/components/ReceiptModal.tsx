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
  motionEnabled?: boolean;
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
  motionEnabled = true,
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
      ? 'bg-[#fbf5e8] text-[#2e2720] border-[#d9ccb4]'
      : 'bg-[#f4f7fb] text-[#222d3d] border-[#ccd7e6]';

  const rowBorder = theme === 'cream' ? 'border-[#dfd2bb]' : 'border-[#d3deec]';
  const mutedText = theme === 'cream' ? 'text-[#7c7060]' : 'text-[#617185]';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-[2px] p-4 rounded-[20px]"
      onClick={onClose}
    >
      <div
        className={`relative w-full max-w-[392px] rounded-2xl border shadow-[0_18px_46px_rgba(0,0,0,0.38)] p-5 paper-grain paper-grain-light ${slipClass} ${
          motionEnabled ? 'slip-pop-in' : ''
        }`}
        onClick={e => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="关闭收工凭证"
          className="relative z-10 absolute top-3 right-3 p-1 rounded-lg hover:bg-black/10 cursor-pointer transition"
        >
          <X size={15} />
        </button>

        {/* Celebratory Vermilion Circular Seal Stamp */}
        <div
          className={`pointer-events-none absolute top-10 right-5 border-2 border-[#b9382c]/85 text-[#b9382c]/90 rounded-full w-[78px] h-[78px] flex flex-col items-center justify-center shadow-xs ${
            motionEnabled ? 'stamp-land' : '-rotate-12'
          }`}
        >
          <div className="border border-dashed border-[#b9382c]/55 rounded-full w-[68px] h-[68px] flex flex-col items-center justify-center">
            <Stamp size={13} className="mb-0.5" />
            <span className="font-ledger-serif text-[12px] font-bold tracking-widest">已收工</span>
            <span className="font-ledger-mono text-[8px] opacity-85">{dateKey.slice(5)}</span>
          </div>
        </div>

        <div className={`relative z-10 font-ledger-mono text-[10px] font-bold tracking-[0.22em] ${mutedText}`}>
          TIME BANK / DAILY SLIP
        </div>
        <h3 className="relative z-10 font-ledger-serif text-xl font-bold mt-1 mb-3 tracking-wide">
          今日收工凭证
        </h3>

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
          </tbody>
        </table>

        {manualNotes.length > 0 && (
          <div className="relative z-10 mt-3">
            <div className={`text-[11px] font-semibold mb-1 ${mutedText}`}>
              今日手动备注（共 {manualMins} 分钟，不计入金额）
            </div>
            <ul className="max-h-24 overflow-y-auto ledger-scroll space-y-1 text-[11px]">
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
            : '人已下班，未完的事明天再说。记录仅保存在本机。'}
        </p>

        <div className="relative z-10 mt-4 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="px-3 py-1.5 rounded-xl bg-[#273649] hover:bg-[#1e2a3a] text-white text-xs flex items-center gap-1.5 cursor-pointer transition"
          >
            {copied ? <Check size={13} /> : <Copy size={13} />}
            <span>{copied ? '已复制摘要' : '复制收工摘要'}</span>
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
