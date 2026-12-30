import { z } from 'zod';

import { E164Phone, FirstName, Slug, Timestamp, TimeZoneName, Uuid } from './common';
import { Birthday } from './inputs';
import { PlacedOrder } from './orders';

/** A consent as the account screen reads it; null where the diner never answered. */
export const MyConsent = z
  .object({
    granted: z.boolean(),
    wording_version: z.string().min(1).max(40),
  })
  .nullable();
export type MyConsent = z.infer<typeof MyConsent>;

/**
 * A restaurant the diner joined: its offers by email and by text, and notifications turned on or
 * off for this restaurant alone (null: the Abar-wide choice applies).
 */
export const MyRestaurantConsents = z.object({
  restaurant_id: Uuid,
  name: z.string(),
  slug: Slug,
  email: MyConsent,
  sms: MyConsent,
  push: MyConsent,
});
export type MyRestaurantConsents = z.infer<typeof MyRestaurantConsents>;

/**
 * `get_my_account()`: the account screen in one call. Null (not this shape) when the account has
 * no guest profile yet.
 *
 * The email is the guest's: Google's verified email once Google is connected, a new email once
 * its link is opened, else the one typed at sign-up (`email_confirmed` false). Change it only
 * with Supabase Auth's `updateUser({ email })`; `email_pending` is the new address until its link
 * is opened. When the account already has a sign-in email (after Google, say), Supabase's secure
 * email change also sends a link to that address, and `email_pending_current_link` stays true
 * until it is opened too. A new number works the same way with a texted code (`phone_pending`).
 */
export const MyAccount = z.object({
  first_name: FirstName,
  email: z.email().max(254).nullable(),
  email_confirmed: z.boolean(),
  email_pending: z.string().nullable(),
  email_pending_current_link: z.boolean(),
  phone: E164Phone,
  phone_pending: z.string().nullable(),
  birthday: Birthday.nullable(),
  locale: z.string(),
  google: z.object({
    connected: z.boolean(),
    email: z.string().nullable(),
    /** Supabase Auth's `unlinkIdentity` needs another way to sign in left. */
    can_disconnect: z.boolean(),
  }),
  consents: z.object({
    /** Notifications from Abar as a whole (the push primer's wording). */
    push: MyConsent,
    /** Offers are per restaurant: one entry per restaurant joined, by name. */
    restaurants: z.array(MyRestaurantConsents),
  }),
});
export type MyAccount = z.infer<typeof MyAccount>;

/** Why an account cannot be deleted right now. Each one is something its owner can end. */
export const ACCOUNT_DELETION_BLOCKS = ['order_open', 'group_open', 'restaurant', 'team'] as const;
export const AccountDeletionBlock = z.enum(ACCOUNT_DELETION_BLOCKS);
export type AccountDeletionBlock = z.infer<typeof AccountDeletionBlock>;

/** `get_account_deletion()`: what deleting the caller's account would take, and what is in the way. */
export const AccountDeletion = z.object({
  /** False for a number that signed in and never became an account. */
  has_account: z.boolean(),
  blocked: AccountDeletionBlock.nullable(),
  /** Rewards that could still be used. */
  rewards: z.int().min(0),
  restaurants_with_points: z.int().min(0),
});
export type AccountDeletion = z.infer<typeof AccountDeletion>;

/** How long after signing in `delete_my_account()` still takes the sign-in as proof. */
export const ACCOUNT_DELETION_MINUTES = 10;

/**
 * `delete_my_account()`: the account is gone, or why not. `sign_in_again`: the last texted code or
 * Google sign-in is more than `ACCOUNT_DELETION_MINUTES` old, so ask for one and call again.
 */
export const DeleteAccountResult = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true) }),
  z.object({
    ok: z.literal(false),
    error: z.enum(['sign_in_again', ...ACCOUNT_DELETION_BLOCKS]),
  }),
]);
export type DeleteAccountResult = z.infer<typeof DeleteAccountResult>;

/** Orders still on their way: `get_my_orders(p_active_only => true)` returns only these. */
export const ACTIVE_ORDER_STATUSES = ['new', 'accepted', 'preparing', 'ready'] as const;

/** Most orders `get_my_orders()` returns at once (`p_limit`, default 20). */
export const MAX_MY_ORDERS_PAGE = 50;

/** One order of `get_my_orders()`: the order as `get_my_order()` reads it, with its restaurant. */
export const MyOrder = PlacedOrder.extend({
  restaurant: z.object({
    name: z.string(),
    slug: Slug,
    timezone: TimeZoneName,
  }),
});
export type MyOrder = z.infer<typeof MyOrder>;

/**
 * `get_my_orders(p_limit, p_before, p_active_only)`: newest first. For the next page, pass the
 * last order's `created_at` as `p_before`.
 */
export const MyOrders = z.array(MyOrder);
export type MyOrders = z.infer<typeof MyOrders>;

/** Orders the kitchen took: only these count as a visit for "Ordered before". */
export const ORDERED_BEFORE_STATUSES = ['accepted', 'preparing', 'ready', 'served'] as const;

/** A dish is "ordered before" once it was ordered on this many visits. */
export const ORDERED_BEFORE_MIN_VISITS = 2;

/**
 * Most dishes `get_my_ordered_before()` returns. The menu shows fewer (`ORDERED_BEFORE_LIMIT`):
 * the spare ones stand in for dishes taken off the menu since.
 */
export const ORDERED_BEFORE_CANDIDATES = 10;

/**
 * One dish of `get_my_ordered_before(p_restaurant_id)`: on how many visits the guest ordered it
 * (a group's rounds are one visit, and only the lines they added count) and when last.
 */
export const OrderedBeforeDish = z.object({
  item_id: Uuid,
  times: z.number().int().min(ORDERED_BEFORE_MIN_VISITS),
  last_ordered_at: Timestamp,
});
export type OrderedBeforeDish = z.infer<typeof OrderedBeforeDish>;

/**
 * `get_my_ordered_before(p_restaurant_id)`: the dishes a guest keeps coming back for, most visits
 * first, then the latest. Give their ids to `buildMenuModel` as `orderedBefore`.
 */
export const OrderedBefore = z.array(OrderedBeforeDish).max(ORDERED_BEFORE_CANDIDATES);
export type OrderedBefore = z.infer<typeof OrderedBefore>;
