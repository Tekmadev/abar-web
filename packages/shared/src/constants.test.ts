import { describe, expect, it } from 'vitest';

import { ALLERGEN_CODES, isTagCode, TAG_CODES, tagKind } from './constants';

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
