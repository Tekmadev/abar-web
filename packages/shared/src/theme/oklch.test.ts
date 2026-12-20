import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { parseHex } from './contrast';
import { hexToOklch, oklchToHex } from './oklch';

const hex = fc
  .integer({ min: 0, max: 0xffffff })
  .map((value) => `#${value.toString(16).padStart(6, '0').toUpperCase()}`);

describe('oklch', () => {
  it('matches the published values for sRGB red, white and black', () => {
    const red = hexToOklch('#FF0000');
    expect(red.l).toBeCloseTo(0.628, 3);
    expect(red.c).toBeCloseTo(0.2577, 3);
    expect(red.h).toBeCloseTo(29.23, 1);
    expect(hexToOklch('#FFFFFF').l).toBeCloseTo(1, 4);
    expect(hexToOklch('#FFFFFF').c).toBeCloseTo(0, 4);
    expect(hexToOklch('#000000').l).toBe(0);
  });

  it('comes back as the same color, for any color', () => {
    fc.assert(
      fc.property(hex, (color) => {
        expect(oklchToHex(hexToOklch(color))).toBe(color);
      }),
    );
  });

  it('takes chroma out of a color that screens cannot show, and keeps its hue and lightness', () => {
    const shown = hexToOklch(oklchToHex({ l: 0.6, c: 0.4, h: 145 }));
    expect(shown.c).toBeLessThan(0.25);
    expect(shown.l).toBeCloseTo(0.6, 2);
    expect(Math.abs(shown.h - 145)).toBeLessThan(1.5);
  });

  it('brings a lightness outside 0 to 1 back', () => {
    expect(oklchToHex({ l: 1.4, c: 0.1, h: 20 })).toBe('#FFFFFF');
    expect(parseHex(oklchToHex({ l: -1, c: 0.1, h: 20 }))).toEqual({ r: 0, g: 0, b: 0 });
  });
});
