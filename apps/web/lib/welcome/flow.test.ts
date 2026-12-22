import { describe, expect, it } from 'vitest';

import type { SessionClaims } from '@/lib/auth/session';
import type { MyProfile } from '@/lib/auth/user-api';

import { detailsDefaults, rewardPath, welcomeStart } from './flow';

const claims = (overrides: Partial<SessionClaims> = {}): SessionClaims => ({
  userId: 'user',
  phone: '14165550123',
  email: null,
  isAnonymous: false,
  providerName: null,
  ...overrides,
});

const profile: MyProfile = {
  firstName: 'Sam',
  email: 'sam@example.com',
  birthday: { month: 3, day: 9 },
  signedUp: true,
};

const NOBODY = { firstName: '', email: '', birthday: null, emailOnly: false };

describe('where signing up starts', () => {
  it('asks a signed-out or anonymous diner for their number', () => {
    expect(welcomeStart(null, null)).toEqual({
      step: 'phone',
      defaults: NOBODY,
    });
    expect(welcomeStart(claims({ isAnonymous: true }), null).step).toBe('phone');
  });

  it('goes to the details for a diner signed in with their number', () => {
    expect(welcomeStart(claims(), null)).toEqual({ step: 'details', defaults: NOBODY });
    expect(welcomeStart(claims(), { ...profile, signedUp: false }).defaults).toEqual({
      firstName: 'Sam',
      email: 'sam@example.com',
      birthday: { month: 3, day: 9 },
      emailOnly: false,
    });
  });

  it('asks only for the email an account signed up without', () => {
    const start = welcomeStart(claims(), { ...profile, email: null });
    expect(start).toMatchObject({ step: 'details', defaults: { email: '', emailOnly: true } });
  });

  it('asks a diner signed in with Google for a number, with what Google gave filled in', () => {
    const google = claims({ phone: null, email: 'sam@example.com', providerName: 'Sam Example' });
    expect(welcomeStart(google, null)).toEqual({
      step: 'add_phone',
      defaults: { ...NOBODY, firstName: 'Sam', email: 'sam@example.com' },
    });
  });

  it('prefers the saved profile to what Google gave', () => {
    expect(
      detailsDefaults(profile, claims({ email: 'other@example.com', providerName: 'Alex' })),
    ).toMatchObject({ firstName: 'Sam', email: 'sam@example.com', birthday: { month: 3, day: 9 } });
  });
});

it('names the page of a reward', () => {
  expect(rewardPath('7d1e2f3a-4b5c-4d6e-8f70-8192a3b4c5d6')).toBe(
    '/rewards/7d1e2f3a-4b5c-4d6e-8f70-8192a3b4c5d6',
  );
});
