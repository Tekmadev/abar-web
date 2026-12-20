import 'server-only';

import { RESTAURANT_MEDIA_BUCKET } from '@tekmadev/abar-shared/rules';

import { publicEnv } from '@/lib/env/public';
import { serverEnv } from '@/lib/env/server';

/**
 * The restaurant's pictures in storage (docs/DATA_MODEL.md, "Logos and menu photos"). The bucket
 * has no policies, so writing takes the secret key: the caller checks first that the person runs
 * the restaurant whose folder it is.
 */

const TIMEOUT_MS = 15_000;

export class MediaStoreError extends Error {
  override name = 'MediaStoreError';
}

async function storage(method: 'POST' | 'DELETE', file: string, body?: Buffer): Promise<void> {
  const url = publicEnv.NEXT_PUBLIC_SUPABASE_URL;
  const secretKey = serverEnv.SUPABASE_SECRET_KEY;
  if (url === undefined || secretKey === undefined) {
    throw new MediaStoreError('Storing a picture needs the Supabase URL and secret key');
  }
  let response: Response;
  try {
    response = await fetch(
      `${url.replace(/\/+$/, '')}/storage/v1/object/${RESTAURANT_MEDIA_BUCKET}/${file}`,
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
    throw new MediaStoreError(`Storage did not answer (${method})`);
  }
  if (!response.ok) {
    throw new MediaStoreError(`Storage answered ${String(response.status)} (${method})`);
  }
}

/** Stores one WebP file, such as `<restaurant id>/logo/<id>/logo.webp`. */
export const storeMedia = (file: string, webp: Buffer) => storage('POST', file, webp);

export const deleteMedia = (file: string) => storage('DELETE', file);
