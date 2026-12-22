import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  CONTRAST_AA_LARGE,
  CONTRAST_AA_TEXT,
  contrastRatio,
  hoverFill,
  isHexColor,
  meetsContrast,
  parseHex,
  relativeLuminance,
} from './contrast';

const hexArb = fc
  .tuple(
    fc.integer({ min: 0, max: 255 }),
    fc.integer({ min: 0, max: 255 }),
    fc.integer({ min: 0, max: 255 }),
  )
  .map(([r, g, b]) => `#${[r, g, b].map((n) => n.toString(16).padStart(2, '0')).join('')}`);

describe('parseHex', () => {
  it('parses 6-digit hex with or without #', () => {
    expect(parseHex('#C93A17')).toEqual({ r: 201, g: 58, b: 23 });
    expect(parseHex('c93a17')).toEqual({ r: 201, g: 58, b: 23 });
  });

  it('expands 3-digit hex', () => {
    expect(parseHex('#fff')).toEqual({ r: 255, g: 255, b: 255 });
    expect(parseHex('#0a0')).toEqual({ r: 0, g: 170, b: 0 });
  });

  it('ignores the alpha of 8-digit hex', () => {
    expect(parseHex('#1F1B167A')).toEqual({ r: 31, g: 27, b: 22 });
  });

  it.each(['', '#', '#12', '#12345', '#GGGGGG', 'red', 'rgb(0,0,0)', '#1234567'])(
    'throws on %j',
    (bad) => {
      expect(() => parseHex(bad)).toThrow(/Not a hex color/);
      expect(isHexColor(bad)).toBe(false);
    },
  );
});

describe('relativeLuminance', () => {
  it('is 0 for black and 1 for white', () => {
    expect(relativeLuminance('#000000')).toBe(0);
    expect(relativeLuminance('#FFFFFF')).toBeCloseTo(1, 10);
  });

  it('accepts an Rgb object', () => {
    expect(relativeLuminance({ r: 255, g: 255, b: 255 })).toBeCloseTo(1, 10);
  });

  it('uses the linear segment for very dark channels', () => {
    // 10/255 is below the 0.04045 threshold.
    expect(relativeLuminance('#0A0A0A')).toBeCloseTo(0.00303527, 6);
  });
});

describe('contrastRatio', () => {
  it('is 21 for black on white and 1 for a color on itself', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
    expect(contrastRatio('#C93A17', '#C93A17')).toBe(1);
  });

  it('matches the ratios quoted in the design brief', () => {
    expect(contrastRatio('#FFFFFF', '#C93A17')).toBeCloseTo(5.12, 1);
    expect(contrastRatio('#1F1B16', '#FAF6F0')).toBeCloseTo(15.9, 0);
    expect(contrastRatio('#6B6259', '#FAF6F0')).toBeCloseTo(5.55, 1);
    expect(contrastRatio('#1F1B16', '#F5B82E')).toBeCloseTo(9.6, 0);
  });

  it('is symmetric and always between 1 and 21', () => {
    fc.assert(
      fc.property(hexArb, hexArb, (a, b) => {
        const ratio = contrastRatio(a, b);
        expect(ratio).toBeGreaterThanOrEqual(1);
        expect(ratio).toBeLessThanOrEqual(21.0000001);
        expect(contrastRatio(b, a)).toBeCloseTo(ratio, 10);
      }),
    );
  });
});

describe('hoverFill', () => {
  it('moves a brand fill away from the text on it', () => {
    expect(hoverFill('#C93A17', '#FFFFFF')).toBe('#B13314');
    // Dark words on a mid tone: lighter, not darker.
    expect(relativeLuminance(hoverFill('#C9853A', '#1F1B16'))).toBeGreaterThan(
      relativeLuminance('#C9853A'),
    );
  });

  it('moves a fill that is nearly black or white towards its text, so it still shows', () => {
    expect(relativeLuminance(hoverFill('#1F1B16', '#FFFFFF'))).toBeGreaterThan(
      relativeLuminance('#1F1B16'),
    );
    expect(relativeLuminance(hoverFill('#FFFFFF', '#1F1B16'))).toBeLessThan(1);
  });

  it('never makes the text harder to read than AAA, or than it was', () => {
    fc.assert(
      fc.property(hexArb, hexArb, (fill, text) => {
        const before = contrastRatio(fill, text);
        // Rounding to whole channels costs a little.
        expect(contrastRatio(hoverFill(fill, text), text)).toBeGreaterThanOrEqual(
          Math.min(before, 7) - 0.1,
        );
      }),
    );
  });
});

describe('meetsContrast', () => {
  it('uses 4.5:1 by default', () => {
    expect(CONTRAST_AA_TEXT).toBe(4.5);
    expect(meetsContrast('#FFFFFF', '#C93A17')).toBe(true);
    expect(meetsContrast('#FFFFFF', '#F5B82E')).toBe(false);
  });

  it('accepts a custom minimum', () => {
    expect(CONTRAST_AA_LARGE).toBe(3);
    // About 3.3:1: passes for large text, fails for body text.
    expect(meetsContrast('#FFFFFF', '#E2552F', CONTRAST_AA_LARGE)).toBe(true);
    expect(meetsContrast('#FFFFFF', '#E2552F')).toBe(false);
  });
});
