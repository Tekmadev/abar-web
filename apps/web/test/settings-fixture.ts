import type { PairedScreen, SettingsPage } from '@tekmadev/abar-shared/schemas';

/** Bella Casa's kitchen tablet (fictional). */
export const FAKE_SCREEN: PairedScreen = {
  id: '3c1d9a52-0f7b-4f0e-9a43-5d2c7b1e8f60',
  label: 'Kitchen',
  paired_at: '2026-11-30T15:00:00+00:00',
  last_seen_at: '2026-12-20T01:14:00+00:00',
};

/** Bella Casa, open and taking orders, with one tablet and no guests yet. */
export const fakeSettings = (overrides: Partial<SettingsPage> = {}): SettingsPage => ({
  status: 'live',
  timezone: 'America/Toronto',
  server_time: '2026-12-20T15:00:00+00:00',
  can_take_orders: true,
  takes_orders: true,
  order_url: null,
  order_any_time: null,
  halal: { whole_menu: false, certified_by: null, dishes_to_check: [] },
  screens: [FAKE_SCREEN],
  guests: 0,
  waiting_rewards: 0,
  ...overrides,
});
