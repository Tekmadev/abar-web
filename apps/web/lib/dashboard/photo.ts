import 'server-only';

import { randomUUID } from 'node:crypto';

import { MEDIA_SIZES } from '@tekmadev/abar-shared/rules';
import { Uuid } from '@tekmadev/abar-shared/schemas';
import { colors } from '@tekmadev/abar-shared/tokens';
import sharp from 'sharp';

import { deleteMedia, storeMedia } from './media-store';
import { PHOTO_MIN_WIDTH } from './photo-limits';

/**
 * A dish's photo: made into the two sizes that are kept (docs/DATA_MODEL.md, "Logos and menu
 * photos"), and stored. The caller checks first that the person runs the restaurant.
 */

/** The browser sends 1200 by 900; this stops a small file that unpacks into a huge picture. */
const MAX_PIXELS = 2048 * 2048;
const QUALITY = 80;
const SIZES = ['card', 'sheet'] as const;

export type MadePhoto =
  { ok: true; card: Buffer; sheet: Buffer } | { ok: false; error: 'not_an_image' | 'too_small' };

/**
 * The photo in both sizes, 4 by 3. It is drawn anew from its pixels, so nothing else a file can
 * carry (where a photo was taken, for one) is kept.
 */
export async function makePhoto(bytes: Uint8Array): Promise<MadePhoto> {
  try {
    const picture = sharp(bytes, { limitInputPixels: MAX_PIXELS, failOn: 'error' });
    const { width, format } = await picture.metadata();
    if (!['png', 'jpeg', 'webp'].includes(format)) return { ok: false, error: 'not_an_image' };
    if (width < PHOTO_MIN_WIDTH) return { ok: false, error: 'too_small' };
    const [card, sheet] = await Promise.all(
      SIZES.map((size) =>
        picture
          .clone()
          .resize({ ...MEDIA_SIZES[size], fit: 'cover' })
          .flatten({ background: colors.surface })
          .webp({ quality: QUALITY })
          .toBuffer(),
      ),
    );
    if (card === undefined || sheet === undefined) return { ok: false, error: 'not_an_image' };
    return { ok: true, card, sheet };
  } catch {
    return { ok: false, error: 'not_an_image' };
  }
}

/**
 * The restaurant whose photo this is, by its folder (`<restaurant id>/items/<photo id>`). Null for
 * a path the editor never makes.
 */
export function photoRestaurant(path: string): string | null {
  const [restaurantId, kind, photoId, ...rest] = path.split('/');
  const restaurant = Uuid.safeParse(restaurantId);
  const known = kind === 'items' && Uuid.safeParse(photoId).success && rest.length === 0;
  return restaurant.success && known ? restaurant.data : null;
}

/** Stores both sizes in a folder of their own, so their addresses can be cached for good. */
export async function storePhoto(
  restaurantId: string,
  photo: { card: Buffer; sheet: Buffer },
): Promise<string> {
  const path = `${restaurantId}/items/${randomUUID()}`;
  await Promise.all(SIZES.map((size) => storeMedia(`${path}/${size}.webp`, photo[size])));
  return path;
}

/** Deletes a photo the editor stored for this restaurant; one that came another way stays. */
export async function deletePhoto(restaurantId: string, path: string): Promise<void> {
  if (photoRestaurant(path) !== restaurantId) return;
  await Promise.all(SIZES.map((size) => deleteMedia(`${path}/${size}.webp`)));
}
