'use server';

import { type StaffChangeResult, StaffName, StaffPin, Uuid } from '@tekmadev/abar-shared/schemas';
import { refresh } from 'next/cache';

import { answerAs } from '@/lib/auth/answer-as';
import { currentSession } from '@/lib/auth/server';

import { addStaff, removeStaff, setStaffPin } from './api';
import type { StaffActionResult } from './flow';

/**
 * The Staff page's server actions. Each is a public POST endpoint: every input is checked here,
 * Postgres decides who may do what, and none throws to the browser. A PIN is never logged,
 * reported or kept. A change, and a sign-in that ended, bring the page back up to date in the
 * same answer (`refresh`).
 */
async function change(
  run: (accessToken: string) => Promise<StaffChangeResult>,
): Promise<StaffActionResult> {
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
