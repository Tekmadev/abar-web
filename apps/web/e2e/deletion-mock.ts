/**
 * Deleting an account in the Supabase stand-in (supabase-mock.ts), as the database does it
 * (docs/DATA_MODEL.md, "Deleting an account"): what is in the way, what would be lost, and then
 * nothing left of the diner but their orders without them. It leaves out what no test needs: how
 * long ago the code was, groups and the Abar team.
 */
import type { AccountDeletion, DeleteAccountResult } from '@tekmadev/abar-shared/schemas';

import type { PerksDiner, StoredOrder, StoredReward } from './perks-mock.ts';

export interface DeletionState {
  diners: Map<string, unknown>;
  dinerByPhone: Map<string, string>;
  dinerByGoogle: Map<string, string>;
  rewards: Map<string, StoredReward>;
  orders: Map<string, StoredOrder>;
  recent: Map<string, string[]>;
}

const OPEN = ['new', 'accepted', 'preparing', 'ready'];

/** `get_account_deletion`. */
export function accountDeletion(
  state: DeletionState,
  diner: PerksDiner,
  runsRestaurant: boolean,
): AccountDeletion {
  const orders = [...state.orders.values()].filter(
    ({ dinerId, guestId }) => dinerId === diner.id || guestId === diner.id,
  );
  const pointsFrom = orders.filter(
    ({ guestId, order }) => guestId === diner.id && order.status === 'served',
  );
  return {
    has_account: diner.signedUp,
    blocked: runsRestaurant
      ? 'restaurant'
      : orders.some(({ order }) => OPEN.includes(order.status))
        ? 'order_open'
        : null,
    rewards: [...state.rewards.values()].filter(
      (reward) => reward.dinerId === diner.id && reward.redeemedAt === null,
    ).length,
    restaurants_with_points: new Set(pointsFrom.map(({ slug }) => slug)).size,
  };
}

/** `delete_my_account`. The caller signs the account out everywhere when it answers ok. */
export function deleteAccount(
  state: DeletionState,
  diner: PerksDiner,
  runsRestaurant: boolean,
): DeleteAccountResult {
  const { blocked } = accountDeletion(state, diner, runsRestaurant);
  if (blocked !== null) return { ok: false, error: blocked };
  for (const [key, reward] of state.rewards) {
    if (reward.dinerId === diner.id) state.rewards.delete(key);
  }
  for (const stored of state.orders.values()) {
    if (stored.dinerId === diner.id) stored.dinerId = '';
    if (stored.guestId === diner.id) stored.guestId = null;
  }
  for (const byName of [state.dinerByPhone, state.dinerByGoogle]) {
    for (const [name, id] of byName) if (id === diner.id) byName.delete(name);
  }
  state.recent.delete(diner.id);
  state.diners.delete(diner.id);
  return { ok: true };
}
