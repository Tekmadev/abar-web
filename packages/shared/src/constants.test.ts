import { readFileSync } from 'node:fs';

import { describe, expect, expectTypeOf, it } from 'vitest';

import {
  ALLERGEN_CODES,
  isTagCode,
  LOCALE_NAMES,
  SMS_RESEND_WAIT_SECONDS,
  TAG_CODES,
  tagKind,
} from './constants';
import { type Locale, LOCALES } from './copy';

describe('tags', () => {
  it('cover the priority allergens Health Canada lists', () => {
    for (const code of [
      'peanut',
      'tree_nut',
      'sesame',
      'dairy',
      'egg',
      'fish',
      'shellfish',
      'soy',
      'wheat',
      'mustard',
      'sulphites',
    ]) {
      expect(ALLERGEN_CODES).toContain(code);
    }
  });

  it('know their kind', () => {
    expect(tagKind('peanut')).toBe('allergen');
    expect(tagKind('vegan')).toBe('diet');
    expect(tagKind('spicy')).toBe('other');
  });

  it('isTagCode', () => {
    expect(TAG_CODES.every(isTagCode)).toBe(true);
    expect(isTagCode('bacon')).toBe(false);
  });
});

describe('sign-in', () => {
  it('waits as long between codes as Supabase Auth does (auth.sms.max_frequency)', () => {
    const config = readFileSync(new URL('../../../supabase/config.jsonc', import.meta.url), 'utf8');
    const sms = config.indexOf('"sms": {');
    expect(sms, 'config.jsonc has an auth.sms block').toBeGreaterThanOrEqual(0);
    const wait = /"max_frequency":\s*"(\d+)s"/.exec(config.slice(sms));
    expect(wait?.[1], 'auth.sms.max_frequency is set in seconds').toBeDefined();
    expect(Number(wait?.[1])).toBe(SMS_RESEND_WAIT_SECONDS);
  });
});

describe('LOCALE_NAMES', () => {
  it('names every language the app offers', () => {
    expectTypeOf<Locale>().toExtend<keyof typeof LOCALE_NAMES>();
    for (const locale of LOCALES) {
      expect(LOCALE_NAMES[locale]).toBeTruthy();
    }
  });

  it('names each language in that language', () => {
    expect(LOCALE_NAMES).toEqual({ en: 'English', fr: 'Français' });
  });
});
