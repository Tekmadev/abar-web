import { z } from 'zod';

import { MAX_REWARD_EXPIRY_DAYS } from '../constants';
import { CONTRAST_AA_TEXT, contrastRatio } from '../theme/contrast';
import { colors } from '../tokens/colors';
import {
  Cents,
  CurrencyCode,
  DayOfWeek,
  DaysOfWeek,
  HexColor,
  HttpsUrl,
  Slug,
  TimeOfDay,
  Timestamp,
  TimeZoneName,
  Uuid,
} from './common';

export const RESTAURANT_STATUSES = ['draft', 'live', 'paused'] as const;
/** What a QR code is printed for: a table, the counter, or a flyer (`public.qr_kind`). */
export const QR_CODE_KINDS = ['table', 'counter', 'flyer'] as const;
export const ORDERING_MODES = ['abar_screen', 'abar_screen_printer', 'loyalty_only'] as const;
export const POS_PROVIDERS = [
  'square',
  'toast',
  'clover',
  'lightspeed',
  'touchbistro',
  'moneris',
  'other',
  'none',
] as const;

/** How the theme was chosen: Abar's default, a preset the owner picked, a hex they typed, or the AI. */
export const THEME_SOURCES = ['default', 'owner_pick', 'owner_hex', 'logo_ai'] as const;

/** The five theme colors; the keys match `THEME_COLOR_KEYS` in the tokens. */
export const ThemeColorsSchema = z.strictObject({
  primary: HexColor,
  onPrimary: HexColor,
  primarySoft: HexColor,
  headerBg: HexColor,
  onHeader: HexColor,
});

/**
 * `restaurants.theme`. The five colors a restaurant may change (design brief 5.3). Text on
 * every themed surface must reach WCAG AA (4.5:1), checked here so a bad theme can never
 * be saved, whoever proposed it.
 */
export const RestaurantTheme = z
  .strictObject({
    colors: ThemeColorsSchema,
    source: z.enum(THEME_SOURCES),
  })
  .superRefine((theme, ctx) => {
    const pairs = [
      ['onPrimary', theme.colors.onPrimary, theme.colors.primary],
      ['onHeader', theme.colors.onHeader, theme.colors.headerBg],
      ['primarySoft', colors.ink, theme.colors.primarySoft],
    ] as const;
    for (const [key, foreground, background] of pairs) {
      if (contrastRatio(foreground, background) < CONTRAST_AA_TEXT) {
        ctx.addIssue({
          code: 'custom',
          path: ['colors', key],
          message: `Text contrast is below ${String(CONTRAST_AA_TEXT)}:1.`,
        });
      }
    }
  });
export type RestaurantTheme = z.infer<typeof RestaurantTheme>;

/**
 * `restaurants.hours`: when the restaurant is open, in its own time zone. A `close` earlier
 * than `open` means it closes after midnight. A day may have up to three periods.
 */
export const OpeningHours = z
  .array(
    z
      .strictObject({ day: DayOfWeek, open: TimeOfDay, close: TimeOfDay })
      .refine((period) => period.open !== period.close, {
        error: 'Opening and closing times must differ.',
      }),
  )
  .max(21)
  .refine(
    (periods) => {
      const perDay = new Map<number, number>();
      for (const { day } of periods) perDay.set(day, (perDay.get(day) ?? 0) + 1);
      return [...perDay.values()].every((count) => count <= 3);
    },
    { error: 'At most three opening periods a day.' },
  );
export type OpeningHours = z.infer<typeof OpeningHours>;

/** `restaurants.settings`. Every key is optional; missing keys use the defaults in `constants`. */
export const RestaurantSettings = z.strictObject({
  quietHours: z.strictObject({ start: TimeOfDay, end: TimeOfDay }).optional(),
  defaultExpiryDays: z.int().min(1).max(MAX_REWARD_EXPIRY_DAYS).optional(),
  frequencyCapDays: z.int().min(1).max(30).optional(),
  pointsPerVisit: z.int().min(0).max(100).optional(),
});
export type RestaurantSettings = z.infer<typeof RestaurantSettings>;

/** The welcome offer shown on the public profile, when the restaurant has an active one. */
export const WelcomeOffer = z.object({
  id: Uuid,
  title: z.string(),
  reward_description: z.string(),
  min_spend_cents: Cents.nullable(),
  dine_in_only: z.boolean(),
  valid_days: DaysOfWeek.nullable(),
  valid_start_time: TimeOfDay.nullable(),
  valid_end_time: TimeOfDay.nullable(),
  expiry_days: z.int().min(1).max(MAX_REWARD_EXPIRY_DAYS),
});
export type WelcomeOffer = z.infer<typeof WelcomeOffer>;

/** One row of `get_restaurant_profile(slug)`: what anyone may see about a restaurant. */
export const RestaurantProfile = z.object({
  id: Uuid,
  slug: Slug,
  name: z.string(),
  status: z.enum(RESTAURANT_STATUSES),
  cuisine: z.string().nullable(),
  logo_path: z.string().nullable(),
  theme: RestaurantTheme.nullable(),
  hours: OpeningHours,
  timezone: TimeZoneName,
  city: z.string().nullable(),
  region: z.string().nullable(),
  ordering_mode: z.enum(ORDERING_MODES),
  external_order_url: HttpsUrl.nullable(),
  google_review_url: HttpsUrl.nullable(),
  currency: CurrencyCode,
  welcome_offer: WelcomeOffer.nullable(),
});
export type RestaurantProfile = z.infer<typeof RestaurantProfile>;

/**
 * The row `resolve_qr_code(code)` returns for a code it finds: the restaurant to open and, for a
 * table's code, the table. Counter and flyer codes have no table.
 */
export const ResolvedQrCode = z.object({
  restaurant_slug: Slug,
  restaurant_name: z.string(),
  table_id: Uuid.nullable(),
  table_label: z.string().nullable(),
  kind: z.enum(QR_CODE_KINDS),
});
export type ResolvedQrCode = z.infer<typeof ResolvedQrCode>;

/** One row of `get_my_restaurants()`: a restaurant on the signed-in diner's Home. */
export const MyRestaurant = z.object({
  slug: Slug,
  name: z.string(),
  logo_path: z.string().nullable(),
  theme: RestaurantTheme.nullable(),
  status: z.enum(RESTAURANT_STATUSES),
  visit_count: z.int().min(0),
  last_visit_at: Timestamp.nullable(),
  points_balance: z.int().min(0),
});
export type MyRestaurant = z.infer<typeof MyRestaurant>;
