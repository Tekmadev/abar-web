import type { StaffMember, StaffPage } from '@tekmadev/abar-shared/schemas';

import { ANA, fakeActivity, REDEEM_SERVER_TIME } from './redeem-fixture';

/** Bella Casa's staff, fictional, as `get_staff()` and the Staff page's functions answer. */
export function fakeStaffMember(overrides: Partial<StaffMember> = {}): StaffMember {
  return {
    ...ANA,
    active: true,
    has_pin: true,
    last_used_at: '2026-12-17T01:14:00Z',
    redeemed_30_days: 3,
    ...overrides,
  };
}

export const LEO = fakeStaffMember({
  id: '5b4a3c2d-1e0f-4a9b-8c7d-6e5f4a3b2c1d',
  name: 'Leo',
  last_used_at: null,
  redeemed_30_days: 0,
});

export function fakeStaffPage(overrides: Partial<StaffPage> = {}): StaffPage {
  return {
    timezone: 'America/Toronto',
    staff: [fakeStaffMember(), LEO],
    activity: [fakeActivity()],
    server_time: REDEEM_SERVER_TIME,
    ...overrides,
  };
}
