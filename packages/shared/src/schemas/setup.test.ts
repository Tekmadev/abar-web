import { describe, expect, it } from 'vitest';

import { CANADIAN_REGIONS, CANADIAN_TIME_ZONES, REGION_TIME_ZONES } from '../constants';
import {
  CreateRestaurantInput,
  CreateRestaurantResult,
  RestaurantBasics,
  RestaurantSetup,
} from './setup';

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

const basics = {
  name: 'Trattoria Nonna',
  cuisine: 'Italian',
  phone: '+14165550110',
  address_line1: '101 Example Street',
  city: 'Toronto',
  region: 'ON',
  postal_code: 'M5V 0A1',
  timezone: 'America/Toronto',
  hours: [{ day: 1, open: '11:00', close: '22:00' }],
  google_review_url: 'https://g.page/r/example/review',
};

describe('RestaurantBasics', () => {
  it('takes every detail, and only a name and time zone', () => {
    expect(RestaurantBasics.parse(basics)).toEqual(basics);
    const bare = {
      name: 'Nonna',
      cuisine: null,
      phone: null,
      address_line1: null,
      city: null,
      region: null,
      postal_code: null,
      timezone: 'America/Toronto',
      hours: [],
      google_review_url: null,
    };
    expect(RestaurantBasics.parse(bare)).toEqual(bare);
  });

  it.each([
    ['a province there is not', { region: 'XX' }],
    ['a postal code written another way', { postal_code: 'm5v0a1' }],
    ['an empty city (it is null)', { city: ' ' }],
    ['a phone number that is not whole', { phone: '416555' }],
    ['a link that is not https', { google_review_url: 'http://g.page/r/example' }],
    ['what an owner may not set', { status: 'live' }],
  ])('refuses %s', (_what, change) => {
    expect(RestaurantBasics.safeParse({ ...basics, ...change }).success).toBe(false);
  });
});

describe('RestaurantSetup', () => {
  it('reads hours and colors it cannot use as none', () => {
    const row = {
      ...basics,
      id: '0b0e7c3a-58a1-4c6b-9d0f-1f2e3d4c5b6a',
      region: 'Ontario',
      hours: [{ day: 9 }],
      logo_path: null,
      theme: { colors: 'red' },
      page_theme: null,
    };
    const setup = RestaurantSetup.parse(row);
    expect(setup).toMatchObject({ region: 'Ontario', hours: [], theme: null });
  });
});

it('every province starts from a time zone on the list', () => {
  for (const region of CANADIAN_REGIONS) {
    expect(CANADIAN_TIME_ZONES).toContain(REGION_TIME_ZONES[region]);
  }
});
