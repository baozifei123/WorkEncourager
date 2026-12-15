import type React from 'react';
import {
  PET_SKINS,
  PROGRESS_GLOWS,
  PetSkinId,
  ProgressGlowId,
  SeasonTierId,
  ThemeMode,
} from '../lib/bankCore';

export interface ThemeTokens {
  isLight: boolean;
  root: string;
  shellBorder: string;
  card: string;
  heroCard: string;
  sub: string;
  muted: string;
  input: string;
  accent: string;
  accentSoft: string;
  accentText: string;
  stampText: string;
  stampBorder: string;
  positivePill: string;
  infoPill: string;
  warnPill: string;
  dangerPill: string;
  neutralPill: string;
  primaryBtn: string;
  signOffBtn: string;
  btn: string;
  btnActive: string;
  border: string;
  dashedDivider: string;
  subtleBg: string;
  navBg: string;
  trackBg: string;
  barNormal: string;
  barOvertime: string;
  barIdle: string;
  barGoal: string;
  chartBar: string;
  chartBarActive: string;
  chartBarEmpty: string;
  heat0: string;
  heat1: string;
  heat2: string;
  heat3: string;
  heat4: string;
  tableHead: string;
  rowBorder: string;
  toastBg: string;
  scrollThumb: string;
  scrollThumbHover: string;
}

export interface PetThemeTokens {
  pill: string;
  pillOvertime: string;
  pillHover: string;
  divider: string;
  moneyText: string;
  pctText: string;
  expText: string;
  trackBg: string;
  railNormal: string;
  railOvertime: string;
  railIdle: string;
  bubble: string;
  bubbleTail: string;
  bubbleLevelUp: string;
  bubbleLevelUpTail: string;
  hoverCard: string;
  hoverCardTail: string;
  hoverPrimary: string;
  hoverOvertime: string;
  hoverSub: string;
  menu: string;
  menuItemHover: string;
  menuSub: string;
  menuAccent: string;
  menuDivider: string;
  expBadge: string;
}

export const THEME_LABELS: Record<ThemeMode, string> = {
  deep: '深海存折',
  cream: '围裙纸',
  glass: '海雾玻璃',
};

export const THEME_META: Record<
  ThemeMode,
  {
    label: string;
    subtitle: string;
    swatchBg: string;
    swatchCard: string;
    swatchAccent: string;
    swatchInk: string;
  }
> = {
  deep: {
    label: '深海存折',
    subtitle: '墨蓝夜读 · 香槟金',
    swatchBg: '#0d1626',
    swatchCard: '#152238',
    swatchAccent: '#eab665',
    swatchInk: '#f2ece1',
  },
  cream: {
    label: '围裙纸',
    subtitle: '棉纸手账 · 印泥朱红',
    swatchBg: '#f6efe2',
    swatchCard: '#fffcf6',
    swatchAccent: '#b9382c',
    swatchInk: '#2c2620',
  },
  glass: {
    label: '海雾玻璃',
    subtitle: '真透桌面 · 雾蓝微光',
    swatchBg: 'linear-gradient(135deg, #102038 0%, #1c3152 55%, #232450 100%)',
    swatchCard: 'rgba(255,255,255,0.16)',
    swatchAccent: '#7dd3fc',
    swatchInk: '#f3f6fb',
  },
};

export function resolveSkinPoseSrc(
  skin: PetSkinId | undefined,
  pose: string,
  customImage?: string | null,
): string {
  const safeSkin: PetSkinId = skin ?? 'default';
  if (safeSkin === 'custom' && customImage) {
    return customImage;
  }
  const basePath = PET_SKINS[safeSkin]?.basePath || '/assets';
  if (safeSkin === 'default') {
    return `${basePath}/whale-${pose}.webp`;
  }
  return `${basePath}/${pose}.webp`;
}

export function resolveSkinAvatarSrc(
  skin: PetSkinId | undefined,
  customImage?: string | null,
): { src: string; cropTop: boolean } {
  const safeSkin: PetSkinId = skin ?? 'default';
  if (safeSkin === 'custom' && customImage) {
    return { src: customImage, cropTop: false };
  }
  if (safeSkin === 'default') {
    return { src: '/assets/whale-character.webp', cropTop: true };
  }
  const basePath = PET_SKINS[safeSkin]?.basePath || '/assets';
  return { src: `${basePath}/character.webp`, cropTop: true };
}

export function getProgressBarClass(
  glowId: ProgressGlowId | undefined,
  isOvertime: boolean,
  isLight: boolean,
  theme?: ThemeMode,
): string {
  const id: ProgressGlowId = glowId && glowId in PROGRESS_GLOWS ? glowId : 'ocean';
  if (!isLight) {
    if (id === 'ocean') {
      if (theme === 'glass') {
        return isOvertime
          ? 'bg-gradient-to-r from-[#a78bfa] via-[#e879f9] to-[#fb7185]'
          : 'bg-gradient-to-r from-[#38d3f2] via-[#34d399] to-[#6ee7b7]';
      }
      return isOvertime
        ? 'bg-gradient-to-r from-[#f59e0b] via-[#ec7b54] to-[#fb7185]'
        : 'bg-gradient-to-r from-[#38bdf8] via-[#67b7dc] to-[#eab665]';
    }
    const spec = PROGRESS_GLOWS[id];
    return isOvertime ? spec.overtimeBarClass : spec.normalBarClass;
  }
  // Ink-rich, warm-paper-calibrated gradients for light 'cream' theme
  if (id === 'aurora') {
    return isOvertime
      ? 'bg-gradient-to-r from-[#1f7d64] via-[#2c9368] to-[#689f38]'
      : 'bg-gradient-to-r from-[#1d7356] via-[#2a8b7d] to-[#3b91a8]';
  }
  if (id === 'nebula') {
    return isOvertime
      ? 'bg-gradient-to-r from-[#6b46a3] via-[#9c4498] to-[#c04870]'
      : 'bg-gradient-to-r from-[#484899] via-[#744ca6] to-[#ad4d85]';
  }
  if (id === 'crimson') {
    return isOvertime
      ? 'bg-gradient-to-r from-[#c4781c] via-[#c7502c] to-[#a82b27]'
      : 'bg-gradient-to-r from-[#c77420] via-[#c65430] to-[#b5372b]';
  }
  return isOvertime
    ? 'bg-gradient-to-r from-[#b5372b] via-[#cc6235] to-[#e0a458]'
    : 'bg-gradient-to-r from-[#d99536] via-[#cf6f32] to-[#b9442e]';
}

export function getSeasonBarClass(tierId: SeasonTierId, isLight: boolean): string {
  if (!isLight) {
    switch (tierId) {
      case 'bronze':
        return 'from-orange-600 to-amber-500';
      case 'silver':
        return 'from-slate-300 to-sky-200';
      case 'gold':
        return 'from-amber-400 to-yellow-300';
      case 'platinum':
        return 'from-cyan-400 to-teal-300';
      case 'diamond':
        return 'from-sky-400 via-indigo-400 to-purple-400';
      case 'king':
        return 'from-amber-400 via-rose-400 to-fuchsia-400';
      default:
        return 'from-slate-400 to-slate-300';
    }
  }
  // High-contrast ink-calibrated gradients for light cotton paper
  switch (tierId) {
    case 'bronze':
      return 'from-[#9e531e] to-[#c97a2b]';
    case 'silver':
      return 'from-[#5f6f82] to-[#3f7596]';
    case 'gold':
      return 'from-[#b57314] to-[#d49a26]';
    case 'platinum':
      return 'from-[#1f7d82] to-[#369993]';
    case 'diamond':
      return 'from-[#36649e] via-[#5452a6] to-[#834ca3]';
    case 'king':
      return 'from-[#c7791c] via-[#b83b36] to-[#9b346c]';
    default:
      return 'from-[#7d7367] to-[#9a8e7f]';
  }
}

export function getThemeBackgroundStyle(
  theme: ThemeMode,
  alphaPercent: number,
): React.CSSProperties {
  const a = Math.max(0.6, Math.min(1, alphaPercent / 100));
  const tokens = getThemeTokens(theme);
  const vars = {
    '--scroll-thumb': tokens.scrollThumb,
    '--scroll-thumb-hover': tokens.scrollThumbHover,
  } as React.CSSProperties;

  if (theme === 'cream') {
    return {
      ...vars,
      backgroundColor: `rgba(246, 239, 226, ${a})`,
    };
  }
  if (theme === 'glass') {
    return {
      ...vars,
      backgroundImage: `linear-gradient(148deg, rgba(15, 26, 44, ${a}) 0%, rgba(24, 39, 64, ${a}) 52%, rgba(28, 30, 66, ${a}) 100%)`,
    };
  }
  return {
    ...vars,
    backgroundColor: `rgba(13, 22, 38, ${a})`,
  };
}

export function getThemeTokens(theme: ThemeMode): ThemeTokens {
  if (theme === 'cream') {
    return {
      isLight: true,
      root: 'text-[#2c2620]',
      shellBorder: 'border-[#cbbca2] ring-1 ring-inset ring-white/75',
      card: 'bg-[#fdfaf3]/95 border-[#e2d7c5] shadow-[0_1px_2px_rgba(74,57,38,0.05)]',
      heroCard: 'bg-[#fffdf8]/98 border-[#d9cbb5] shadow-[0_2px_8px_rgba(74,57,38,0.06)]',
      sub: 'text-[#74685a]',
      muted: 'text-[#968979]',
      input:
        'bg-[#fffdf9] border-[#d4c7b2] text-[#2c2620] placeholder:text-[#a19586] focus:outline-none focus:border-[#2f5268]',
      accent: 'text-[#a35110]',
      accentSoft: 'bg-[#f8ead2]/85 border-[#dfb474] text-[#7a3b0b]',
      accentText: 'text-[#9c4c0e]',
      stampText: 'text-[#b5372b]',
      stampBorder: 'border-[#b5372b]/45 bg-[#b5372b]/[0.06]',
      positivePill: 'bg-[#e2f1e7] border-[#9ec8ae] text-[#1c6441]',
      infoPill: 'bg-[#e3eef7] border-[#9dc0db] text-[#1e547a]',
      warnPill: 'bg-[#fae8ce] border-[#dfb575] text-[#85460c]',
      dangerPill: 'bg-[#fae3e1] border-[#e09d97] text-[#a32c22]',
      neutralPill: 'bg-[#ede5d6] border-[#d8cbb7] text-[#6d6255]',
      primaryBtn: 'bg-[#2c4b62] hover:bg-[#223d51] text-[#fdfaf3]',
      signOffBtn:
        'bg-[#b5372b] hover:bg-[#9f2e23] text-[#fffaf4] shadow-[0_2px_8px_rgba(181,55,43,0.28)]',
      btn: 'bg-[#efe7d8] hover:bg-[#e5d9c5] text-[#2c2620]',
      btnActive: 'bg-[#2c4b62] text-[#fdfaf3] font-semibold',
      border: 'border-[#e3d8c6]',
      dashedDivider: 'border-[#d6c8b2]',
      subtleBg: 'bg-[#f1e9db]/90',
      navBg: 'bg-[#f3ece0]/95',
      trackBg: 'bg-[#e0d2bc] shadow-[inset_0_1px_2px_rgba(74,57,38,0.18)] ring-1 ring-inset ring-[#cbb99e]/55',
      barNormal: 'bg-gradient-to-r from-[#d99536] via-[#cf6f32] to-[#b9442e]',
      barOvertime: 'bg-gradient-to-r from-[#b5372b] via-[#cc6235] to-[#e0a458]',
      barIdle: 'bg-[#b5a998]',
      barGoal: 'bg-gradient-to-r from-[#2f7d57] to-[#c9872b]',
      chartBar: 'bg-gradient-to-t from-[#346484]/85 to-[#5490b3]/90',
      chartBarActive: 'bg-gradient-to-t from-[#b5372b] to-[#d98a2b]',
      chartBarEmpty: 'bg-[#d8cbb6]/70',
      heat0: 'bg-[#efe7d8]/80 border-[#e0d4c0] text-[#8b7f70]',
      heat1: 'bg-[#d9e7f0] border-[#b7d1e2] text-[#2c4b62]',
      heat2: 'bg-[#a9cce0] border-[#84b3ce] text-[#1c384b]',
      heat3: 'bg-[#4b85a8] border-[#386f90] text-[#fffdf8]',
      heat4: 'bg-[#c97622] border-[#b36214] text-[#fffdf8]',
      tableHead: 'bg-[#ede4d4] text-[#5e5448]',
      rowBorder: 'border-[#e8decb]',
      toastBg: 'bg-[#2c4b62] text-[#fdfaf3]',
      scrollThumb: 'rgba(130, 114, 94, 0.34)',
      scrollThumbHover: 'rgba(130, 114, 94, 0.56)',
    };
  }

  if (theme === 'glass') {
    return {
      isLight: false,
      root: 'text-[#f2f6fc]',
      shellBorder: 'border-white/25 ring-1 ring-inset ring-white/[0.08]',
      card: 'bg-white/[0.08] border-white/[0.15] backdrop-blur-md',
      heroCard: 'bg-white/[0.10] border-white/[0.20] backdrop-blur-md shadow-[0_2px_8px_rgba(2,6,23,0.16)]',
      sub: 'text-[#b7c7de]',
      muted: 'text-[#8ea3c2]',
      input:
        'bg-slate-950/45 border-white/20 text-[#f2f6fc] placeholder:text-slate-400 focus:outline-none focus:border-sky-300/70',
      accent: 'text-[#8be0ff]',
      accentSoft: 'bg-amber-400/14 border-amber-300/38 text-amber-100',
      accentText: 'text-[#f6cb78]',
      stampText: 'text-[#fb7185]',
      stampBorder: 'border-rose-300/45 bg-rose-400/12',
      positivePill: 'bg-emerald-400/15 border-emerald-300/35 text-emerald-200',
      infoPill: 'bg-sky-400/16 border-sky-300/38 text-sky-200',
      warnPill: 'bg-amber-400/16 border-amber-300/38 text-amber-200',
      dangerPill: 'bg-rose-400/18 border-rose-300/40 text-rose-200',
      neutralPill: 'bg-white/[0.10] border-white/20 text-slate-200',
      primaryBtn: 'bg-sky-500/85 hover:bg-sky-400/90 text-white',
      signOffBtn:
        'bg-gradient-to-r from-[#d97736] to-[#cf4b5c] hover:from-[#e48442] hover:to-[#dc596a] text-white shadow-[0_3px_12px_rgba(207,75,92,0.32)]',
      btn: 'bg-white/[0.10] hover:bg-white/[0.18] text-slate-100',
      btnActive: 'bg-sky-500/85 text-white font-semibold',
      border: 'border-white/[0.14]',
      dashedDivider: 'border-white/[0.18]',
      subtleBg: 'bg-white/[0.07]',
      navBg: 'bg-slate-950/35 backdrop-blur-md',
      trackBg: 'bg-slate-950/38 shadow-[inset_0_1px_2px_rgba(2,6,23,0.48)] ring-1 ring-inset ring-white/[0.14]',
      barNormal: 'bg-gradient-to-r from-[#38d3f2] via-[#34d399] to-[#6ee7b7]',
      barOvertime: 'bg-gradient-to-r from-[#a78bfa] via-[#e879f9] to-[#fb7185]',
      barIdle: 'bg-slate-400/50',
      barGoal: 'bg-gradient-to-r from-emerald-400 to-amber-300',
      chartBar: 'bg-gradient-to-t from-sky-500/75 to-cyan-300/90',
      chartBarActive: 'bg-gradient-to-t from-amber-400 to-rose-300',
      chartBarEmpty: 'bg-white/15',
      heat0: 'bg-white/[0.06] border-white/[0.10] text-slate-400',
      heat1: 'bg-sky-400/20 border-sky-300/30 text-sky-100',
      heat2: 'bg-sky-400/42 border-sky-300/50 text-white',
      heat3: 'bg-cyan-300/75 border-cyan-200 text-slate-950',
      heat4: 'bg-amber-300/88 border-amber-200 text-slate-950',
      tableHead: 'bg-slate-950/65 text-slate-300',
      rowBorder: 'border-white/[0.10]',
      toastBg: 'bg-sky-500/92 text-white',
      scrollThumb: 'rgba(203, 213, 225, 0.28)',
      scrollThumbHover: 'rgba(203, 213, 225, 0.48)',
    };
  }

  // 'deep' — 深海存折
  return {
    isLight: false,
    root: 'text-[#f2ece1]',
    shellBorder: 'border-[#2c4264] ring-1 ring-inset ring-white/[0.06]',
    card: 'bg-[#142138]/95 border-[#253754]',
    heroCard: 'bg-[#172640]/98 border-[#2d4366] shadow-[0_2px_8px_rgba(3,8,20,0.22)]',
    sub: 'text-[#92a4be]',
    muted: 'text-[#6c7f9c]',
    input:
      'bg-[#0c1525] border-[#2a3f60] text-[#f2ece1] placeholder:text-[#657794] focus:outline-none focus:border-[#eab665]/75',
    accent: 'text-[#eab665]',
    accentSoft: 'bg-[#eab665]/[0.11] border-[#eab665]/35 text-[#f7d89d]',
    accentText: 'text-[#eab665]',
    stampText: 'text-[#e56b5d]',
    stampBorder: 'border-[#e56b5d]/45 bg-[#e56b5d]/10',
    positivePill: 'bg-emerald-400/14 border-emerald-400/32 text-emerald-300',
    infoPill: 'bg-sky-400/14 border-sky-400/32 text-sky-300',
    warnPill: 'bg-[#eab665]/15 border-[#eab665]/38 text-[#f4cf88]',
    dangerPill: 'bg-rose-500/16 border-rose-400/35 text-rose-300',
    neutralPill: 'bg-slate-400/12 border-slate-500/30 text-slate-300',
    primaryBtn: 'bg-[#2a5c84] hover:bg-[#346e9b] text-[#f7f4ee]',
    signOffBtn:
      'bg-gradient-to-r from-[#c76a2b] to-[#be4345] hover:from-[#d47737] hover:to-[#cd5052] text-[#fffaf4] shadow-[0_3px_12px_rgba(190,67,69,0.30)]',
    btn: 'bg-[#1c2d49] hover:bg-[#253a5d] text-[#eee6d9]',
    btnActive: 'bg-[#2a5c84] text-[#f7f4ee] font-semibold',
    border: 'border-[#243653]',
    dashedDivider: 'border-[#2e4466]',
    subtleBg: 'bg-[#0c1524]/78',
    navBg: 'bg-[#0f1a2d]/95',
    trackBg: 'bg-[#0b1322]/90 shadow-[inset_0_1px_2px_rgba(0,0,0,0.55)] ring-1 ring-inset ring-[#354f75]/55',
    barNormal: 'bg-gradient-to-r from-[#38bdf8] via-[#67b7dc] to-[#eab665]',
    barOvertime: 'bg-gradient-to-r from-[#f59e0b] via-[#ec7b54] to-[#fb7185]',
    barIdle: 'bg-[#5a6c87]',
    barGoal: 'bg-gradient-to-r from-[#34b37e] to-[#eab665]',
    chartBar: 'bg-gradient-to-t from-[#2c6490]/85 to-[#5aa8d2]/95',
    chartBarActive: 'bg-gradient-to-t from-[#de7e3c] to-[#f4cf88]',
    chartBarEmpty: 'bg-[#273957]/60',
    heat0: 'bg-[#18263d]/70 border-[#243653] text-[#6d809c]',
    heat1: 'bg-[#214568]/60 border-[#2e5d8a]/65 text-[#b7d6ee]',
    heat2: 'bg-[#2e6896]/75 border-[#4585b8]/75 text-[#eef6fc]',
    heat3: 'bg-[#57a5cf]/88 border-[#7ec2e5] text-[#091321]',
    heat4: 'bg-[#eab665]/92 border-[#f6d294] text-[#1a1308]',
    tableHead: 'bg-[#0e1829] text-[#8fa2bc]',
    rowBorder: 'border-[#21324d]',
    toastBg: 'bg-[#2a5c84] text-[#f7f4ee]',
    scrollThumb: 'rgba(146, 164, 190, 0.28)',
    scrollThumbHover: 'rgba(146, 164, 190, 0.5)',
  };
}

export function getPetThemeTokens(theme: ThemeMode): PetThemeTokens {
  if (theme === 'cream') {
    return {
      pill: 'bg-[#fdfaf3]/96 border-[#d5c6ae] text-[#2c2620] shadow-[0_2px_6px_rgba(68,52,34,0.14)]',
      pillOvertime:
        'bg-[#fdf6ea]/96 border-[#d69a4e] text-[#2c2620] shadow-[0_2px_6px_rgba(148,86,20,0.16)]',
      pillHover: 'hover:bg-[#e9decb]/70 active:bg-[#dfd1ba]/80',
      divider: 'bg-[#d8cbb5]',
      moneyText: 'text-[#2c2620]',
      pctText: 'text-[#6c6053]',
      expText: 'text-[#b5471c]',
      trackBg: 'bg-[#e3d7c3]',
      railNormal: 'bg-gradient-to-r from-[#2e5d7d] via-[#4581a3] to-[#c9872b]',
      railOvertime: 'bg-gradient-to-r from-[#c97622] via-[#c75833] to-[#b5372b]',
      railIdle: 'bg-[#b5a896]',
      bubble:
        'bg-[#fffdf8]/96 border-[#d8cab3] text-[#2c2620] shadow-[0_2px_6px_rgba(68,52,34,0.12)]',
      bubbleTail: 'bg-[#fffdf8] border-[#d8cab3]',
      bubbleLevelUp:
        'bg-[#fbf0da]/98 border-[#d59944] text-[#7a3b0b] font-semibold shadow-[0_2px_6px_rgba(155,90,18,0.16)]',
      bubbleLevelUpTail: 'bg-[#fbf0da] border-[#d59944]',
      hoverCard:
        'bg-[#fffdf8]/96 border-[#d8cab3] text-[#2c2620] shadow-[0_2px_6px_rgba(68,52,34,0.14)]',
      hoverCardTail: 'bg-[#fffdf8] border-[#d8cab3]',
      hoverPrimary: 'text-[#2c5470]',
      hoverOvertime: 'text-[#a34c0e]',
      hoverSub: 'text-[#736759]',
      menu: 'bg-[#fdfaf3]/98 border-[#d6c8b2] text-[#2c2620] shadow-[0_4px_12px_rgba(62,48,32,0.18)]',
      menuItemHover: 'hover:bg-[#efe6d6]',
      menuSub: 'text-[#877a6b]',
      menuAccent: 'text-[#2c5470]',
      menuDivider: 'border-[#e3d7c3]',
      expBadge:
        'bg-[#fff8ec]/95 border-[#d99d49] text-[#9c460e] shadow-[0_2px_5px_rgba(155,90,18,0.16)]',
    };
  }

  if (theme === 'glass') {
    return {
      pill: 'bg-slate-900/74 border-white/25 text-[#f2f6fc] backdrop-blur-md shadow-[0_2px_6px_rgba(2,6,23,0.22)]',
      pillOvertime:
        'bg-slate-900/80 border-amber-300/55 text-[#f2f6fc] backdrop-blur-md shadow-[0_2px_6px_rgba(2,6,23,0.24)]',
      pillHover: 'hover:bg-white/12 active:bg-white/18',
      divider: 'bg-white/20',
      moneyText: 'text-[#f4f8ff]',
      pctText: 'text-slate-200',
      expText: 'text-amber-300',
      trackBg: 'bg-white/15',
      railNormal: 'bg-gradient-to-r from-sky-400 via-cyan-300 to-amber-300',
      railOvertime: 'bg-gradient-to-r from-amber-400 via-orange-400 to-rose-400',
      railIdle: 'bg-slate-400/55',
      bubble:
        'bg-slate-900/82 border-white/25 text-slate-100 backdrop-blur-md shadow-[0_2px_6px_rgba(2,6,23,0.22)]',
      bubbleTail: 'bg-slate-900/90 border-white/25',
      bubbleLevelUp:
        'bg-amber-950/90 border-amber-300/65 text-amber-100 font-semibold backdrop-blur-md shadow-[0_2px_6px_rgba(2,6,23,0.24)]',
      bubbleLevelUpTail: 'bg-amber-950/92 border-amber-300/65',
      hoverCard:
        'bg-slate-900/84 border-white/24 text-slate-100 backdrop-blur-md shadow-[0_2px_6px_rgba(2,6,23,0.24)]',
      hoverCardTail: 'bg-slate-900/90 border-white/24',
      hoverPrimary: 'text-sky-300',
      hoverOvertime: 'text-amber-300',
      hoverSub: 'text-slate-300',
      menu: 'bg-slate-900/88 border-white/22 text-slate-100 backdrop-blur-md shadow-[0_4px_12px_rgba(2,6,23,0.28)]',
      menuItemHover: 'hover:bg-white/14',
      menuSub: 'text-slate-400',
      menuAccent: 'text-sky-300',
      menuDivider: 'border-white/15',
      expBadge:
        'bg-amber-500/25 border-amber-300/60 text-amber-100 backdrop-blur-sm shadow-xs',
    };
  }

  // 'deep' — 深海存折
  return {
    pill: 'bg-[#121e33]/96 border-[#2c4264] text-[#f2ece1] shadow-[0_2px_6px_rgba(3,8,20,0.28)]',
    pillOvertime:
      'bg-[#172136]/96 border-[#eab665]/65 text-[#f2ece1] shadow-[0_2px_6px_rgba(3,8,20,0.30)]',
    pillHover: 'hover:bg-white/10 active:bg-white/15',
    divider: 'bg-[#2c4264]',
    moneyText: 'text-[#f4eee3]',
    pctText: 'text-[#a3b5cd]',
    expText: 'text-[#f2c678]',
    trackBg: 'bg-[#1e2f4b]',
    railNormal: 'bg-gradient-to-r from-[#367cb0] via-[#53a8cf] to-[#eab665]',
    railOvertime: 'bg-gradient-to-r from-[#eab665] via-[#e48648] to-[#de5f53]',
    railIdle: 'bg-[#5c6f8a]',
    bubble:
      'bg-[#142239]/96 border-[#314a6f] text-[#eef3fa] shadow-[0_2px_6px_rgba(3,8,20,0.26)]',
    bubbleTail: 'bg-[#142239] border-[#314a6f]',
    bubbleLevelUp:
      'bg-[#2b1f10]/96 border-[#eab665]/75 text-[#fce3b2] font-semibold shadow-[0_2px_6px_rgba(3,8,20,0.28)]',
    bubbleLevelUpTail: 'bg-[#2b1f10] border-[#eab665]/75',
    hoverCard:
      'bg-[#121e33]/96 border-[#2e4568] text-[#eef3fa] shadow-[0_2px_6px_rgba(3,8,20,0.28)]',
    hoverCardTail: 'bg-[#121e33] border-[#2e4568]',
    hoverPrimary: 'text-[#7cc4eb]',
    hoverOvertime: 'text-[#f2c678]',
    hoverSub: 'text-[#a4b6ce]',
    menu: 'bg-[#121e33]/97 border-[#2d4466] text-[#f2ece1] shadow-[0_4px_12px_rgba(3,8,20,0.32)]',
    menuItemHover: 'hover:bg-[#1e3252]',
    menuSub: 'text-[#8498b5]',
    menuAccent: 'text-[#eab665]',
    menuDivider: 'border-[#253a5a]',
    expBadge:
      'bg-[#261c0f]/92 border-[#eab665]/70 text-[#fbe0a8] shadow-[0_2px_5px_rgba(0,0,0,0.22)]',
  };
}
