import { z } from 'zod';

import {
  MAX_BADGES_PER_ITEM,
  MAX_CHOICES_PER_DISH,
  MAX_IMPORT_FILES,
  MAX_IMPORTED_MENUS,
  MAX_MENU_CHOICES,
  MAX_MENU_DISHES,
  MAX_MENU_SECTIONS,
  MAX_OPTIONS_PER_CHOICE,
  MAX_SIZES_PER_DISH,
} from '../constants';
import { Cents, ItemBadgeSchema, PriceDeltaCents, TagCodeSchema, text, Uuid } from './common';
import { MenuItemExtras } from './menu';
import { ReviewReasonSchema } from './menu-editor';

/**
 * A menu read from files (docs/DATA_MODEL.md, "Importing a menu"): what the owner's page sends and
 * gets, and what the reader writes as drafts for the owner to check.
 */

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

export const MENU_IMPORTS_BUCKET = 'menu-imports';

export const MenuImportFile = z.strictObject({
  name: text(200),
  type: z.enum(MENU_IMPORT_FILE_TYPES),
});
export type MenuImportFile = z.infer<typeof MenuImportFile>;

export const MenuImportFiles = z.array(MenuImportFile).min(1).max(MAX_IMPORT_FILES);

/** Why an import cannot start: today's are used up (the restaurant's, or everyone's), or no room. */
export const MENU_IMPORT_START_ERRORS = ['daily_limit', 'busy', 'too_many'] as const;

/** `start_menu_import()`'s answer: where each file goes in storage, in the order given. */
export const StartMenuImportResult = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true), files: z.array(z.string()).min(1).max(MAX_IMPORT_FILES) }),
  z.object({ ok: z.literal(false), error: z.enum(MENU_IMPORT_START_ERRORS) }),
]);
export type StartMenuImportResult = z.infer<typeof StartMenuImportResult>;

/** `retry_menu_import()`'s answer. */
export const RetryMenuImportResult = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true) }),
  z.object({ ok: z.literal(false), error: z.enum(['not_found', 'too_many']) }),
]);
export type RetryMenuImportResult = z.infer<typeof RetryMenuImportResult>;

/**
 * Why an import failed (`menu_imports.error`):
 * - `not_a_menu`: there is no menu in the files
 * - `too_long`: more pages than one import reads
 * - `file_locked`: a PDF that needs a password
 * - `file_broken`: a file that does not open
 * - `file_missing`: a file that never arrived
 * - `busy`: Claude had no room just now, so trying again later helps
 * - `unreadable`: anything else
 */
export const MENU_IMPORT_ERRORS = [
  'not_a_menu',
  'too_long',
  'file_locked',
  'file_broken',
  'file_missing',
  'busy',
  'unreadable',
] as const;
export type MenuImportError = (typeof MENU_IMPORT_ERRORS)[number];

/** `get_menu_import()`'s answer; null when there is no such import. */
export const MenuImportProgress = z.object({
  id: Uuid,
  restaurant_id: Uuid,
  status: z.enum(['queued', 'processing', 'needs_review', 'done', 'failed']),
  error: z.enum(MENU_IMPORT_ERRORS).nullable().catch('unreadable'),
  file_names: z.array(z.string()),
  /** What the reader says to the owner, in its own words. */
  notes: z.array(z.string()),
  /** Nobody is reading it just now, so the page asks the server to. */
  waiting: z.boolean(),
  can_retry: z.boolean(),
  /** The sections found so far, in the order of the menu. */
  sections: z.array(z.object({ name: z.string(), read: z.boolean() })),
  /** The drafts it became, as long as they are drafts. */
  menus: z.array(
    z.object({
      id: Uuid,
      name: z.string(),
      items: z.int().min(0),
      needs_review: z.int().min(0),
    }),
  ),
});
export type MenuImportProgress = z.infer<typeof MenuImportProgress>;

// What the reader writes

const ImportedDish = z.strictObject({
  id: Uuid,
  name: text(120),
  description: z.string().trim().min(1).max(1000).nullable(),
  /** Null when the price comes from the sizes, or could not be read. */
  base_price_cents: Cents.nullable(),
  /** The first is the one guests see chosen. */
  variants: z
    .array(z.strictObject({ id: Uuid, name: text(60), price_cents: Cents }))
    .max(MAX_SIZES_PER_DISH),
  choice_ids: z.array(Uuid).max(MAX_CHOICES_PER_DISH),
  /** Suggestions: stored unconfirmed, whatever the menu says, until the owner agrees. */
  tags: z
    .array(
      z.strictObject({
        code: TagCodeSchema,
        status: z.enum(['contains', 'may_contain', 'free_of']),
      }),
    )
    .max(30),
  badges: z.array(ItemBadgeSchema).max(MAX_BADGES_PER_ITEM),
  extras: MenuItemExtras,
  /** 0 to 1: how much of the dish the reader was sure of. */
  ai_confidence: z.number().min(0).max(1),
  /** What the owner has to look at before publishing. Empty when the dish reads well. */
  review_reasons: z.array(ReviewReasonSchema),
});
export type ImportedDish = z.infer<typeof ImportedDish>;

const ImportedChoice = z.strictObject({
  id: Uuid,
  name: text(80),
  min_select: z.int().min(0).max(50),
  max_select: z.int().min(1).max(50).nullable(),
  options: z
    .array(z.strictObject({ id: Uuid, name: text(80), price_delta_cents: PriceDeltaCents }))
    .min(1)
    .max(MAX_OPTIONS_PER_CHOICE),
});
export type ImportedChoice = z.infer<typeof ImportedChoice>;

const ImportedMenu = z
  .strictObject({
    id: Uuid,
    name: text(60),
    choices: z.array(ImportedChoice).max(MAX_MENU_CHOICES),
    sections: z
      .array(
        z.strictObject({
          id: Uuid,
          name: text(80),
          description: z.string().trim().min(1).max(500).nullable(),
          items: z.array(ImportedDish),
        }),
      )
      .min(1)
      .max(MAX_MENU_SECTIONS),
  })
  .refine(
    (menu) =>
      menu.sections.reduce((sum, section) => sum + section.items.length, 0) <= MAX_MENU_DISHES,
    { error: `A menu holds at most ${String(MAX_MENU_DISHES)} dishes` },
  )
  .refine(
    (menu) => {
      const known = new Set(menu.choices.map((choice) => choice.id));
      return menu.sections.every((section) =>
        section.items.every((dish) => dish.choice_ids.every((id) => known.has(id))),
      );
    },
    { error: 'A dish has a choice the menu does not' },
  );
export type ImportedMenu = z.infer<typeof ImportedMenu>;

/**
 * `menu_imports.result`: the menus read from the files. `finish_menu_import()` writes them as
 * drafts, with the ids given here.
 */
export const MenuImportResult = z.strictObject({
  menus: z.array(ImportedMenu).min(1).max(MAX_IMPORTED_MENUS),
  /** What the owner should know, such as "The prices on page 2 are blurred". */
  notes: z.array(text(300)).max(10),
});
export type MenuImportResult = z.infer<typeof MenuImportResult>;
