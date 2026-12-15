import { colors } from './colors';

/**
 * A restaurant's page: the canvas, cards, text and dividers of everything a diner sees inside
 * that restaurant (Shajeed, 2026-12-14: the whole page takes the restaurant's brand, not only the
 * header and buttons). A restaurant without page colors gets Abar's light page.
 */
export const PAGE_SCHEMES = ['light', 'dark'] as const;
export type PageScheme = (typeof PAGE_SCHEMES)[number];

/** The colors of a restaurant's page (`restaurants.page_theme`). */
export interface PageColors {
  /** Light or dark: picks the status colors that read on this page. */
  readonly scheme: PageScheme;
  /** Page canvas. */
  readonly bg: string;
  /** Cards, sheets, inputs. */
  readonly surface: string;
  /** Recessed areas inside cards. */
  readonly sunken: string;
  /** Primary text. At least 4.5:1 on bg, surface, sunken and primarySoft. */
  readonly ink: string;
  /** Secondary text. At least 4.5:1 on bg, surface, sunken and primarySoft. */
  readonly muted: string;
  /** Dividers and borders. */
  readonly line: string;
  /**
   * Chips and dish tiles on this page, with `ink` text. It replaces the theme's own
   * `primarySoft` on the page; the theme's stays light for Abar's own screens (Home cards).
   */
  readonly primarySoft: string;
}

export const PAGE_COLOR_KEYS = [
  'bg',
  'surface',
  'sunken',
  'ink',
  'muted',
  'line',
  'primarySoft',
] as const satisfies readonly (keyof PageColors)[];

/** The status colors, focus ring and backdrop, which change only with the page's scheme. */
export interface StatusColors {
  readonly success: string;
  readonly successSoft: string;
  readonly onSuccess: string;
  readonly reward: string;
  readonly rewardSoft: string;
  readonly onReward: string;
  readonly danger: string;
  readonly dangerSoft: string;
  readonly onDanger: string;
  readonly focus: string;
  readonly scrim: string;
}

export const STATUS_COLOR_KEYS = [
  'success',
  'successSoft',
  'onSuccess',
  'reward',
  'rewardSoft',
  'onReward',
  'danger',
  'dangerSoft',
  'onDanger',
  'focus',
  'scrim',
] as const satisfies readonly (keyof StatusColors)[];

/**
 * Status colors for each scheme. Light is Abar's own set (`colors`). Dark keeps the same roles
 * with lighter fills and dark text on them, so "Add", errors and reward tags read on a dark page.
 *
 * Contrast notes (verified in tokens.test.ts): on dark, onSuccess on success 8.5:1, success on
 * successSoft 6.35:1, onDanger on danger 8.05:1, danger on dangerSoft 6.6:1, onReward on reward
 * 9.6:1. Each page is checked against its scheme's set (`pageColorIssues` in the theme module).
 */
export const pageStatusColors: Readonly<Record<PageScheme, StatusColors>> = {
  light: {
    success: colors.success,
    successSoft: colors.successSoft,
    onSuccess: colors.onSuccess,
    reward: colors.reward,
    rewardSoft: colors.rewardSoft,
    onReward: colors.onReward,
    danger: colors.danger,
    dangerSoft: colors.dangerSoft,
    onDanger: colors.onDanger,
    focus: colors.focus,
    scrim: colors.scrim,
  },
  dark: {
    success: '#5CCB8C',
    successSoft: '#16382A',
    onSuccess: '#0B1F14',
    reward: colors.reward,
    rewardSoft: '#3B2D0C',
    onReward: colors.onReward,
    danger: '#FF8A7D',
    dangerSoft: '#45171A',
    onDanger: '#2A0906',
    /** Abar cream: a light ring on dark surfaces. */
    focus: colors.bg,
    /** Black at 64% opacity: an ink backdrop would not darken a dark page. */
    scrim: '#000000A3',
  },
};

/**
 * Abar's light page, which every restaurant gets until it has page colors of its own.
 * `primarySoft` comes from the restaurant's theme.
 */
export function abarPage(primarySoft: string): PageColors {
  return {
    scheme: 'light',
    bg: colors.bg,
    surface: colors.surface,
    sunken: colors.sunken,
    ink: colors.ink,
    muted: colors.muted,
    line: colors.line,
    primarySoft,
  };
}
