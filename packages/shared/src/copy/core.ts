/**
 * The parts of the copy catalogs that do not depend on their words: locales, plural rules,
 * placeholder filling, lookups and the key types. `./index` (diner and app copy, `en`) and
 * `./staff` (staff screens, `staffEn`) both build on it, so neither has to import the other.
 */

export const LOCALES = ['en'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'en';

/** A counted phrase: one form per plural category the language needs (English: one, other). */
export interface PluralForms {
  readonly one: string;
  readonly other: string;
}

/**
 * Which plural form a count takes in each language (CLDR rules, written out so the
 * React Native app does not depend on `Intl.PluralRules`). Add a rule with each new locale.
 */
export const pluralCategory: Readonly<Record<Locale, (count: number) => keyof PluralForms>> = {
  en: (count) => (count === 1 ? 'one' : 'other'),
};

/** `1280` -> `1,280`, as English writes it, without `Intl` (see `pluralCategory`). */
const groupThousands = (count: number) => String(count).replace(/\B(?=(\d{3})+$)/g, ',');

/**
 * Replaces `{name}` placeholders. Unknown placeholders are left as they are. A `{count}` from a
 * thousand up gets its comma ("1,280 points"); other numbers (a year, a code) never do.
 */
export function formatCopy(
  template: string,
  vars: Readonly<Record<string, string | number>> = {},
): string {
  return template.replace(/\{(\w+)\}/g, (whole, name: string) => {
    const value = vars[name];
    if (value === undefined) return whole;
    return name === 'count' && typeof value === 'number' ? groupThousands(value) : String(value);
  });
}

function lookupNode(catalog: object, key: string): unknown {
  let node: unknown = catalog;
  for (const part of key.split('.')) {
    if (typeof node !== 'object' || node === null || !(part in node)) return undefined;
    node = (node as Record<string, unknown>)[part];
  }
  return node;
}

/** The string at a dotted key, if there is one. */
export function lookup(catalog: object, key: string): string | undefined {
  const node = lookupNode(catalog, key);
  return typeof node === 'string' ? node : undefined;
}

/** The `{ one, other }` forms at a dotted key, if there are some. */
export function lookupPlural(catalog: object, key: string): PluralForms | undefined {
  const node = lookupNode(catalog, key);
  if (typeof node !== 'object' || node === null) return undefined;
  const { one, other } = node as Partial<Record<keyof PluralForms, unknown>>;
  return typeof one === 'string' && typeof other === 'string' ? { one, other } : undefined;
}

/** Every dotted path to a string in a catalog, such as `common.close`. */
export type CopyPaths<T, Prefix extends string = ''> = {
  [K in keyof T & string]: T[K] extends string
    ? `${Prefix}${K}`
    : CopyPaths<T[K], `${Prefix}${K}.`>;
}[keyof T & string];

/** The value at a dotted path of a catalog. */
export type CopyValueAt<T, Path extends string> = Path extends `${infer Head}.${infer Rest}`
  ? Head extends keyof T
    ? CopyValueAt<T[Head], Rest>
    : never
  : Path extends keyof T
    ? T[Path]
    : never;

/** The `{placeholder}` names in a string type. */
export type CopyPlaceholders<S> = S extends `${string}{${infer Name}}${infer Rest}`
  ? Name | CopyPlaceholders<Rest>
  : never;

/** Every dotted path to a counted phrase (`{ one, other }`) in a catalog. */
export type CopyPluralPaths<T, Prefix extends string = ''> = {
  [K in keyof T & string]: T[K] extends string
    ? never
    : T[K] extends PluralForms
      ? `${Prefix}${K}`
      : CopyPluralPaths<T[K], `${Prefix}${K}.`>;
}[keyof T & string];
