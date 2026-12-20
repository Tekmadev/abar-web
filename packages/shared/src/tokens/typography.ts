/**
 * Type (design brief section 5.4, canvas stylesheet).
 * Headings: Nunito ExtraBold. Body and UI: Inter. Reward codes: JetBrains Mono Bold.
 * Bengali (later): Noto Sans Bengali as the fallback for both families.
 */
export const fontFamilies = {
  heading: { name: 'Nunito', weights: [700, 800], fallback: ['Noto Sans Bengali', 'sans-serif'] },
  body: { name: 'Inter', weights: [400, 500, 600], fallback: ['Noto Sans Bengali', 'sans-serif'] },
  mono: { name: 'JetBrains Mono', weights: [700], fallback: ['monospace'] },
} as const;

export type FontFamilyToken = keyof typeof fontFamilies;

export const fontWeights = {
  regular: 400,
  medium: 500,
  semibold: 600,
  bold: 700,
  extrabold: 800,
} as const;

export interface TypeStyle {
  readonly fontFamily: FontFamilyToken;
  readonly fontWeight: (typeof fontWeights)[keyof typeof fontWeights];
  /** px */
  readonly fontSize: number;
  /** px */
  readonly lineHeight: number;
  /** px (absolute, so React Native can use it directly) */
  readonly letterSpacing: number;
}

/** Mobile type scale. Never go below 12 px. Body text is at least 16 px. */
export const typography = {
  /**
   * The opening line of a page that persuades, such as the opening-soon page: `heroLarge` on a
   * wide screen, `hero` on a phone and for that page's other headings on a wide screen. Never on
   * a screen where people do something.
   */
  heroLarge: {
    fontFamily: 'heading',
    fontWeight: 800,
    fontSize: 72,
    lineHeight: 76,
    letterSpacing: -1.8,
  },
  hero: {
    fontFamily: 'heading',
    fontWeight: 800,
    fontSize: 44,
    lineHeight: 48,
    letterSpacing: -0.88,
  },
  display: {
    fontFamily: 'heading',
    fontWeight: 800,
    fontSize: 32,
    lineHeight: 38,
    letterSpacing: -0.32,
  },
  h1: {
    fontFamily: 'heading',
    fontWeight: 800,
    fontSize: 26,
    lineHeight: 32,
    letterSpacing: -0.13,
  },
  h2: { fontFamily: 'heading', fontWeight: 800, fontSize: 20, lineHeight: 26, letterSpacing: 0 },
  h3: { fontFamily: 'heading', fontWeight: 700, fontSize: 17, lineHeight: 22, letterSpacing: 0 },
  body: { fontFamily: 'body', fontWeight: 400, fontSize: 16, lineHeight: 24, letterSpacing: 0 },
  small: { fontFamily: 'body', fontWeight: 400, fontSize: 14, lineHeight: 20, letterSpacing: 0 },
  caption: {
    fontFamily: 'body',
    fontWeight: 500,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.12,
  },
  /** Reward codes and order numbers. */
  code: { fontFamily: 'mono', fontWeight: 700, fontSize: 16, lineHeight: 24, letterSpacing: 1.28 },
  /** The large code on the reward screen. */
  codeLarge: {
    fontFamily: 'mono',
    fontWeight: 700,
    fontSize: 30,
    lineHeight: 36,
    letterSpacing: 4.8,
  },
} as const satisfies Record<string, TypeStyle>;

export type TypographyToken = keyof typeof typography;
