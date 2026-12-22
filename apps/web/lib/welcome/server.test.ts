/** @vitest-environment node */
import { tOrderPerks } from '@tekmadev/abar-shared/copy/order-perks';
import { describe, expect, it, vi } from 'vitest';

import { fakeReward } from '@/test/auth-fixture';
import { seedProfile } from '@/test/restaurant-fixture';

import { findWelcomeReward, welcomeOfferView } from './server';

vi.mock('next/headers', () => ({ cookies: vi.fn(), headers: vi.fn() }));

const NOW = new Date('2026-12-15T16:00:00Z');
const profile = seedProfile('bella-casa');

describe("the welcome gift on a restaurant's menu", () => {
  it('says that a first order brings it, for the next visit, with its conditions', () => {
    expect(welcomeOfferView(profile, null, NOW)).toEqual({
      kind: 'offer',
      title: 'Your first order comes with a gift',
      gift: 'A free tiramisu',
      about: [
        'Yours on your next visit\u00a0· When you spend $20 or more\u00a0· Dine-in only\u00a0· Good\u00a0for\u00a014\u00a0days',
      ],
    });
  });

  it('says how a first bill brings it where no orders are taken', () => {
    const view = welcomeOfferView({ ...profile, ordering_mode: 'loyalty_only' }, null, NOW);
    expect(view).toMatchObject({
      title: tOrderPerks('gift.menuNoOrders'),
      about: [
        tOrderPerks('gift.noOrdersBody'),
        'When you spend $20 or more\u00a0· Dine-in only\u00a0· Good\u00a0for\u00a014\u00a0days',
      ],
    });
  });

  it('opens the gift of a guest who has it, also before it can be used', () => {
    const reward = fakeReward({ starts_at: '2026-12-16T05:00:00Z' });
    expect(welcomeOfferView(profile, reward, NOW)).toEqual({
      kind: 'held',
      text: 'Your welcome gift: A free tiramisu',
      href: `/rewards/${reward.id}`,
    });
  });

  it('says nothing to a guest who used it or let it expire, or without a gift to give', () => {
    const used = fakeReward({ status: 'redeemed', redeemed_at: '2026-12-15T15:30:00Z' });
    expect(welcomeOfferView(profile, used, NOW)).toBeNull();
    const expired = fakeReward({ expires_at: '2026-12-15T15:00:00Z' });
    expect(welcomeOfferView(profile, expired, NOW)).toBeNull();
    expect(welcomeOfferView({ ...profile, welcome_offer: null }, null, NOW)).toBeNull();
    expect(welcomeOfferView({ ...profile, status: 'paused' }, null, NOW)).toBeNull();
  });
});

it("finds the gift among a guest's rewards, except one taken back with its order", () => {
  const reward = fakeReward();
  const elsewhere = fakeReward({ restaurant_slug: 'harbour' });
  const birthday = fakeReward({
    rules_snapshot: { ...reward.rules_snapshot, kind: 'birthday' },
  });
  expect(findWelcomeReward([elsewhere, birthday, reward], 'bella-casa')).toBe(reward);
  expect(findWelcomeReward([fakeReward({ status: 'void' })], 'bella-casa')).toBeNull();
});
