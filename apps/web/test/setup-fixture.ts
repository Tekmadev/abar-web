import type { RestaurantSetup } from '@tekmadev/abar-shared/schemas';

import { fakeManagedRestaurant } from './orders-board-fixture';

/** Bella Casa (fictional) as the setup pages read it: just made, with nothing but its name. */
export function fakeSetup(overrides: Partial<RestaurantSetup> = {}): RestaurantSetup {
  const { id, name } = fakeManagedRestaurant();
  return {
    id,
    name,
    timezone: 'America/Toronto',
    cuisine: null,
    phone: null,
    address_line1: null,
    city: null,
    region: null,
    postal_code: null,
    hours: [],
    google_review_url: null,
    logo_path: null,
    theme: null,
    page_theme: null,
    ...overrides,
  };
}

/** With everything step 1 needs. */
export const fakeSetupWithDetails = (overrides: Partial<RestaurantSetup> = {}) =>
  fakeSetup({
    city: 'Toronto',
    region: 'ON',
    hours: [{ day: 2, open: '11:00', close: '22:00' }],
    ...overrides,
  });
