/** @vitest-environment node */
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';

import { colors } from '@tekmadev/abar-shared/tokens';
import { describe, expect, it } from 'vitest';

import manifest from '@/app/manifest';

import {
  type BrandAsset,
  EMAIL_LOGO,
  LOADER,
  LOGO,
  MANIFEST_ICONS,
  OG_IMAGE,
  SEAT_IN,
  SYMBOL,
  SYMBOL_ARRIVE,
} from './assets';
import { brandOgImage } from './metadata';

const appDir = new URL('../../app/', import.meta.url);
const publicDir = new URL('../../public/', import.meta.url);
const read = (asset: BrandAsset) => readFileSync(new URL(`.${asset.src}`, publicDir));

/** Width and height from a PNG's IHDR chunk. */
function pngSize(bytes: Buffer) {
  expect(bytes.subarray(1, 4).toString('latin1')).toBe('PNG');
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

/** The value PNG filter `filter` predicts from the bytes left (a), above (b) and above left (c). */
function pngPrediction(filter: number, a: number, b: number, c: number) {
  switch (filter) {
    case 0:
      return 0;
    case 1:
      return a;
    case 2:
      return b;
    case 3:
      return Math.floor((a + b) / 2);
    case 4: {
      const p = a + b - c;
      const pa = Math.abs(p - a);
      const pb = Math.abs(p - b);
      const pc = Math.abs(p - c);
      if (pa <= pb && pa <= pc) return a;
      return pb <= pc ? b : c;
    }
    default:
      throw new Error(`Unknown PNG filter ${filter}`);
  }
}

/**
 * The pixels of an 8-bit, non-interlaced PNG with an alpha channel: RGBA, or grey with alpha
 * (what PNG optimisers make of an image that is white throughout).
 */
function pngPixels(bytes: Buffer) {
  const { width, height } = pngSize(bytes);
  expect({ bitDepth: bytes.readUInt8(24), interlace: bytes.readUInt8(28) }).toEqual({
    bitDepth: 8,
    interlace: 0,
  });
  const colorType = bytes.readUInt8(25);
  expect([4, 6]).toContain(colorType);
  const channels = colorType === 6 ? 4 : 2;

  const idat: Buffer[] = [];
  for (let at = 8; at < bytes.length; at += 12 + bytes.readUInt32BE(at)) {
    if (bytes.toString('latin1', at + 4, at + 8) === 'IDAT') {
      idat.push(bytes.subarray(at + 8, at + 8 + bytes.readUInt32BE(at)));
    }
  }
  const filtered = inflateSync(Buffer.concat(idat));

  // Each row starts with its filter type, and each byte after it is stored as the difference
  // from what that filter predicts.
  const stride = width * channels;
  const raw = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y += 1) {
    const filter = filtered.readUInt8(y * (stride + 1));
    for (let x = 0; x < stride; x += 1) {
      const a = x >= channels ? raw.readUInt8(y * stride + x - channels) : 0;
      const b = y > 0 ? raw.readUInt8((y - 1) * stride + x) : 0;
      const c = x >= channels && y > 0 ? raw.readUInt8((y - 1) * stride + x - channels) : 0;
      const stored = filtered.readUInt8(y * (stride + 1) + 1 + x);
      raw.writeUInt8((stored + pngPrediction(filter, a, b, c)) & 0xff, y * stride + x);
    }
  }

  const pixel = (x: number, y: number) =>
    raw.subarray((y * width + x) * channels, (y * width + x + 1) * channels);
  return {
    width,
    height,
    /** 0 is fully clear, 255 fully solid. */
    alpha: (x: number, y: number) => pixel(x, y).readUInt8(channels - 1),
    /** The lowest of red, green and blue, so 255 only for pure white. */
    grey: (x: number, y: number) => Math.min(...pixel(x, y).subarray(0, channels - 1)),
  };
}

/** An SVG's viewBox: the area of its own coordinates that it shows. */
function viewBox(svg: string) {
  const numbers = (/\sviewBox="([^"]*)"/.exec(svg)?.[1] ?? '')
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  expect(numbers).toHaveLength(4);
  expect(numbers.every(Number.isFinite)).toBe(true);
  const [x = NaN, y = NaN, width = NaN, height = NaN] = numbers;
  return { x, y, width, height };
}

/** Each path's fill and outline, in drawing order. */
const pathsOf = (svg: Buffer) =>
  [...svg.toString('utf8').matchAll(/<path\b[^>]*>/g)].map(([tag]) => ({
    fill: /\sfill="([^"]*)"/.exec(tag)?.[1],
    d: /\sd="([^"]*)"/.exec(tag)?.[1],
  }));

/** The kit's palette is the shared tokens: tomato, gold, cream and ink. */
const TOKEN_COLORS = new Set(
  [colors.brand, colors.reward, colors.bg, colors.ink].map((c) => c.toUpperCase()),
);

/**
 * The one colour that does not come from the tokens, allowed in the notification icon only.
 * Android draws a notification's small icon from its alpha channel alone and asks for a white
 * shape on transparency, so that icon is pure white whatever the tokens say.
 */
const ANDROID_NOTIFICATION_WHITE = '#FFFFFF';

/**
 * Files made for the mobile app from the kit's own paths, by recolouring and taking parts away
 * (never redrawn). The web does not show them, so they are listed here and not in assets.ts.
 */
const WORDMARK_REVERSED: BrandAsset = {
  src: '/brand/abar-wordmark-reversed.svg',
  width: 558,
  height: 190,
};
const NOTIFICATION_ICON = {
  svg: { src: '/brand/abar-notification-icon.svg', width: 96, height: 96 },
  png: { src: '/brand/abar-notification-icon-96.png', width: 96, height: 96 },
} as const satisfies Record<string, BrandAsset>;

const svgs = [
  ...[
    ...Object.values(LOGO),
    ...Object.values(LOADER),
    ...Object.values(SYMBOL),
    SEAT_IN,
    SYMBOL_ARRIVE,
    WORDMARK_REVERSED,
  ].map((asset) => ({ ...asset, palette: TOKEN_COLORS })),
  { ...NOTIFICATION_ICON.svg, palette: new Set([ANDROID_NOTIFICATION_WHITE]) },
];
const pngs = [
  OG_IMAGE,
  ...Object.values(MANIFEST_ICONS),
  ...Object.values(EMAIL_LOGO),
  NOTIFICATION_ICON.png,
];

describe('brand kit files', () => {
  it.each(svgs)('$src has the size the code declares and only its palette', (asset) => {
    const svg = read(asset).toString('utf8');
    expect(svg).toContain(`width="${String(asset.width)}"`);
    expect(svg).toContain(`height="${String(asset.height)}"`);
    // The viewBox has the same proportions, so the drawing fills the size it is shown at.
    const box = viewBox(svg);
    expect(box.width).toBeGreaterThan(0);
    expect(box.width / box.height).toBeCloseTo(asset.width / asset.height, 6);
    const used = svg.match(/#[0-9a-fA-F]{6}\b/g) ?? [];
    expect(used.length).toBeGreaterThan(0);
    for (const color of used) expect(asset.palette).toContain(color.toUpperCase());
  });

  it.each(pngs)('$src is a PNG of the size the code declares', (asset) => {
    expect(pngSize(read(asset))).toEqual({ width: asset.width, height: asset.height });
  });

  it('draws the email logos at half the size of the SVG logos, so they match', () => {
    for (const tone of ['light', 'dark'] as const) {
      expect(EMAIL_LOGO[tone].width * 2).toBe(LOGO[tone].width);
      expect(EMAIL_LOGO[tone].height * 2).toBe(LOGO[tone].height);
      expect(EMAIL_LOGO[tone].src).toBe(LOGO[tone].src.replace(/\.svg$/, '.png'));
    }
  });

  it('animations hold still when Reduce Motion is on', () => {
    for (const asset of [...Object.values(LOADER), SEAT_IN, SYMBOL_ARRIVE]) {
      expect(read(asset).toString('utf8')).toMatch(/prefers-reduced-motion:\s*reduce/);
    }
  });

  it('only the loader goes round: the other animations play once and stay on their last frame', () => {
    for (const asset of Object.values(LOADER)) {
      expect(read(asset).toString('utf8')).toMatch(/animation:s\d 1800ms linear infinite/);
    }
    for (const [asset, ms] of [
      [SEAT_IN, 1100],
      [SYMBOL_ARRIVE, 2200],
    ] as const) {
      const plays = [
        ...read(asset)
          .toString('utf8')
          .matchAll(/animation:s\d (\d+)ms linear (.*?)\}/g),
      ];
      expect(plays).toHaveLength(8);
      for (const [, duration, how] of plays)
        expect([Number(duration), how]).toEqual([ms, '1 both']);
    }
  });

  it('your seat is drawn on its own, in the colour of the table', () => {
    // The table first, then the seven other seats as one shape, and your seat last.
    const fills = (asset: BrandAsset) => pathsOf(read(asset)).map(({ fill }) => fill);
    expect(fills(SYMBOL.light)).toEqual([colors.brand, colors.reward, colors.brand]);
    expect(fills(SYMBOL.dark)).toEqual([colors.bg, colors.reward, colors.bg]);
  });

  it('carries no content credentials, which are bigger than the drawing', () => {
    for (const asset of svgs) expect(read(asset).toString('utf8')).not.toMatch(/metadata|c2pa/);
    expect(readFileSync(new URL('icon.svg', appDir), 'utf8')).not.toMatch(/metadata|c2pa/);
  });

  it('has the favicon, the SVG icon and a 180 px Apple touch icon', () => {
    const ico = readFileSync(new URL('favicon.ico', appDir));
    // ICO header: reserved 0, type 1 (icon), then the image count.
    expect(ico.readUInt16LE(0)).toBe(0);
    expect(ico.readUInt16LE(2)).toBe(1);
    expect(ico.readUInt16LE(4)).toBeGreaterThan(0);
    expect(readFileSync(new URL('icon.svg', appDir), 'utf8')).toContain(colors.brand);
    expect(pngSize(readFileSync(new URL('apple-icon.png', appDir)))).toEqual({
      width: 180,
      height: 180,
    });
  });

  it('shows no Bengali text in any file', () => {
    const texts = [
      ...svgs.map((asset) => read(asset).toString('utf8')),
      readFileSync(new URL('icon.svg', appDir), 'utf8'),
    ];
    // Bengali script is U+0980 to U+09FF.
    for (const text of texts) expect(text).not.toMatch(/[ঀ-৿]/);
  });
});

describe('brand files for the mobile app', () => {
  it.each([WORDMARK_REVERSED, ...Object.values(NOTIFICATION_ICON)])(
    '$src stays small, with nothing but the drawing in it',
    (asset) => {
      expect(read(asset).length).toBeLessThanOrEqual(4 * 1024);
    },
  );

  it('the reversed wordmark is the wordmark of the reversed logo, alone and in cream', () => {
    // The horizontal logo draws the Table sun first and the wordmark last.
    const wordmark = pathsOf(read(LOGO.dark)).at(-1);
    expect(wordmark?.fill).toBe(colors.bg);
    expect(pathsOf(read(WORDMARK_REVERSED))).toEqual([wordmark]);
  });

  it('the notification icon is the outline of the colour symbol, in white', () => {
    const symbol = read(SYMBOL.light);
    const icon = read(NOTIFICATION_ICON.svg);
    // All the symbol's shapes in one path, so they make one silhouette. The seat rings stay
    // holes: the kit draws them winding the other way round from the disc.
    expect(pathsOf(icon)).toEqual([
      {
        fill: ANDROID_NOTIFICATION_WHITE,
        d: pathsOf(symbol)
          .map(({ d }) => d)
          .join(''),
      },
    ]);
    // The symbol's own frame, so the sun sits in the middle with the kit's margin around it.
    expect(viewBox(icon.toString('utf8'))).toEqual(viewBox(symbol.toString('utf8')));
  });

  it('the notification PNG is white on transparency', () => {
    const png = pngPixels(read(NOTIFICATION_ICON.png));
    const notWhite: [number, number][] = [];
    const alphas = new Set<number>();
    for (let y = 0; y < png.height; y += 1) {
      for (let x = 0; x < png.width; x += 1) {
        alphas.add(png.alpha(x, y));
        if (png.alpha(x, y) > 0 && png.grey(x, y) < 255) notWhite.push([x, y]);
      }
    }
    expect(notWhite).toEqual([]);
    expect(alphas).toContain(0);
    expect(alphas).toContain(255);
  });

  it('the notification PNG has the sun in the middle with a safe margin', () => {
    const png = pngPixels(read(NOTIFICATION_ICON.png));
    const xs: number[] = [];
    const ys: number[] = [];
    for (let y = 0; y < png.height; y += 1) {
      for (let x = 0; x < png.width; x += 1) {
        if (png.alpha(x, y) > 0) {
          xs.push(x);
          ys.push(y);
        }
      }
    }
    const margin = {
      left: Math.min(...xs),
      right: png.width - 1 - Math.max(...xs),
      top: Math.min(...ys),
      bottom: png.height - 1 - Math.max(...ys),
    };
    expect(margin.left).toBe(margin.right);
    expect(margin.top).toBe(margin.bottom);
    // Android icons keep 2 dp clear around a 24 dp icon: 8 px at this size.
    expect(Math.min(...Object.values(margin))).toBeGreaterThanOrEqual(8);
  });

  it('the notification PNG keeps the seat rings cut out, not filled in', () => {
    const png = pngPixels(read(NOTIFICATION_ICON.png));
    // The symbol is drawn on a 256 unit grid with the table at its centre. Six seats sit
    // 40 units from the centre, one every 60 degrees from 30: each is a solid dot of radius 10
    // inside a clear ring out to radius 15.5.
    const scale = png.width / 256;
    const middle = Math.floor(128 * scale);
    expect(png.alpha(middle, middle)).toBe(255);
    for (const degrees of [30, 90, 150, 210, 270, 330]) {
      const cx = (128 + 40 * Math.cos((degrees * Math.PI) / 180)) * scale;
      const cy = (128 + 40 * Math.sin((degrees * Math.PI) / 180)) * scale;
      expect(png.alpha(Math.floor(cx), Math.floor(cy))).toBe(255);
      const ring: number[] = [];
      for (let y = 0; y < png.height; y += 1) {
        for (let x = 0; x < png.width; x += 1) {
          const distance = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
          if (distance > 10 * scale && distance < 15.5 * scale) ring.push(png.alpha(x, y));
        }
      }
      // The ring is about two pixels wide here, so its edges blend, but its middle is clear.
      expect(ring.filter((alpha) => alpha === 0).length).toBeGreaterThanOrEqual(ring.length / 4);
    }
  });
});

describe('brand metadata', () => {
  it('describes the social image', () => {
    expect(brandOgImage).toEqual({
      url: OG_IMAGE.src,
      width: 1200,
      height: 630,
      alt: 'Abar',
    });
  });

  it('lists the home screen icons in the manifest, in the brand colour', () => {
    const result = manifest();
    expect(result.theme_color).toBe(colors.brand);
    expect(result.background_color).toBe(colors.brand);
    expect(result.icons).toEqual([
      { src: '/brand/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/brand/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/brand/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ]);
  });
});
