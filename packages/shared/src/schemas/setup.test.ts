import { describe, expect, it } from 'vitest';

import { CreateRestaurantInput, CreateRestaurantResult } from './setup';

const input = {
  requestId: '6f9d2f0e-6b1c-4d3e-8f00-2a1b3c4d5e6f',
  name: '  Trattoria   Nonna ',
  timezone: 'America/Toronto',
};

describe('CreateRestaurantInput', () => {
  it('tidies the name', () => {
    expect(CreateRestaurantInput.parse(input).name).toBe('Trattoria Nonna');
  });

  it.each([
    ['an empty name', { name: '   ' }],
    ['a name that is too long', { name: 'a'.repeat(121) }],
    ['what is no time zone name', { timezone: 'Toronto, ON' }],
    ['no request id', { requestId: '' }],
    ['a field it does not know', { status: 'live' }],
  ])('refuses %s', (_what, change) => {
    expect(CreateRestaurantInput.safeParse({ ...input, ...change }).success).toBe(false);
  });
});

describe('CreateRestaurantResult', () => {
  it('reads both answers of create_restaurant()', () => {
    const restaurant = {
      id: '0b0e7c3a-58a1-4c6b-9d0f-1f2e3d4c5b6a',
      slug: 'trattoria-nonna',
      name: 'Trattoria Nonna',
      status: 'draft',
      logo_path: null,
      role: 'owner',
    };
    expect(CreateRestaurantResult.parse({ ok: true, restaurant })).toEqual({
      ok: true,
      restaurant,
    });
    expect(CreateRestaurantResult.parse({ ok: false, error: 'too_many_drafts' }).ok).toBe(false);
    expect(CreateRestaurantResult.safeParse({ ok: false, error: 'nope' }).success).toBe(false);
  });
});
