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
import { en } from './en';

export {
  type CopyPaths,
  type CopyPlaceholders,
  type CopyPluralPaths,
  type CopyValueAt,
  DEFAULT_LOCALE,
  formatCopy,
  type Locale,
  LOCALES,
  type PluralForms,
} from './core';

/** Widens the literal strings of `en` to `string`, keeping the shape. Other locales must match it. */
export type CopyShape<T = typeof en> = {
  readonly [K in keyof T]: T[K] extends string ? string : CopyShape<T[K]>;
};

/** Every copy key, as a dotted path such as `common.close`. */
export type CopyKey = CopyPaths<typeof en>;

/** The `{placeholder}` names a key's English text uses. */
export type CopyVars<K extends CopyKey> = CopyPlaceholders<CopyValueAt<typeof en, K>>;

/** Keys of counted phrases, such as `cart.itemCount`. Read them with `tPlural()`. */
export type PluralKey = CopyPluralPaths<typeof en>;

/** Placeholders of a counted phrase other than `{count}`, which `tPlural()` fills itself. */
export type PluralVars<K extends PluralKey> = Exclude<
  | CopyPlaceholders<CopyValueAt<typeof en, `${K}.one`>>
  | CopyPlaceholders<CopyValueAt<typeof en, `${K}.other`>>,
  'count'
>;

type PluralVarsArg<K extends PluralKey> = [PluralVars<K>] extends [never]
  ? []
  : [vars: Record<PluralVars<K>, string | number>];

type VarsArg<K extends CopyKey> = [CopyVars<K>] extends [never]
  ? []
  : [vars: Record<CopyVars<K>, string | number>];

const catalogs: Readonly<Record<Locale, CopyShape>> = { en };

export type Translate = <K extends CopyKey>(key: K, ...vars: VarsArg<K>) => string;

/** A `t()` function for one locale. Falls back to English for any missing string. */
export function createTranslator(locale: Locale = DEFAULT_LOCALE): Translate {
  const catalog = catalogs[locale];
  return (key, ...vars) => {
    const template = lookup(catalog, key) ?? lookup(en, key);
    if (template === undefined) {
      throw new Error(`Missing copy key: ${key}`);
    }
    return formatCopy(template, vars[0]);
  };
}

/** English `t()`. Use `createTranslator(locale)` once more languages exist. */
export const t: Translate = createTranslator(DEFAULT_LOCALE);

export type TranslatePlural = <K extends PluralKey>(
  key: K,
  count: number,
  ...vars: PluralVarsArg<K>
) => string;

/**
 * A `tPlural()` function for one locale: picks the form for `count` and fills `{count}`.
 * Falls back to English for any missing phrase.
 */
export function createPluralTranslator(locale: Locale = DEFAULT_LOCALE): TranslatePlural {
  const catalog = catalogs[locale];
  return (key, count, ...vars) => {
    const forms = lookupPlural(catalog, key) ?? lookupPlural(en, key);
    if (forms === undefined) {
      throw new Error(`Missing plural copy key: ${key}`);
    }
    return formatCopy(forms[pluralCategory[locale](count)], { ...vars[0], count });
  };
}

/** English `tPlural()`: `tPlural('cart.itemCount', 3)` gives "3 items". */
export const tPlural: TranslatePlural = createPluralTranslator(DEFAULT_LOCALE);

export { en };
