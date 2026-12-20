// Makes the opening-soon page's pictures from their full-size originals: cut to the part the page
// shows, in each width `lib/launch/pictures.ts` names, as AVIF with WebP for older browsers. The
// originals are several megabytes each and stay out of the repo (docs/DESIGN.md, "The opening-soon
// page", says what they show and how they were made). Run from apps/web, then commit the files:
//
//   node scripts/export-launch-pictures.mjs <folder with table.png, scan.png, dessert.png, owner.png>
//
// lib/launch/pictures.test.ts checks every file's size and weight.
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

import sharp from 'sharp';

import { LAUNCH_PICTURES } from '../lib/launch/pictures.ts';

const from = process.argv[2];
if (!from) throw new Error('Say where the originals are: export-launch-pictures.mjs <folder>');

/** What to keep of each original. The table is centred on its own circle, with nothing around it. */
const CROPS = {
  table: async (image) => {
    const { data, info } = await image.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    let [left, top, right, bottom] = [info.width, info.height, 0, 0];
    for (let y = 0; y < info.height; y += 1) {
      for (let x = 0; x < info.width; x += 1) {
        if ((data[(y * info.width + x) * 4 + 3] ?? 0) < 24) continue;
        [left, right] = [Math.min(left, x), Math.max(right, x)];
        [top, bottom] = [Math.min(top, y), Math.max(bottom, y)];
      }
    }
    const side = Math.max(right - left, bottom - top) + 1;
    return {
      left: Math.round((left + right + 1 - side) / 2),
      top: Math.round((top + bottom + 1 - side) / 2),
      width: side,
      height: side,
    };
  },
  scan: () => undefined,
  dessert: () => undefined,
  owner: () => ({ left: 300, top: 0, width: 2080, height: 1664 }),
};

await mkdir(new URL('../public/launch/', import.meta.url), { recursive: true });
for (const [name, picture] of Object.entries(LAUNCH_PICTURES)) {
  const original = path.join(from, `${name}.png`);
  const crop = await CROPS[name](sharp(original));
  const cut = crop ? sharp(original).extract(crop) : sharp(original);
  const bytes = await cut.png().toBuffer();
  for (const width of picture.widths) {
    const height = Math.round((width * picture.height) / picture.width);
    const sized = sharp(bytes).resize({ width, height, fit: 'cover' });
    for (const [type, file] of [
      ['avif', sized.clone().avif({ quality: 52, effort: 7 })],
      ['webp', sized.clone().webp({ quality: 74, alphaQuality: 90, effort: 6 })],
    ]) {
      const out = await file.toBuffer();
      await writeFile(new URL(`../public/launch/${name}-${width}.${type}`, import.meta.url), out);
      console.log(`public/launch/${name}-${width}.${type}  ${Math.round(out.length / 1024)} KB`);
    }
  }
}
