import { z } from 'zod';

import {
  CODE_ALPHABET,
  MAX_CANCEL_REASON_LENGTH,
  MAX_CART_LINES,
  MAX_ITEM_NOTES_LENGTH,
  MAX_ITEM_QUANTITY,
  MAX_OPTIONS_PER_LINE,
  MAX_ORDER_NOTES_LENGTH,
  REWARD_CODE_LENGTH,
} from '../constants';
import { DaysOfWeek, optionalText, QrCode, Slug, TagCodeSchema, text, Uuid } from './common';
import { ORDER_CHANNELS, ORDER_STATUSES } from './orders';

/**
 * Payloads clients send to Abar's server (Edge Functions, RPCs and route handlers).
 * Clients send choices only: ids, quantities and text. The server looks up every price,
 * rule and reward itself and never trusts a client total.
 */

const uniqueIds = (ids: readonly string[]) => new Set(ids).size === ids.length;

/** One line of a cart: an item, its variant and modifier options, and how many. */
export const CartLineInput = z.strictObject({
  itemId: Uuid,
  /** Required when the item has variants; null otherwise. */
  variantId: Uuid.nullable(),
  /** In the order the guest picked them; the first `free_quantity` of a group are free. */
  optionIds: z
    .array(Uuid)
    .max(MAX_OPTIONS_PER_LINE)
    .refine(uniqueIds, { error: 'An option can only be picked once.' }),
  quantity: z.int().min(1).max(MAX_ITEM_QUANTITY),
  notes: optionalText(MAX_ITEM_NOTES_LENGTH),
});
export type CartLineInput = z.infer<typeof CartLineInput>;

/** `place-order`: the server prices every line again and assigns the daily number. */
export const PlaceOrderInput = z.strictObject({
  restaurantSlug: Slug,
  /** The table from the QR code the guest scanned, if any. */
  tableId: Uuid.nullable(),
  channel: z.enum(ORDER_CHANNELS),
  lines: z.array(CartLineInput).min(1).max(MAX_CART_LINES),
  notes: optionalText(MAX_ORDER_NOTES_LENGTH),
  /** A fresh UUID per checkout attempt, so a retried request never creates a second order. */
  idempotencyKey: Uuid,
});
export type PlaceOrderInput = z.infer<typeof PlaceOrderInput>;

/** Staff moving an order along on the Orders screen. */
export const UpdateOrderStatusInput = z
  .strictObject({
    orderId: Uuid,
    status: z.enum(ORDER_STATUSES).exclude(['new']),
    cancelReason: optionalText(MAX_CANCEL_REASON_LENGTH),
  })
  .refine((input) => input.status === 'cancelled' || input.cancelReason === undefined, {
    error: 'Only a cancelled order has a reason.',
    path: ['cancelReason'],
  });
export type UpdateOrderStatusInput = z.infer<typeof UpdateOrderStatusInput>;

/** Consent as the guest gave it, with the exact wording version they saw. */
export const ConsentChoice = z.strictObject({
  granted: z.boolean(),
  wordingVersion: z.string().trim().min(1).max(40),
});
export type ConsentChoice = z.infer<typeof ConsentChoice>;

/**
 * Claiming a welcome gift (A2). The phone number comes from the verified sign-in, never
 * from this payload. The SMS checkbox starts unchecked; `granted: false` is a valid answer.
 */
export const ClaimWelcomeInput = z.strictObject({
  restaurantSlug: Slug,
  firstName: text(60),
  smsConsent: ConsentChoice,
  /** The QR code the guest scanned to get here, for attribution. */
  qrCode: QrCode.nullable(),
});
export type ClaimWelcomeInput = z.infer<typeof ClaimWelcomeInput>;

/** Changing a consent later from settings (web or app). */
export const UpdateConsentInput = z.strictObject({
  /** Null for Abar-wide consent. */
  restaurantId: Uuid.nullable(),
  channel: z.enum(['sms', 'push', 'email']),
  consent: ConsentChoice,
});
export type UpdateConsentInput = z.infer<typeof UpdateConsentInput>;

/** A birthday: month and day, year optional. February 29 is allowed. */
export const Birthday = z
  .strictObject({
    month: z.int().min(1).max(12),
    day: z.int().min(1).max(31),
    year: z.int().min(1900).max(2100).nullable(),
  })
  .refine(
    ({ month, day, year }) => {
      // Day 0 of the next month is the last day of this one. 2000 is a leap year.
      const lastDay = new Date(Date.UTC(year ?? 2000, month, 0)).getUTCDate();
      return day <= lastDay;
    },
    { error: 'That day is not in that month.', path: ['day'] },
  );
export type Birthday = z.infer<typeof Birthday>;

/** A guest editing their own profile. Omitted keys stay as they are. */
export const UpdateGuestProfileInput = z.strictObject({
  firstName: text(60).optional(),
  birthday: Birthday.nullable().optional(),
  email: z.email().max(254).nullable().optional(),
  dietaryPrefs: z
    .array(TagCodeSchema)
    .max(20)
    .refine(uniqueIds, { error: 'Each preference only once.' })
    .optional(),
  locale: z.enum(['en']).optional(),
});
export type UpdateGuestProfileInput = z.infer<typeof UpdateGuestProfileInput>;

/**
 * Redeeming a reward at the restaurant. The code may be typed with a dash or spaces, or in
 * lowercase; it is normalized to the stored form. The device token travels in a header.
 */
export const RedeemRewardInput = z.strictObject({
  code: z
    .string()
    .transform((value) => value.toUpperCase().replace(/[\s-]/g, ''))
    .pipe(
      z
        .string()
        .length(REWARD_CODE_LENGTH)
        .regex(new RegExp(`^[${CODE_ALPHABET}]+$`)),
    ),
  /** The staff member's PIN, 4 to 8 digits. */
  pin: z.string().regex(/^\d{4,8}$/),
});
export type RedeemRewardInput = z.infer<typeof RedeemRewardInput>;

/** Registering the app for push notifications. */
export const RegisterPushTokenInput = z.strictObject({
  expoPushToken: z.string().regex(/^Expo(nent)?PushToken\[[A-Za-z0-9_-]{8,}\]$/),
  platform: z.enum(['ios', 'android']),
  appVersion: z.string().max(40).nullable(),
});
export type RegisterPushTokenInput = z.infer<typeof RegisterPushTokenInput>;

/** A guest rating a visit (A9). The public review link is always offered, whatever the stars. */
export const SubmitRatingInput = z.strictObject({
  restaurantId: Uuid,
  orderId: Uuid.nullable(),
  stars: z.int().min(1).max(5),
  comment: optionalText(1000),
  privateFeedback: optionalText(2000),
});
export type SubmitRatingInput = z.infer<typeof SubmitRatingInput>;

/** A question to the menu assistant (section 9). */
export const MenuChatInput = z.strictObject({
  restaurantSlug: Slug,
  sessionId: Uuid.nullable(),
  message: text(500),
});
export type MenuChatInput = z.infer<typeof MenuChatInput>;

/** Owner editing an offer in the dashboard. */
export const OfferInput = z
  .strictObject({
    kind: z.enum(['welcome', 'birthday', 'winback', 'referral', 'custom']),
    title: text(80),
    rewardDescription: text(300),
    rewardItemId: Uuid.nullable(),
    minSpendCents: z.int().min(0).max(10_000_000).nullable(),
    dineInOnly: z.boolean(),
    validDays: DaysOfWeek.nullable(),
    validTime: z
      .strictObject({
        start: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
        end: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
      })
      .refine((window) => window.start !== window.end, { error: 'Start and end must differ.' })
      .nullable(),
    expiryDays: z.int().min(1).max(365),
    perGuestLimit: z.int().min(1).max(100),
    active: z.boolean(),
    startsAt: z.iso.datetime({ offset: true }).nullable(),
    endsAt: z.iso.datetime({ offset: true }).nullable(),
  })
  .refine(
    (offer) =>
      offer.startsAt === null ||
      offer.endsAt === null ||
      Date.parse(offer.startsAt) < Date.parse(offer.endsAt),
    { error: 'The end must come after the start.', path: ['endsAt'] },
  );
export type OfferInput = z.infer<typeof OfferInput>;
