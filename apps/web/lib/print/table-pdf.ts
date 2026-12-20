import 'server-only';

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import fontkit from '@pdf-lib/fontkit';
import { colors } from '@tekmadev/abar-shared/tokens';
import { degrees, PDFDocument, type PDFFont, type PDFImage, type PDFPage, rgb } from 'pdf-lib';

import {
  CARD,
  type CardContent,
  type CardFont,
  type CardShape,
  layoutTableCard,
} from './table-card';

/**
 * Table cards as a PDF for letter paper, two on a page. Each is printed twice, the upper one upside
 * down, so the strip folds in the middle into a tent that reads from both sides of the table.
 */

const PAGE = { width: 2 * CARD.width, height: 2 * CARD.height } as const;
/** Short marks at the edge of the paper for the fold and the cut, away from the cards. */
const MARK = 12;

const paint = (hex: string) => {
  const value = Number.parseInt(hex.slice(1, 7), 16);
  // allow-hardcoded-style: pdf-lib's way to write a color, which is the restaurant's own
  return rgb(((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255);
};

/** A rounded box as a path, with y going down. */
function roundedBox(x: number, y: number, width: number, height: number, r: number): string {
  const arc = (dx: number, dy: number) =>
    `a${String(r)} ${String(r)} 0 0 1 ${String(dx)} ${String(dy)}`;
  return [
    `M${String(x + r)} ${String(y)}`,
    `h${String(width - 2 * r)}${arc(r, r)}`,
    `v${String(height - 2 * r)}${arc(-r, r)}`,
    `h-${String(width - 2 * r)}${arc(-r, -r)}`,
    `v-${String(height - 2 * r)}${arc(r, -r)}z`,
  ].join('');
}

/**
 * The heading typeface as files. It is free to use and to put in a PDF (assets/fonts/OFL.txt).
 * Inter, the site's text typeface, loses letters when the library keeps only the ones used, so
 * print does without it.
 */
const FONT_FILES = {
  heading: 'Nunito-ExtraBold.ttf',
  text: 'Nunito-Bold.ttf',
} as const satisfies Record<CardFont, string>;

const readFont = (font: CardFont) =>
  readFile(join(process.cwd(), 'assets/fonts', FONT_FILES[font]));

interface Pens {
  fonts: Record<CardFont, PDFFont>;
  logo: PDFImage | null;
}

/**
 * Draws one card with its top left corner at (`left`, `top`), measured from the page's top left.
 * Upside down, that corner is the card's bottom right.
 */
function drawCard(
  page: PDFPage,
  shapes: readonly CardShape[],
  at: { left: number; top: number; upsideDown: boolean },
  { fonts, logo }: Pens,
) {
  // From a point on the card to one on the page, whose y goes up.
  const place = (x: number, y: number) =>
    at.upsideDown
      ? { x: at.left + CARD.width - x, y: PAGE.height - (at.top + CARD.height - y) }
      : { x: at.left + x, y: PAGE.height - (at.top + y) };
  const rotate = degrees(at.upsideDown ? 180 : 0);

  for (const shape of shapes) {
    switch (shape.kind) {
      case 'box':
        page.drawSvgPath(roundedBox(shape.x, shape.y, shape.width, shape.height, shape.radius), {
          ...place(0, 0),
          rotate,
          color: paint(shape.fill),
          borderWidth: 0,
        });
        break;
      case 'code':
        page.drawSvgPath(shape.path, {
          ...place(shape.x, shape.y),
          rotate,
          scale: shape.size / shape.modules,
          color: paint(shape.fill),
          borderWidth: 0,
        });
        break;
      case 'logo': {
        if (logo === null) break;
        // The picture has its rounded corners in it (`printLogo`).
        page.drawImage(logo, {
          ...place(shape.x, shape.y + shape.size),
          rotate,
          width: shape.size,
          height: shape.size,
        });
        break;
      }
      case 'line': {
        const font = fonts[shape.font];
        const width = font.widthOfTextAtSize(shape.text, shape.size);
        page.drawText(shape.text, {
          ...place(shape.x - width / 2, shape.y),
          rotate,
          size: shape.size,
          font,
          color: paint(shape.fill),
        });
        break;
      }
    }
  }
}

/** Where the paper is folded and cut. */
function drawMarks(page: PDFPage) {
  const mark = { thickness: 0.5, color: paint(colors.muted) };
  const across = PAGE.width / 2;
  const down = PAGE.height / 2;
  for (const x of [0, PAGE.width - MARK]) {
    page.drawLine({ start: { x, y: down }, end: { x: x + MARK, y: down }, ...mark });
  }
  for (const y of [0, PAGE.height - MARK]) {
    page.drawLine({ start: { x: across, y }, end: { x: across, y: y + MARK }, ...mark });
  }
}

/** The cards as one PDF. `logo` is a PNG (`printLogo`), drawn on the cards that have one. */
export async function tableCardsPdf(
  cards: readonly CardContent[],
  { logo, title }: { logo: Buffer | null; title: string },
): Promise<Uint8Array> {
  const [heading, text] = await Promise.all([readFont('heading'), readFont('text')]);
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  pdf.setTitle(title, { showInWindowTitleBar: true });
  const pens: Pens = {
    fonts: {
      heading: await pdf.embedFont(heading, { subset: true }),
      text: await pdf.embedFont(text, { subset: true }),
    },
    logo: logo === null ? null : await pdf.embedPng(logo),
  };
  for (let first = 0; first < cards.length; first += 2) {
    const page = pdf.addPage([PAGE.width, PAGE.height]);
    cards.slice(first, first + 2).forEach((content, column) => {
      const shapes = layoutTableCard(content);
      const left = column * CARD.width;
      drawCard(page, shapes, { left, top: 0, upsideDown: true }, pens);
      drawCard(page, shapes, { left, top: CARD.height, upsideDown: false }, pens);
    });
    drawMarks(page);
  }
  return pdf.save();
}
