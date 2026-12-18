import type { RedemptionActivity, StaffReward } from '@tekmadev/abar-shared/schemas';

import type { FoundGuest } from '@/components/redeem/guest-bill';

// A fictional reward at Bella Casa for the component gallery (dev only).

/** The gallery's "now": a Friday evening in Toronto. */
export const EXAMPLE_REWARD_NOW = new Date('2026-12-19T00:20:00Z');
export const EXAMPLE_REWARD_TIME_ZONE = 'America/Toronto';

export const EXAMPLE_REWARD: StaffReward = {
  id: '3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f',
  code: 'K7M2QX',
  title: 'Welcome to Bella Casa',
  description: 'A free tiramisu with your first meal.',
  points_spent: null,
  rules: {
    minSpendCents: 3000,
    dineInOnly: true,
    validDays: [1, 2, 3, 4, 5],
    validTime: { start: '17:00', end: '22:00' },
  },
  expires_at: '2027-01-17T04:59:59Z',
  redeemed_at: null,
  redeemed_by: null,
  guest: { first_name: 'Maya', joined_at: '2026-12-18T23:40:00Z', visit_number: 1 },
};

/** A reward the guest got with points: its title is what to give. */
export const EXAMPLE_POINTS_REWARD: StaffReward = {
  ...EXAMPLE_REWARD,
  id: '4d5e6f7a-8b9c-4d0e-9f1a-2b3c4d5e6f7a',
  code: 'T4WN8H',
  title: 'Free tiramisu',
  description: 'Made here every morning.',
  points_spent: 1000,
  rules: { minSpendCents: null, dineInOnly: false, validDays: null, validTime: null },
};

/** A guest whose account code staff scanned, with $20 ordered through Abar. */
export const EXAMPLE_GUEST: FoundGuest = {
  guest: {
    first_name: 'Sam',
    joined_at: '2026-11-20T23:40:00Z',
    visit_number: 4,
    points_balance: 1280,
  },
  order_cents: 2000,
  recent_bill: null,
};

export const EXAMPLE_REDEMPTIONS: RedemptionActivity[] = [
  {
    id: '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d',
    at: '2026-12-19T00:12:00Z',
    result: 'redeemed',
    code: 'K7M2QX',
    staff_name: 'Ana',
    screen: 'Kitchen',
    guest_first_name: 'Maya',
    reward: 'A free tiramisu with your first meal.',
    points: null,
    amount_cents: null,
    currency: null,
  },
  {
    id: '3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f',
    at: '2026-12-19T00:05:00Z',
    result: 'points',
    code: null,
    staff_name: 'Ana',
    screen: 'Kitchen',
    guest_first_name: 'Sam',
    reward: null,
    points: 640,
    amount_cents: 6400,
    currency: 'CAD',
  },
  {
    id: '2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e',
    at: '2026-12-18T23:58:00Z',
    result: 'expired',
    code: 'T4WN8H',
    staff_name: 'Ana',
    screen: 'Kitchen',
    guest_first_name: 'Sam',
    reward: 'Free garlic bread.',
    points: null,
    amount_cents: null,
    currency: null,
  },
];
