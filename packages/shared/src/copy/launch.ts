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
import { launchEn } from './launch-en';

export { launchEn };

/** Every key of the opening-soon page's words, such as `gift.title`. Read them with `tLaunch()`. */
export type LaunchCopyKey = CopyPaths<typeof launchEn>;

/** The `{placeholder}` names a launch key's English text uses. */
export type LaunchCopyVars<K extends LaunchCopyKey> = CopyPlaceholders<
  CopyValueAt<typeof launchEn, K>
>;

type VarsArg<K extends LaunchCopyKey> = [LaunchCopyVars<K>] extends [never]
  ? []
  : [vars: Record<LaunchCopyVars<K>, string | number>];

const catalogs: Readonly<Record<Locale, CopyShape<typeof launchEn>>> = { en: launchEn };

export type TranslateLaunch = <K extends LaunchCopyKey>(key: K, ...vars: VarsArg<K>) => string;

/** A `t()` for the opening-soon page in one locale. Falls back to English for any missing string. */
export function createLaunchTranslator(locale: Locale = DEFAULT_LOCALE): TranslateLaunch {
  const catalog = catalogs[locale];
  return (key, ...vars) => {
    const template = lookup(catalog, key) ?? lookup(launchEn, key);
    if (template === undefined) {
      throw new Error(`Missing launch copy key: ${key}`);
    }
    return formatCopy(template, vars[0]);
  };
}

/** English `t()` for the opening-soon page: `tLaunch('badge')` gives "Opening soon". */
export const tLaunch: TranslateLaunch = createLaunchTranslator(DEFAULT_LOCALE);
