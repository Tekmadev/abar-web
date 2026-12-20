/** @vitest-environment node */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import fontkit from '@pdf-lib/fontkit';
import { defaultTheme } from '@tekmadev/abar-shared/theme';
import { colors } from '@tekmadev/abar-shared/tokens';
import { describe, expect, it } from 'vitest';

import { NUNITO_LETTERS, NUNITO_WIDTHS } from './nunito-widths';
import {
  CARD,
  type CardContent,
  type CardShape,
  codePath,
  layoutTableCard,
  printable,
  widthOf,
} from './table-card';

const CONTENT: CardContent = {
  restaurant: 'Bella Casa',
  hasLogo: false,
  colors: { background: defaultTheme.headerBg, text: defaultTheme.onHeader },
  url: 'https://abar.food/q/ABCD2345',
  headline: 'Scan to get your gift',
  gift: 'A free dessert',
  note: 'On bills of $20 or more',
  table: 'Table 12',
  link: 'or go to abar.food/q/ABCD2345',
};
const card = (changes: Partial<CardContent> = {}) => layoutTableCard({ ...CONTENT, ...changes });
const linesOf = (shapes: CardShape[]) =>
  shapes.flatMap((each) => (each.kind === 'line' ? [each] : []));
const wordsOf = (shapes: CardShape[]) => linesOf(shapes).map(({ text }) => text);
const LONG = 'A free appetizer or dessert of your choice with your first meal at the restaurant';

describe('the width of a word', () => {
  it.each([
    ['heading', 'Nunito-ExtraBold.ttf'],
    ['text', 'Nunito-Bold.ttf'],
  ] as const)('is the one in the typeface itself: %s', (font, file) => {
    const face = fontkit.create(readFileSync(join(process.cwd(), 'assets/fonts', file)));
    const letters = NUNITO_LETTERS.flatMap(([first, last]) =>
      Array.from({ length: last - first + 1 }, (_, at) => first + at),
    );
    expect(NUNITO_WIDTHS[font]).toHaveLength(letters.length);
    for (const point of letters) {
      const letter = String.fromCodePoint(point);
      expect(face.hasGlyphForCodePoint(point), letter).toBe(true);
      const { advanceWidth } = face.glyphForCodePoint(point);
      expect(widthOf(font, 1000, letter), letter).toBe(
        Math.round((advanceWidth * 1000) / face.unitsPerEm),
      );
    }
  });
});

describe('what the typeface can write', () => {
  it('keeps names in the letters it has, and leaves out the rest', () => {
    expect(printable('  Café   Ünal ')).toBe('Café Ünal');
    expect(printable('Phở Bắc')).toBe('Phở Bắc');
    expect(printable('Кафе')).toBe('Кафе');
    expect(printable('Panna বাংলা')).toBe('Panna');
    expect(printable('বাংলা')).toBe('');
    expect(printable('বাংলা - (২)')).toBe('');
  });
});

describe('the squares of a code', () => {
  it('draws each run of dark squares as one rectangle', () => {
    expect(
      codePath([
        [true, true, false],
        [false, false, false],
        [true, false, true],
      ]),
    ).toBe('M0 0h2v1h-2zM0 2h1v1h-1zM2 2h1v1h-1z');
  });
});

describe('a table card', () => {
  it('says whose it is, what scanning gives, which table it is, and the address', () => {
    expect(wordsOf(card())).toEqual([
      'Bella Casa',
      'Scan to get your gift',
      'A free dessert',
      'On bills of $20 or more',
      'Table 12',
      'or go to abar.food/q/ABCD2345',
    ]);
    const boxes = card().flatMap((each) => (each.kind === 'box' ? [each.fill] : []));
    expect(boxes).toEqual([defaultTheme.headerBg, colors.surface]);
  });

  it('asks guests to scan for the menu when there is no gift', () => {
    const words = wordsOf(card({ gift: null, headline: 'Scan to see the menu and order' }));
    expect(words.join(' ')).toContain('Scan to see the menu and order');
    // What a gift asks for means nothing without one.
    expect(words).not.toContain(CONTENT.note);
  });

  it('leaves out what it cannot write', () => {
    const words = wordsOf(card({ restaurant: 'বাংলা', table: null, note: null }));
    expect(words).toEqual(['Scan to get your gift', 'A free dessert', CONTENT.link]);
  });

  it('puts the logo beside the name, or alone in the middle', () => {
    const [logo] = card({ hasLogo: true }).flatMap((each) => (each.kind === 'logo' ? [each] : []));
    const [name] = linesOf(card({ hasLogo: true }));
    expect((logo?.x ?? 0) + (logo?.size ?? 0)).toBeLessThan(name?.x ?? 0);
    const [alone] = card({ hasLogo: true, restaurant: 'বাংলা' }).flatMap((each) =>
      each.kind === 'logo' ? [each] : [],
    );
    expect((alone?.x ?? 0) + (alone?.size ?? 0) / 2).toBe(CARD.width / 2);
  });

  it.each<[string, Partial<CardContent>]>([
    ['as short as it gets', { gift: null, table: null, note: null }],
    ['with a long name', { restaurant: 'The Very Long Name Of A Neighbourhood Kitchen And Bar' }],
    ['with a long gift', { gift: LONG, hasLogo: true }],
    ['with a long gift for any bill', { gift: LONG, note: null }],
    ['with a long word', { gift: 'W'.repeat(120), restaurant: 'M'.repeat(80) }],
    ['with a long table', { table: 'The round table by the window upstairs' }],
    ['with a long address', { link: `or go to abar.food/r/${'bella-casa-'.repeat(8)}` }],
  ])('fits on the paper %s, with no line over another', (_, changes) => {
    const shapes = card(changes);
    const [panel, white] = shapes.flatMap((each) => (each.kind === 'box' ? [each] : []));
    if (panel === undefined || white === undefined) throw new Error('A card has two boxes');
    const lines = linesOf(shapes).toSorted((a, b) => a.y - b.y);
    for (const { x, y, font, size, text } of lines) {
      const half = widthOf(font, size, text) / 2;
      expect(x - half, text).toBeGreaterThanOrEqual(panel.x + 12);
      expect(x + half, text).toBeLessThanOrEqual(panel.x + panel.width - 12);
      expect(y - size * 0.72, text).toBeGreaterThan(panel.y + 6);
      expect(y, text).toBeLessThan(panel.y + panel.height - 8);
      // Above the code or under it, never on it.
      expect(y < white.y || y - size * 0.72 > white.y + white.height, text).toBe(true);
    }
    lines.slice(1).forEach((line, at) => {
      expect(line.y - line.size * 0.72, line.text).toBeGreaterThan(lines[at]?.y ?? 0);
    });
  });

  it('cuts a gift that is too long with an ellipsis', () => {
    const words = wordsOf(card({ gift: LONG }));
    expect(words.filter((each) => each.endsWith('…'))).toHaveLength(1);
  });
});
