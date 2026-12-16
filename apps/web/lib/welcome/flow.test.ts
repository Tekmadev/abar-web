import { describe, expect, it } from 'vitest';

import type { SessionClaims } from '@/lib/auth/session';
import type { MyProfile } from '@/lib/auth/user-api';

import { detailsDefaults, finishFromClaim, rewardPath, welcomeStart } from './flow';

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

describe('where the claim starts', () => {
  it('asks a signed-out or anonymous diner for their number', () => {
    expect(welcomeStart(null, null)).toEqual({
      step: 'phone',
      defaults: { firstName: '', email: '', birthday: null },
      signedInAs: null,
    });
    expect(welcomeStart(claims({ isAnonymous: true }), null).step).toBe('phone');
  });

  it('goes to the details for a diner signed in with their number', () => {
    expect(welcomeStart(claims(), profile)).toEqual({
      step: 'details',
      defaults: { firstName: 'Sam', email: 'sam@example.com', birthday: { month: 3, day: 9 } },
      signedInAs: 'Sam',
    });
  });

  it('asks a diner signed in with Google for a number, with what Google gave filled in', () => {
    const google = claims({ phone: null, email: 'sam@example.com', providerName: 'Sam Example' });
    expect(welcomeStart(google, null)).toEqual({
      step: 'add_phone',
      defaults: { firstName: 'Sam', email: 'sam@example.com', birthday: null },
      signedInAs: 'Sam',
    });
  });

  it('prefers the saved profile to what Google gave', () => {
    expect(
      detailsDefaults(profile, claims({ email: 'other@example.com', providerName: 'Alex' })),
    ).toEqual({ firstName: 'Sam', email: 'sam@example.com', birthday: { month: 3, day: 9 } });
  });
});

describe('what a claim means for the screen', () => {
  const id = '7d1e2f3a-4b5c-4d6e-8f70-8192a3b4c5d6';

  it('opens the reward, saying whether it is new', () => {
    expect(finishFromClaim({ result: 'claimed', reward_id: id })).toEqual({
      ok: true,
      rewardPath: `/rewards/${id}?new=1`,
      isNew: true,
    });
    expect(finishFromClaim({ result: 'already_claimed', reward_id: id })).toEqual({
      ok: true,
      rewardPath: `/rewards/${id}?again=1`,
      isNew: false,
    });
    expect(rewardPath(id, null)).toBe(`/rewards/${id}`);
    expect(rewardPath(id, 'again', true)).toBe(`/rewards/${id}?again=1&google=linked`);
    expect(rewardPath(id, 'again', false)).toBe(`/rewards/${id}?again=1&google=not_linked`);
    expect(rewardPath(id, null, true)).toBe(`/rewards/${id}?google=linked`);
  });

  it('says why there is no gift', () => {
    expect(finishFromClaim({ result: 'claimed_on_another_account', reward_id: null })).toEqual({
      ok: false,
      error: 'claimed_on_another_account',
    });
    expect(finishFromClaim({ result: 'no_offer', reward_id: null }).ok).toBe(false);
    expect(finishFromClaim({ result: 'unavailable', reward_id: null })).toEqual({
      ok: false,
      error: 'unavailable_restaurant',
    });
    expect(finishFromClaim({ result: 'sign_up_needed', reward_id: null })).toEqual({
      ok: false,
      error: 'unavailable',
    });
  });
});
