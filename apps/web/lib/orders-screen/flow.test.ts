import { describe, expect, it } from 'vitest';

import type { SessionClaims } from '@/lib/auth/session';

import { signedInLabel } from './flow';

const claims = (overrides: Partial<SessionClaims>): SessionClaims => ({
  userId: '0b5f8a4e-1c2d-4e3f-8a9b-0c1d2e3f4a5b',
  phone: null,
  email: null,
  isAnonymous: false,
  providerName: null,
  ...overrides,
});

describe('signedInLabel', () => {
  it('shows a North American number the way people write it', () => {
    expect(signedInLabel(claims({ phone: '14165550150' }))).toBe('+1 (416) 555-0150');
  });

  it('shows any other number with its country code', () => {
    // From the UK's range kept for fiction.
    expect(signedInLabel(claims({ phone: '447700900123' }))).toBe('+447700900123');
  });

  it('falls back to the email, and to nothing', () => {
    expect(signedInLabel(claims({ email: 'owner@example.test' }))).toBe('owner@example.test');
    expect(signedInLabel(claims({}))).toBeNull();
    expect(signedInLabel(null)).toBeNull();
  });
});
