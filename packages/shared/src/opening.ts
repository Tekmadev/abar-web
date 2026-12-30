/**
 * Codes and limits of opening a restaurant: its tables and their QR codes, and the welcome gift.
 * Checked against the database by `src/db/schema-sync.test.ts`. An entry of its own, like
 * `menu-limits.ts`, because only staff pages need it.
 */

/** What a restaurant can still need before it opens (`private.opening_needs()`). */
export const OPENING_NEEDS = ['details', 'menu'] as const;
export type OpeningNeed = (typeof OPENING_NEEDS)[number];

/** Tables with a code at one restaurant (`private.max_tables()`). */
export const MAX_TABLES = 200;

/** What the gift is, in a few words: it goes on the printed sheet, under the code. */
export const MAX_GIFT_LENGTH = 120;
export const MAX_GIFT_MIN_SPEND_CENTS = 500_000;
export const DEFAULT_GIFT_EXPIRY_DAYS = 14;

/** After how many days without a visit a guest gets the win-back gift (`save_winback_gift()`). */
export const WINBACK_DAYS = { min: 7, max: 365, suggested: 30 } as const;
