import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { LEAD_LIMITS } from '../constants';
import { LeadPhone, normalizeLeadPhone, RestaurantLeadInput } from './leads';

const valid = {
  restaurantName: 'Bella Casa',
  contactName: 'Mary Example',
  email: 'mary@example.com',
  phone: '(416) 555-0182',
  city: 'Toronto',
  acceptTerms: true,
  newsOptIn: false,
  locale: 'en',
} as const;

function issuesFor(input: Record<string, unknown>) {
  const result = RestaurantLeadInput.safeParse(input);
  expect(result.success).toBe(false);
  return result.error?.issues.map((issue) => `${issue.path.join('.')}:${issue.code}`) ?? [];
}

describe('RestaurantLeadInput', () => {
  it('accepts a complete form and normalises it', () => {
    expect(
      RestaurantLeadInput.parse({
        ...valid,
        restaurantName: '  Bella Casa ',
        email: ' Mary@Example.com ',
      }),
    ).toEqual({
      restaurantName: 'Bella Casa',
      contactName: 'Mary Example',
      email: 'Mary@Example.com',
      phone: '+14165550182',
      city: 'Toronto',
      acceptTerms: true,
      newsOptIn: false,
      locale: 'en',
    });
  });

  it('requires the box that accepts the terms and the privacy notice to be ticked', () => {
    expect(issuesFor({ ...valid, acceptTerms: false })).toEqual(['acceptTerms:invalid_value']);
    const { acceptTerms: _acceptTerms, ...unticked } = valid;
    expect(issuesFor(unticked)).toEqual(['acceptTerms:invalid_value']);
    // Only a real tick counts, not a string that looks like one.
    expect(issuesFor({ ...valid, acceptTerms: 'on' })).toEqual(['acceptTerms:invalid_value']);
  });

  it('treats a blank or missing phone and city as not given', () => {
    const parsed = RestaurantLeadInput.parse({ ...valid, phone: '  ', city: '' });
    expect(parsed.phone).toBeUndefined();
    expect(parsed.city).toBeUndefined();
    const { phone: _phone, city: _city, ...required } = valid;
    const minimal = RestaurantLeadInput.parse(required);
    expect(minimal.phone).toBeUndefined();
    expect(minimal.city).toBeUndefined();
  });

  it('requires the restaurant, the contact and the email', () => {
    expect(issuesFor({ ...valid, restaurantName: '   ', contactName: '', email: ' ' })).toEqual([
      'restaurantName:too_small',
      'contactName:too_small',
      'email:too_small',
    ]);
  });

  it('applies the same length limits as the database', () => {
    const long = (n: number) => 'x'.repeat(n);
    expect(
      RestaurantLeadInput.safeParse({
        ...valid,
        restaurantName: long(LEAD_LIMITS.restaurantName),
        contactName: long(LEAD_LIMITS.contactName),
        city: long(LEAD_LIMITS.city),
        email: `${long(LEAD_LIMITS.email - 12)}@example.com`,
      }).success,
    ).toBe(true);
    expect(
      issuesFor({
        ...valid,
        restaurantName: long(LEAD_LIMITS.restaurantName + 1),
        contactName: long(LEAD_LIMITS.contactName + 1),
        city: long(LEAD_LIMITS.city + 1),
        email: `${long(LEAD_LIMITS.email - 11)}@example.com`,
      }),
    ).toEqual(['restaurantName:too_big', 'contactName:too_big', 'email:too_big', 'city:too_big']);
  });

  it('refuses an email address that is not one', () => {
    for (const email of ['mary', 'mary@', 'mary@example', 'mary example@example.com', '@x.co']) {
      expect(issuesFor({ ...valid, email }), email).toEqual(['email:invalid_format']);
    }
  });

  it('every accepted email also passes the database check', () => {
    fc.assert(
      fc.property(fc.emailAddress(), (email) => {
        const result = RestaurantLeadInput.safeParse({ ...valid, email });
        if (result.success) {
          expect(result.data.email).toMatch(/^[^@\s]+@[^@\s]+\.[^@\s]+$/);
          expect(result.data.email.length).toBeLessThanOrEqual(LEAD_LIMITS.email);
        }
      }),
    );
  });

  it('keeps names and the city on one line', () => {
    expect(issuesFor({ ...valid, restaurantName: 'Bella\nCasa', city: 'Tor\u0000onto' })).toEqual([
      'restaurantName:invalid_format',
      'city:invalid_format',
    ]);
  });

  it('refuses a phone number that is not a complete Canadian or US number', () => {
    expect(issuesFor({ ...valid, phone: '416 555' })).toEqual(['phone:custom']);
  });

  it('only knows the locales the database allows, and no extra keys', () => {
    expect(issuesFor({ ...valid, locale: 'bn' })).toEqual(['locale:invalid_value']);
    expect(issuesFor({ ...valid, website: 'x' })).toEqual([':unrecognized_keys']);
    expect(RestaurantLeadInput.parse({ ...valid, locale: 'fr', newsOptIn: true })).toMatchObject({
      locale: 'fr',
      newsOptIn: true,
    });
  });
});

describe('normalizeLeadPhone', () => {
  it.each([
    ['4165550182', '+14165550182'],
    ['(416) 555-0182', '+14165550182'],
    ['+1 416 555 0182', '+14165550182'],
    ['1-416-555-0182', '+14165550182'],
  ])('%s -> %s', (input, expected) => {
    expect(normalizeLeadPhone(input)).toBe(expected);
  });

  it.each(['416555018', '41655501829', '+44 20 7946 0958', '0165550182', '4160550182', ''])(
    'refuses %s',
    (input) => {
      expect(normalizeLeadPhone(input)).toBeUndefined();
    },
  );

  it('always gives a number the database accepts as E.164', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 20 }), (input) => {
        const e164 = normalizeLeadPhone(input);
        if (e164 !== undefined) expect(e164).toMatch(/^\+1[2-9]\d{2}[2-9]\d{6}$/);
      }),
    );
  });

  it('LeadPhone passes undefined through', () => {
    expect(LeadPhone.parse(undefined)).toBeUndefined();
  });
});
