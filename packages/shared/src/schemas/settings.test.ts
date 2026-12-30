import { describe, expect, it } from 'vitest';

import { DeleteRestaurantResult, OrderingInput, SettingsPage, SettingsResult } from './settings';

const settings = {
  status: 'live',
  timezone: 'America/Toronto',
  server_time: '2026-12-20T15:00:00+00:00',
  takes_orders: true,
  order_url: null,
  screens: [
    {
      id: '11111111-1111-4111-8111-111111111111',
      label: 'Kitchen',
      paired_at: '2026-12-01T15:00:00+00:00',
      last_seen_at: null,
    },
  ],
  guests: 12,
  waiting_rewards: 3,
};

describe('a restaurant’s settings', () => {
  it('are read as the database gives them', () => {
    expect(SettingsPage.parse(settings).screens).toHaveLength(1);
    // From before some restaurants took no orders, and in Quebec.
    expect(SettingsPage.parse(settings).can_take_orders).toBe(true);
    expect(SettingsPage.parse({ ...settings, can_take_orders: false }).can_take_orders).toBe(false);
    // From before the switch, and on a test restaurant.
    expect(SettingsPage.parse(settings).order_any_time).toBeNull();
    expect(SettingsPage.parse({ ...settings, order_any_time: true }).order_any_time).toBe(true);
    // From before a restaurant could say its menu is halal, and with who certified it.
    expect(SettingsPage.parse(settings).halal).toBeNull();
    const halal = { certified_by: 'Example Halal Board', dishes_to_check: ['Bacon burger'] };
    expect(SettingsPage.parse({ ...settings, halal }).halal).toEqual(halal);
    expect(SettingsResult.parse({ ok: true, settings }).ok).toBe(true);
    expect(SettingsResult.parse({ ok: false, error: 'needs_link' })).toEqual({
      ok: false,
      error: 'needs_link',
    });
    expect(DeleteRestaurantResult.parse({ ok: true })).toEqual({ ok: true });
    expect(DeleteRestaurantResult.safeParse({ ok: false, error: 'what' }).success).toBe(false);
  });

  it('take a whole https link, or none', () => {
    const link = 'https://order.example.test/a';
    expect(OrderingInput.safeParse({ takes_orders: true, order_url: null }).success).toBe(true);
    expect(OrderingInput.safeParse({ takes_orders: false, order_url: link }).success).toBe(true);
    // Whether one is needed depends on where the restaurant is: the database says.
    expect(OrderingInput.safeParse({ takes_orders: false, order_url: null }).success).toBe(true);
    expect(
      OrderingInput.safeParse({ takes_orders: false, order_url: 'http://order.example.test' })
        .success,
    ).toBe(false);
  });
});
