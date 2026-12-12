import { describe, expect, it } from 'vitest';

import { type Feature, FEATURES, hasFeature, isFeature } from './features';

describe('hasFeature', () => {
  it('returns true for every feature in the MVP', () => {
    for (const feature of FEATURES) {
      expect(hasFeature({ id: 'restaurant-1' }, feature)).toBe(true);
    }
  });

  it('returns true without a restaurant (public pages)', () => {
    expect(hasFeature(null, 'ai_menu_chat')).toBe(true);
    expect(hasFeature(undefined, 'ordering')).toBe(true);
  });

  it('throws on an unknown feature so typos are caught', () => {
    expect(() => hasFeature({ id: 'r' }, 'not_a_feature' as Feature)).toThrow(/Unknown feature/);
  });

  it('has no duplicate feature names', () => {
    expect(new Set(FEATURES).size).toBe(FEATURES.length);
  });
});

describe('isFeature', () => {
  it('recognises known features only', () => {
    expect(isFeature('referrals')).toBe(true);
    expect(isFeature('Referrals')).toBe(false);
    expect(isFeature('')).toBe(false);
  });
});
