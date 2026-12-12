import { z } from 'zod';

import { MAX_BADGES_PER_ITEM } from '../constants';
import {
  Cents,
  CurrencyCode,
  DaysOfWeek,
  ItemBadgeSchema,
  optionalText,
  PriceDeltaCents,
  TagCodeSchema,
  TagKindSchema,
  TagStatusSchema,
  TimeOfDay,
  Timestamp,
  TimeZoneName,
  Uuid,
} from './common';

/**
 * `menu_items.extras`: anything unusual about an item, so odd menus never break the schema.
 * Kept small and typed on purpose; add a key here rather than storing free-form data.
 */
export const MenuItemExtras = z.strictObject({
  /** "Pairs well with the Chianti." */
  pairing: optionalText(200),
  /** "Serves two", "8 pieces". */
  portion: optionalText(60),
  calories: z.int().min(0).max(10_000).optional(),
  /** Short notes printed on the menu, such as "Contains raw egg". */
  notes: z.array(z.string().trim().min(1).max(200)).max(5).optional(),
});
export type MenuItemExtras = z.infer<typeof MenuItemExtras>;

export const MenuVariant = z.object({
  id: Uuid,
  name: z.string(),
  price_cents: Cents,
  is_default: z.boolean(),
});
export type MenuVariant = z.infer<typeof MenuVariant>;

export const MenuModifierOption = z.object({
  id: Uuid,
  name: z.string(),
  price_delta_cents: PriceDeltaCents,
  is_default: z.boolean(),
  is_available: z.boolean(),
});
export type MenuModifierOption = z.infer<typeof MenuModifierOption>;

export const MenuModifierGroup = z.object({
  id: Uuid,
  name: z.string(),
  min_select: z.int().min(0),
  /** Null means no upper limit. */
  max_select: z.int().min(1).nullable(),
  /** The first N options the guest picks are free. */
  free_quantity: z.int().min(0),
  options: z.array(MenuModifierOption),
});
export type MenuModifierGroup = z.infer<typeof MenuModifierGroup>;

/** A confirmed tag. Unconfirmed tags never reach diners; see `allergens_unconfirmed`. */
export const MenuItemTag = z.object({
  code: TagCodeSchema,
  kind: TagKindSchema,
  status: TagStatusSchema,
});
export type MenuItemTag = z.infer<typeof MenuItemTag>;

export const MenuItem = z.object({
  id: Uuid,
  name: z.string(),
  description: z.string().nullable(),
  /** Null when the price comes only from variants. */
  base_price_cents: Cents.nullable(),
  photo_path: z.string().nullable(),
  is_available: z.boolean(),
  sold_out_until: Timestamp.nullable(),
  badges: z.array(ItemBadgeSchema).max(MAX_BADGES_PER_ITEM),
  extras: MenuItemExtras,
  variants: z.array(MenuVariant),
  modifier_groups: z.array(MenuModifierGroup),
  tags: z.array(MenuItemTag),
  /** True when the AI suggested allergens the owner has not confirmed: show "Ask staff". */
  allergens_unconfirmed: z.boolean(),
});
export type MenuItem = z.infer<typeof MenuItem>;

export const MenuAvailability = z.object({
  name: z.string(),
  days: DaysOfWeek,
  start_time: TimeOfDay,
  end_time: TimeOfDay,
});
export type MenuAvailability = z.infer<typeof MenuAvailability>;

export const MenuSection = z.object({
  id: Uuid,
  name: z.string(),
  description: z.string().nullable(),
  /** Null when the section is always available. */
  availability: MenuAvailability.nullable(),
  items: z.array(MenuItem),
});
export type MenuSection = z.infer<typeof MenuSection>;

export const PublishedMenuEntry = z.object({
  id: Uuid,
  name: z.string(),
  version: z.int().min(1),
  published_at: Timestamp,
  sections: z.array(MenuSection),
});
export type PublishedMenuEntry = z.infer<typeof PublishedMenuEntry>;

/**
 * What `get_published_menu(slug)` returns: every published menu of a restaurant, with only
 * owner-confirmed tags. `null` when the restaurant does not exist or is not visible.
 */
export const PublishedMenu = z.object({
  restaurant_id: Uuid,
  currency: CurrencyCode,
  timezone: TimeZoneName,
  menus: z.array(PublishedMenuEntry),
});
export type PublishedMenu = z.infer<typeof PublishedMenu>;

const ImportedTag = z.strictObject({
  code: TagCodeSchema,
  status: TagStatusSchema,
});

const ImportedModifierGroup = z.strictObject({
  name: z.string().trim().min(1).max(80),
  min_select: z.int().min(0).max(50),
  max_select: z.int().min(1).max(50).nullable(),
  options: z
    .array(
      z.strictObject({
        name: z.string().trim().min(1).max(80),
        price_delta_cents: PriceDeltaCents,
      }),
    )
    .min(1)
    .max(50),
});

const ImportedItem = z.strictObject({
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(1000).nullable(),
  base_price_cents: Cents.nullable(),
  variants: z
    .array(z.strictObject({ name: z.string().trim().min(1).max(60), price_cents: Cents }))
    .max(20),
  modifier_groups: z.array(ImportedModifierGroup).max(10),
  /** Suggested by the AI; always stored unconfirmed until the owner reviews them. */
  tags: z.array(ImportedTag).max(30),
  badges: z.array(ItemBadgeSchema).max(MAX_BADGES_PER_ITEM),
  extras: MenuItemExtras,
  /** 0 to 1: how sure the model is it read this item correctly. */
  confidence: z.number().min(0).max(1),
});

/**
 * `menu_imports.result`: the structured menu the AI import (phase W3) extracts from photos
 * or PDFs. The owner reviews it before anything is published.
 */
export const MenuImportResult = z.strictObject({
  menus: z
    .array(
      z.strictObject({
        name: z.string().trim().min(1).max(60),
        sections: z
          .array(
            z.strictObject({
              name: z.string().trim().min(1).max(80),
              description: z.string().trim().max(500).nullable(),
              items: z.array(ImportedItem).max(200),
            }),
          )
          .max(50),
      }),
    )
    .min(1)
    .max(10),
  /** Things the owner should check, such as "Prices on page 2 were hard to read". */
  warnings: z.array(z.string().trim().min(1).max(300)).max(50),
});
export type MenuImportResult = z.infer<typeof MenuImportResult>;
