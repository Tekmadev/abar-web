/**
 * The colors of a logo, from its pixels (build plan section 9.1, the step before any AI). Pure
 * functions, no DOM: give it what a canvas or an image decoder returns.
 */
import { isNeutralColor } from './engine';
import { oklchToHex, rgbToOklch } from './oklch';

export interface LogoColor {
  readonly color: string;
  /** Its part of the logo's colored pixels, 0 to 1. */
  readonly share: number;
}

/** Pixels more see-through than this are background. */
const MIN_ALPHA = 128;
/** Colors closer than this in OKLab look like one: edges and gradients of the same ink. */
const SAME_COLOR = 0.09;
/** Less than this part of the colored pixels is a speck or a blurred edge. */
const MIN_SHARE = 0.03;

interface Group {
  l: number;
  a: number;
  b: number;
  count: number;
}

const hexOf = ({ l, a, b }: Group) =>
  oklchToHex({ l, c: Math.hypot(a, b), h: ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360 });

/**
 * The logo's brand colors, the largest first, five at most. White, grey, black and see-through
 * pixels do not count, so a black logo has none: ask the owner for a color.
 * `pixels` is red, green, blue and alpha for each pixel, 0 to 255.
 */
export function logoColors(pixels: ArrayLike<number>, limit = 5): LogoColor[] {
  // First into 4,096 boxes, 16 steps for each of red, green and blue.
  const boxes = new Map<number, { r: number; g: number; b: number; count: number }>();
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    const [r = 0, g = 0, b = 0, alpha = 0] = [
      pixels[i],
      pixels[i + 1],
      pixels[i + 2],
      pixels[i + 3],
    ];
    if (alpha < MIN_ALPHA) continue;
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const box = boxes.get(key) ?? { r: 0, g: 0, b: 0, count: 0 };
    box.r += r;
    box.g += g;
    box.b += b;
    box.count += 1;
    boxes.set(key, box);
  }

  // Then boxes that look alike together, starting from the fullest.
  const groups: Group[] = [];
  let colored = 0;
  for (const { r, g, b, count } of [...boxes.values()].sort((x, y) => y.count - x.count)) {
    const { l, c, h } = rgbToOklch({ r: r / count, g: g / count, b: b / count });
    const point = {
      l,
      a: c * Math.cos((h * Math.PI) / 180),
      b: c * Math.sin((h * Math.PI) / 180),
      count,
    };
    if (isNeutralColor(hexOf(point))) continue;
    colored += count;
    const near = groups.find(
      (group) => Math.hypot(group.l - point.l, group.a - point.a, group.b - point.b) < SAME_COLOR,
    );
    // The group keeps the color of its fullest box: an average would muddy it with its edges.
    if (near) near.count += count;
    else groups.push(point);
  }

  return groups
    .sort((x, y) => y.count - x.count)
    .map((group) => ({ color: hexOf(group), share: group.count / colored }))
    .filter(({ share }) => share >= MIN_SHARE)
    .slice(0, limit);
}
