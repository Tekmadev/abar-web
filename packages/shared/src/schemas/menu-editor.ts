import { z } from 'zod';

import { MAX_BADGES_PER_ITEM, TAG_CODES } from '../constants';
import {
  MAX_CHOICES_PER_DISH,
  MAX_MENU_CHOICES,
  MAX_MENU_DISHES,
  MAX_MENU_SECTIONS,
  MAX_MENUS,
  MAX_OPTIONS_PER_CHOICE,
  MAX_SIZES_PER_DISH,
  REVIEW_REASONS,
} from '../menu-limits';
import {
  Cents,
  DaysOfWeek,
  ItemBadgeSchema,
  PriceDeltaCents,
  TagCodeSchema,
  TagKindSchema,
  TagStatusSchema,
  TimeOfDay,
  Timestamp,
  Uuid,
} from './common';
import { MenuItemExtras, MenuModifierOption, MenuVariant } from './menu';

/**
 * The menu as its owner edits it (docs/DATA_MODEL.md, "Editing and publishing a menu"). Guests
 * read `PublishedMenu`; this is the draft behind it, with what guests never see: the allergens
 * nobody confirmed yet and the dishes that still need a look.
 *
 * A "choice" is a group of options on a dish ("Choose a sauce"), `modifier_groups` in the
 * database. One choice can be on many dishes.
 */

/** Text as its owner typed it, with the spaces tidied. */
const tidy = (max: number) =>
  z
    .string()
    .transform((text) => text.replace(/\s+/g, ' ').trim())
    .pipe(z.string().min(1).max(max));

/** Longer text, which keeps its line breaks. Nothing typed is null. */
const longText = (max: number) =>
  z
    .string()
    .nullable()
    .transform((text) => {
      const trimmed = text?.trim() ?? '';
      return trimmed === '' ? null : trimmed;
    })
    .pipe(z.string().max(max).nullable());

const unique = (list: readonly string[]) => new Set(list).size === list.length;

// What the editor reads

/** A diet or allergen tag on a draft's dish. `confirmed` is false until the owner agrees. */
export const DraftDishTag = z.object({
  code: TagCodeSchema,
  kind: TagKindSchema,
  status: TagStatusSchema,
  source: z.enum(['ai', 'owner']),
  confirmed: z.boolean(),
});
export type DraftDishTag = z.infer<typeof DraftDishTag>;

export const ReviewReasonSchema = z.enum(REVIEW_REASONS);

export const DraftDish = z.object({
  id: Uuid,
  /** The same dish on the live menu; null for one guests have not seen yet. */
  live_item_id: Uuid.nullable(),
  name: z.string(),
  description: z.string().nullable(),
  /** Null when the price comes from the sizes, or is not there yet. */
  base_price_cents: Cents.nullable(),
  photo_path: z.string().nullable(),
  /** These two are the live menu's, and change there at once. */
  is_available: z.boolean(),
  sold_out_until: Timestamp.nullable(),
  badges: z.array(ItemBadgeSchema).max(MAX_BADGES_PER_ITEM),
  extras: MenuItemExtras,
  /** Read from a file by the AI and not looked at yet. The menu cannot be published until it is. */
  needs_review: z.boolean(),
  /** What to look at, while it needs a look. Empty for a reason this version does not know. */
  review_reasons: z.array(ReviewReasonSchema).catch([]),
  /** 0 to 1: how sure the AI was. Null for a dish a person typed. */
  ai_confidence: z.number().min(0).max(1).nullable(),
  variants: z.array(MenuVariant),
  /** `DraftMenu.choices`, in the order guests see them. */
  choice_ids: z.array(Uuid),
  tags: z.array(DraftDishTag),
});
export type DraftDish = z.infer<typeof DraftDish>;

export const DraftSection = z.object({
  id: Uuid,
  name: z.string(),
  description: z.string().nullable(),
  /** One of the restaurant's `availability_windows`; null when it is always served. */
  availability_id: Uuid.nullable(),
  items: z.array(DraftDish),
});
export type DraftSection = z.infer<typeof DraftSection>;

export const DraftChoice = z.object({
  id: Uuid,
  name: z.string(),
  min_select: z.int().min(0),
  /** Null means no upper limit. */
  max_select: z.int().min(1).nullable(),
  free_quantity: z.int().min(0),
  options: z.array(MenuModifierOption),
});
export type DraftChoice = z.infer<typeof DraftChoice>;

/** `get_draft_menu()`'s answer; null when there is no such draft. */
export const DraftMenu = z.object({
  id: Uuid,
  restaurant_id: Uuid,
  name: z.string(),
  /** The menu guests see today, which publishing changes. Null for one never published. */
  live_menu_id: Uuid.nullable(),
  /** The import it was read from (`get_menu_import()`). Null for a menu someone typed. */
  import_id: Uuid.nullable().default(null),
  updated_at: Timestamp,
  sections: z.array(DraftSection),
  choices: z.array(DraftChoice),
});
export type DraftMenu = z.infer<typeof DraftMenu>;

/** One row of `get_managed_menus()`: a menu guests see, its draft, or both. */
export const ManagedMenu = z.object({
  name: z.string(),
  live_menu_id: Uuid.nullable(),
  draft_menu_id: Uuid.nullable(),
  /** How many times it was published. Null for one that never was. */
  version: z.int().min(1).nullable(),
  published_at: Timestamp.nullable(),
  /** Of the draft when there is one, else of the live menu. */
  items: z.int().min(0),
  needs_review: z.int().min(0),
});
export type ManagedMenu = z.infer<typeof ManagedMenu>;
export const ManagedMenus = z.array(ManagedMenu);

/** A time some sections are served ("Lunch"), as `availability_windows` holds it. */
export const ServingWindow = z.object({
  id: Uuid,
  name: z.string(),
  days: DaysOfWeek,
  start_time: TimeOfDay,
  end_time: TimeOfDay,
});
export type ServingWindow = z.infer<typeof ServingWindow>;

// What the editor sends. The page makes every new id and keeps it for retries, so a lost answer
// never adds something twice.

export const MenuName = tidy(60);

export const ServingWindowInput = z
  .strictObject({
    id: Uuid,
    name: tidy(60),
    days: DaysOfWeek,
    start_time: TimeOfDay,
    /** Before `start_time` when it runs past midnight. */
    end_time: TimeOfDay,
  })
  .refine((window) => window.start_time !== window.end_time, { path: ['end_time'] });
export type ServingWindowInput = z.infer<typeof ServingWindowInput>;

/** `save_menu_section()`'s section. */
export const MenuSectionInput = z.strictObject({
  id: Uuid,
  name: tidy(80),
  description: longText(500),
  availability_id: Uuid.nullable(),
});
export type MenuSectionInput = z.infer<typeof MenuSectionInput>;

/**
 * `save_menu_item()`'s dish. Its lists are everything the dish has: what is missing goes. A draft
 * may have no price yet; publishing asks for one.
 */
export const MenuDishInput = z.strictObject({
  id: Uuid,
  section_id: Uuid,
  name: tidy(120),
  description: longText(1000),
  base_price_cents: Cents.nullable(),
  badges: z.array(ItemBadgeSchema).max(MAX_BADGES_PER_ITEM).refine(unique),
  extras: MenuItemExtras,
  variants: z
    .array(
      z.strictObject({ id: Uuid, name: tidy(60), price_cents: Cents, is_default: z.boolean() }),
    )
    .max(MAX_SIZES_PER_DISH)
    .refine((sizes) => unique(sizes.map((size) => size.id)))
    .refine((sizes) => sizes.length === 0 || sizes.filter((size) => size.is_default).length === 1),
  choice_ids: z.array(Uuid).max(MAX_CHOICES_PER_DISH).refine(unique),
  tags: z
    .array(
      z.strictObject({
        code: TagCodeSchema,
        status: TagStatusSchema,
        /** True when the owner agrees with what the AI suggested. */
        confirmed: z.boolean(),
      }),
    )
    .max(TAG_CODES.length)
    .refine((tags) => unique(tags.map((tag) => tag.code))),
});
export type MenuDishInput = z.infer<typeof MenuDishInput>;

/** `save_menu_choice()`'s choice. */
export const MenuChoiceInput = z
  .strictObject({
    id: Uuid,
    name: tidy(80),
    min_select: z.int().min(0).max(MAX_OPTIONS_PER_CHOICE),
    max_select: z.int().min(1).max(MAX_OPTIONS_PER_CHOICE).nullable(),
    free_quantity: z.int().min(0).max(MAX_OPTIONS_PER_CHOICE),
    options: z
      .array(
        z.strictObject({
          id: Uuid,
          name: tidy(80),
          price_delta_cents: PriceDeltaCents,
          is_default: z.boolean(),
          is_available: z.boolean(),
        }),
      )
      .min(1)
      .max(MAX_OPTIONS_PER_CHOICE)
      .refine((options) => unique(options.map((option) => option.id))),
  })
  .refine(({ min_select, max_select }) => max_select === null || min_select <= max_select, {
    path: ['max_select'],
  })
  // Asking for three of two sauces would leave the dish impossible to order.
  .refine(({ min_select, options }) => min_select <= options.length, { path: ['min_select'] });
export type MenuChoiceInput = z.infer<typeof MenuChoiceInput>;

/** `sort_menu()`'s order: every section, with every dish in it. */
export const MenuOrderInput = z
  .array(z.strictObject({ section_id: Uuid, item_ids: z.array(Uuid).max(MAX_MENU_DISHES) }))
  .max(MAX_MENU_SECTIONS)
  .refine((sections) => unique(sections.map((section) => section.section_id)))
  .refine((sections) => unique(sections.flatMap((section) => section.item_ids)));
export type MenuOrderInput = z.infer<typeof MenuOrderInput>;

// What the functions answer

/**
 * Why a change to a draft was refused: it was published or thrown away on another screen
 * (`no_draft`), what it points at is gone (`not_found`), or the menu is full (`too_many`).
 */
export const MENU_CHANGE_ERRORS = ['no_draft', 'not_found', 'too_many'] as const;
export type MenuChangeError = (typeof MENU_CHANGE_ERRORS)[number];

export const MenuChangeResult = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true) }),
  z.object({ ok: z.literal(false), error: z.enum(MENU_CHANGE_ERRORS) }),
]);
export type MenuChangeResult = z.infer<typeof MenuChangeResult>;

/** Why `create_menu()`, `edit_menu()` or `take_down_menu()` did nothing. */
export const OPEN_MENU_ERRORS = ['name_taken', 'too_many', 'not_found'] as const;
export type OpenMenuError = (typeof OPEN_MENU_ERRORS)[number];

/** `create_menu()` and `edit_menu()`: the draft to open; `take_down_menu()`: the one it leaves. */
export const OpenMenuResult = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true), menu_id: Uuid }),
  z.object({ ok: z.literal(false), error: z.enum(OPEN_MENU_ERRORS) }),
]);
export type OpenMenuResult = z.infer<typeof OpenMenuResult>;

/** Why `publish_menu()` published nothing, in the order it looks. */
export const PUBLISH_MENU_ERRORS = [
  'no_draft',
  'empty',
  'no_price',
  'needs_review',
  'allergens_not_checked',
  'name_taken',
] as const;
export type PublishMenuError = (typeof PUBLISH_MENU_ERRORS)[number];

export const PublishMenuResult = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true), menu_id: Uuid, version: z.int().min(1) }),
  z.object({
    ok: z.literal(false),
    error: z.enum(PUBLISH_MENU_ERRORS),
    /** The draft's dishes to put right first, for `no_price` and `needs_review`. */
    item_ids: z.array(Uuid).optional(),
  }),
]);
export type PublishMenuResult = z.infer<typeof PublishMenuResult>;

/** What `set_dish_availability()` takes. "Sold out today" ends at five the next morning. */
export const DISH_AVAILABILITIES = ['available', 'sold_out_today', 'unavailable'] as const;
export const DishAvailability = z.enum(DISH_AVAILABILITIES);
export type DishAvailability = z.infer<typeof DishAvailability>;

export const DishAvailabilityResult = z.discriminatedUnion('ok', [
  z.object({
    ok: z.literal(true),
    is_available: z.boolean(),
    sold_out_until: Timestamp.nullable(),
  }),
  z.object({ ok: z.literal(false), error: z.literal('not_found') }),
]);
export type DishAvailabilityResult = z.infer<typeof DishAvailabilityResult>;

/** What one restaurant's menus hold at most, for the editor to say before it is refused. */
export const MENU_LIMITS = {
  menus: MAX_MENUS,
  sections: MAX_MENU_SECTIONS,
  items: MAX_MENU_DISHES,
  choices: MAX_MENU_CHOICES,
} as const;
