/** @vitest-environment node */
import { readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import sharp from 'sharp';
import { describe, expect, it } from 'vitest';

import { LAUNCH_PICTURES, type LaunchPictureName, launchPictureSrcSet } from './pictures';

const folder = fileURLToPath(new URL('../../public/launch/', import.meta.url));
const names = Object.keys(LAUNCH_PICTURES) as LaunchPictureName[];
const files = names.flatMap((name) =>
  LAUNCH_PICTURES[name].widths.flatMap((width) =>
    (['avif', 'webp'] as const).map((type) => ({ name, width, type })),
  ),
);
const fileName = ({ name, width, type }: (typeof files)[number]) =>
  `${name}-${String(width)}.${type}`;

describe("the opening-soon page's pictures", () => {
  it('are all there, with nothing left over', () => {
    expect(readdirSync(folder).sort()).toEqual(files.map(fileName).sort());
  });

  it.each(files)('$name at $width ($type) has its size, its shape and its format', async (file) => {
    const { width, height, format } = await sharp(folder + fileName(file)).metadata();
    const shape = LAUNCH_PICTURES[file.name];
    expect(width).toBe(file.width);
    expect(height).toBe(Math.round((file.width * shape.height) / shape.width));
    expect(format).toBe(file.type === 'avif' ? 'heif' : 'webp');
  });

  it('stay light: what a phone loads first is under 60 KB', () => {
    const weight = (file: (typeof files)[number]) => statSync(folder + fileName(file)).size;
    // The smallest table is what a mid-range phone takes for the first screen.
    const first = files.find(
      ({ name, width, type }) => name === 'table' && width === 900 && type === 'avif',
    );
    expect(first && weight(first)).toBeLessThan(60 * 1024);
    for (const file of files) {
      expect(weight(file), fileName(file)).toBeLessThan((file.type === 'avif' ? 160 : 310) * 1024);
    }
  });

  it('name each width for the browser to choose from', () => {
    expect(launchPictureSrcSet('scan', 'avif')).toBe(
      '/launch/scan-480.avif 480w, /launch/scan-900.avif 900w, /launch/scan-1400.avif 1400w',
    );
  });
});
