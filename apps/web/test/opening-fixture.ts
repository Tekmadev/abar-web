import type { RestaurantOpening } from '@tekmadev/abar-shared/schemas';

import { type CardRestaurant, giftOnCard } from '@/lib/dashboard/opening-flow';

/** Bella Casa (fictional) on its way to opening: its details are there, and nothing else. */
export const fakeOpening = (overrides: Partial<RestaurantOpening> = {}): RestaurantOpening => ({
  status: 'draft',
  opened_at: null,
  currency: 'CAD',
  takes_orders: true,
  needs: ['menu'],
  has_draft_menu: false,
  gift: null,
  tables: [],
  counter: null,
  ...overrides,
});

export const fakeGift = (
  overrides: Partial<NonNullable<RestaurantOpening['gift']>> = {},
): NonNullable<RestaurantOpening['gift']> => ({
  id: '0b0e7c3a-58a1-4c6b-9d0f-1f2e3d4c5b6a',
  title: 'Welcome to Bella Casa',
  description: 'A free dessert',
  min_spend_cents: 2000,
  dine_in_only: true,
  expiry_days: 14,
  ...overrides,
});

/** "1", "2"... or the names given, each with a code and no scans. */
export const fakeTables = (...labels: string[]): RestaurantOpening['tables'] =>
  labels.map((label, at) => ({
    id: `6f9d2f0e-6b1c-4d3e-8f00-${String(at + 1).padStart(12, '0')}`,
    label,
    code: `TBKE${String(2222 + at)}`,
    scan_count: 0,
  }));

export const FAKE_COUNTER = { code: 'CNTR2345', scan_count: 3 };

/** What is on Bella Casa's cards. */
export const cardRestaurantOf = ({
  currency,
  takes_orders,
  gift,
}: RestaurantOpening): CardRestaurant => ({
  name: 'Bella Casa',
  slug: 'bella-casa',
  hasLogo: true,
  theme: null,
  currency,
  takesOrders: takes_orders,
  gift: giftOnCard(gift),
});
