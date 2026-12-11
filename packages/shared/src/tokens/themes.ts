import { colors } from './colors';

/**
 * The five colors a restaurant theme may change (design brief section 5.3).
 * Everything else (bg, surface, ink, muted, line, success, reward, danger) is fixed.
 * Themes never change layout, fonts or spacing.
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
}

export const DEMO_THEME_IDS = ['abar', 'bella-casa', 'verde', 'harbour', 'noir', 'petal'] as const;
export type DemoThemeId = (typeof DEMO_THEME_IDS)[number];

/**
 * The six themes from the "Abar app design" canvas (theme proof). Used by the component
 * galleries, the demo seed data and the theme engine tests.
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
