/**
 * The theme engine (build plan section 8): one brand color in, a restaurant's five theme colors
 * out, with text that always reads (WCAG AA). Pure functions, no DOM: the owner's browser, the
 * server and the app work out the same theme. It never changes layout, fonts or spacing.
 */
import { colors as abar } from '../tokens/colors';
import { defaultTheme, type ThemeColors } from '../tokens/themes';
import { CONTRAST_AA_LARGE, CONTRAST_AA_TEXT, contrastRatio } from './contrast';
import { hexToOklch, type Oklch, oklchToHex } from './oklch';

/** Below this chroma a color is a grey, a black or a white: not a brand color to build on. */
export const NEUTRAL_CHROMA = 0.03;
/** Lighter than this, with little color in it, is white to the eye. */
const NEAR_WHITE = { lightness: 0.95, chroma: 0.08 } as const;
const WHITE = '#FFFFFF';
/** The least color in a button made from a pastel. */
const BUTTON_CHROMA = 0.12;
/** One step darker. Small enough that the first color that reads is close to the brand's own. */
const STEP = 0.01;

/** Ratios of the text on the theme's surfaces, for the owner's readability check. */
export interface ThemeContrast {
  /** `onPrimary` on `primary`: button text. */
  readonly button: number;
  /** `onHeader` on `headerBg`. */
  readonly header: number;
  /** Ink on `primarySoft`: chips and tinted backgrounds. */
  readonly soft: number;
}

export interface ThemeProposal {
  readonly colors: ThemeColors;
  readonly contrast: ThemeContrast;
  /** The color was no brand color (white, grey or black), so this is Abar's own theme: ask. */
  readonly needsOwnerChoice: boolean;
  /** `primary` is not the color asked for: it was too pale for buttons, or its text did not read. */
  readonly adjusted: boolean;
}

/** White, grey or black: what a logo's background and lettering are, not its brand color. */
export function isNeutralColor(color: string): boolean {
  const { l, c } = hexToOklch(color);
  return c < NEUTRAL_CHROMA || (l > NEAR_WHITE.lightness && c < NEAR_WHITE.chroma);
}

/** White text where it reads, else ink. */
const textOn = (background: string): string =>
  contrastRatio(WHITE, background) >= CONTRAST_AA_TEXT ? WHITE : abar.ink;

/** Whether white or ink reads on `background`; on a few mid tones neither does. */
const takesText = (background: string) =>
  contrastRatio(textOn(background), background) >= CONTRAST_AA_TEXT;

/** Whether a button in this color reads, and stands out from Abar's light page. */
const worksAsButton = (color: string) =>
  takesText(color) &&
  [abar.bg, abar.surface].every((page) => contrastRatio(color, page) >= CONTRAST_AA_LARGE);

/**
 * The color itself when it passes, else the first darker one of the same hue that does. That one
 * has at least `minChroma`: a pastel made darker as it is would be a grey.
 */
function darkenUntil(color: string, passes: (hex: string) => boolean, minChroma = 0): string {
  const start = hexToOklch(color);
  const c = Math.max(start.c, minChroma);
  let hex = color;
  for (let l = start.l - STEP; !passes(hex); l -= STEP) hex = oklchToHex({ ...start, c, l });
  return hex;
}

const upperHex = (color: string) => oklchToHex(hexToOklch(color));

function propose(colors: ThemeColors, needsOwnerChoice: boolean, adjusted: boolean): ThemeProposal {
  return {
    colors,
    contrast: {
      button: contrastRatio(colors.onPrimary, colors.primary),
      header: contrastRatio(colors.onHeader, colors.headerBg),
      soft: contrastRatio(abar.ink, colors.primarySoft),
    },
    needsOwnerChoice,
    adjusted,
  };
}

/**
 * A restaurant's theme from its brand color (`#RGB` or `#RRGGBB`; throws on anything else).
 *
 * - The header is the brand color, with white or ink text.
 * - Buttons are the same color. One too pale to stand out on the page (a yellow, a pastel) is
 *   made darker for the buttons only, so the header keeps the brand's own.
 * - A white, grey or black gives Abar's theme with `needsOwnerChoice`. With `chosen`, the owner
 *   picked that color on purpose and gets it; buttons are ink where the color cannot be one.
 */
export function themeFromColor(
  color: string,
  { chosen = false }: { readonly chosen?: boolean } = {},
): ThemeProposal {
  const brand = upperHex(color);
  const neutral = isNeutralColor(brand);
  if (neutral && !chosen) return propose(defaultTheme, true, true);

  const headerBg = darkenUntil(brand, takesText);
  const primary =
    neutral && !worksAsButton(headerBg)
      ? abar.ink
      : darkenUntil(headerBg, worksAsButton, BUTTON_CHROMA);
  const { c, h } = hexToOklch(brand);
  return propose(
    {
      primary,
      onPrimary: textOn(primary),
      primarySoft: oklchToHex({ l: 0.945, c: Math.min(c * 0.3, 0.035), h }),
      headerBg,
      onHeader: textOn(headerBg),
    },
    false,
    primary !== brand,
  );
}

export const THEME_ALTERNATES = ['deeper', 'warmer', 'classic'] as const;
export type ThemeAlternate = (typeof THEME_ALTERNATES)[number];

/** The hue of a warm orange, which "Warmer" moves towards, by `shift` degrees at most. A dark
 * color also gets a little lighter. */
const WARM = { hue: 45, shift: 28, lift: 0.06, dark: 0.7 } as const;

function warmer(color: Oklch): Oklch {
  // The short way round the color wheel, from -180 to 180.
  const away = ((WARM.hue - color.h + 540) % 360) - 180;
  const shift = Math.sign(away) * Math.min(Math.abs(away), WARM.shift);
  const l = color.l < WARM.dark ? color.l + WARM.lift : color.l;
  return { ...color, l, h: (color.h + shift + 360) % 360 };
}

/** Three more themes to choose from, next to the brand color's own. */
export function themeAlternates(color: string): Record<ThemeAlternate, ThemeProposal> {
  const brand = hexToOklch(color);
  return {
    deeper: themeFromColor(oklchToHex({ ...brand, l: brand.l * 0.78, c: brand.c * 0.9 }), {
      chosen: true,
    }),
    warmer: themeFromColor(oklchToHex(warmer(brand)), { chosen: true }),
    classic: themeFromColor(abar.ink, { chosen: true }),
  };
}
