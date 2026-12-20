/**
 * OKLCH, the color space the theme engine works in: a step in `l` looks like the same step for
 * every hue, so a color can be made darker without becoming another color. Pure functions, no DOM.
 * The matrices are Björn Ottosson's (https://bottosson.github.io/posts/oklab/).
 */
import { channelToLinear, parseHex, type Rgb } from './contrast';

export interface Oklch {
  /** Lightness, 0 (black) to 1 (white). */
  readonly l: number;
  /** Chroma: 0 is grey; the strongest screen colors reach about 0.32. */
  readonly c: number;
  /** Hue in degrees, 0 to 360. Means nothing when `c` is 0. */
  readonly h: number;
}

const fromLinear = (channel: number) =>
  channel <= 0.0031308 ? channel * 12.92 : 1.055 * channel ** (1 / 2.4) - 0.055;

export function rgbToOklch(color: Rgb): Oklch {
  const r = channelToLinear(color.r);
  const g = channelToLinear(color.g);
  const b = channelToLinear(color.b);
  const long = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const medium = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const short = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const a = 1.9779984951 * long - 2.428592205 * medium + 0.4505937099 * short;
  const bb = 0.0259040371 * long + 0.7827717662 * medium - 0.808675766 * short;
  return {
    l: 0.2104542553 * long + 0.793617785 * medium - 0.0040720468 * short,
    c: Math.hypot(a, bb),
    h: ((Math.atan2(bb, a) * 180) / Math.PI + 360) % 360,
  };
}

export function hexToOklch(hex: string): Oklch {
  return rgbToOklch(parseHex(hex));
}

/** Linear sRGB channels; below 0 or above 1 when the color is outside what screens show. */
function toLinearRgb({ l, c, h }: Oklch): readonly [number, number, number] {
  const a = c * Math.cos((h * Math.PI) / 180);
  const b = c * Math.sin((h * Math.PI) / 180);
  const long = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const medium = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const short = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * long - 3.3077115913 * medium + 0.2309699292 * short,
    -1.2684380046 * long + 2.6097574011 * medium - 0.3413193965 * short,
    -0.0041960863 * long - 0.7034186147 * medium + 1.707614701 * short,
  ];
}

const inGamut = (color: Oklch) =>
  toLinearRgb(color).every((channel) => channel >= -0.0001 && channel <= 1.0001);

/**
 * `#RRGGBB` for an OKLCH color. One that screens cannot show loses chroma until they can, and
 * keeps its lightness and hue.
 */
export function oklchToHex(color: Oklch): string {
  const l = Math.min(1, Math.max(0, color.l));
  let c = color.c;
  if (!inGamut({ ...color, l })) {
    let low = 0;
    let high = c;
    for (let step = 0; step < 20; step += 1) {
      c = (low + high) / 2;
      if (inGamut({ ...color, l, c })) low = c;
      else high = c;
    }
    c = low;
  }
  const digits = toLinearRgb({ ...color, l, c }).map((channel) =>
    Math.round(fromLinear(Math.min(1, Math.max(0, channel))) * 255)
      .toString(16)
      .padStart(2, '0'),
  );
  return `#${digits.join('')}`.toUpperCase();
}
