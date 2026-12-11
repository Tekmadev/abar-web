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

type VarsArg<K extends CopyKey> = [CopyVars<K>] extends [never]
  ? []
  : [vars: Record<CopyVars<K>, string | number>];

export const LOCALES = ['en'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'en';

const catalogs: Readonly<Record<Locale, CopyShape>> = { en };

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

function lookup(catalog: CopyShape, key: string): string | undefined {
  let node: unknown = catalog;
  for (const part of key.split('.')) {
    if (typeof node !== 'object' || node === null || !(part in node)) return undefined;
    node = (node as Record<string, unknown>)[part];
  }
  return typeof node === 'string' ? node : undefined;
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

export { en };
