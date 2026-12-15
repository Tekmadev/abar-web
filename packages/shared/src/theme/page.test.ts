import { describe, expect, it } from 'vitest';

import { colors } from '../tokens/colors';
import { abarPage, type PageColors, pageStatusColors } from '../tokens/page';
import { defaultTheme, demoThemes } from '../tokens/themes';
import { pageColorIssues, restaurantPageColors } from './page';

// A fictional dark page, like the Noir demo but on a wine-coloured canvas.
const dark: PageColors = {
  scheme: 'dark',
  bg: '#1A0A0F',
  surface: '#2D1117',
  sunken: '#0D0409',
  ink: '#FDF6EC',
  muted: '#B9AFAA',
  line: '#4A311B',
  primarySoft: '#3D2618',
};
const gold = { ...demoThemes.noir.colors, primary: '#F4BB44' };

describe('pageColorIssues', () => {
  it('passes a dark page that reads everywhere', () => {
    expect(pageColorIssues(dark)).toEqual([]);
    expect(pageColorIssues(dark, gold.primary)).toEqual([]);
  });

  it('flags muted text too faint on the page tint', () => {
    const issues = pageColorIssues({ ...dark, primarySoft: '#7A5A40' });
    expect(issues.map((issue) => [issue.color, issue.on, issue.key])).toEqual([
      ['muted', 'primarySoft', 'muted'],
    ]);
    expect(issues[0]?.minimum).toBe(4.5);
    expect(issues[0]?.ratio).toBeLessThan(4.5);
  });

  it('flags a primary that disappears into the page', () => {
    const issues = pageColorIssues(abarPage(colors.brandSoft), '#F4BB44');
    expect(issues.map((issue) => [issue.color, issue.on])).toEqual([
      ['primary', 'bg'],
      ['primary', 'surface'],
    ]);
    expect(issues.every((issue) => issue.minimum === 3)).toBe(true);
  });

  it('flags a dark page that says it is light: its status colors no longer read', () => {
    const issues = pageColorIssues({ ...dark, scheme: 'light' });
    const colorsFlagged = new Set(issues.map((issue) => issue.color));
    expect(colorsFlagged).toEqual(new Set(['success', 'danger', 'ink', 'focus']));
  });

  it('flags light text on a light page', () => {
    const issues = pageColorIssues({ ...abarPage(colors.brandSoft), ink: '#FFFFFF' });
    expect(issues.some((issue) => issue.color === 'ink' && issue.on === 'bg')).toBe(true);
  });
});

describe('restaurantPageColors', () => {
  it("is Abar's light page with the default theme when the restaurant has neither", () => {
    const page = restaurantPageColors(null, null);
    expect(page).toEqual({
      ...defaultTheme,
      ...abarPage(defaultTheme.primarySoft),
      ...pageStatusColors.light,
    });
  });

  it("keeps the theme's primarySoft on Abar's page", () => {
    const page = restaurantPageColors(demoThemes.verde.colors, undefined);
    expect(page.primary).toBe(demoThemes.verde.colors.primary);
    expect(page.primarySoft).toBe(demoThemes.verde.colors.primarySoft);
    expect(page.bg).toBe(colors.bg);
    expect(page.scheme).toBe('light');
  });

  it('uses a page that passes, with the dark status colors', () => {
    const page = restaurantPageColors(gold, dark);
    expect(page.bg).toBe(dark.bg);
    expect(page.primarySoft).toBe(dark.primarySoft);
    expect(page.headerBg).toBe(gold.headerBg);
    expect(page.success).toBe(pageStatusColors.dark.success);
    expect(page.scheme).toBe('dark');
  });

  it("falls back to Abar's page when the page fails with this theme's primary", () => {
    const darkPrimary = { ...gold, primary: '#3A1A20' };
    const page = restaurantPageColors(darkPrimary, dark);
    expect(page.bg).toBe(colors.bg);
    expect(page.primarySoft).toBe(darkPrimary.primarySoft);
    expect(page.success).toBe(colors.success);
  });
});
