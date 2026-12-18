'use server';

import {
  type PointsRewardError,
  PointsRewardInput,
  StaffName,
  StaffPin,
  Uuid,
} from '@tekmadev/abar-shared/schemas';
import { refresh } from 'next/cache';

import { answerAs } from '@/lib/auth/answer-as';
import { currentSession } from '@/lib/auth/server';

import { addStaff, removeStaff, savePointsReward, setPointsRewardActive, setStaffPin } from './api';
import type { PointsRewardActionResult, StaffActionResult } from './flow';

/**
 * The server actions of the Staff and Rewards pages. Each is a public POST endpoint: every input
 * is checked here, Postgres decides who may do what, and none throws to the browser. A PIN is
 * never logged, reported or kept. A change, and a sign-in that ended, bring the page back up to
 * date in the same answer (`refresh`).
 */
async function change<T extends { ok: true } | { ok: false; error: string }>(
  run: (accessToken: string) => Promise<T>,
) {
  const result = await answerAs(currentSession, 'dashboard', run);
  if (result.ok || result.error === 'signed_out' || result.error === 'not_found') refresh();
  return result;
}

/** "Add a person". */
export async function addStaffAction(
  restaurantId: unknown,
  name: unknown,
  pin: unknown,
): Promise<StaffActionResult> {
  const restaurant = Uuid.safeParse(restaurantId);
  const who = StaffName.safeParse(name);
  const digits = StaffPin.safeParse(pin);
  if (!restaurant.success) return { ok: false, error: 'not_found' };
  if (!who.success) return { ok: false, error: 'invalid_name' };
  if (!digits.success) return { ok: false, error: 'invalid_pin' };
  return change((accessToken) =>
    addStaff(accessToken, { restaurantId: restaurant.data, name: who.data, pin: digits.data }),
  );
}

/** "New PIN" and "Bring back". */
export async function setStaffPinAction(
  staffId: unknown,
  pin: unknown,
): Promise<StaffActionResult> {
  const person = Uuid.safeParse(staffId);
  const digits = StaffPin.safeParse(pin);
  if (!person.success) return { ok: false, error: 'not_found' };
  if (!digits.success) return { ok: false, error: 'invalid_pin' };
  return change((accessToken) =>
    setStaffPin(accessToken, { staffId: person.data, pin: digits.data }),
  );
}

/** "Remove". */
export async function removeStaffAction(staffId: unknown): Promise<StaffActionResult> {
  const person = Uuid.safeParse(staffId);
  if (!person.success) return { ok: false, error: 'not_found' };
  return change((accessToken) => removeStaff(accessToken, person.data));
}

/** Which problem a field has, in the words of `save_points_reward()`. */
const REWARD_FIELD_PROBLEMS: Partial<Record<string, PointsRewardError>> = {
  title: 'invalid_title',
  details: 'invalid_details',
  pointsPrice: 'invalid_price',
  minSpendCents: 'invalid_min_spend',
  validDays: 'invalid_days',
  expiryDays: 'invalid_expiry',
};

/** "Add a reward" (`rewardId` null) and "Edit reward". */
export async function savePointsRewardAction(
  restaurantId: unknown,
  rewardId: unknown,
  reward: unknown,
): Promise<PointsRewardActionResult> {
  const restaurant = Uuid.safeParse(restaurantId);
  const id = Uuid.nullable().safeParse(rewardId);
  const input = PointsRewardInput.safeParse(reward);
  if (!restaurant.success || !id.success) return { ok: false, error: 'not_found' };
  if (!input.success) {
    const field = String(input.error.issues[0]?.path[0]);
    return { ok: false, error: REWARD_FIELD_PROBLEMS[field] ?? 'unavailable' };
  }
  return change((accessToken) =>
    savePointsReward(accessToken, {
      restaurantId: restaurant.data,
      rewardId: id.data,
      reward: input.data,
    }),
  );
}

/** "Stop" and "Offer again". */
export async function setPointsRewardActiveAction(
  rewardId: unknown,
  active: unknown,
): Promise<PointsRewardActionResult> {
  const id = Uuid.safeParse(rewardId);
  if (!id.success || typeof active !== 'boolean') return { ok: false, error: 'not_found' };
  return change((accessToken) => setPointsRewardActive(accessToken, { rewardId: id.data, active }));
}
