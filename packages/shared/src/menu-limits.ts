/**
 * Codes and limits of editing a menu and of reading one from files, checked against the database
 * by `src/db/schema-sync.test.ts`. Apart from `constants.ts`, and not in the package's root: what
 * is there reaches every diner page's scripts, and only staff pages need these.
 */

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
