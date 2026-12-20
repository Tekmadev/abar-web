import { describe, expect, it } from 'vitest';

import { logoColors } from './logo';

type Pixel = readonly [red: number, green: number, blue: number, alpha?: number];

/** A drawing made of runs of one color: how many pixels, and which. */
const drawing = (...runs: readonly (readonly [number, Pixel])[]) =>
  runs.flatMap(([count, [r, g, b, alpha = 255]]) =>
    Array.from({ length: count }, () => [r, g, b, alpha]).flat(),
  );

const WHITE: Pixel = [255, 255, 255];
const RED: Pixel = [163, 22, 43];
const GREEN: Pixel = [30, 107, 71];

describe('logoColors', () => {
  it('finds the brand colors, the largest first, and not the background or black lettering', () => {
    const found = logoColors(
      drawing([600, WHITE], [300, RED], [100, GREEN], [200, [12, 12, 12]], [50, [128, 128, 128]]),
    );
    expect(found).toEqual([
      { color: '#A3162B', share: 0.75 },
      { color: '#1E6B47', share: 0.25 },
    ]);
  });

  it('counts the shades at the edges of a letter with the letter', () => {
    const found = logoColors(
      drawing([200, RED], [20, [172, 34, 54]], [20, [155, 18, 38]], [10, GREEN]),
    );
    expect(found).toEqual([
      { color: '#A3162B', share: 0.96 },
      { color: '#1E6B47', share: 0.04 },
    ]);
  });

  it('leaves out see-through pixels and specks', () => {
    expect(logoColors(drawing([500, [0, 0, 255, 20]], [100, RED], [2, GREEN]))).toEqual([
      { color: '#A3162B', share: 100 / 102 },
    ]);
  });

  it('has nothing for a black or white logo, or an empty one', () => {
    expect(logoColors(drawing([100, [0, 0, 0]], [400, WHITE]))).toEqual([]);
    expect(logoColors([])).toEqual([]);
  });

  it('gives as many as asked for', () => {
    const rainbow = drawing(
      [60, RED],
      [50, GREEN],
      [40, [27, 42, 74]],
      [30, [245, 184, 46]],
      [20, [118, 0, 247]],
      [10, [0, 180, 216]],
    );
    expect(logoColors(rainbow)).toHaveLength(5);
    expect(logoColors(rainbow, 2).map(({ color }) => color)).toEqual(['#A3162B', '#1E6B47']);
  });
});
