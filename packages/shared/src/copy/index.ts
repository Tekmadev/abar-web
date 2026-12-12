import { en } from './en';

/** Widens the literal strings of `en` to `string`, keeping the shape. Other locales must match it. */
export type CopyShape<T = typeof en> = {
  readonly [K in keyof T]: T[K] extends string ? string : CopyShape<T[K]>;
};

type Leaves<T, Prefix extends string = ''> = {
  [K in keyof T & string]: T[K] extends string ? `${Prefix}${K}` : Leaves<T[K], `${Prefix}${K}.`>;
}[keyof T & string];

/** Every copy key, as a dotted path such as `common.close`. */
export type CopyKey = Leaves<typeof en>;

type ValueAt<T, Path extends string> = Path extends `${infer Head}.${infer Rest}`
  ? Head extends keyof T
    ? ValueAt<T[Head], Rest>
    : never
  : Path extends keyof T
    ? T[Path]
    : never;

type PlaceholdersIn<S> = S extends `${string}{${infer Name}}${infer Rest}`
  ? Name | PlaceholdersIn<Rest>
  : never;

/** The `{placeholder}` names a key's English text uses. */
export type CopyVars<K extends CopyKey> = PlaceholdersIn<ValueAt<typeof en, K>>;

/** A counted phrase: one form per plural category the language needs (English: one, other). */
export interface PluralForms {
  readonly one: string;
  readonly other: string;
}

type PluralPaths<T, Prefix extends string = ''> = {
  [K in keyof T & string]: T[K] extends string
    ? never
    : T[K] extends PluralForms
      ? `${Prefix}${K}`
      : PluralPaths<T[K], `${Prefix}${K}.`>;
}[keyof T & string];

/** Keys of counted phrases, such as `cart.itemCount`. Read them with `tPlural()`. */
export type PluralKey = PluralPaths<typeof en>;

/** Placeholders of a counted phrase other than `{count}`, which `tPlural()` fills itself. */
export type PluralVars<K extends PluralKey> = Exclude<
  PlaceholdersIn<ValueAt<typeof en, `${K}.one`>> | PlaceholdersIn<ValueAt<typeof en, `${K}.other`>>,
  'count'
>;

type PluralVarsArg<K extends PluralKey> = [PluralVars<K>] extends [never]
  ? []
  : [vars: Record<PluralVars<K>, string | number>];

type VarsArg<K extends CopyKey> = [CopyVars<K>] extends [never]
  ? []
  : [vars: Record<CopyVars<K>, string | number>];

export const LOCALES = ['en'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'en';

const catalogs: Readonly<Record<Locale, CopyShape>> = { en };

/**
 * Which plural form a count takes in each language (CLDR rules, written out so the
 * React Native app does not depend on `Intl.PluralRules`). Add a rule with each new locale.
 */
const pluralCategory: Readonly<Record<Locale, (count: number) => keyof PluralForms>> = {
  en: (count) => (count === 1 ? 'one' : 'other'),
};

/** Replaces `{name}` placeholders. Unknown placeholders are left as they are. */
export function formatCopy(
  template: string,
  vars: Readonly<Record<string, string | number>> = {},
): string {
  return template.replace(/\{(\w+)\}/g, (whole, name: string) => {
    const value = vars[name];
    return value === undefined ? whole : String(value);
  });
}

function lookupNode(catalog: CopyShape, key: string): unknown {
  let node: unknown = catalog;
  for (const part of key.split('.')) {
    if (typeof node !== 'object' || node === null || !(part in node)) return undefined;
    node = (node as Record<string, unknown>)[part];
  }
  return node;
}

function lookup(catalog: CopyShape, key: string): string | undefined {
  const node = lookupNode(catalog, key);
  return typeof node === 'string' ? node : undefined;
}

function lookupPlural(catalog: CopyShape, key: string): PluralForms | undefined {
  const node = lookupNode(catalog, key);
  if (typeof node !== 'object' || node === null) return undefined;
  const { one, other } = node as Partial<Record<keyof PluralForms, unknown>>;
  return typeof one === 'string' && typeof other === 'string' ? { one, other } : undefined;
}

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
