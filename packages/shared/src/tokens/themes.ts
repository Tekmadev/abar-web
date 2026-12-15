import { colors } from './colors';
import type { PageColors } from './page';

/**
 * The five theme colors of a restaurant (design brief section 5.3). The rest of its page
 * (bg, surface, sunken, ink, muted, line and a page tint of primarySoft) comes from its page
 * colors (`PageColors` in `page.ts`), or Abar's light page when it has none. Themes never change
 * layout, fonts or spacing.
 */
export interface ThemeColors {
  /** Primary buttons, links, progress, key accents. */
  readonly primary: string;
  /** Text and icons on `primary`. White or ink, at least 4.5:1. */
  readonly onPrimary: string;
  /** Light tint of primary for chips and tinted backgrounds. Ink text on it is at least 4.5:1. */
  readonly primarySoft: string;
  /** Restaurant header background. */
  readonly headerBg: string;
  /** Text and icons on the header. At least 4.5:1. */
  readonly onHeader: string;
}

export const THEME_COLOR_KEYS = [
  'primary',
  'onPrimary',
  'primarySoft',
  'headerBg',
  'onHeader',
] as const satisfies readonly (keyof ThemeColors)[];

/** Abar's own theme, used by the dashboard and as the fallback for any restaurant. */
export const defaultTheme: ThemeColors = {
  primary: colors.brand,
  onPrimary: colors.onBrand,
  primarySoft: colors.brandSoft,
  headerBg: colors.brand,
  onHeader: colors.onBrand,
};

export interface DemoTheme {
  readonly id: DemoThemeId;
  readonly name: string;
  readonly colors: ThemeColors;
  /** The page colors, for a theme whose whole page takes its brand. Others get Abar's page. */
  readonly page?: PageColors;
}

export const DEMO_THEME_IDS = ['abar', 'bella-casa', 'verde', 'harbour', 'noir', 'petal'] as const;
export type DemoThemeId = (typeof DEMO_THEME_IDS)[number];

/**
 * The six themes from the "Abar app design" canvas (theme proof). Used by the component
 * galleries, the demo seed data and the theme engine tests. Noir also has a dark page.
 */
export const demoThemes: Readonly<Record<DemoThemeId, DemoTheme>> = {
  abar: { id: 'abar', name: 'Abar', colors: defaultTheme },
  'bella-casa': {
    id: 'bella-casa',
    name: 'Bella Casa',
    colors: {
      primary: '#A3162B',
      onPrimary: '#FFFFFF',
      primarySoft: '#F9E1E4',
      headerBg: '#A3162B',
      onHeader: '#FFFFFF',
    },
  },
  verde: {
    id: 'verde',
    name: 'Verde Kitchen',
    colors: {
      primary: '#1E6B47',
      onPrimary: '#FFFFFF',
      primarySoft: '#E1F0E7',
      headerBg: '#1E6B47',
      onHeader: '#FFFFFF',
    },
  },
  harbour: {
    id: 'harbour',
    name: 'Harbour',
    colors: {
      primary: '#1B2A4A',
      onPrimary: '#FFFFFF',
      primarySoft: '#E3E8F1',
      headerBg: '#1B2A4A',
      onHeader: '#FFFFFF',
    },
  },
  noir: {
    id: 'noir',
    name: 'Noir',
    colors: {
      primary: '#D4AF5A',
      onPrimary: '#1F1B16',
      primarySoft: '#F6EDD6',
      headerBg: '#141210',
      onHeader: '#E9CF8E',
    },
    // Black and gold all the way down: the demo of a dark page.
    page: {
      scheme: 'dark',
      bg: '#141210',
      surface: '#211E1A',
      sunken: '#0B0A09',
      ink: '#F5EFE6',
      muted: '#B3AA9E',
      line: '#3A342C',
      primarySoft: '#3A3020',
    },
  },
  petal: {
    id: 'petal',
    name: 'Petal',
    colors: {
      primary: '#B23A62',
      onPrimary: '#FFFFFF',
      primarySoft: '#FBE6EC',
      headerBg: '#F8D7DE',
      onHeader: '#1F1B16',
    },
  },
};
