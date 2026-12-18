import 'server-only';

import {
  PointsRewardChangeResult,
  type PointsRewardInput,
  PointsRewardsPage,
  StaffChangeResult,
  StaffPage,
} from '@tekmadev/abar-shared/schemas';

import { parse, request } from '@/lib/auth/user-api';

/**
 * The dashboard's database calls (docs/DATA_MODEL.md, "Staff and redeeming" and "Rewards for
 * points"), as the owner or manager signed in. Postgres checks that they run the restaurant. Failures throw a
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

/** A restaurant's rewards for points, on offer or not. */
export async function getPointsRewards(
  accessToken: string,
  restaurantId: string,
): Promise<PointsRewardsPage> {
  const answer = await call('get_points_rewards', accessToken, { p_restaurant_id: restaurantId });
  return parse(PointsRewardsPage, answer, 'get_points_rewards');
}

/** Adds a reward for points (`rewardId` null), or changes one. */
export async function savePointsReward(
  accessToken: string,
  input: { restaurantId: string; rewardId: string | null; reward: PointsRewardInput },
): Promise<PointsRewardChangeResult> {
  const answer = await call('save_points_reward', accessToken, {
    p_restaurant_id: input.restaurantId,
    p_reward_id: input.rewardId,
    p_title: input.reward.title,
    p_details: input.reward.details,
    p_points_price: input.reward.pointsPrice,
    p_min_spend_cents: input.reward.minSpendCents,
    p_dine_in_only: input.reward.dineInOnly,
    p_valid_days: input.reward.validDays,
    p_expiry_days: input.reward.expiryDays,
  });
  return parse(PointsRewardChangeResult, answer, 'save_points_reward');
}

/** Stops offering a reward for points, or offers it again. */
export async function setPointsRewardActive(
  accessToken: string,
  input: { rewardId: string; active: boolean },
): Promise<PointsRewardChangeResult> {
  const answer = await call('set_points_reward_active', accessToken, {
    p_reward_id: input.rewardId,
    p_active: input.active,
  });
  return parse(PointsRewardChangeResult, answer, 'set_points_reward_active');
}
