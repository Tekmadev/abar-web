import { colors } from '@tekmadev/abar-shared/tokens';
import { encode } from 'uqr';

import { NUNITO_LETTERS, NUNITO_WIDTHS } from './nunito-widths';

/**
 * A card for a table (C4): the restaurant's color, its logo and name, the QR code, what scanning
 * it gives, and which table it is. The layout is worked out here once, in points (1/72 inch), and
 * drawn twice: in the PDF (`table-pdf.ts`) and on the page (`components/dashboard/table-card.tsx`),
 * so what an owner sees is what comes out of the printer.
 */

/** Half of a letter page wide and half of it high: two cards a page, each folded in the middle. */
export const CARD = { width: 306, height: 396 } as const;

/** Home printers leave about a quarter inch at the edge of the paper white. */
const MARGIN = 20;
const PANEL = { width: CARD.width - 2 * MARGIN, height: CARD.height - 2 * MARGIN, radius: 20 };
const PADDING = 22;
const CENTER = CARD.width / 2;

/** 2.3 inches, which a phone reads from across a table, in its white quiet zone. */
const QR_SIZE = 166;
const QR_QUIET = 14;

const LOGO = 36;
/** Over and under the line with the logo and the name. */
const HEAD_GAP = 12;
const LOGO_GAP = 10;
/** The rounded corners logos have on the site, as a part of the width. */
export const LOGO_CORNER = 0.26;

/** The two weights of the heading typeface: extra bold, and bold for the small lines. */
export type CardFont = keyof typeof NUNITO_WIDTHS;
export const FONT_WEIGHTS = { heading: 800, text: 700 } as const satisfies Record<CardFont, number>;

export type CardShape =
  | {
      kind: 'box';
      x: number;
      y: number;
      width: number;
      height: number;
      radius: number;
      fill: string;
    }
  /** The dark squares of the code, as one path on a grid of `modules` squares. */
  | {
      kind: 'code';
      x: number;
      y: number;
      size: number;
      modules: number;
      path: string;
      fill: string;
    }
  | { kind: 'logo'; x: number; y: number; size: number }
  /** One line centered on `x`; `y` is its baseline. */
  | {
      kind: 'line';
      x: number;
      y: number;
      font: CardFont;
      size: number;
      fill: string;
      text: string;
    };

export interface CardContent {
  restaurant: string;
  hasLogo: boolean;
  colors: { background: string; text: string };
  /** What the code opens. */
  url: string;
  headline: string;
  /** The gift, or null when there is none. */
  gift: string | null;
  /** What the gift asks for ("On bills of $20 or more"), or null. */
  note: string | null;
  /** "Table 12", or null for the whole restaurant. */
  table: string | null;
  /** "or go to abar.food/q/ABCD2345". */
  link: string;
}

/** Where a letter is in the width tables, or -1 when the typeface has no such letter. */
function letterIndex(point: number): number {
  let before = 0;
  for (const [first, last] of NUNITO_LETTERS) {
    if (point >= first && point <= last) return before + point - first;
    before += last - first + 1;
  }
  return -1;
}

/**
 * `text` without the letters the typeface cannot write (it has no Bengali, for one). Empty when
 * nothing is left that says something.
 */
export function printable(text: string): string {
  const kept = Array.from(text.normalize('NFC'))
    .filter((letter) => letterIndex(letter.codePointAt(0) ?? 0) >= 0)
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
  return /[\p{L}\p{N}]/u.test(kept) ? kept : '';
}

/** How wide `text` is at `size`, in points. */
export function widthOf(font: CardFont, size: number, text: string): number {
  let thousandths = 0;
  for (const letter of text) {
    thousandths += NUNITO_WIDTHS[font][letterIndex(letter.codePointAt(0) ?? 0)] ?? 0;
  }
  return (thousandths * size) / 1000;
}

/** The dark modules of a code, each run of them in a row as one rectangle. */
export function codePath(data: readonly (readonly boolean[])[]): string {
  const parts: string[] = [];
  data.forEach((row, y) => {
    let start: number | null = null;
    for (let x = 0; x <= row.length; x += 1) {
      const dark = row[x] === true;
      if (dark && start === null) start = x;
      if (!dark && start !== null) {
        const run = x - start;
        parts.push(`M${String(start)} ${String(y)}h${String(run)}v1h-${String(run)}z`);
        start = null;
      }
    }
  });
  return parts.join('');
}

interface Type {
  font: CardFont;
  size: number;
}

/** `text` in lines of `width`. A word wider than that has a line of its own. */
function wrap(text: string, width: number, { font, size }: Type): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const longer = line === '' ? word : `${line} ${word}`;
    if (line !== '' && widthOf(font, size, longer) > width) {
      lines.push(line);
      line = word;
    } else {
      line = longer;
    }
  }
  return line === '' ? lines : [...lines, line];
}

/** `text` cut to `width` with "…" at its end, when it is wider, or when there is `more` of it. */
function cut(text: string, width: number, { font, size }: Type, more = false): string {
  if (!more && widthOf(font, size, text) <= width) return text;
  let kept = text;
  while (kept.length > 1 && widthOf(font, size, `${kept}…`) > width) {
    kept = kept.slice(0, -1).trimEnd();
  }
  return `${kept}…`;
}

/** Two lines broken where the longer one is shortest, so no word is left alone on the second. */
function balance([first, second]: readonly [string, string], { font, size }: Type) {
  const words = `${first} ${second}`.split(' ');
  let best: [string, string] = [first, second];
  let shortest = Infinity;
  for (let at = 1; at < words.length; at += 1) {
    const pair: [string, string] = [words.slice(0, at).join(' '), words.slice(at).join(' ')];
    const longer = Math.max(...pair.map((each) => widthOf(font, size, each)));
    if (longer < shortest) {
      best = pair;
      shortest = longer;
    }
  }
  return best;
}

/** `text` as large as it goes on one line, else on two lines of the smallest size. */
function heading(text: string, sizes: readonly [number, ...number[]], width: number) {
  const font = 'heading';
  const size = sizes.find((each) => widthOf(font, each, text) <= width) ?? Math.min(...sizes);
  const type = { font, size } as const;
  const [first = '', second, ...rest] = wrap(text, width, type);
  if (second === undefined) return { size, lines: [cut(first, width, type)] };
  const lines = rest.length === 0 ? balance([first, second], type) : [first, second];
  return {
    size,
    lines: lines.map((line, at) => cut(line, width, type, at === 1 && rest.length > 0)),
  };
}

export function layoutTableCard(content: CardContent): CardShape[] {
  const inner = PANEL.width - 2 * PADDING;
  const { background, text: ink } = content.colors;
  const shapes: CardShape[] = [{ kind: 'box', x: MARGIN, y: MARGIN, ...PANEL, fill: background }];
  const line = (y: number, { font, size }: Type, text: string, x: number = CENTER) => {
    if (text !== '') shapes.push({ kind: 'line', x, y, font, size, fill: ink, text });
  };
  /** One line, smaller when it has to be. */
  const small = (y: number, sizes: readonly [number, ...number[]], text: string) => {
    const size = sizes.find((each) => widthOf('text', each, text) <= inner) ?? Math.min(...sizes);
    line(y, { font: 'text', size }, cut(text, inner, { font: 'text', size }));
  };

  // Whose table it is: the logo with the name beside it.
  const restaurant = printable(content.restaurant);
  const beside = content.hasLogo && restaurant !== '' ? LOGO + LOGO_GAP : 0;
  const name = heading(restaurant, [20, 18, 16, 14], inner - beside);
  const nameWidth = Math.max(...name.lines.map((each) => widthOf('heading', name.size, each)));
  const logoWidth = content.hasLogo ? LOGO : 0;
  const left = CENTER - (restaurant === '' ? logoWidth : beside + nameWidth) / 2;
  const middle = MARGIN + HEAD_GAP + LOGO / 2;
  if (content.hasLogo) shapes.push({ kind: 'logo', x: left, y: middle - LOGO / 2, size: LOGO });
  const leading = name.size * 1.15;
  const firstLine = middle + name.size * 0.35 - ((name.lines.length - 1) * leading) / 2;
  name.lines.forEach((each, at) => {
    const type = { font: 'heading', size: name.size } as const;
    line(firstLine + at * leading, type, each, left + beside + nameWidth / 2);
  });

  // The code, on white whatever the restaurant's color is.
  const box = QR_SIZE + 2 * QR_QUIET;
  const top = MARGIN + HEAD_GAP + LOGO + HEAD_GAP;
  shapes.push({
    kind: 'box',
    x: CENTER - box / 2,
    y: top,
    width: box,
    height: box,
    radius: 14,
    fill: colors.surface,
  });
  const code = encode(content.url, { ecc: 'M', border: 0 });
  shapes.push({
    kind: 'code',
    x: CENTER - QR_SIZE / 2,
    y: top + QR_QUIET,
    size: QR_SIZE,
    modules: code.size,
    path: codePath(code.data),
    fill: colors.ink,
  });

  // What scanning gives. The gift itself is the largest line.
  const under = top + box;
  const gift = printable(content.gift ?? '');
  const note = gift === '' ? '' : printable(content.note ?? '');
  const { size, lines } = heading(gift === '' ? content.headline : gift, [18, 16, 15], inner);
  // Two lines of a gift and what it asks for only just fit over the table's name.
  const tight = lines.length > 1 && note !== '' ? 4 : 0;
  if (gift !== '') small(under + 19 - tight, [11, 10, 9, 8.5], content.headline);
  const start = gift === '' ? under + 31 : under + 23 - tight + size * 0.8;
  lines.forEach((each, at) => {
    line(start + at * size * 1.15, { font: 'heading', size }, each);
  });
  const last = start + (lines.length - 1) * size * 1.15;
  if (note !== '') small(last + (tight === 0 ? 15 : 12), [9.5, 9, 8.5], note);

  // Which table, and the way in for a phone that cannot scan.
  const foot = MARGIN + PANEL.height;
  const table = printable(content.table ?? '');
  line(
    foot - 27,
    { font: 'heading', size: 14 },
    table === '' ? '' : cut(table, inner, { font: 'heading', size: 14 }),
  );
  small(foot - 13, [8.5, 8, 7.5], content.link);
  return shapes;
}
