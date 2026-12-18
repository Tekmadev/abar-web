import { z } from 'zod';

import {
  ACCOUNT_CODE_LENGTH,
  CODE_ALPHABET,
  ITEM_BADGES,
  MAX_PRICE_CENTS,
  MAX_PRICE_DELTA_CENTS,
  QR_CODE_MAX_LENGTH,
  QR_CODE_MIN_LENGTH,
  REWARD_CODE_LENGTH,
  SLUG_MAX_LENGTH,
  SLUG_MIN_LENGTH,
  TAG_CODES,
  TAG_KINDS,
  TAG_STATUSES,
} from '../constants';
import { isHexColor } from '../theme/contrast';

/** Building blocks for the payload schemas. Each mirrors a database check constraint. */

export const Uuid = z.uuid();

/** A price in integer cents, as stored in `base_price_cents` and `price_cents`. */
export const Cents = z.int().min(0).max(MAX_PRICE_CENTS);

/** A modifier option's price change in cents; may be negative ("no cheese, -$1"). */
export const PriceDeltaCents = z.int().min(-MAX_PRICE_DELTA_CENTS).max(MAX_PRICE_DELTA_CENTS);

export const CurrencyCode = z.string().regex(/^[A-Z]{3}$/);

/** `#RRGGBB` (the database stores colors in this one form). */
export const HexColor = z
  .string()
  .regex(/^#[0-9A-Fa-f]{6}$/)
  .refine(isHexColor);

/** `HH:MM`, 24-hour. Postgres `time` values may arrive as `HH:MM:SS`, which is accepted too. */
export const TimeOfDay = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/);

/** 0 is Sunday, as in Postgres `extract(dow ...)` and JavaScript `Date.getDay()`. */
export const DayOfWeek = z.int().min(0).max(6);

/** A list of days with no repeats. */
export const DaysOfWeek = z
  .array(DayOfWeek)
  .min(1)
  .max(7)
  .refine((days) => new Set(days).size === days.length, { error: 'Days must not repeat.' });

/** A timestamp as Postgres sends it in JSON (`2026-12-11T15:20:00.123456+00:00`). */
export const Timestamp = z.iso.datetime({ offset: true });

/** Restaurant slug: lowercase words joined by single hyphens, as in `/r/bella-casa`. */
export const Slug = z
  .string()
  .min(SLUG_MIN_LENGTH)
  .max(SLUG_MAX_LENGTH)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);

export const E164Phone = z.string().regex(/^\+[1-9]\d{7,14}$/);

export const HttpsUrl = z.url({ protocol: /^https$/ }).max(500);

/** An IANA time zone name such as `America/Toronto`. The database checks it exists. */
export const TimeZoneName = z
  .string()
  .max(64)
  .regex(/^[A-Za-z_]+(\/[A-Za-z0-9_+-]+)*$/);

export const TagCodeSchema = z.enum(TAG_CODES);
export const TagKindSchema = z.enum(TAG_KINDS);
export const TagStatusSchema = z.enum(TAG_STATUSES);
export const ItemBadgeSchema = z.enum(ITEM_BADGES);

/** A reward code as stored: 6 characters from the code alphabet, no separator. */
export const RewardCode = z
  .string()
  .length(REWARD_CODE_LENGTH)
  .regex(new RegExp(`^[${CODE_ALPHABET}]+$`));

/** A guest's account code as stored: 8 characters from the code alphabet, no separator. */
export const AccountCode = z
  .string()
  .length(ACCOUNT_CODE_LENGTH)
  .regex(new RegExp(`^[${CODE_ALPHABET}]+$`));

/** A table QR code as used in `abar.food/q/<code>`. */
export const QrCode = z
  .string()
  .min(QR_CODE_MIN_LENGTH)
  .max(QR_CODE_MAX_LENGTH)
  .regex(new RegExp(`^[${CODE_ALPHABET}]+$`));

/**
 * An Expo push token as `push_tokens.expo_push_token` and the push token functions accept it,
 * such as `ExponentPushToken[...]`, at most 200 characters.
 */
export const ExpoPushToken = z
  .string()
  .max(200)
  .regex(/^Expo(nent)?PushToken\[[A-Za-z0-9_-]{8,}\]$/);

/**
 * A first name as `ensure_guest()` takes it: trimmed, 1 to 60 characters, and no control
 * characters such as line breaks. Characters are counted as Postgres `length()` counts them,
 * in Unicode code points (not UTF-16 units), so a simple emoji is one character.
 */
export const FirstName = z
  .string()
  .trim()
  .min(1)
  .refine((value) => Array.from(value).length <= 60, { error: 'At most 60 characters.' })
  // Postgres `[[:cntrl:]]`; the line and paragraph separators count as control characters in
  // some database locales, so they are refused here too.
  .refine((value) => !/[\p{Cc}\u2028\u2029]/u.test(value), {
    error: 'No line breaks or control characters.',
  });

/**
 * A merge ticket token: what `create_merge_ticket()` returns and `redeem_merge_ticket()` takes.
 * 64 lowercase hex characters.
 */
export const MergeTicketToken = z.string().regex(/^[0-9a-f]{64}$/);

/** Free text a person typed: trimmed, and never empty once trimmed. */
export function text(max: number) {
  return z.string().trim().min(1).max(max);
}

/** Optional free text: blank becomes `undefined`. */
export function optionalText(max: number) {
  return z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z.string().trim().max(max).optional(),
  );
}
