import { describe, expect, expectTypeOf, it } from 'vitest';

import {
  type CopyKey,
  type CopyShape,
  createTranslator,
  en,
  formatCopy,
  LOCALES,
  t,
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
