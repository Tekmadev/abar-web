/** @vitest-environment node */
import { describe, expect, it } from 'vitest';

import { isValidSlug, SLUG_MAX_LENGTH, slugToName } from './slug';

describe('isValidSlug', () => {
  it.each(['bella-casa', 'verde', 'cafe-21', 'a'])('accepts %s', (slug) => {
    expect(isValidSlug(slug)).toBe(true);
  });

  it.each([
    '',
    'Bella',
    'bella--casa',
    '-bella',
    'bella-',
    'bella casa',
    'bella_casa',
    '../etc',
    'café',
  ])('rejects %j', (slug) => {
    expect(isValidSlug(slug)).toBe(false);
  });

  it('rejects slugs that are too long', () => {
    expect(isValidSlug('a'.repeat(SLUG_MAX_LENGTH))).toBe(true);
    expect(isValidSlug('a'.repeat(SLUG_MAX_LENGTH + 1))).toBe(false);
  });
});

describe('slugToName', () => {
  it('title-cases each word', () => {
    expect(slugToName('bella-casa')).toBe('Bella Casa');
    expect(slugToName('cafe-21')).toBe('Cafe 21');
  });
});
