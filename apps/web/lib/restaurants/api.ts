import 'server-only';

import { normalizeQrCode } from '@tekmadev/abar-shared/rules';
import {
  PublishedMenu,
  ResolvedQrCode,
  RestaurantProfile,
  Slug,
} from '@tekmadev/abar-shared/schemas';
import { cache } from 'react';

import { publicEnv } from '@/lib/env/public';

/**
 * A restaurant's public page, read on the server: its profile (name, colors, hours), its
 * published menu and the codes on its tables. Anyone may read these (`get_restaurant_profile`,
 * `get_published_menu`, `resolve_qr_code`), so the publishable key is enough, sent only in the
 * `apikey` header. Answers are checked against the shared schemas here, on the server, so the
 * browser never loads zod.
 */

/** The server did not answer, answered with an error, or answered in a shape we do not know. */
export class RestaurantApiError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'RestaurantApiError';
  }
}

/** How long a diner waits for Supabase before seeing "We couldn't load the menu". */
export const RESTAURANT_API_TIMEOUT_MS = 8000;

async function rpc(name: string, args: Record<string, string>): Promise<unknown> {
  const url = publicEnv.NEXT_PUBLIC_SUPABASE_URL;
  const key = publicEnv.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (url === undefined || key === undefined) {
    throw new RestaurantApiError('Supabase is not configured for this build.');
  }
  let response: Response;
  try {
    response = await fetch(`${url.replace(/\/+$/, '')}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers: { apikey: key, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(args),
      // Sold-out dishes and opening hours change during service: always ask.
      cache: 'no-store',
      signal: AbortSignal.timeout(RESTAURANT_API_TIMEOUT_MS),
    });
  } catch (error) {
    throw new RestaurantApiError(`${name} could not be reached.`, { cause: error });
  }
  if (!response.ok) {
    throw new RestaurantApiError(`${name} answered ${String(response.status)}.`);
  }
  try {
    return await response.json();
  } catch (error) {
    throw new RestaurantApiError(`${name} did not answer with JSON.`, { cause: error });
  }
}

/** Functions that return a table answer with a list of rows; this is the first one. */
function firstRow(answer: unknown): unknown {
  return Array.isArray(answer) ? answer[0] : answer;
}

function mismatch(name: string, error: unknown): RestaurantApiError {
  return new RestaurantApiError(`${name} did not match the shared schema.`, { cause: error });
}

/**
 * The restaurant at `slug`, or null when there is none to show (unknown, or not live yet).
 * One request per page render, however many times it is called (metadata and page).
 */
export const getRestaurantProfile = cache(
  async (slug: string): Promise<RestaurantProfile | null> => {
    if (!Slug.safeParse(slug).success) return null;
    const row = firstRow(await rpc('get_restaurant_profile', { p_slug: slug }));
    if (row === undefined || row === null) return null;
    const parsed = RestaurantProfile.safeParse(row);
    if (!parsed.success) throw mismatch('get_restaurant_profile', parsed.error);
    return parsed.data;
  },
);

/**
 * Every published menu of the restaurant at `slug`, with only the tags its owner confirmed,
 * or null when the restaurant is not visible.
 */
export const getPublishedMenu = cache(async (slug: string): Promise<PublishedMenu | null> => {
  if (!Slug.safeParse(slug).success) return null;
  const answer = await rpc('get_published_menu', { p_slug: slug });
  if (answer === null) return null;
  const parsed = PublishedMenu.safeParse(answer);
  if (!parsed.success) throw mismatch('get_published_menu', parsed.error);
  return parsed.data;
});

/**
 * The restaurant and table a table, counter or flyer code opens, or null when no code like it
 * is in use. The server counts the scan, so call this once per scan.
 */
export async function resolveQrCode(code: string): Promise<ResolvedQrCode | null> {
  const stored = normalizeQrCode(code);
  if (stored === null) return null;
  const row = firstRow(await rpc('resolve_qr_code', { p_code: stored }));
  if (row === undefined || row === null) return null;
  const parsed = ResolvedQrCode.safeParse(row);
  if (!parsed.success) throw mismatch('resolve_qr_code', parsed.error);
  return parsed.data;
}
