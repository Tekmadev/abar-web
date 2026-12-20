/**
 * Codes and limits shared by the database, the web app, the React Native app and Edge
 * Functions. The database enforces the same values with check constraints and enums;
 * `src/db/schema-sync.test.ts` fails when the two drift apart.
 */

/** Allergen tags. Covers Health Canada's priority food allergens, plus wheat and gluten separately. */
export const ALLERGEN_CODES = [
  'gluten',
  'wheat',
  'dairy',
  'egg',
  'peanut',
  'tree_nut',
  'sesame',
  'soy',
  'fish',
  'shellfish',
  'mustard',
  'sulphites',
] as const;
export type AllergenCode = (typeof ALLERGEN_CODES)[number];

/** Diet tags a diner can filter by. */
export const DIET_CODES = [
  'vegetarian',
  'vegan',
  'gluten_free',
  'dairy_free',
  'halal',
  'kosher',
] as const;
export type DietCode = (typeof DIET_CODES)[number];

export const OTHER_TAG_CODES = ['spicy'] as const;

/** Every tag code, in display order. Labels live under `tags.<code>` in the copy. */
export const TAG_CODES = [...ALLERGEN_CODES, ...DIET_CODES, ...OTHER_TAG_CODES] as const;
export type TagCode = (typeof TAG_CODES)[number];

export const TAG_KINDS = ['allergen', 'diet', 'other'] as const;
export type TagKind = (typeof TAG_KINDS)[number];

/** How an item relates to a tag. Unconfirmed allergen data is always shown as `ask_staff`. */
export const TAG_STATUSES = ['contains', 'may_contain', 'free_of', 'ask_staff'] as const;
export type TagStatus = (typeof TAG_STATUSES)[number];

export function isTagCode(value: string): value is TagCode {
  return (TAG_CODES as readonly string[]).includes(value);
}

export function tagKind(code: TagCode): TagKind {
  if ((ALLERGEN_CODES as readonly string[]).includes(code)) return 'allergen';
  if ((DIET_CODES as readonly string[]).includes(code)) return 'diet';
  return 'other';
}

/** Badges an owner can put on a menu item. */
export const ITEM_BADGES = [
  'popular',
  'chef_pick',
  'new',
  'spicy_level_1',
  'spicy_level_2',
  'spicy_level_3',
] as const;
export type ItemBadge = (typeof ITEM_BADGES)[number];
export const MAX_BADGES_PER_ITEM = 6;

/** What a restaurant's menus hold at most (`private.menu_limits()`). */
export const MAX_MENUS = 10;
export const MAX_MENU_SECTIONS = 50;
export const MAX_MENU_DISHES = 500;
/** Groups of options ("Choose a sauce") on one menu, and the most of them on one dish. */
export const MAX_MENU_CHOICES = 100;
export const MAX_CHOICES_PER_DISH = 10;
export const MAX_OPTIONS_PER_CHOICE = 50;
export const MAX_SIZES_PER_DISH = 20;

/**
 * Why a dish read from a file needs a look before publishing: the part of it that was hard to read,
 * or `twice` when the menu has it twice (`menu_items.review_reasons`).
 */
export const REVIEW_REASONS = [
  'name',
  'description',
  'price',
  'sizes',
  'choices',
  'tags',
  'twice',
] as const;
export type ReviewReason = (typeof REVIEW_REASONS)[number];

/** One import (`start_menu_import()`): its files, and the menus they can become. */
export const MAX_IMPORT_FILES = 10;
export const MAX_IMPORT_FILE_BYTES = 25 * 1024 * 1024;
/** Pages of its PDFs and photos, together. */
export const MAX_IMPORT_PAGES = 40;
export const MAX_IMPORTED_MENUS = 5;
export const MAX_IMPORTS_PER_DAY = 10;

/** What an owner can import a menu from. Each is also the ending of the file in storage. */
export const MENU_IMPORT_FILE_TYPES = ['pdf', 'jpg', 'png', 'webp', 'heic', 'csv', 'xlsx'] as const;
export type MenuImportFileType = (typeof MENU_IMPORT_FILE_TYPES)[number];

/** What the storage bucket takes, by kind of file. */
export const MENU_IMPORT_MEDIA_TYPES = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  heic: 'image/heic',
  csv: 'text/csv',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
} as const satisfies Record<MenuImportFileType, string>;

/**
 * Reward and QR codes: Crockford base32 without the characters people misread
 * (no 0, 1, I, L, O, U). 30 characters.
 */
export const CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTVWXYZ';
export const REWARD_CODE_LENGTH = 6;
/** A guest's account code, which staff scan to give points for a bill. */
export const ACCOUNT_CODE_LENGTH = 8;
/** Table QR codes are 8 characters; the database accepts 6 to 12 for future kinds. */
export const QR_CODE_LENGTH = 8;
export const QR_CODE_MIN_LENGTH = 6;
export const QR_CODE_MAX_LENGTH = 12;

/** Money is integer cents everywhere. */
export const MAX_PRICE_CENTS = 10_000_000;
export const MAX_PRICE_DELTA_CENTS = 1_000_000;
export const MAX_SUBTOTAL_CENTS = 100_000_000;

/** Order limits. */
export const MAX_ITEM_QUANTITY = 99;
export const MAX_CART_LINES = 50;
export const MAX_OPTIONS_PER_LINE = 50;
export const MAX_ORDER_NOTES_LENGTH = 500;
export const MAX_ITEM_NOTES_LENGTH = 200;
export const MAX_CANCEL_REASON_LENGTH = 200;
/** A table's label, as on `dining_tables.label` ("12", "Patio 3"). */
export const MAX_TABLE_LABEL_LENGTH = 30;
/** `place_order()` takes at most this many orders per account in this many minutes. */
export const ORDER_RATE_LIMIT = { orders: 5, minutes: 10 } as const;

/** Group orders (docs/GROUP_ORDERING.md). A round has at most MAX_CART_LINES dishes. */
export const MAX_GROUP_PEOPLE = 20;
/** The code in the host's link: long enough that nobody guesses one. */
export const GROUP_CODE_LENGTH = 16;
/** A group ends this long after its last change. */
export const GROUP_IDLE_HOURS = 4;
/** How long the host has to check the order before others can change it again. */
export const GROUP_LOCK_MINUTES = 3;
/** Time between two nudges, and between two times asking to join the same group. */
export const GROUP_NUDGE_WAIT_SECONDS = 30;
export const GROUP_ASK_WAIT_SECONDS = 60;
/** An Orders screen's name ("Kitchen", "Bar"), as on `devices.label`. */
export const MAX_DEVICE_LABEL_LENGTH = 60;
/** How long a code from `start_device_pairing()` works. */
export const DEVICE_PAIRING_MINUTES = 10;
/** How many of today's done orders `get_orders_board()` lists (it counts them all). */
export const MAX_DONE_ORDERS_ON_BOARD = 100;

/** Offers and rewards. */
export const DEFAULT_REWARD_EXPIRY_DAYS = 14;
export const MAX_REWARD_EXPIRY_DAYS = 365;

/**
 * Rewards guests buy with points. The form for a new one starts at these; each restaurant sets its
 * own price (Shajeed, 2026-12-18). The limits are the database's (`save_points_reward`).
 */
export const DEFAULT_POINTS_PRICE = 1000;
export const DEFAULT_POINTS_REWARD_EXPIRY_DAYS = 30;
export const MAX_POINTS_PRICE = 100_000;
/** Rewards for points on offer at one restaurant. */
export const MAX_POINTS_REWARDS = 20;
export const MAX_POINTS_REWARD_TITLE_LENGTH = 80;
export const MAX_POINTS_REWARD_DETAILS_LENGTH = 300;
export const MAX_POINTS_REWARD_MIN_SPEND_CENTS = 500_000;

/**
 * Staff PINs and redeeming on an Orders screen. The database enforces the same numbers
 * (docs/DATA_MODEL.md, "Staff and redeeming").
 */
export const STAFF_PIN_MIN_LENGTH = 4;
export const STAFF_PIN_MAX_LENGTH = 6;
export const MAX_STAFF_NAME_LENGTH = 60;
/** People with a PIN at one restaurant. */
export const MAX_STAFF = 50;
/** A redeem screen locks itself this long after the last use. */
export const STAFF_UNLOCK_MINUTES = 5;
/** Wrong PINs on one screen before it waits. */
export const PIN_LIMIT = { tries: 5, minutes: 15 } as const;
/** Unknown reward and account codes on one screen, together, before it waits. */
export const REWARD_CODE_LIMIT = { tries: 10, minutes: 10 } as const;
/** How many of today's redemptions the redeem screen lists. */
export const MAX_TODAYS_REDEMPTIONS = 5;
/** How much redemption activity the owner's staff page lists. */
export const MAX_STAFF_ACTIVITY = 50;
/** `restaurants.settings.centsPerPoint` when a restaurant has not set it: 10 points per dollar. */
export const DEFAULT_CENTS_PER_POINT = 10;
/** The largest bill staff can type for a guest's points: $5,000. */
export const MAX_BILL_CENTS = 500_000;
/** How long staff can take a bill back. */
export const BILL_UNDO_MINUTES = 10;
/** The most points one order or bill earns (one line of `points_ledger`). */
export const MAX_POINTS_PER_SPEND = 100_000;

/** Messaging (build plan section 10). */
export const DEFAULT_QUIET_HOURS = { start: '21:00', end: '09:00' } as const;
export const DEFAULT_FREQUENCY_CAP_DAYS = 3;

/** AI menu chat (build plan section 9). */
export const CHAT_MAX_MESSAGES_PER_SESSION = 20;
export const CHAT_MAX_MESSAGES_PER_GUEST_PER_DAY = 60;
export const CHAT_LOG_RETENTION_DAYS = 90;
export const CHAT_MAX_QUESTION_LENGTH = 500;
/** Questions without an account, from one address: many guests can share a restaurant's Wi-Fi. */
export const CHAT_MAX_MESSAGES_PER_ADDRESS = { per10Minutes: 40, perDay: 400 } as const;
/** What one restaurant's chat can cost in a day, whoever asks. */
export const CHAT_MAX_MESSAGES_PER_RESTAURANT_PER_DAY = 2000;

/** Restaurant names and slugs. */
export const SLUG_MIN_LENGTH = 2;
export const SLUG_MAX_LENGTH = 60;
export const MAX_RESTAURANT_NAME_LENGTH = 120;
/** Restaurants an owner can have that are not live yet: more are left over, not being set up. */
export const MAX_DRAFT_RESTAURANTS = 3;
export const MAX_CUISINE_LENGTH = 60;
export const MAX_ADDRESS_LENGTH = 200;
export const MAX_CITY_LENGTH = 100;
/** Opening periods in one day: lunch, dinner and one more. */
export const MAX_PERIODS_A_DAY = 3;

/** Canada's provinces and territories, as `restaurants.region` holds them. */
export const CANADIAN_REGIONS = [
  'AB',
  'BC',
  'MB',
  'NB',
  'NL',
  'NS',
  'NT',
  'NU',
  'ON',
  'PE',
  'QC',
  'SK',
  'YT',
] as const;
export type CanadianRegion = (typeof CANADIAN_REGIONS)[number];

/** The time zones an owner picks from, east to west. */
export const CANADIAN_TIME_ZONES = [
  'America/St_Johns',
  'America/Halifax',
  'America/Toronto',
  'America/Winnipeg',
  'America/Regina',
  'America/Edmonton',
  'America/Whitehorse',
  'America/Vancouver',
] as const;
export type CanadianTimeZone = (typeof CANADIAN_TIME_ZONES)[number];

/** Where most of each province or territory keeps its time: what its owners start from. */
export const REGION_TIME_ZONES: Readonly<Record<CanadianRegion, CanadianTimeZone>> = {
  AB: 'America/Edmonton',
  BC: 'America/Vancouver',
  MB: 'America/Winnipeg',
  NB: 'America/Halifax',
  NL: 'America/St_Johns',
  NS: 'America/Halifax',
  NT: 'America/Edmonton',
  NU: 'America/Toronto',
  ON: 'America/Toronto',
  PE: 'America/Halifax',
  QC: 'America/Toronto',
  SK: 'America/Regina',
  YT: 'America/Whitehorse',
};

/**
 * Phone sign-in: seconds before a new code can be sent to the same number. The app's resend
 * countdown uses it. Supabase Auth enforces it as `auth.sms.max_frequency` in
 * `supabase/config.jsonc` (and the same setting on hosted projects); change both together.
 */
export const SMS_RESEND_WAIT_SECONDS = 60;

/**
 * Each language's name in that language, for the app's language picker. Data, not copy: a
 * language's own name stays the same whatever language the app is in. It can name languages
 * that are not offered yet; `LOCALES` (in the copy) lists the ones that are.
 */
export const LOCALE_NAMES = {
  en: 'English',
  fr: 'Français',
} as const;

/**
 * Restaurant pre-sign-up (the lead form on the opening-soon page). The database checks the
 * same limits on `restaurant_leads` and `RestaurantLeadInput` validates them.
 */
export const LEAD_LOCALES = ['en', 'fr'] as const;
export type LeadLocale = (typeof LEAD_LOCALES)[number];
export const LEAD_LIMITS = {
  restaurantName: 120,
  contactName: 120,
  email: 254,
  city: 80,
} as const;
