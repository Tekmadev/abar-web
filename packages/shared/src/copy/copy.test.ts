import { describe, expect, expectTypeOf, it } from 'vitest';

import {
  type CopyKey,
  type CopyShape,
  createPluralTranslator,
  createTranslator,
  en,
  formatCopy,
  LOCALES,
  type PluralKey,
  t,
  tPlural,
} from './index';

function leaves(node: unknown, path: string[] = []): [string, string][] {
  if (typeof node === 'string') return [[path.join('.'), node]];
  return Object.entries(node as Record<string, unknown>).flatMap(([k, v]) =>
    leaves(v, [...path, k]),
  );
}

const all = leaves(en);

describe('copy catalog', () => {
  it('has strings', () => {
    expect(all.length).toBeGreaterThan(50);
  });

  it.each(all)('%s is clean', (_key, text) => {
    expect(text.length).toBeGreaterThan(0);
    expect(text).toBe(text.trim());
    expect(text).not.toMatch(/ {2}/);
    // Placeholders are {camelCase} only.
    for (const match of text.matchAll(/\{([^}]*)\}/g)) {
      expect(match[1]).toMatch(/^[a-z][A-Za-z0-9]*$/);
    }
    // Straight quotes and three dots keep the catalog easy to diff and translate.
    expect(text).not.toMatch(/[‘’“”…]/);
  });

  it('avoids the jargon the brief rules out', () => {
    for (const [key, text] of all) {
      expect(text, key).not.toMatch(/\b(loyalty|CRM|funnel)\b/i);
    }
  });

  it('only English exists so far', () => {
    expect(LOCALES).toEqual(['en']);
  });
});

describe('t()', () => {
  it('looks up a key', () => {
    expect(t('common.close')).toBe('Close');
    expect(t('safety.askStaff')).toBe('Ask staff');
  });

  it('fills placeholders', () => {
    expect(t('a11y.stepOf', { current: 2, total: 4 })).toBe('Step 2 of 4');
    expect(t('areas.diner.title', { restaurant: 'Bella Casa' })).toBe('Welcome to Bella Casa');
  });

  it('type-checks keys and placeholders', () => {
    expectTypeOf<'common.close'>().toExtend<CopyKey>();
    expectTypeOf<'common.nope'>().not.toExtend<CopyKey>();
    // @ts-expect-error a missing placeholder value is a type error
    t('a11y.stepOf');
    // @ts-expect-error a key without placeholders takes no values
    t('common.close', { x: 1 });
  });

  it('throws on a missing key', () => {
    // Bypass the types on purpose: keys can arrive as plain strings at runtime.
    const loose = t as (key: string) => string;
    expect(() => loose('nope.nothing')).toThrow(/Missing copy key: nope.nothing/);
    expect(() => loose('common')).toThrow(/Missing copy key/);
  });

  it('createTranslator defaults to English', () => {
    expect(createTranslator()('common.back')).toBe('Back');
    expect(createTranslator('en')('common.back')).toBe('Back');
  });
});

function pluralNodes(node: unknown, path: string[] = []): [string, Record<string, string>][] {
  if (typeof node !== 'object' || node === null) return [];
  const record = node as Record<string, unknown>;
  if ('other' in record) return [[path.join('.'), record as Record<string, string>]];
  return Object.entries(record).flatMap(([k, v]) => pluralNodes(v, [...path, k]));
}

describe('counted phrases', () => {
  const plurals = pluralNodes(en);

  it('exist', () => {
    expect(plurals.map(([key]) => key)).toContain('cart.itemCount');
  });

  it.each(plurals)('%s has exactly the English forms and shows the count', (_key, forms) => {
    expect(Object.keys(forms).sort()).toEqual(['one', 'other']);
    expect(forms.one).toContain('{count}');
    expect(forms.other).toContain('{count}');
  });
});

describe('tPlural()', () => {
  it('picks the English form for the count and fills it in', () => {
    expect(tPlural('cart.itemCount', 1)).toBe('1 item');
    expect(tPlural('cart.itemCount', 0)).toBe('0 items');
    expect(tPlural('cart.itemCount', 3)).toBe('3 items');
    expect(tPlural('countdown.daysLeft', 1)).toBe('1 day left');
    expect(tPlural('countdown.hoursLeft', 12)).toBe('12 hours left');
  });

  it('type-checks keys', () => {
    expectTypeOf<'cart.itemCount'>().toExtend<PluralKey>();
    expectTypeOf<'cart.viewOrder'>().not.toExtend<PluralKey>();
    expect(() =>
      // @ts-expect-error plain strings are read with t(), not tPlural()
      tPlural('cart.viewOrder', 2),
    ).toThrow();
    // @ts-expect-error a phrase whose only placeholder is {count} takes no other values
    tPlural('cart.itemCount', 2, { x: 1 });
  });

  it('throws on a key that is not a counted phrase', () => {
    const loose = tPlural as (key: string, count: number) => string;
    expect(() => loose('nope.nothing', 1)).toThrow(/Missing plural copy key: nope.nothing/);
    expect(() => loose('cart.viewOrder', 1)).toThrow(/Missing plural copy key/);
    expect(() => loose('cart', 1)).toThrow(/Missing plural copy key/);
  });

  it('createPluralTranslator defaults to English', () => {
    expect(createPluralTranslator()('cart.itemCount', 2)).toBe('2 items');
    expect(createPluralTranslator('en')('cart.itemCount', 1)).toBe('1 item');
  });

  it('leaves the singular forms readable with t() as well', () => {
    expect(t('cart.itemCount.one', { count: 1 })).toBe('1 item');
  });
});

describe('formatCopy', () => {
  it('leaves unknown placeholders in place', () => {
    expect(formatCopy('Hi {name}, {other}', { name: 'Mary' })).toBe('Hi Mary, {other}');
    expect(formatCopy('No vars')).toBe('No vars');
    expect(formatCopy('{count} days', { count: 0 })).toBe('0 days');
  });
});

describe('CopyShape', () => {
  it('lets another locale reuse the structure with different words', () => {
    expectTypeOf(en).toExtend<CopyShape>();
  });
});
