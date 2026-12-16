import {
  type CopyPaths,
  type CopyPlaceholders,
  type CopyPluralPaths,
  type CopyValueAt,
  DEFAULT_LOCALE,
  formatCopy,
  type Locale,
  lookup,
  lookupPlural,
  pluralCategory,
} from './core';
import type { CopyShape } from './index';
import { staffEn } from './staff-en';

export { staffEn };

/** Every staff copy key, such as `ordersScreen.title`. Read them with `tStaff()`. */
export type StaffCopyKey = CopyPaths<typeof staffEn>;

/** Keys of counted staff phrases, such as `ordersScreen.age.minutes`. Read them with `tStaffPlural()`. */
export type StaffPluralKey = CopyPluralPaths<typeof staffEn>;

/** The `{placeholder}` names a staff key's English text uses. */
export type StaffCopyVars<K extends StaffCopyKey> = CopyPlaceholders<
  CopyValueAt<typeof staffEn, K>
>;

/** Placeholders of a counted staff phrase other than `{count}`, which `tStaffPlural()` fills. */
export type StaffPluralVars<K extends StaffPluralKey> = Exclude<
  | CopyPlaceholders<CopyValueAt<typeof staffEn, `${K}.one`>>
  | CopyPlaceholders<CopyValueAt<typeof staffEn, `${K}.other`>>,
  'count'
>;

type VarsArg<K extends StaffCopyKey> = [StaffCopyVars<K>] extends [never]
  ? []
  : [vars: Record<StaffCopyVars<K>, string | number>];

type PluralVarsArg<K extends StaffPluralKey> = [StaffPluralVars<K>] extends [never]
  ? []
  : [vars: Record<StaffPluralVars<K>, string | number>];

const catalogs: Readonly<Record<Locale, CopyShape<typeof staffEn>>> = { en: staffEn };

export type TranslateStaff = <K extends StaffCopyKey>(key: K, ...vars: VarsArg<K>) => string;

/** A `t()` for staff copy in one locale. Falls back to English for any missing string. */
export function createStaffTranslator(locale: Locale = DEFAULT_LOCALE): TranslateStaff {
  const catalog = catalogs[locale];
  return (key, ...vars) => {
    const template = lookup(catalog, key) ?? lookup(staffEn, key);
    if (template === undefined) {
      throw new Error(`Missing staff copy key: ${key}`);
    }
    return formatCopy(template, vars[0]);
  };
}

/** English staff `t()`: `tStaff('ordersScreen.soundOn')` gives "Sound on". */
export const tStaff: TranslateStaff = createStaffTranslator(DEFAULT_LOCALE);

export type TranslateStaffPlural = <K extends StaffPluralKey>(
  key: K,
  count: number,
  ...vars: PluralVarsArg<K>
) => string;

/** A `tPlural()` for staff copy in one locale. Falls back to English for any missing phrase. */
export function createStaffPluralTranslator(locale: Locale = DEFAULT_LOCALE): TranslateStaffPlural {
  const catalog = catalogs[locale];
  return (key, count, ...vars) => {
    const forms = lookupPlural(catalog, key) ?? lookupPlural(staffEn, key);
    if (forms === undefined) {
      throw new Error(`Missing staff plural copy key: ${key}`);
    }
    return formatCopy(forms[pluralCategory[locale](count)], { ...vars[0], count });
  };
}

/** English staff `tPlural()`: `tStaffPlural('ordersScreen.age.minutes', 3)` gives "3 min". */
export const tStaffPlural: TranslateStaffPlural = createStaffPluralTranslator(DEFAULT_LOCALE);
