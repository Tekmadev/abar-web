import { tStaff, tStaffPlural } from '@tekmadev/abar-shared/copy/staff';
import type {
  DeleteRestaurantResult,
  OrderingInput,
  SettingsPage,
  SettingsResult,
} from '@tekmadev/abar-shared/schemas';

import type { NotDone } from '@/lib/auth/answer-as';

import { httpsLink } from './setup-flow';

/** The settings page (C10) apart from the screen. The server checks everything again. */

export type SettingsActionResult = SettingsResult | NotDone;
export type DeleteActionResult = DeleteRestaurantResult | NotDone;
export type SettingsProblem = Extract<SettingsActionResult, { ok: false }>['error'];

/** The network failing is an answer like any other. */
export async function settingsAnswer<T extends SettingsActionResult | DeleteActionResult>(
  action: Promise<T>,
): Promise<T | NotDone> {
  try {
    return await action;
  } catch {
    return { ok: false, error: 'unavailable' };
  }
}

/** What went wrong, in words. */
export function settingsProblem(problem: SettingsProblem, restaurant: string): string {
  switch (problem) {
    case 'needs_link':
      return tStaff('settingsPage.errors.link');
    case 'needs_certifier':
      return tStaff('settingsPage.errors.certifier');
    case 'not_in_region':
      return tStaff('canada.noOrdersYet');
    case 'wrong_name':
      return tStaff('settingsPage.errors.wrongName', { restaurant });
    case 'orders_open':
      return tStaff('settingsPage.errors.ordersOpen');
    case 'owner_only':
      return tStaff('settingsPage.errors.ownerOnly');
    case 'not_found':
    case 'not_open':
      return tStaff('settingsPage.errors.notFound');
    case 'signed_out':
      return tStaff('settingsPage.errors.signedOut');
    case 'unavailable':
      return tStaff('settingsPage.errors.failed');
  }
}

/** The ordering part of the page as it is typed. */
export interface TypedOrdering {
  readonly takesOrders: boolean;
  readonly link: string;
}

export const typedOrdering = (settings: SettingsPage): TypedOrdering => ({
  takesOrders: settings.takes_orders,
  link: settings.order_url ?? '',
});

/**
 * The form as what is saved, or null when the link is missing or is none. The link only counts
 * where it is asked for, and may stay empty where Abar takes no orders (`canTakeOrders` false).
 */
export function checkOrdering(
  { takesOrders, link }: TypedOrdering,
  canTakeOrders: boolean,
): OrderingInput | null {
  if (takesOrders) return { takes_orders: true, order_url: null };
  if (link.trim() === '') return canTakeOrders ? null : { takes_orders: false, order_url: null };
  const order_url = httpsLink(link.trim());
  return order_url === null ? null : { takes_orders: false, order_url };
}

/** Whether saving would change anything. */
export function orderingChanged(typed: TypedOrdering, settings: SettingsPage): boolean {
  if (typed.takesOrders !== settings.takes_orders) return true;
  return !typed.takesOrders && typed.link.trim() !== (settings.order_url ?? '');
}

/** The name of who certified the food as it is kept: on one line, as the database keeps it. */
export const certifierName = (typed: string): string => typed.replace(/\s+/g, ' ').trim();

/** "12 guests lose their points and 3 unused rewards.", or null for a restaurant without guests. */
export function lossLine({ guests, waiting_rewards }: SettingsPage): string | null {
  if (guests === 0) return null;
  const who = tStaffPlural('settingsPage.remove.question.guests', guests);
  if (waiting_rewards === 0) return `${who}.`;
  return tStaff('settingsPage.remove.question.guestsAndRewards', {
    guests: who,
    rewards: tStaffPlural('settingsPage.remove.question.rewards', waiting_rewards),
  });
}

/** Whether the name typed is the restaurant's, as the database compares it. */
export function isItsName(typed: string, name: string): boolean {
  const plain = (text: string) => text.replace(/\s+/g, ' ').trim().toLowerCase();
  return plain(typed) === plain(name);
}
