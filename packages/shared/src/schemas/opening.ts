import { z } from 'zod';

import {
  MAX_REWARD_EXPIRY_DAYS,
  MAX_TABLE_LABEL_LENGTH,
  QR_CODE_MAX_LENGTH,
  QR_CODE_MIN_LENGTH,
} from '../constants';
import {
  MAX_GIFT_LENGTH,
  MAX_GIFT_MIN_SPEND_CENTS,
  MAX_TABLES,
  OPENING_NEEDS,
  WINBACK_DAYS,
} from '../opening';
import { Timestamp, Uuid } from './common';

/**
 * Opening a restaurant (docs/DATA_MODEL.md, "Opening a restaurant"): what it still needs, its
 * welcome gift, and its tables with their QR codes.
 */

const tidy = (max: number) =>
  z
    .string()
    .transform((text) => text.replace(/\s+/g, ' ').trim())
    .pipe(z.string().min(1).max(max));

/** A table's name as its owner types it ("12", "Patio 3"). */
export const TableLabel = tidy(MAX_TABLE_LABEL_LENGTH);

/** The names of the tables to add (`add_tables()`). */
export const TableLabels = z.array(TableLabel).min(1).max(MAX_TABLES);

const PrintedCode = z.string().min(QR_CODE_MIN_LENGTH).max(QR_CODE_MAX_LENGTH);

export const RestaurantTable = z.object({
  id: Uuid,
  label: z.string(),
  /** Null for a table made by hand in the database, until tables are next added. */
  code: PrintedCode.nullable(),
  scan_count: z.int().min(0),
});
export type RestaurantTable = z.infer<typeof RestaurantTable>;

/** The gift a first-time guest gets, as its owner reads it. */
export const WelcomeGift = z.object({
  id: Uuid,
  title: z.string(),
  description: z.string(),
  min_spend_cents: z.int().min(0).nullable(),
  dine_in_only: z.boolean(),
  expiry_days: z.int().min(1),
});
export type WelcomeGift = z.infer<typeof WelcomeGift>;

/** `get_opening()`'s answer. */
export const RestaurantOpening = z.object({
  status: z.enum(['draft', 'live', 'paused']),
  opened_at: Timestamp.nullable(),
  currency: z.string().length(3),
  /**
   * Whether guests order through Abar, which the cards say. A database from before 20270109090000
   * has no such key.
   */
  takes_orders: z.boolean().default(true),
  needs: z.array(z.enum(OPENING_NEEDS)),
  has_draft_menu: z.boolean(),
  gift: WelcomeGift.nullable(),
  tables: z.array(RestaurantTable),
  /** The code for the whole restaurant: its counter or its door. */
  counter: z.object({ code: PrintedCode, scan_count: z.int().min(0) }).nullable(),
});
export type RestaurantOpening = z.infer<typeof RestaurantOpening>;

/** The gift as its owner fills it in (`save_welcome_gift()`). */
export const WelcomeGiftInput = z.strictObject({
  description: tidy(MAX_GIFT_LENGTH),
  min_spend_cents: z.int().min(1).max(MAX_GIFT_MIN_SPEND_CENTS).nullable(),
  dine_in_only: z.boolean(),
  expiry_days: z.int().min(1).max(MAX_REWARD_EXPIRY_DAYS),
});
export type WelcomeGiftInput = z.infer<typeof WelcomeGiftInput>;

/** The gift for guests who stopped coming, as its owner reads it. */
export const WinbackGift = WelcomeGift.extend({
  /** Guests get it after this many days without a visit. */
  days_since_visit: z.int().min(1),
});
export type WinbackGift = z.infer<typeof WinbackGift>;

/** The same gift as its owner fills it in (`save_winback_gift()`). */
export const WinbackGiftInput = WelcomeGiftInput.extend({
  days_since_visit: z.int().min(WINBACK_DAYS.min).max(WINBACK_DAYS.max),
});
export type WinbackGiftInput = z.infer<typeof WinbackGiftInput>;

/** Why a change to the tables, the gift or the status was refused. */
export const OPENING_ERRORS = [
  'not_found',
  'name_taken',
  'too_many',
  'owner_only',
  'not_ready',
] as const;
export type OpeningError = (typeof OPENING_ERRORS)[number];

/** The answer of every function that changes one of these. */
export const OpeningResult = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true), opening: RestaurantOpening }),
  z.object({
    ok: z.literal(false),
    error: z.enum(OPENING_ERRORS),
    needs: z.array(z.enum(OPENING_NEEDS)).optional(),
  }),
]);
export type OpeningResult = z.infer<typeof OpeningResult>;
