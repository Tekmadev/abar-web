import type { RedeemScreen, RedemptionActivity, StaffReward } from '@tekmadev/abar-shared/schemas';

import { fakeBoard } from './orders-board-fixture';

/** Staff redeem at Bella Casa, fictional, as the database's functions answer. */
export const REDEEM_SERVER_TIME = '2026-12-17T01:16:00Z';
export const ANA = { id: '3f2e1d0c-9b8a-4756-8a1b-2c3d4e5f6a7b', name: 'Ana' };

export function fakeRedeemScreen(overrides: Partial<RedeemScreen> = {}): RedeemScreen {
  const { restaurant, device } = fakeBoard();
  return {
    restaurant,
    device,
    staff: null,
    staff_ready: true,
    locked_until: null,
    today: [],
    server_time: REDEEM_SERVER_TIME,
    ...overrides,
  };
}

export function fakeStaffReward(overrides: Partial<StaffReward> = {}): StaffReward {
  return {
    id: '7c6d5e4f-3a2b-4c1d-9e8f-7a6b5c4d3e2f',
    code: 'K7M4XP',
    title: 'Welcome to Bella Casa',
    description: 'A free tiramisu with your first meal.',
    rules: { minSpendCents: null, dineInOnly: false, validDays: null, validTime: null },
    expires_at: '2026-12-30T04:59:00Z',
    redeemed_at: null,
    redeemed_by: null,
    guest: { first_name: 'Sam', joined_at: '2026-12-09T23:00:00Z', visit_number: 3 },
    ...overrides,
  };
}

export function fakeActivity(overrides: Partial<RedemptionActivity> = {}): RedemptionActivity {
  return {
    id: '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d',
    at: '2026-12-17T01:14:00Z',
    result: 'redeemed',
    code: 'K7M4XP',
    staff_name: 'Ana',
    screen: 'Kitchen',
    reward: 'A free tiramisu with your first meal.',
    guest_first_name: 'Sam',
    ...overrides,
  };
}
