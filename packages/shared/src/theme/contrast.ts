/**
 * WCAG 2.x contrast helpers. Pure functions, no DOM. The theme engine (`engine.ts`) builds on these.
 */

export interface Rgb {
  readonly r: number;
  readonly g: number;
  readonly b: number;
}

const HEX_PATTERN = /^#?([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

export function isHexColor(value: string): boolean {
  return HEX_PATTERN.test(value);
}

/**
 * Parses `#RGB`, `#RRGGBB` or `#RRGGBBAA` (alpha is ignored).
 * Throws on anything else, so bad data never silently becomes black.
 */
export function parseHex(value: string): Rgb {
  const match = HEX_PATTERN.exec(value);
  const digits = match?.[1];
  if (digits === undefined) {
    throw new Error(`Not a hex color: ${JSON.stringify(value)}`);
  }
  const full =
    digits.length === 3
      ? digits
          .split('')
          .map((c) => c + c)
          .join('')
      : digits.slice(0, 6);
  return {
    r: Number.parseInt(full.slice(0, 2), 16),
    g: Number.parseInt(full.slice(2, 4), 16),
    b: Number.parseInt(full.slice(4, 6), 16),
  };
}

/** One sRGB channel, 0 to 255, as linear light, 0 to 1. */
export function channelToLinear(channel: number): number {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** WCAG relative luminance, 0 (black) to 1 (white). */
export function relativeLuminance(color: string | Rgb): number {
  const { r, g, b } = typeof color === 'string' ? parseHex(color) : color;
  return 0.2126 * channelToLinear(r) + 0.7152 * channelToLinear(g) + 0.0722 * channelToLinear(b);
}

/** WCAG contrast ratio between two colors, 1 to 21. Order does not matter. */
export function contrastRatio(a: string | Rgb, b: string | Rgb): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const [lighter, darker] = la > lb ? [la, lb] : [lb, la];
  return (lighter + 0.05) / (darker + 0.05);
}

/** Minimum ratios: 4.5 for body text, 3 for large text (24 px, or 19 px bold) and UI parts. */
export const CONTRAST_AA_TEXT = 4.5;
export const CONTRAST_AA_LARGE = 3;

/** How far a filled button moves when a pointer is over it. */
const HOVER_SHIFT = 0.12;
/** Contrast a fill keeps when it moves towards its own text: AAA, so it is never close. */
const HOVER_ROOM = 7;

function mixHex(color: string, towards: string, amount: number): string {
  const from = parseHex(color);
  const to = parseHex(towards);
  const channel = (key: keyof Rgb) =>
    Math.round(from[key] + (to[key] - from[key]) * amount)
      .toString(16)
      .padStart(2, '0');
  return `#${channel('r')}${channel('g')}${channel('b')}`.toUpperCase();
}

/**
 * A filled button's color while a pointer is over it. It moves away from the text on it, so the
 * words are never harder to read than before; only a fill so far from its text that this would
 * not show (near black, near white) moves the other way.
 */
export function hoverFill(fill: string, text: string): string {
  const towardsText = mixHex(fill, text, HOVER_SHIFT);
  if (contrastRatio(towardsText, text) >= HOVER_ROOM) return towardsText;
  const darkText = relativeLuminance(text) < relativeLuminance(fill);
  return mixHex(fill, darkText ? '#FFFFFF' : '#000000', HOVER_SHIFT);
}

export function meetsContrast(
  foreground: string | Rgb,
  background: string | Rgb,
  minimum: number = CONTRAST_AA_TEXT,
): boolean {
  return contrastRatio(foreground, background) >= minimum;
}
