import 'server-only';

import sharp from 'sharp';

import { mediaUrl } from '@/lib/restaurants/labels';

import { LOGO_CORNER } from './table-card';

/** Large enough to print a logo half an inch wide at 600 dots an inch. */
const SIZE = 300;
const TIMEOUT_MS = 8_000;

/**
 * A restaurant's logo for the printed cards: a square PNG with rounded corners. Null when there is
 * none or it could not be read: a card without its logo is better than no card.
 */
export async function printLogo(path: string | null): Promise<Buffer | null> {
  const url = mediaUrl(path, 'logo');
  if (url === null) return null;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!response.ok) return null;
    const corner = String(Math.round(SIZE * LOGO_CORNER));
    const side = String(SIZE);
    const mask = `<svg xmlns="http://www.w3.org/2000/svg" width="${side}" height="${side}"><rect width="${side}" height="${side}" rx="${corner}"/></svg>`;
    return await sharp(Buffer.from(await response.arrayBuffer()))
      .resize(SIZE, SIZE, { fit: 'cover' })
      .ensureAlpha()
      .composite([{ input: Buffer.from(mask), blend: 'dest-in' }])
      .png()
      .toBuffer();
  } catch {
    return null;
  }
}
