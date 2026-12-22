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
import { orderPerksEn } from './order-perks-en';

export { orderPerksEn };

/** Every key of the words about what an order gives, such as `gift.offered`. Read them with `tOrderPerks()`. */
export type OrderPerksCopyKey = CopyPaths<typeof orderPerksEn>;

/** Its counted phrases, such as `points.given.title`. Read them with `tOrderPerksPlural()`. */
export type OrderPerksPluralKey = CopyPluralPaths<typeof orderPerksEn>;

/** The `{placeholder}` names a key's English text uses. */
export type OrderPerksCopyVars<K extends OrderPerksCopyKey> = CopyPlaceholders<
  CopyValueAt<typeof orderPerksEn, K>
>;

/** Placeholders of a counted phrase other than `{count}`, which `tOrderPerksPlural()` fills. */
export type OrderPerksPluralVars<K extends OrderPerksPluralKey> = Exclude<
  | CopyPlaceholders<CopyValueAt<typeof orderPerksEn, `${K}.one`>>
  | CopyPlaceholders<CopyValueAt<typeof orderPerksEn, `${K}.other`>>,
  'count'
>;

type VarsArg<K extends OrderPerksCopyKey> = [OrderPerksCopyVars<K>] extends [never]
  ? []
  : [vars: Record<OrderPerksCopyVars<K>, string | number>];

type PluralVarsArg<K extends OrderPerksPluralKey> = [OrderPerksPluralVars<K>] extends [never]
  ? []
  : [vars: Record<OrderPerksPluralVars<K>, string | number>];

const catalogs: Readonly<Record<Locale, CopyShape<typeof orderPerksEn>>> = { en: orderPerksEn };

export type TranslateOrderPerks = <K extends OrderPerksCopyKey>(
  key: K,
  ...vars: VarsArg<K>
) => string;

/** A `t()` for these words in one locale. Falls back to English for any missing string. */
export function createOrderPerksTranslator(locale: Locale = DEFAULT_LOCALE): TranslateOrderPerks {
  const catalog = catalogs[locale];
  return (key, ...vars) => {
    const template = lookup(catalog, key) ?? lookup(orderPerksEn, key);
    if (template === undefined) {
      throw new Error(`Missing order perks copy key: ${key}`);
    }
    return formatCopy(template, vars[0]);
  };
}

/** English: `tOrderPerks('getGift')` gives "Get my gift". */
export const tOrderPerks: TranslateOrderPerks = createOrderPerksTranslator(DEFAULT_LOCALE);

export type TranslateOrderPerksPlural = <K extends OrderPerksPluralKey>(
  key: K,
  count: number,
  ...vars: PluralVarsArg<K>
) => string;

/** A `tPlural()` for them in one locale. Falls back to English for any missing phrase. */
export function createOrderPerksPluralTranslator(
  locale: Locale = DEFAULT_LOCALE,
): TranslateOrderPerksPlural {
  const catalog = catalogs[locale];
  return (key, count, ...vars) => {
    const forms = lookupPlural(catalog, key) ?? lookupPlural(orderPerksEn, key);
    if (forms === undefined) {
      throw new Error(`Missing order perks plural copy key: ${key}`);
    }
    return formatCopy(forms[pluralCategory[locale](count)], { ...vars[0], count });
  };
}

/** English: `tOrderPerksPlural('points.given.title', 245, { points: '245' })` gives "You got 245 points". */
export const tOrderPerksPlural: TranslateOrderPerksPlural =
  createOrderPerksPluralTranslator(DEFAULT_LOCALE);
