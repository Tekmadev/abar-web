import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { RestaurantTheme } from '../schemas/restaurant';
import { colors as abar } from '../tokens/colors';
import { defaultTheme, demoThemes } from '../tokens/themes';
import { CONTRAST_AA_LARGE, CONTRAST_AA_TEXT, contrastRatio } from './contrast';
import {
  isNeutralColor,
  THEME_ALTERNATES,
  themeAlternates,
  themeFromColor,
  type ThemeProposal,
} from './engine';
import { hexToOklch } from './oklch';

const hex = fc
  .integer({ min: 0, max: 0xffffff })
  .map((value) => `#${value.toString(16).padStart(6, '0').toUpperCase()}`);

/** What every theme must be, whatever the color: one that the schema lets a restaurant save. */
function expectReadable({ colors, contrast }: ThemeProposal) {
  expect(RestaurantTheme.safeParse({ colors, source: 'owner_hex' }).success).toBe(true);
  expect(contrast.button).toBeGreaterThanOrEqual(CONTRAST_AA_TEXT);
  expect(contrast.header).toBeGreaterThanOrEqual(CONTRAST_AA_TEXT);
  expect(contrast.soft).toBeGreaterThanOrEqual(CONTRAST_AA_TEXT);
  expect(contrastRatio(abar.muted, colors.primarySoft)).toBeGreaterThanOrEqual(CONTRAST_AA_TEXT);
  for (const page of [abar.bg, abar.surface]) {
    expect(contrastRatio(colors.primary, page)).toBeGreaterThanOrEqual(CONTRAST_AA_LARGE);
  }
}

const hueBetween = (a: string, b: string) => {
  const away = Math.abs(hexToOklch(a).h - hexToOklch(b).h);
  return Math.min(away, 360 - away);
};

describe('themeFromColor', () => {
  it.each([
    ['Abar', demoThemes.abar.colors.primary, '#FFFFFF'],
    ['Bella Casa', demoThemes['bella-casa'].colors.primary, '#FFFFFF'],
    ['Verde', demoThemes.verde.colors.primary, '#FFFFFF'],
    ['Harbour', demoThemes.harbour.colors.primary, '#FFFFFF'],
    ['Petal', demoThemes.petal.colors.primary, '#FFFFFF'],
  ])('keeps the brand color of %s as it is', (_name, color, text) => {
    const theme = themeFromColor(color);
    expect(theme).toMatchObject({ needsOwnerChoice: false, adjusted: false });
    expect(theme.colors).toMatchObject({
      primary: color,
      onPrimary: text,
      headerBg: color,
      onHeader: text,
    });
    expectReadable(theme);
  });

  it("keeps Noir's gold for the header, with ink text, and makes its buttons darker", () => {
    const gold = demoThemes.noir.colors.primary;
    const theme = themeFromColor(gold);
    expect(theme.colors.headerBg).toBe(gold);
    expect(theme.colors.onHeader).toBe(abar.ink);
    expect(theme.adjusted).toBe(true);
    expect(hexToOklch(theme.colors.primary).l).toBeLessThan(hexToOklch(gold).l);
    expect(hueBetween(theme.colors.primary, gold)).toBeLessThan(3);
    expectReadable(theme);
  });

  it('gives a pastel buttons with color in them, not grey ones', () => {
    const pastel = demoThemes.petal.colors.headerBg;
    const theme = themeFromColor(pastel);
    expect(theme.colors.headerBg).toBe(pastel);
    expect(hexToOklch(theme.colors.primary).c).toBeGreaterThan(0.1);
    expect(hueBetween(theme.colors.primary, pastel)).toBeLessThan(3);
    expectReadable(theme);
  });

  it('makes a mid tone darker until white or ink reads on it', () => {
    const theme = themeFromColor('#FF0000');
    expect(theme.colors.headerBg).not.toBe('#FF0000');
    expect(theme.colors.primary).toBe(theme.colors.headerBg);
    expect(theme.adjusted).toBe(true);
    expectReadable(theme);
  });

  it.each(['#FFFFFF', '#FFFFF4', '#FFFFE0', '#808080', '#111111', '#000000', abar.ink, abar.bg])(
    'gives Abar’s theme and asks for a color when the logo has only %s',
    (color) => {
      expect(isNeutralColor(color)).toBe(true);
      const theme = themeFromColor(color);
      expect(theme.colors).toBe(defaultTheme);
      expect(theme.needsOwnerChoice).toBe(true);
      expectReadable(theme);
    },
  );

  it('gives the owner the black, grey or white they picked on purpose', () => {
    const black = themeFromColor('#111111', { chosen: true });
    expect(black.colors).toMatchObject({ primary: '#111111', headerBg: '#111111' });
    expect(black).toMatchObject({ needsOwnerChoice: false, adjusted: false });

    const white = themeFromColor('#fff', { chosen: true });
    expect(white.colors).toMatchObject({
      primary: abar.ink,
      onPrimary: '#FFFFFF',
      headerBg: '#FFFFFF',
      onHeader: abar.ink,
    });
    expect(white).toMatchObject({ needsOwnerChoice: false, adjusted: true });
  });

  it('reads a color as people type it, and refuses what is none', () => {
    expect(themeFromColor('a3162b')).toEqual(themeFromColor('#A3162B'));
    expect(() => themeFromColor('tomato')).toThrow('Not a hex color');
  });

  it('is readable for any color, picked from a logo or by the owner', () => {
    fc.assert(
      fc.property(hex, fc.boolean(), (color, chosen) => {
        expectReadable(themeFromColor(color, { chosen }));
      }),
      { numRuns: 2000 },
    );
  });
});

describe('themeAlternates', () => {
  it('offers a deeper one, a warmer one and black', () => {
    const color = demoThemes['bella-casa'].colors.primary;
    const { deeper, warmer, classic } = themeAlternates(color);
    expect(hexToOklch(deeper.colors.primary).l).toBeLessThan(hexToOklch(color).l);
    expect(hexToOklch(warmer.colors.primary).h).toBeGreaterThan(hexToOklch(color).h);
    expect(classic.colors).toMatchObject({ primary: abar.ink, onPrimary: '#FFFFFF' });
  });

  it('goes to a warm orange the short way round, and not past it', () => {
    const harbour = demoThemes.harbour.colors.primary;
    const navy = themeAlternates(harbour).warmer.colors.primary;
    expect(hexToOklch(navy).h).toBeGreaterThan(hexToOklch(harbour).h);
    const orange = themeAlternates('#E85D04').warmer.colors.headerBg;
    expect(Math.abs(hexToOklch(orange).h - 45)).toBeLessThan(2);
  });

  it('keeps a pale color colored when it gets warmer', () => {
    const { warmer } = themeAlternates('#FFD400');
    expect(isNeutralColor(warmer.colors.headerBg)).toBe(false);
    expect(warmer.colors.primary).not.toBe(abar.ink);
  });

  it('is readable for any color', () => {
    fc.assert(
      fc.property(hex, (color) => {
        const alternates = themeAlternates(color);
        for (const id of THEME_ALTERNATES) {
          expectReadable(alternates[id]);
          expect(alternates[id].needsOwnerChoice).toBe(false);
        }
      }),
      { numRuns: 1000 },
    );
  });
});
