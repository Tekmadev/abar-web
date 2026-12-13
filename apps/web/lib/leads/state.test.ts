import { describe, expect, it } from 'vitest';

import { initialLeadFormState, LEAD_FIELDS, stateValues } from './state';

describe('lead form state', () => {
  const values = {
    restaurantName: 'Bella Casa',
    contactName: 'Mary Example',
    email: 'mary@example.com',
    phone: '',
    city: '',
    acceptTerms: true,
    newsOptIn: false,
  };

  it('starts idle, with the fields in the order the form shows them, the required box last', () => {
    expect(initialLeadFormState).toEqual({ status: 'idle' });
    expect(LEAD_FIELDS).toEqual([
      'restaurantName',
      'contactName',
      'email',
      'phone',
      'city',
      'acceptTerms',
    ]);
  });

  it('gives back what was typed only for states that carry it', () => {
    expect(stateValues({ status: 'error', values })).toBe(values);
    expect(stateValues({ status: 'rate_limited', values })).toBe(values);
    expect(stateValues({ status: 'success' })).toBeUndefined();
    expect(stateValues({ status: 'offline' })).toBeUndefined();
  });
});
