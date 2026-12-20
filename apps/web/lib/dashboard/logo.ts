import 'server-only';

import { randomUUID } from 'node:crypto';

import { MEDIA_SIZES, RESTAURANT_MEDIA_BUCKET } from '@tekmadev/abar-shared/rules';
import { colors } from '@tekmadev/abar-shared/tokens';
import sharp, { type Color, type Sharp } from 'sharp';

import { publicEnv } from '@/lib/env/public';
import { serverEnv } from '@/lib/env/server';

import { LOGO_MIN_SIDE } from './logo-limits';

/**
 * A restaurant's logo: made into the one size that is kept (docs/DATA_MODEL.md, "Logos and menu
 * photos"), and stored. The bucket has no policies, so storing takes the secret key: the caller
 * checks first that the person runs the restaurant.
 */

/** No logo needs more pixels than this; it stops a small file that unpacks into a huge picture. */
const MAX_PIXELS = 2048 * 2048;
/** Room around a logo cut out of its background, so it does not touch the tile's round corners. */
const MARGIN = 24;
/** Lighter than this on average, a cut-out logo would vanish on white. */
const LIGHT = 190;
const TIMEOUT_MS = 15_000;

export type MadeLogo =
  { ok: true; webp: Buffer } | { ok: false; error: 'not_an_image' | 'too_small' };

/** What goes behind a logo: its own edge color, or for a cut-out one white, or ink under white. */
async function backdrop(picture: Sharp): Promise<{ color: Color; cutOut: boolean }> {
  const { data } = await picture
    .clone()
    .resize(64, 64, { fit: 'fill' })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  let seeThrough = 0;
  let solid = 0;
  let light = 0;
  for (let at = 0; at < data.length; at += 4) {
    const [r = 0, g = 0, b = 0, alpha = 0] = data.subarray(at, at + 4);
    if (alpha < 128) seeThrough += 1;
    else {
      solid += 1;
      light += 0.2126 * r + 0.7152 * g + 0.0722 * b;
    }
  }
  if (seeThrough > data.length / 4 / 100) {
    return {
      color: light / Math.max(solid, 1) > LIGHT ? colors.ink : colors.surface,
      cutOut: true,
    };
  }
  const [r = 255, g = 255, b = 255] = data;
  return { color: { r, g, b }, cutOut: false };
}

/**
 * The picture as a square WebP. It is drawn anew from its pixels, so nothing else a file can
 * carry (where a photo was taken, for one) is kept.
 */
export async function makeLogo(bytes: Uint8Array): Promise<MadeLogo> {
  const side = MEDIA_SIZES.logo.width;
  try {
    const picture = sharp(bytes, { limitInputPixels: MAX_PIXELS, failOn: 'error' });
    const { width, height, format } = await picture.metadata();
    // The browser draws an SVG before it sends it; the server never opens one.
    if (!['png', 'jpeg', 'webp'].includes(format)) return { ok: false, error: 'not_an_image' };
    if (Math.max(width, height) < LOGO_MIN_SIDE) return { ok: false, error: 'too_small' };
    const { color, cutOut } = await backdrop(picture);
    const margin = cutOut ? MARGIN : 0;
    const webp = await picture
      .clone()
      .resize(side - 2 * margin, side - 2 * margin, { fit: 'contain', background: color })
      .flatten({ background: color })
      .extend({ top: margin, bottom: margin, left: margin, right: margin, background: color })
      .webp({ quality: 90 })
      .toBuffer();
    return { ok: true, webp };
  } catch {
    return { ok: false, error: 'not_an_image' };
  }
}

export class LogoStoreError extends Error {
  override name = 'LogoStoreError';
}

async function storage(method: 'POST' | 'DELETE', path: string, body?: Buffer): Promise<void> {
  const url = publicEnv.NEXT_PUBLIC_SUPABASE_URL;
  const secretKey = serverEnv.SUPABASE_SECRET_KEY;
  if (url === undefined || secretKey === undefined) {
    throw new LogoStoreError('Storing a logo needs the Supabase URL and secret key');
  }
  let response: Response;
  try {
    response = await fetch(
      `${url.replace(/\/+$/, '')}/storage/v1/object/${RESTAURANT_MEDIA_BUCKET}/${path}/logo.webp`,
      {
        method,
        headers: {
          apikey: secretKey,
          ...(body === undefined
            ? {}
            : { 'content-type': 'image/webp', 'cache-control': 'max-age=31536000' }),
        },
        body: body === undefined ? undefined : new Uint8Array(body),
        cache: 'no-store',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      },
    );
  } catch {
    throw new LogoStoreError(`Storage did not answer (${method})`);
  }
  if (!response.ok) {
    throw new LogoStoreError(`Storage answered ${String(response.status)} (${method})`);
  }
}

const folder = (restaurantId: string) => `${restaurantId}/logo/`;

/** Stores the logo in a folder of its own, so its address can be cached for good. */
export async function storeLogo(restaurantId: string, webp: Buffer): Promise<string> {
  const path = `${folder(restaurantId)}${randomUUID()}`;
  await storage('POST', path, webp);
  return path;
}

/** Deletes a logo these pages stored; one that came another way stays. */
export async function deleteLogo(restaurantId: string, path: string | null): Promise<void> {
  if (path?.startsWith(folder(restaurantId))) await storage('DELETE', path);
}
