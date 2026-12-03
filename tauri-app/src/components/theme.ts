import type React from 'react';
import { ThemeMode } from '../lib/bankCore';

export interface ThemeTokens {
  root: string;
  card: string;
  sub: string;
  input: string;
  accent: string;
  btn: string;
  border: string;
  subtleBg: string;
  tableHead: string;
  rowBorder: string;
}

export const THEME_LABELS: Record<ThemeMode, string> = {
  deep: '深海蓝',
  cream: '围裙纸',
  glass: '海雾玻璃',
};

export function getThemeBackgroundStyle(theme: ThemeMode, alphaPercent: number): React.CSSProperties {
  const a = Math.max(0.6, Math.min(1, alphaPercent / 100));
  if (theme === 'cream') {
    return { backgroundColor: `rgba(248, 245, 239, ${a})` };
  }
  if (theme === 'glass') {
    return {
      backgroundImage: `linear-gradient(135deg, rgba(15, 23, 42, ${a}) 0%, rgba(30, 41, 59, ${a}) 50%, rgba(30, 27, 75, ${a}) 100%)`,
    };
  }
  return { backgroundColor: `rgba(11, 17, 32, ${a})` };
}

export function getThemeTokens(theme: ThemeMode): ThemeTokens {
  if (theme === 'cream') {
    return {
      root: 'bg-[#f8f5ef] text-[#292524]',
      card: 'bg-white/95 border-[#e7e0d4]',
      sub: 'text-[#78716c]',
      input: 'bg-[#faf7f2] border-[#d6cfc2] text-[#292524]',
      accent: 'text-amber-700',
      btn: 'bg-[#f1ebe0] hover:bg-[#e5dccb] text-[#292524]',
      border: 'border-[#e7e0d4]',
      subtleBg: 'bg-[#f4efe6]',
      tableHead: 'bg-[#efe8da] text-[#57534e]',
      rowBorder: 'border-[#ece5d8]',
    };
  }
  if (theme === 'glass') {
    return {
      root: 'bg-gradient-to-br from-slate-900 via-slate-800 to-indigo-950 text-slate-100',
      card: 'bg-white/10 border-white/15 backdrop-blur-md',
      sub: 'text-slate-300',
      input: 'bg-slate-900/60 border-white/20 text-slate-100',
      accent: 'text-sky-300',
      btn: 'bg-white/10 hover:bg-white/20 text-slate-100',
      border: 'border-white/15',
      subtleBg: 'bg-white/8',
      tableHead: 'bg-slate-900/80 text-slate-300',
      rowBorder: 'border-white/10',
    };
  }
  return {
    root: 'bg-[#0b1120] text-slate-100',
    card: 'bg-[#131d33] border-slate-700/60',
    sub: 'text-slate-400',
    input: 'bg-[#0b1120] border-slate-700 text-slate-100',
    accent: 'text-amber-400',
    btn: 'bg-slate-800 hover:bg-slate-700 text-slate-100',
    border: 'border-slate-700/50',
    subtleBg: 'bg-black/20',
    tableHead: 'bg-slate-900/90 text-slate-400',
    rowBorder: 'border-slate-700/40',
  };
}
