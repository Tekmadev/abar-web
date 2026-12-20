/** @vitest-environment node */
import { defaultTheme } from '@tekmadev/abar-shared/theme';
import jsQR from 'jsqr';
import { PDFDocument } from 'pdf-lib';
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { codePicture } from './code-picture';
import { printLogo } from './logo';
import type { CardContent } from './table-card';
import { tableCardsPdf } from './table-pdf';

const labels = vi.hoisted(() => ({ mediaUrl: vi.fn() }));
vi.mock('@/lib/restaurants/labels', () => labels);

const fetchMock = vi.fn<typeof fetch>();
beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  labels.mediaUrl.mockReturnValue('https://media.example.test/logo.png');
});
afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

const square = (background: string) =>
  sharp({ create: { width: 40, height: 40, channels: 3, background } })
    .png()
    .toBuffer();
const pixels = async (picture: Buffer) => {
  const { data, info } = await sharp(picture)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { data: new Uint8ClampedArray(data), width: info.width, height: info.height };
};

describe('a code as a picture', () => {
  it('is large, and scans', async () => {
    const url = 'https://abar.food/q/ABCD2345';
    const { data, width, height } = await pixels(await codePicture(url));
    expect(width).toBe(height);
    expect(width).toBeGreaterThanOrEqual(2000);
    expect(jsQR(data, width, height)?.data).toBe(url);
  });
});

describe('a logo for the cards', () => {
  it('is a square with its corners rounded off', async () => {
    fetchMock.mockResolvedValue(new Response(new Uint8Array(await square(defaultTheme.headerBg))));
    const logo = await printLogo('bella-casa/logo.png');
    if (logo === null) throw new Error('There is a logo');
    const { data, width, height } = await pixels(logo);
    expect([width, height]).toEqual([300, 300]);
    const alphaAt = (x: number, y: number) => data[(y * width + x) * 4 + 3];
    expect(alphaAt(0, 0)).toBe(0);
    expect(alphaAt(150, 150)).toBe(255);
  });

  it('is left out when there is none, or it cannot be read', async () => {
    labels.mediaUrl.mockReturnValueOnce(null);
    await expect(printLogo(null)).resolves.toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
    fetchMock.mockResolvedValueOnce(new Response('', { status: 404 }));
    await expect(printLogo('gone.png')).resolves.toBeNull();
    fetchMock.mockResolvedValueOnce(new Response('not a picture'));
    await expect(printLogo('odd.png')).resolves.toBeNull();
    fetchMock.mockRejectedValueOnce(new Error('offline'));
    await expect(printLogo('far.png')).resolves.toBeNull();
  });
});

describe('the cards as a PDF', () => {
  const card = (at: number): CardContent => ({
    restaurant: 'Bella Casa',
    hasLogo: true,
    colors: { background: defaultTheme.headerBg, text: defaultTheme.onHeader },
    url: `https://abar.food/q/ABCD${String(2000 + at)}`,
    headline: 'Scan to get your gift',
    gift: 'A free dessert',
    note: 'On bills of $20 or more',
    table: `Table ${String(at)}`,
    link: 'or go to abar.food',
  });
  const cards = (count: number) => Array.from({ length: count }, (_, at) => card(at + 1));

  it('has two tables on each letter page', async () => {
    const pdf = await PDFDocument.load(
      await tableCardsPdf(cards(3), {
        logo: await square(defaultTheme.headerBg),
        title: 'Bella Casa',
      }),
    );
    expect(pdf.getTitle()).toBe('Bella Casa');
    expect(pdf.getPages().map((page) => page.getSize())).toEqual([
      { width: 612, height: 792 },
      { width: 612, height: 792 },
    ]);
  });

  it('stays small enough to send with every table a restaurant can have', async () => {
    const pdf = await tableCardsPdf(cards(201), { logo: null, title: 'Bella Casa' });
    // Vercel answers with at most 4.5 MB.
    expect(pdf.byteLength).toBeLessThan(2_000_000);
  }, 20_000);
});
