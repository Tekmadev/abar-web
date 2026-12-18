import 'server-only';

import { StaffChangeResult, StaffPage } from '@tekmadev/abar-shared/schemas';

import { parse, request } from '@/lib/auth/user-api';

/**
 * The dashboard's database calls (docs/DATA_MODEL.md, "Staff and redeeming"), as the owner or
 * manager signed in. Postgres checks that they run the restaurant. Failures throw a
 * `UserApiError` (lib/auth/user-api.ts).
 */

const call = (name: string, accessToken: string, body: Record<string, unknown>) =>
  request(`rpc/${name}`, accessToken, { method: 'POST', body });

/** A restaurant's staff and what was redeemed in the last 30 days. */
export async function getStaff(accessToken: string, restaurantId: string): Promise<StaffPage> {
  const answer = await call('get_staff', accessToken, { p_restaurant_id: restaurantId });
  return parse(StaffPage, answer, 'get_staff');
}

/** Adds someone with their PIN. */
export async function addStaff(
  accessToken: string,
  input: { restaurantId: string; name: string; pin: string },
): Promise<StaffChangeResult> {
  const answer = await call('add_staff', accessToken, {
    p_restaurant_id: input.restaurantId,
    p_name: input.name,
    p_pin: input.pin,
  });
  return parse(StaffChangeResult, answer, 'add_staff');
}

/** Gives someone a new PIN, which also brings back a person who was removed. */
export async function setStaffPin(
  accessToken: string,
  input: { staffId: string; pin: string },
): Promise<StaffChangeResult> {
  const answer = await call('set_staff_pin', accessToken, {
    p_staff_id: input.staffId,
    p_pin: input.pin,
  });
  return parse(StaffChangeResult, answer, 'set_staff_pin');
}

/** Stops someone's PIN; what they redeemed stays. */
export async function removeStaff(
  accessToken: string,
  staffId: string,
): Promise<StaffChangeResult> {
  const answer = await call('remove_staff', accessToken, { p_staff_id: staffId });
  return parse(StaffChangeResult, answer, 'remove_staff');
}
