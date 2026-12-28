/**
 * What a restaurant does by itself in the Supabase stand-in (supabase-mock.ts): the birthday and
 * win-back gifts and the switch for reminders on the Rewards page (docs/DATA_MODEL.md, "Birthday
 * gifts" and "Win-back gifts"). Nothing is given or sent here.
 */
import { randomUUID } from 'node:crypto';

import {
  type RestaurantAutomations,
  WelcomeGiftInput,
  WinbackGiftInput,
} from '@tekmadev/abar-shared/schemas';

/** By the restaurant's id. */
export type AutomationsState = Map<string, RestaurantAutomations>;

/** The Rewards page's other functions. `managed`: the restaurants the caller runs, by id. */
export function answerAutomations(
  state: AutomationsState,
  name: string,
  args: Record<string, unknown>,
  managed: ReadonlyMap<string, unknown>,
): readonly [number, unknown] {
  const id = typeof args.p_restaurant_id === 'string' ? args.p_restaurant_id : '';
  if (!managed.has(id)) return [403, { code: '42501', message: 'permission denied' }];
  const now = state.get(id) ?? { birthday_gift: null, winback_gift: null, reminders: true };
  state.set(id, now);

  if (name === 'rpc/set_reminders') now.reminders = args.p_enabled === true;
  if (name === 'rpc/save_birthday_gift') {
    if (args.p_gift === null) {
      now.birthday_gift = null;
    } else {
      const { title, ...rest } = args.p_gift as Record<string, unknown>;
      const gift = WelcomeGiftInput.safeParse(rest);
      if (!gift.success || typeof title !== 'string' || title === '') {
        return [400, { code: '22023', message: 'invalid' }];
      }
      now.birthday_gift = { id: now.birthday_gift?.id ?? randomUUID(), title, ...gift.data };
    }
  }
  if (name === 'rpc/save_winback_gift') {
    if (args.p_gift === null) {
      now.winback_gift = null;
    } else {
      const { title, ...rest } = args.p_gift as Record<string, unknown>;
      const gift = WinbackGiftInput.safeParse(rest);
      if (!gift.success || typeof title !== 'string' || title === '') {
        return [400, { code: '22023', message: 'invalid' }];
      }
      now.winback_gift = { id: now.winback_gift?.id ?? randomUUID(), title, ...gift.data };
    }
  }
  return [200, now];
}
