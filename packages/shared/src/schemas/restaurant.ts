import { z } from 'zod';

import { MAX_PERIODS_A_DAY, MAX_REWARD_EXPIRY_DAYS } from '../constants';
import { CONTRAST_AA_TEXT, contrastRatio } from '../theme/contrast';
import { type PageColorIssue, pageColorIssues } from '../theme/page';
import { colors } from '../tokens/colors';
import { PAGE_SCHEMES } from '../tokens/page';
import { defaultTheme } from '../tokens/themes';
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

function pageIssueMessage(issue: PageColorIssue): string {
  return `${issue.color} on ${issue.on} is ${issue.ratio.toFixed(2)}:1, below ${String(issue.minimum)}:1.`;
}

/**
 * `restaurants.page_theme`: the colors of the restaurant's whole page (design brief 5.3, changed
 * by Shajeed on 2026-12-14). Null means Abar's light page. A column of its own, not part of
 * `theme`, because app builds that read `theme` strictly would refuse an unknown key.
 * Checked for contrast on its own here; `RestaurantAppearance` also checks the theme's primary.
 */
export const PageTheme = z
  .strictObject({
    scheme: z.enum(PAGE_SCHEMES),
    bg: HexColor,
    surface: HexColor,
    sunken: HexColor,
    ink: HexColor,
    muted: HexColor,
    line: HexColor,
    primarySoft: HexColor,
  })
  .superRefine((page, ctx) => {
    for (const issue of pageColorIssues(page)) {
      ctx.addIssue({ code: 'custom', path: [issue.key], message: pageIssueMessage(issue) });
    }
  });
export type PageTheme = z.infer<typeof PageTheme>;

/**
 * A restaurant's theme and page colors together, as server code saves them: both checked, and
 * the theme's primary at least 3:1 on the page's bg and surface. A missing theme is Abar's
 * default theme.
 */
export const RestaurantAppearance = z
  .strictObject({
    theme: RestaurantTheme.nullable(),
    page_theme: PageTheme.nullable(),
  })
  .superRefine(({ theme, page_theme }, ctx) => {
    if (!page_theme) return;
    const primary = (theme?.colors ?? defaultTheme).primary;
    for (const issue of pageColorIssues(page_theme, primary)) {
      if (issue.color === 'primary') {
        ctx.addIssue({
          code: 'custom',
          path: ['page_theme', issue.key],
          message: pageIssueMessage(issue),
        });
      }
    }
  });
export type RestaurantAppearance = z.infer<typeof RestaurantAppearance>;

/**
 * `page_theme` as diners read it: one the app cannot read becomes null (Abar's light page)
 * instead of hiding the whole restaurant. Draw the page with `restaurantPageColors`.
 */
export const ReadPageTheme = PageTheme.nullable().catch(null);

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
      return [...perDay.values()].every((count) => count <= MAX_PERIODS_A_DAY);
    },
    { error: 'At most three opening periods a day.' },
  );
export type OpeningHours = z.infer<typeof OpeningHours>;

/** `restaurants.settings`. Every key is optional; missing keys use the defaults in `constants`. */
export const RestaurantSettings = z.strictObject({
  quietHours: z.strictObject({ start: TimeOfDay, end: TimeOfDay }).optional(),
  defaultExpiryDays: z.int().min(1).max(MAX_REWARD_EXPIRY_DAYS).optional(),
  frequencyCapDays: z.int().min(1).max(30).optional(),
  /** What a guest spends, before tax and tip, to earn one point; 0 gives no points. */
  centsPerPoint: z.int().min(0).max(100_000).optional(),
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
  page_theme: ReadPageTheme,
  hours: OpeningHours,
  timezone: TimeZoneName,
  city: z.string().nullable(),
  region: z.string().nullable(),
  ordering_mode: z.enum(ORDERING_MODES),
  external_order_url: HttpsUrl.nullable(),
  google_review_url: HttpsUrl.nullable(),
  currency: CurrencyCode,
  welcome_offer: WelcomeOffer.nullable(),
  /**
   * Whether guests may ask about the menu now: the restaurant is live, its plan has the menu chat,
   * and Abar has it switched on. Show "Ask about the menu" only while it is true. A database from
   * before the switch (20270102090000) has no such column, which reads as off.
   */
  menu_chat: z.boolean().default(false),
  /**
   * The restaurant says that its whole menu is halal: its own word, never shown as if Abar had
   * checked it (docs/DATA_MODEL.md, "A halal restaurant"). A database from before 20270114090000
   * has neither of the two.
   */
  whole_menu_halal: z.boolean().default(false),
  /** Who certified its food, if the restaurant told. Null whenever `whole_menu_halal` is false. */
  halal_certified_by: z.string().nullable().default(null),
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
  page_theme: ReadPageTheme,
  status: z.enum(RESTAURANT_STATUSES),
  visit_count: z.int().min(0),
  last_visit_at: Timestamp.nullable(),
  points_balance: z.int().min(0),
});
export type MyRestaurant = z.infer<typeof MyRestaurant>;

/**
 * Most restaurants an account keeps as recently opened, and so the most
 * `get_my_recent_restaurants(p_limit)` returns (default 3).
 */
export const MAX_RECENT_RESTAURANTS = 10;

/**
 * One row of `get_my_recent_restaurants()`: a restaurant the account opened lately, for the
 * app's Scan tab. Any account, anonymous sessions too. Opening is not joining, so there are no
 * visits or points here (`MyRestaurant` has those for the restaurants the diner joined).
 */
export const MyRecentRestaurant = z.object({
  slug: Slug,
  name: z.string(),
  logo_path: z.string().nullable(),
  theme: RestaurantTheme.nullable(),
  page_theme: ReadPageTheme,
  status: z.enum(RESTAURANT_STATUSES),
  last_opened_at: Timestamp,
});
export type MyRecentRestaurant = z.infer<typeof MyRecentRestaurant>;
