import { z } from 'zod';

import {
  CHAT_MAX_QUESTION_LENGTH,
  CODE_ALPHABET,
  MAX_BILL_CENTS,
  MAX_CANCEL_REASON_LENGTH,
  MAX_CART_LINES,
  MAX_ITEM_NOTES_LENGTH,
  MAX_ITEM_QUANTITY,
  MAX_OPTIONS_PER_LINE,
  MAX_ORDER_NOTES_LENGTH,
  MAX_POINTS_PRICE,
  MAX_POINTS_REWARD_DETAILS_LENGTH,
  MAX_POINTS_REWARD_MIN_SPEND_CENTS,
  MAX_POINTS_REWARD_TITLE_LENGTH,
  MAX_REWARD_EXPIRY_DAYS,
  MAX_TABLE_LABEL_LENGTH,
  REWARD_CODE_LENGTH,
} from '../constants';
import {
  AccountCode,
  DaysOfWeek,
  E164Phone,
  ExpoPushToken,
  FirstName,
  MergeTicketToken,
  optionalText,
  QrCode,
  Slug,
  TagCodeSchema,
  text,
  Uuid,
} from './common';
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

/**
 * `place_order(p_order)`: the server prices every line again from the published menu, checks
 * the restaurant and the table, and assigns the daily number. Sent as this JSON object.
 */
export const PlaceOrderInput = z.strictObject({
  restaurantSlug: Slug,
  /** The table from the QR code the guest scanned, if any. Wins over `tableLabel`. */
  tableId: Uuid.nullable(),
  /**
   * The table number the guest typed when there was no QR table. The server matches it to one
   * of the restaurant's active tables, ignoring case and spaces at the ends; a restaurant with
   * no tables set up keeps it as typed.
   */
  tableLabel: optionalText(MAX_TABLE_LABEL_LENGTH),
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
 * Claiming a welcome gift (A2), once signed up (`SignUpDetailsInput`): `claim_welcome()`. The
 * phone number comes from the confirmed account, never from this payload. The offers box starts
 * unticked; ticked, the claim records `PROMO_CONSENT_VERSIONS`, one wording for each channel it
 * covers.
 */
export const WelcomeClaimInput = z.strictObject({
  restaurantSlug: Slug,
  promoConsent: z.boolean(),
  /** The QR code the guest scanned to get here, for attribution. */
  qrCode: QrCode.nullable(),
});
export type WelcomeClaimInput = z.infer<typeof WelcomeClaimInput>;

/**
 * Not used since 0.2.7: the first draft of the claim, before sign-up needed the terms accepted;
 * nothing sends it. Use `SignUpDetailsInput`, then `WelcomeClaimInput`. Goes in 0.3.0.
 */
export const ClaimWelcomeInput = z.strictObject({
  restaurantSlug: Slug,
  firstName: text(60),
  smsConsent: ConsentChoice,
  qrCode: QrCode.nullable(),
});
/** Not used since 0.2.7; see `ClaimWelcomeInput`. */
export type ClaimWelcomeInput = z.infer<typeof ClaimWelcomeInput>;

/** A mobile number to text a sign-in code to. Canada and the US for now (+1). */
export const PhoneCodeRequestInput = z.strictObject({
  phone: E164Phone.refine((phone) => phone.startsWith('+1') && phone.length === 12, {
    error: 'A 10-digit Canadian or US number.',
  }),
});
export type PhoneCodeRequestInput = z.infer<typeof PhoneCodeRequestInput>;

/** The code texted to a number. Supabase sends 6 digits unless set to more. */
export const PhoneCodeVerifyInput = z.strictObject({
  phone: PhoneCodeRequestInput.shape.phone,
  code: z.string().regex(/^\d{6,10}$/, { error: 'The digits of the texted code.' }),
});
export type PhoneCodeVerifyInput = z.infer<typeof PhoneCodeVerifyInput>;

/** A birthday as sign-up asks it: month and day, no year. February 29 is allowed. */
export const BirthdayMonthDay = z
  .strictObject({
    month: z.int().min(1).max(12),
    day: z.int().min(1).max(31),
  })
  .refine(({ month, day }) => day <= new Date(Date.UTC(2000, month, 0)).getUTCDate(), {
    error: 'That day is not in that month.',
    path: ['day'],
  });
export type BirthdayMonthDay = z.infer<typeof BirthdayMonthDay>;

/** Where the terms were accepted (the `legal_acceptance_source` enum). */
export const LEGAL_ACCEPTANCE_SOURCES = ['web_sign_up', 'app_sign_up'] as const;

/**
 * Finishing sign-up, right after the phone is confirmed: `complete_sign_up()`. The email and the
 * birthday are optional (null; one saved before stays), and the terms box must be ticked. The
 * client sends the versions of the terms and privacy notice it showed (`LEGAL_VERSIONS`); the
 * database checks that they were published.
 */
export const SignUpDetailsInput = z.strictObject({
  firstName: FirstName,
  email: z.email().max(254).nullable(),
  birthday: BirthdayMonthDay.nullable(),
  acceptTerms: z.literal(true, { error: 'The terms must be accepted.' }),
});
export type SignUpDetailsInput = z.infer<typeof SignUpDetailsInput>;

/** Leaving an email once signed up, such as under a gift just claimed: `save_my_email()`. */
export const SaveMyEmailInput = z.strictObject({ email: z.email().max(254) });
export type SaveMyEmailInput = z.infer<typeof SaveMyEmailInput>;

/** What a consent covers (the `consent_channel` enum). */
export const CONSENT_CHANNELS = ['sms', 'push', 'email'] as const;

/**
 * Where a diner changed a consent, as `update_consent()` accepts it. Claims, STOP and START
 * replies and admin changes are recorded by the server itself, never sent by a client.
 */
export const CLIENT_CONSENT_SOURCES = ['web_settings', 'app_settings', 'app_push_primer'] as const;
export type ClientConsentSource = (typeof CLIENT_CONSENT_SOURCES)[number];

/**
 * `update_consent()`: changing a consent later, from settings (web or app) or the app's push
 * primer. The wording version must be one the database knows (see `CONSENT_WORDING_VERSIONS`)
 * and be for the same channel. A restaurant's own consent needs a visit or claim there first.
 */
export const UpdateConsentInput = z.strictObject({
  /** Null for Abar-wide consent. */
  restaurantId: Uuid.nullable(),
  channel: z.enum(CONSENT_CHANNELS),
  consent: ConsentChoice,
  source: z.enum(CLIENT_CONSENT_SOURCES),
});
export type UpdateConsentInput = z.infer<typeof UpdateConsentInput>;

/**
 * `ensure_guest()`: the first-name step after sign-in. Creates the guest profile from the
 * confirmed phone number if there is none; an existing profile is returned unchanged.
 */
export const EnsureGuestInput = z.strictObject({
  firstName: FirstName,
});
export type EnsureGuestInput = z.infer<typeof EnsureGuestInput>;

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

/**
 * A guest editing their own profile. Omitted keys stay as they are. The email is not here: it
 * changes only through Supabase Auth (`updateUser({ email })`, then the link), which the
 * database copies to the profile.
 */
export const UpdateGuestProfileInput = z.strictObject({
  firstName: text(60).optional(),
  birthday: Birthday.nullable().optional(),
  dietaryPrefs: z
    .array(TagCodeSchema)
    .max(20)
    .refine(uniqueIds, { error: 'Each preference only once.' })
    .optional(),
  locale: z.enum(['en']).optional(),
});
export type UpdateGuestProfileInput = z.infer<typeof UpdateGuestProfileInput>;

/**
 * A reward's code as staff enter it on an Orders screen (`check_reward()`, `redeem_reward()`). It
 * may be typed with a dash or spaces, or in lowercase; it is normalized to the stored form.
 * `minSpendConfirmed`: staff saw that the bill meets the reward's minimum spend.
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
  minSpendConfirmed: z.boolean().default(false),
});
export type RedeemRewardInput = z.infer<typeof RedeemRewardInput>;

/** A guest's account code as staff type or scan it (`find_guest()`), normalized like reward codes. */
export const AccountCodeInput = z
  .string()
  .transform((value) => value.toUpperCase().replace(/[\s-]/g, ''))
  .pipe(AccountCode);

/**
 * A bill staff type for a guest's points (`add_bill()`), before tax and tip. `requestId` is made
 * once per bill, so sending it twice gives points once. `again`: staff saw that this visit has a
 * bill already, and mean another one. `forTable`: the bill is for everyone in the guest's group, so
 * what each of them ordered through Abar comes off it.
 */
export const AddBillInput = z.strictObject({
  code: AccountCodeInput,
  amountCents: z.int().min(1).max(MAX_BILL_CENTS),
  requestId: Uuid,
  again: z.boolean().default(false),
  forTable: z.boolean().default(false),
});
export type AddBillInput = z.infer<typeof AddBillInput>;

/**
 * Getting a reward with points (`claim_points_reward()`). `pointsPrice` is the price the guest saw,
 * so a price that changed is never taken. `requestId` is made once per tap on "Get it" and kept
 * for retries, so the points are taken once.
 */
export const ClaimPointsRewardInput = z.strictObject({
  offerId: Uuid,
  pointsPrice: z.int().min(1).max(MAX_POINTS_PRICE),
  requestId: Uuid,
});
export type ClaimPointsRewardInput = z.infer<typeof ClaimPointsRewardInput>;

/** A reward for points as an owner writes it (`save_points_reward()`). */
export const PointsRewardInput = z.strictObject({
  title: text(MAX_POINTS_REWARD_TITLE_LENGTH),
  details: z.string().trim().max(MAX_POINTS_REWARD_DETAILS_LENGTH),
  pointsPrice: z.int().min(1).max(MAX_POINTS_PRICE),
  /** The bill it can be used on; null for any. */
  minSpendCents: z.int().min(1).max(MAX_POINTS_REWARD_MIN_SPEND_CENTS).nullable(),
  dineInOnly: z.boolean(),
  /** Null for every day. */
  validDays: DaysOfWeek.nullable(),
  expiryDays: z.int().min(1).max(MAX_REWARD_EXPIRY_DAYS),
});
export type PointsRewardInput = z.infer<typeof PointsRewardInput>;

/** The kinds of phone that get push notifications (the `push_platform` enum). */
export const PUSH_PLATFORMS = ['ios', 'android'] as const;

/**
 * `register_push_token()`: saving this phone's Expo push token for the signed-in account
 * (anonymous sessions too). A token saved for another account moves to this one.
 */
export const RegisterPushTokenInput = z.strictObject({
  expoPushToken: ExpoPushToken,
  platform: z.enum(PUSH_PLATFORMS),
  /** The app's version, such as `1.2.0`, at most 40 characters. Blank or left out is null. */
  appVersion: z
    .string()
    .trim()
    .max(40)
    .transform((value) => (value === '' ? null : value))
    .nullable()
    .default(null),
});
export type RegisterPushTokenInput = z.infer<typeof RegisterPushTokenInput>;

/**
 * `unregister_push_token()`: turning push off for this phone, such as on sign-out. Works signed
 * in or not; an unknown token is quietly ignored.
 */
export const UnregisterPushTokenInput = z.strictObject({
  expoPushToken: ExpoPushToken,
});
export type UnregisterPushTokenInput = z.infer<typeof UnregisterPushTokenInput>;

/**
 * `redeem_merge_ticket()`: after an anonymous session, or an account that signed in only with
 * Google, signs in to an account that already existed, that account takes over the session's
 * orders, push tokens and menu chats (and, from a Google-only account, its Google sign-in). The
 * token comes from `create_merge_ticket()`, called while still signed in the first way; it is
 * single use and expires after 10 minutes.
 */
export const RedeemMergeTicketInput = z.strictObject({
  token: MergeTicketToken,
});
export type RedeemMergeTicketInput = z.infer<typeof RedeemMergeTicketInput>;

/**
 * What `redeem_merge_ticket()` returns: how many things moved, how many orders stayed, and
 * whether the ticket's Google sign-in now opens the caller's account (a ticket from a Google-only
 * account; false otherwise). A database from before 0.2.9 leaves `google_linked` out: false.
 */
export const RedeemMergeTicketResult = z.object({
  orders_moved: z.int().min(0),
  /** Orders left behind because the account already has one from the same checkout attempt. */
  orders_skipped: z.int().min(0),
  push_tokens_moved: z.int().min(0),
  chat_sessions_moved: z.int().min(0),
  google_linked: z.boolean().default(false),
});
export type RedeemMergeTicketResult = z.infer<typeof RedeemMergeTicketResult>;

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
  message: text(CHAT_MAX_QUESTION_LENGTH),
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
