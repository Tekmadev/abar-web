'use server';

import {
  CreateRestaurantInput,
  HexColor,
  RestaurantBasics,
  RestaurantTheme,
  Uuid,
} from '@tekmadev/abar-shared/schemas';
import { refresh } from 'next/cache';
import { after } from 'next/server';
import { z } from 'zod';

import { answerAs } from '@/lib/auth/answer-as';
import { currentSession } from '@/lib/auth/server';
import { getManagedRestaurants } from '@/lib/orders-screen/api';
import { reportServerError } from '@/lib/report-server-error';

import { deleteLogo, makeLogo, storeLogo } from './logo';
import { LOGO_MAX_BYTES } from './logo-limits';
import { MediaStoreError } from './media-store';
import { createRestaurant, saveRestaurantSetup } from './setup-api';
import {
  type SaveBasicsResult,
  type SaveColorResult,
  SWATCH_KEYS,
  swatchTheme,
  type UploadLogoResult,
} from './setup-flow';

/**
 * The server actions of the setup pages (C1). Each is a public POST endpoint: every input is
 * checked here, Postgres decides who may change a restaurant, and none throws to the browser.
 */

/**
 * Step 1: makes the restaurant (`restaurantId` null) and saves its details. `requestId` is kept
 * by the form, so saving again after a lost answer goes on with the same restaurant.
 */
export async function saveBasicsAction(
  restaurantId: unknown,
  requestId: unknown,
  details: unknown,
): Promise<SaveBasicsResult> {
  const id = Uuid.nullable().safeParse(restaurantId);
  const basics = RestaurantBasics.safeParse(details);
  if (!id.success) return { ok: false, error: 'not_found' };
  if (!basics.success) return { ok: false, error: 'invalid' };
  return answerAs<SaveBasicsResult>(currentSession, 'setup', async (accessToken) => {
    let restaurant = id.data;
    if (restaurant === null) {
      const { name, timezone } = basics.data;
      const input = CreateRestaurantInput.safeParse({ requestId, name, timezone });
      if (!input.success) return { ok: false, error: 'invalid' };
      const made = await createRestaurant(accessToken, input.data);
      if (!made.ok) return made;
      restaurant = made.restaurant.id;
    }
    const slug = await saveRestaurantSetup(accessToken, restaurant, basics.data);
    // Coming back to this step shows what was saved. A new restaurant's form is not come back to.
    if (id.data !== null) refresh();
    return slug === null ? { ok: false, error: 'not_found' } : { ok: true, slug };
  });
}

const ColorChoice = z.strictObject({ base: HexColor, key: z.enum(SWATCH_KEYS) });

/** Step 2: the colors chosen. The theme is worked out here, and checked once more. */
export async function saveColorAction(
  restaurantId: unknown,
  choice: unknown,
): Promise<SaveColorResult> {
  const id = Uuid.safeParse(restaurantId);
  const color = ColorChoice.safeParse(choice);
  if (!id.success) return { ok: false, error: 'not_found' };
  if (!color.success) return { ok: false, error: 'invalid' };
  const { base, key } = color.data;
  const theme = RestaurantTheme.parse({
    colors: swatchTheme(base, key).colors,
    source: key === 'own' ? 'owner_hex' : 'owner_pick',
  });
  return answerAs<SaveColorResult>(currentSession, 'setup', async (accessToken) => {
    const slug = await saveRestaurantSetup(accessToken, id.data, { theme });
    refresh();
    return slug === null ? { ok: false, error: 'not_found' } : { ok: true };
  });
}

/** Step 2: the logo, as the picture the browser drew of the file chosen (`logo`). */
export async function uploadLogoAction(
  restaurantId: unknown,
  form: unknown,
): Promise<UploadLogoResult> {
  const id = Uuid.safeParse(restaurantId);
  const file = form instanceof FormData ? form.get('logo') : null;
  if (!id.success) return { ok: false, error: 'not_found' };
  if (!(file instanceof Blob) || file.size === 0 || file.size > LOGO_MAX_BYTES) {
    return { ok: false, error: 'not_an_image' };
  }
  return answerAs<UploadLogoResult>(currentSession, 'setup', async (accessToken) => {
    // Storing takes the secret key, which Postgres does not look over: so first, whose it is.
    const restaurants = await getManagedRestaurants(accessToken);
    const restaurant = restaurants.find((each) => each.id === id.data);
    if (restaurant === undefined) return { ok: false, error: 'not_found' };
    const logo = await makeLogo(new Uint8Array(await file.arrayBuffer()));
    if (!logo.ok) return logo;

    let logoPath: string;
    try {
      logoPath = await storeLogo(restaurant.id, logo.webp);
    } catch (error) {
      if (!(error instanceof MediaStoreError)) throw error;
      after(() => reportServerError(error, 'setup'));
      return { ok: false, error: 'unavailable' };
    }
    const slug = await saveRestaurantSetup(accessToken, restaurant.id, { logo_path: logoPath });
    // Whichever of the two is not shown now: the logo before, or this one if it was not kept.
    const unused = slug === null ? logoPath : restaurant.logo_path;
    after(() =>
      deleteLogo(restaurant.id, unused).catch((error: unknown) =>
        reportServerError(error, 'setup'),
      ),
    );
    refresh();
    return slug === null ? { ok: false, error: 'not_found' } : { ok: true, logoPath };
  });
}
