import { describe, expect, it } from 'vitest';
import {
  THEME_META,
  getPetThemeTokens,
  getProgressBarClass,
  getSeasonBarClass,
  getThemeBackgroundStyle,
  getThemeTokens,
  resolveSkinAvatarSrc,
  resolveSkinPoseSrc,
} from './theme';

describe('theme & skin asset resolvers', () => {
  it('resolves built-in and extended skin pose paths without broken whale- prefix', () => {
    expect(resolveSkinPoseSrc('default', 'working')).toBe('/assets/whale-working.webp');
    expect(resolveSkinPoseSrc('warm-assistant', 'working')).toBe(
      '/assets/skins/warm-assistant/working.webp',
    );
    expect(resolveSkinPoseSrc('armored-whale', 'sprint')).toBe(
      '/assets/skins/armored-whale/sprint.webp',
    );
    expect(resolveSkinPoseSrc('custom', 'working', 'data:image/png;base64,abc')).toBe(
      'data:image/png;base64,abc',
    );
  });

  it('resolves HD bust avatar previews with head-crop flag for all built-in skins', () => {
    expect(resolveSkinAvatarSrc('default')).toEqual({
      src: '/assets/whale-character.webp',
      cropTop: true,
    });
    expect(resolveSkinAvatarSrc('warm-assistant')).toEqual({
      src: '/assets/skins/warm-assistant/character.webp',
      cropTop: true,
    });
    expect(resolveSkinAvatarSrc('armored-whale')).toEqual({
      src: '/assets/skins/armored-whale/character.webp',
      cropTop: true,
    });
    expect(resolveSkinAvatarSrc('cyber-whale')).toEqual({
      src: '/assets/skins/cyber-whale/character.webp',
      cropTop: true,
    });
    expect(resolveSkinAvatarSrc('mecha-whale')).toEqual({
      src: '/assets/skins/mecha-whale/character.webp',
      cropTop: true,
    });
  });

  it('provides coherent main & pet tokens for all three themes', () => {
    for (const mode of ['deep', 'cream', 'glass'] as const) {
      const main = getThemeTokens(mode);
      const pet = getPetThemeTokens(mode);
      const bg = getThemeBackgroundStyle(mode, 85);
      expect(THEME_META[mode].label.length).toBeGreaterThan(0);
      expect(main.isLight).toBe(mode === 'cream');
      expect(pet.pill.length).toBeGreaterThan(0);
      expect(pet.bubbleTail.length).toBeGreaterThan(0);
      expect(bg).toBeTruthy();
    }
  });

  it('returns theme-calibrated high-contrast bar gradients across all themes', () => {
    expect(getProgressBarClass('ocean', false, true, 'cream')).toContain('#d99536');
    expect(getProgressBarClass('ocean', false, false, 'glass')).toContain('#38d3f2');
    expect(getProgressBarClass('ocean', false, false, 'deep')).toContain('#38bdf8');
    expect(getSeasonBarClass('silver', true)).toContain('#5f6f82');
    expect(getSeasonBarClass('silver', false)).toContain('slate-300');
  });
});
