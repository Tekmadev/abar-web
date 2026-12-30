import { z } from 'zod';

import { WINBACK_DAYS } from '../opening';
import { ORDER_ALERT_STATUSES, REWARD_REMINDERS } from '../push';
import { Uuid } from './common';
import { WelcomeGift, WinbackGift } from './opening';

export const AUTOMATION_KINDS = [
  'welcome',
  'expiry_reminder',
  'birthday',
  'winback',
  'referral',
  'rating_request',
] as const;
export type AutomationKindName = (typeof AUTOMATION_KINDS)[number];

/**
 * `automations.config`, one shape per kind (build plan section 10). Every key has a default,
 * so `{}` is a valid config for each kind.
 */
export const AutomationConfigs = {
  welcome: z.strictObject({ offerId: Uuid.optional() }),
  expiry_reminder: z.strictObject({ daysBefore: z.int().min(1).max(30).default(7) }),
  birthday: z.strictObject({
    daysBefore: z.int().min(0).max(30).default(7),
    offerId: Uuid.optional(),
  }),
  winback: z.strictObject({
    daysSinceVisit: z
      .int()
      .min(WINBACK_DAYS.min)
      .max(WINBACK_DAYS.max)
      .default(WINBACK_DAYS.suggested),
    offerId: Uuid.optional(),
  }),
  referral: z.strictObject({ offerId: Uuid.optional() }),
  rating_request: z.strictObject({ delayMinutes: z.int().min(15).max(240).default(75) }),
} as const satisfies Record<AutomationKindName, z.ZodType>;

export type AutomationConfig<K extends AutomationKindName = AutomationKindName> = z.infer<
  (typeof AutomationConfigs)[K]
>;

/** Validates an automation's config for its kind, filling in defaults. */
export function parseAutomationConfig<K extends AutomationKindName>(
  kind: K,
  config: unknown,
): AutomationConfig<K> {
  return AutomationConfigs[kind].parse(config) as AutomationConfig<K>;
}

/**
 * What a restaurant does for its guests by itself, as its owner reads and sets it:
 * `get_automations()`, and the answer of `save_birthday_gift()`, `save_winback_gift()` and
 * `set_reminders()`.
 */
export const RestaurantAutomations = z.object({
  /** The gift guests get for their birthday; null: none. */
  birthday_gift: WelcomeGift.nullable(),
  /**
   * The gift for guests who stopped coming; null: none. A database from before 20270115090000 has no
   * such key.
   */
  winback_gift: WinbackGift.nullable().optional(),
  /** Whether guests hear that a gift is ready, and that a reward is about to end. */
  reminders: z.boolean(),
});
export type RestaurantAutomations = z.infer<typeof RestaurantAutomations>;

/**
 * What a notification about an order carries (`data`), for the app to open that order. Later
 * kinds of notification will have another `type`, which an older app ignores.
 */
export const OrderPushData = z.object({
  type: z.literal('order'),
  order_id: Uuid,
  status: z.enum(ORDER_ALERT_STATUSES),
  /**
   * Whether this phone rings like a pager, so the app opens the full screen that does. In a group
   * only the host's phone does, and only when the order is ready. Missing, from a server before
   * 0.2.26, is true.
   */
  rings: z.boolean().optional(),
});
export type OrderPushData = z.infer<typeof OrderPushData>;

/**
 * What a notification about a reward carries (`data`), for the app to open that reward. The ones
 * about a birthday or win-back gift say `ready`: to the app it is a gift that can be used from now on.
 */
export const RewardPushData = z.object({
  type: z.literal('reward'),
  reward_id: Uuid,
  reminder: z.enum(REWARD_REMINDERS),
});
export type RewardPushData = z.infer<typeof RewardPushData>;
