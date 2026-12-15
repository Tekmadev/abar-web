import { PublishedMenu, RestaurantProfile } from '@tekmadev/abar-shared/schemas';

import seed from '../../../packages/shared/src/schemas/fixtures/seed-public-api.json';

/**
 * The seed's fictional restaurants as the public functions return them
 * (packages/shared/src/schemas/fixtures/seed-public-api.json, also served by
 * e2e/supabase-mock.ts), checked against the shared schemas.
 */
export const seedAnswers: {
  profiles: Record<string, unknown>;
  menus: Record<string, unknown>;
} = seed;

export function seedProfile(slug: string): RestaurantProfile {
  return RestaurantProfile.parse(seedAnswers.profiles[slug]);
}

export function seedMenu(slug: string): PublishedMenu {
  return PublishedMenu.parse(seedAnswers.menus[slug]);
}
