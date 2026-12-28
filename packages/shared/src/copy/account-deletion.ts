import { accountDeletionEn } from './account-deletion-en';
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

export { accountDeletionEn };

/** Every key of the words about deleting an account, such as `goes.title`. Read them with `tAccountDeletion()`. */
export type AccountDeletionCopyKey = CopyPaths<typeof accountDeletionEn>;

/** Its counted phrases, such as `confirm.rewards`. Read them with `tAccountDeletionPlural()`. */
export type AccountDeletionPluralKey = CopyPluralPaths<typeof accountDeletionEn>;

/** The `{placeholder}` names a key's English text uses. */
export type AccountDeletionCopyVars<K extends AccountDeletionCopyKey> = CopyPlaceholders<
  CopyValueAt<typeof accountDeletionEn, K>
>;

/** Placeholders of a counted phrase other than `{count}`, which `tAccountDeletionPlural()` fills. */
export type AccountDeletionPluralVars<K extends AccountDeletionPluralKey> = Exclude<
  | CopyPlaceholders<CopyValueAt<typeof accountDeletionEn, `${K}.one`>>
  | CopyPlaceholders<CopyValueAt<typeof accountDeletionEn, `${K}.other`>>,
  'count'
>;

type VarsArg<K extends AccountDeletionCopyKey> = [AccountDeletionCopyVars<K>] extends [never]
  ? []
  : [vars: Record<AccountDeletionCopyVars<K>, string | number>];

type PluralVarsArg<K extends AccountDeletionPluralKey> = [AccountDeletionPluralVars<K>] extends [
  never,
]
  ? []
  : [vars: Record<AccountDeletionPluralVars<K>, string | number>];

const catalogs: Readonly<Record<Locale, CopyShape<typeof accountDeletionEn>>> = {
  en: accountDeletionEn,
};

export type TranslateAccountDeletion = <K extends AccountDeletionCopyKey>(
  key: K,
  ...vars: VarsArg<K>
) => string;

/** A `t()` for these words in one locale. Falls back to English for any missing string. */
export function createAccountDeletionTranslator(
  locale: Locale = DEFAULT_LOCALE,
): TranslateAccountDeletion {
  const catalog = catalogs[locale];
  return (key, ...vars) => {
    const template = lookup(catalog, key) ?? lookup(accountDeletionEn, key);
    if (template === undefined) {
      throw new Error(`Missing account deletion copy key: ${key}`);
    }
    return formatCopy(template, vars[0]);
  };
}

/** English: `tAccountDeletion('confirm.keep')` gives "Keep my account". */
export const tAccountDeletion: TranslateAccountDeletion =
  createAccountDeletionTranslator(DEFAULT_LOCALE);

export type TranslateAccountDeletionPlural = <K extends AccountDeletionPluralKey>(
  key: K,
  count: number,
  ...vars: PluralVarsArg<K>
) => string;

/** A `tPlural()` for them in one locale. Falls back to English for any missing phrase. */
export function createAccountDeletionPluralTranslator(
  locale: Locale = DEFAULT_LOCALE,
): TranslateAccountDeletionPlural {
  const catalog = catalogs[locale];
  return (key, count, ...vars) => {
    const forms = lookupPlural(catalog, key) ?? lookupPlural(accountDeletionEn, key);
    if (forms === undefined) {
      throw new Error(`Missing account deletion plural copy key: ${key}`);
    }
    return formatCopy(forms[pluralCategory[locale](count)], { ...vars[0], count });
  };
}

/** English: `tAccountDeletionPlural('confirm.rewards', 2)` gives "2 rewards you haven't used". */
export const tAccountDeletionPlural: TranslateAccountDeletionPlural =
  createAccountDeletionPluralTranslator(DEFAULT_LOCALE);
