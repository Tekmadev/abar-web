/** @vitest-environment node */
import { describe, expect, it } from 'vitest';

import { DINER_ID, fakeJwt, fakeSession } from '@/test/auth-fixture';

import {
  decodeSession,
  encodeSession,
  firstNameFrom,
  REFRESH_MARGIN_SECONDS,
  sessionClaims,
  sessionCookieOptions,
  sessionNeedsRefresh,
} from './session';

describe('the session cookie', () => {
  it('reads back what it wrote', () => {
    const session = fakeSession();
    expect(decodeSession(encodeSession(session))).toEqual(session);
  });

  it.each([
    ['nothing', undefined],
    ['an empty value', ''],
    ['not base64 JSON', 'not-a-session'],
    ['the wrong shape', Buffer.from('{"a":1}').toString('base64url')],
    ['a token that is not a JWT', Buffer.from('["abc","r",1]').toString('base64url')],
    ['no refresh token', Buffer.from(`["${fakeJwt({})}","",1]`).toString('base64url')],
    [
      'an expiry that is not a number',
      Buffer.from(`["${fakeJwt({})}","r","1"]`).toString('base64url'),
    ],
    ['a value too long to be one', 'a'.repeat(8193)],
  ])('reads %s as signed out', (_, value) => {
    expect(decodeSession(value)).toBeNull();
  });

  it('is httpOnly, lax and secure except on a local host', () => {
    expect(sessionCookieOptions('abar.food')).toEqual({
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 30 * 24 * 60 * 60,
    });
    expect(sessionCookieOptions('localhost:3000').secure).toBe(false);
    expect(sessionCookieOptions('127.0.0.1:3000').secure).toBe(false);
    expect(sessionCookieOptions('abar.food', 0).maxAge).toBe(0);
  });
});

describe('refreshing', () => {
  it('waits until the access token is about to expire', () => {
    const now = Date.UTC(2026, 11, 15, 12);
    const at = (secondsFromNow: number) => fakeSession({}, Math.floor(now / 1000) + secondsFromNow);
    expect(sessionNeedsRefresh(at(3600), now)).toBe(false);
    expect(sessionNeedsRefresh(at(REFRESH_MARGIN_SECONDS + 1), now)).toBe(false);
    expect(sessionNeedsRefresh(at(REFRESH_MARGIN_SECONDS), now)).toBe(true);
    expect(sessionNeedsRefresh(at(-10), now)).toBe(true);
  });
});

describe('the claims the pages read', () => {
  it('reads the account, its confirmed phone and email', () => {
    expect(sessionClaims(fakeSession({ email: 'diner@example.com' }))).toEqual({
      userId: DINER_ID,
      phone: '14165550123',
      email: 'diner@example.com',
      isAnonymous: false,
      providerName: null,
    });
  });

  it('reads an empty phone as none, as after Google', () => {
    const claims = sessionClaims(
      fakeSession({ phone: '', user_metadata: { full_name: 'Sam Example', name: 'Sam E' } }),
    );
    expect(claims?.phone).toBeNull();
    expect(claims?.providerName).toBe('Sam Example');
  });

  it('prefers the given name Google sends', () => {
    const claims = sessionClaims(
      fakeSession({ user_metadata: { given_name: 'Sam', full_name: 'Sam Example' } }),
    );
    expect(claims?.providerName).toBe('Sam');
  });

  it('marks an anonymous session', () => {
    expect(sessionClaims(fakeSession({ is_anonymous: true }))?.isAnonymous).toBe(true);
  });

  it('reads a token without an account as no claims', () => {
    expect(sessionClaims({ ...fakeSession(), accessToken: fakeJwt({ role: 'anon' }) })).toBeNull();
    expect(sessionClaims({ ...fakeSession(), accessToken: 'a.%%%.c' })).toBeNull();
  });

  it('takes the first word of a name, at most 60 characters', () => {
    expect(firstNameFrom('Sam Example')).toBe('Sam');
    expect(firstNameFrom(null)).toBe('');
    expect(firstNameFrom('x'.repeat(80))).toHaveLength(60);
  });
});
