/** @vitest-environment node */
import { readFileSync } from 'node:fs';

import { colors } from '@tekmadev/abar-shared/tokens';
import { describe, expect, it } from 'vitest';

import manifest from '@/app/manifest';

import {
  type BrandAsset,
  EMAIL_LOGO,
  LOADER,
  LOADER_STILL,
  LOGO,
  MANIFEST_ICONS,
  OG_IMAGE,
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

/** The kit's palette is the shared tokens: tomato, gold, cream and ink. */
const TOKEN_COLORS = new Set(
  [colors.brand, colors.reward, colors.bg, colors.ink].map((c) => c.toUpperCase()),
);

const svgs = [...Object.values(LOGO), ...Object.values(LOADER), ...Object.values(LOADER_STILL)];
const pngs = [OG_IMAGE, ...Object.values(MANIFEST_ICONS), ...Object.values(EMAIL_LOGO)];

describe('brand kit files', () => {
  it.each(svgs)('$src has the size the code declares and only token colours', (asset) => {
    const svg = read(asset).toString('utf8');
    expect(svg).toContain(`width="${String(asset.width)}"`);
    expect(svg).toContain(`height="${String(asset.height)}"`);
    const used = svg.match(/#[0-9a-fA-F]{6}\b/g) ?? [];
    expect(used.length).toBeGreaterThan(0);
    for (const color of used) expect(TOKEN_COLORS).toContain(color.toUpperCase());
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

  it('loaders hold still when Reduce Motion is on', () => {
    for (const asset of Object.values(LOADER)) {
      expect(read(asset).toString('utf8')).toMatch(/prefers-reduced-motion:\s*reduce/);
    }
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
