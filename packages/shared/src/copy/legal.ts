import {
  type CopyPaths,
  type CopyPlaceholders,
  type CopyValueAt,
  DEFAULT_LOCALE,
  formatCopy,
  type Locale,
  lookup,
} from './core';
import type { CopyShape } from './index';
import { legalEn } from './legal-en';

export { legalEn };

/** Every key of the legal pages' text, such as `privacy.title`. Read them with `tLegal()`. */
export type LegalCopyKey = CopyPaths<typeof legalEn>;

/** The `{placeholder}` names a legal key's English text uses. */
export type LegalCopyVars<K extends LegalCopyKey> = CopyPlaceholders<
  CopyValueAt<typeof legalEn, K>
>;

type VarsArg<K extends LegalCopyKey> = [LegalCopyVars<K>] extends [never]
  ? []
  : [vars: Record<LegalCopyVars<K>, string | number>];

const catalogs: Readonly<Record<Locale, CopyShape<typeof legalEn>>> = { en: legalEn };

export type TranslateLegal = <K extends LegalCopyKey>(key: K, ...vars: VarsArg<K>) => string;

/** A `t()` for the legal pages in one locale. Falls back to English for any missing string. */
export function createLegalTranslator(locale: Locale = DEFAULT_LOCALE): TranslateLegal {
  const catalog = catalogs[locale];
  return (key, ...vars) => {
    const template = lookup(catalog, key) ?? lookup(legalEn, key);
    if (template === undefined) {
      throw new Error(`Missing legal copy key: ${key}`);
    }
    return formatCopy(template, vars[0]);
  };
}

/** English legal `t()`: `tLegal('privacy.title')` gives "Privacy notice". */
export const tLegal: TranslateLegal = createLegalTranslator(DEFAULT_LOCALE);
