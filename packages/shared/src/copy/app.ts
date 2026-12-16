import { appEn } from './app-en';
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

export { appEn };

/** Every app copy key, such as `account.title`. Read them with `tApp()`. */
export type AppCopyKey = CopyPaths<typeof appEn>;

/** Keys of counted app phrases (none yet). Read them with `tAppPlural()`. */
export type AppPluralKey = CopyPluralPaths<typeof appEn>;

/** The `{placeholder}` names an app key's English text uses. */
export type AppCopyVars<K extends AppCopyKey> = CopyPlaceholders<CopyValueAt<typeof appEn, K>>;

/** Placeholders of a counted app phrase other than `{count}`, which `tAppPlural()` fills. */
export type AppPluralVars<K extends AppPluralKey> = Exclude<
  | CopyPlaceholders<CopyValueAt<typeof appEn, `${K}.one`>>
  | CopyPlaceholders<CopyValueAt<typeof appEn, `${K}.other`>>,
  'count'
>;

type VarsArg<K extends AppCopyKey> = [AppCopyVars<K>] extends [never]
  ? []
  : [vars: Record<AppCopyVars<K>, string | number>];

type PluralVarsArg<K extends AppPluralKey> = [AppPluralVars<K>] extends [never]
  ? []
  : [vars: Record<AppPluralVars<K>, string | number>];

const catalogs: Readonly<Record<Locale, CopyShape<typeof appEn>>> = { en: appEn };

export type TranslateApp = <K extends AppCopyKey>(key: K, ...vars: VarsArg<K>) => string;

/** A `t()` for app copy in one locale. Falls back to English for any missing string. */
export function createAppTranslator(locale: Locale = DEFAULT_LOCALE): TranslateApp {
  const catalog = catalogs[locale];
  return (key, ...vars) => {
    const template = lookup(catalog, key) ?? lookup(appEn, key);
    if (template === undefined) {
      throw new Error(`Missing app copy key: ${key}`);
    }
    return formatCopy(template, vars[0]);
  };
}

/** English app `t()`: `tApp('account.title')` gives "Your account". */
export const tApp: TranslateApp = createAppTranslator(DEFAULT_LOCALE);

export type TranslateAppPlural = <K extends AppPluralKey>(
  key: K,
  count: number,
  ...vars: PluralVarsArg<K>
) => string;

/** A `tPlural()` for app copy in one locale. Falls back to English for any missing phrase. */
export function createAppPluralTranslator(locale: Locale = DEFAULT_LOCALE): TranslateAppPlural {
  const catalog = catalogs[locale];
  return (key, count, ...vars) => {
    const forms = lookupPlural(catalog, key) ?? lookupPlural(appEn, key);
    if (forms === undefined) {
      throw new Error(`Missing app plural copy key: ${String(key)}`);
    }
    return formatCopy(forms[pluralCategory[locale](count)], { ...vars[0], count });
  };
}

/** English app `tPlural()` for counted phrases, read like `tPlural()` in `en`. */
export const tAppPlural: TranslateAppPlural = createAppPluralTranslator(DEFAULT_LOCALE);
