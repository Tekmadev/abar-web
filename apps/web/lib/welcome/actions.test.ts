/** @vitest-environment node */
import { PROMO_CONSENT_VERSIONS } from '@tekmadev/abar-shared/consent-wordings';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type * as UserApi from '@/lib/auth/user-api';
import { UserApiError } from '@/lib/auth/user-api';
import { DINER_PHONE, fakeSession } from '@/test/auth-fixture';

const scheduled: (() => unknown)[] = [];
vi.mock('next/server', () => ({
  after: (task: () => unknown) => {
    scheduled.push(task);
  },
}));

let requestHeaders = new Headers();
let requestCookies = new Map<string, string>();
vi.mock('next/headers', () => ({
  headers: () => Promise.resolve(requestHeaders),
  cookies: () =>
    Promise.resolve({
      get: (name: string) => {
        const value = requestCookies.get(name);
        return value === undefined ? undefined : { name, value };
      },
    }),
}));

class Redirected extends Error {
  constructor(readonly to: string) {
    super(`redirect to ${to}`);
  }
}
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Redirected(to);
  },
}));

const mocks = vi.hoisted(() => ({
  sendCode: vi.fn(),
  checkCode: vi.fn(),
  currentSession: vi.fn(),
  readSession: vi.fn(),
  writeSession: vi.fn(),
  clearSession: vi.fn(),
  endSession: vi.fn(),
  completeSignUp: vi.fn(),
  claimWelcome: vi.fn(),
  getMyProfile: vi.fn(),
  reportServerError: vi.fn(() => Promise.resolve()),
  env: {
    ABAR_GOOGLE_SIGN_IN: false,
    ABAR_AUTH_FORWARD_IP: false,
    SUPABASE_SECRET_KEY: undefined,
    VERCEL: false,
  },
}));
vi.mock('@/lib/auth/codes', () => ({
  sendCode: mocks.sendCode,
  checkCode: mocks.checkCode,
  createCodeLimiters: () => ({}),
}));
vi.mock('@/lib/auth/server', () => ({
  currentSession: mocks.currentSession,
  readSession: mocks.readSession,
  writeSession: mocks.writeSession,
  clearSession: mocks.clearSession,
}));
vi.mock('@/lib/auth/gotrue', () => ({ endSession: mocks.endSession }));
vi.mock('@/lib/auth/user-api', async (original) => ({
  UserApiError: (await original<typeof UserApi>()).UserApiError,
  completeSignUp: mocks.completeSignUp,
  claimWelcome: mocks.claimWelcome,
  getMyProfile: mocks.getMyProfile,
}));
vi.mock('@/lib/env/auth', () => ({ readAuthEnv: () => mocks.env }));
vi.mock('@/lib/report-server-error', () => ({ reportServerError: mocks.reportServerError }));

const { finishClaimAction, sendCodeAction, signOutToMenuAction, verifyCodeAction } =
  await import('./actions');

const rewardId = '7d1e2f3a-4b5c-4d6e-8f70-8192a3b4c5d6';
const details = {
  firstName: 'Sam',
  email: 'sam@example.com',
  birthday: { month: 2, day: 29 },
  acceptTerms: true,
};

beforeEach(() => {
  vi.clearAllMocks();
  scheduled.length = 0;
  requestHeaders = new Headers({ 'x-real-ip': '203.0.113.7' });
  requestCookies = new Map();
  mocks.env.VERCEL = false;
  mocks.currentSession.mockResolvedValue(null);
});

describe('sending a code', () => {
  it('refuses a number that is not a Canadian mobile in E.164', async () => {
    await expect(sendCodeAction({ phone: '4165550123' })).resolves.toEqual({
      ok: false,
      error: 'invalid_phone',
    });
    await expect(sendCodeAction('nope')).resolves.toEqual({ ok: false, error: 'invalid_phone' });
    expect(mocks.sendCode).not.toHaveBeenCalled();
  });

  it("counts the platform's address only on Vercel", async () => {
    mocks.sendCode.mockResolvedValue({ ok: true, value: null });
    await expect(sendCodeAction({ phone: DINER_PHONE })).resolves.toEqual({ ok: true });
    expect(mocks.sendCode).toHaveBeenLastCalledWith(
      DINER_PHONE,
      null,
      expect.objectContaining({ ip: undefined }),
    );
    mocks.env.VERCEL = true;
    await sendCodeAction({ phone: DINER_PHONE });
    expect(mocks.sendCode).toHaveBeenLastCalledWith(
      DINER_PHONE,
      null,
      expect.objectContaining({ ip: '203.0.113.7' }),
    );
  });

  it('adds the number to an account signed in with Google', async () => {
    const google = fakeSession({ phone: '', email: 'sam@example.com' });
    mocks.currentSession.mockResolvedValue(google);
    mocks.sendCode.mockResolvedValue({ ok: true, value: null });
    await sendCodeAction({ phone: DINER_PHONE });
    expect(mocks.sendCode).toHaveBeenLastCalledWith(DINER_PHONE, google, expect.anything());
  });

  it('passes on why it failed, and reports what it did not expect', async () => {
    mocks.sendCode.mockResolvedValue({ ok: false, error: 'too_many_attempts' });
    await expect(sendCodeAction({ phone: DINER_PHONE })).resolves.toEqual({
      ok: false,
      error: 'too_many_attempts',
    });
    mocks.sendCode.mockRejectedValue(new Error('boom'));
    await expect(sendCodeAction({ phone: DINER_PHONE })).resolves.toEqual({
      ok: false,
      error: 'unavailable',
    });
    await Promise.all(scheduled.map((task) => task()));
    expect(mocks.reportServerError).toHaveBeenCalledWith(expect.any(Error), 'welcome');
  });
});

describe('checking a code', () => {
  it('refuses a code that is not 6 to 10 digits', async () => {
    await expect(verifyCodeAction({ phone: DINER_PHONE, code: '12a456' })).resolves.toEqual({
      ok: false,
      error: 'invalid_code',
    });
    expect(mocks.checkCode).not.toHaveBeenCalled();
  });

  it('saves the session and fills in what the account knows', async () => {
    const session = fakeSession({ email: 'sam@example.com' });
    mocks.checkCode.mockResolvedValue({ ok: true, value: session });
    mocks.getMyProfile.mockResolvedValue(null);
    await expect(verifyCodeAction({ phone: DINER_PHONE, code: '123456' })).resolves.toEqual({
      ok: true,
      defaults: { firstName: '', email: 'sam@example.com', birthday: null },
    });
    expect(mocks.checkCode).toHaveBeenCalledWith(DINER_PHONE, '123456', false, expect.anything());
    expect(mocks.writeSession).toHaveBeenCalledWith(session);
  });

  it('stays signed in when the profile cannot be read', async () => {
    mocks.checkCode.mockResolvedValue({ ok: true, value: fakeSession() });
    mocks.getMyProfile.mockRejectedValue(new UserApiError('unavailable', 'down'));
    const result = await verifyCodeAction({ phone: DINER_PHONE, code: '123456' });
    expect(result.ok).toBe(true);
    expect(mocks.writeSession).toHaveBeenCalled();
  });

  it('passes on a wrong code', async () => {
    mocks.checkCode.mockResolvedValue({ ok: false, error: 'invalid_code' });
    await expect(verifyCodeAction({ phone: DINER_PHONE, code: '123456' })).resolves.toEqual({
      ok: false,
      error: 'invalid_code',
    });
    expect(mocks.writeSession).not.toHaveBeenCalled();
  });
});

describe('finishing the claim', () => {
  const input = { restaurantSlug: 'bella-casa', details, promoConsent: true };

  it('names the fields to fix', async () => {
    const bad = { ...input, details: { ...details, email: 'sam', acceptTerms: false } };
    await expect(finishClaimAction(bad)).resolves.toEqual({
      ok: false,
      error: 'invalid',
      fields: ['email', 'acceptTerms'],
    });
    const badDay = { ...input, details: { ...details, birthday: { month: 2, day: 30 } } };
    await expect(finishClaimAction(badDay)).resolves.toMatchObject({ fields: ['birthday'] });
  });

  it('starts again when the diner was signed out', async () => {
    await expect(finishClaimAction(input)).resolves.toEqual({
      ok: false,
      error: 'session_expired',
    });
  });

  it('saves the details, then claims with the scanned code and the offers box', async () => {
    const session = fakeSession();
    mocks.currentSession.mockResolvedValue(session);
    requestCookies.set('abar_qr', '7KQ2MXPA');
    mocks.claimWelcome.mockResolvedValue({ result: 'claimed', reward_id: rewardId });
    await expect(finishClaimAction(input)).resolves.toEqual({
      ok: true,
      rewardPath: `/rewards/${rewardId}?new=1`,
      isNew: true,
    });
    expect(mocks.completeSignUp).toHaveBeenCalledWith(session.accessToken, details);
    expect(mocks.claimWelcome).toHaveBeenCalledWith(
      session.accessToken,
      { restaurantSlug: 'bella-casa', promoConsent: true, qrCode: '7KQ2MXPA' },
      PROMO_CONSENT_VERSIONS,
    );
    expect(mocks.completeSignUp.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.claimWelcome.mock.invocationCallOrder[0] ?? 0,
    );
  });

  it('ignores a scanned code that is not one', async () => {
    mocks.currentSession.mockResolvedValue(fakeSession());
    requestCookies.set('abar_qr', '<script>');
    mocks.claimWelcome.mockResolvedValue({ result: 'already_claimed', reward_id: rewardId });
    await finishClaimAction(input);
    expect(mocks.claimWelcome).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ qrCode: null }),
      expect.anything(),
    );
  });

  it('reads what the database refused', async () => {
    mocks.currentSession.mockResolvedValue(fakeSession());
    mocks.completeSignUp.mockRejectedValue(new UserApiError('signed_out', 'no phone'));
    await expect(finishClaimAction(input)).resolves.toEqual({
      ok: false,
      error: 'session_expired',
    });
    mocks.completeSignUp.mockRejectedValue(new UserApiError('refused', 'bad email'));
    await expect(finishClaimAction(input)).resolves.toEqual({
      ok: false,
      error: 'invalid',
      fields: ['email'],
    });
    mocks.completeSignUp.mockRejectedValue(new UserApiError('unavailable', 'down'));
    await expect(finishClaimAction(input)).resolves.toEqual({ ok: false, error: 'unavailable' });
  });
});

describe('signing out from a reward', () => {
  it("ends the session and goes back to the restaurant's menu", async () => {
    const session = fakeSession();
    mocks.readSession.mockResolvedValue(session);
    const form = new FormData();
    form.set('restaurant', 'bella-casa');
    await expect(signOutToMenuAction(form)).rejects.toEqual(new Redirected('/r/bella-casa'));
    expect(mocks.clearSession).toHaveBeenCalled();
    await Promise.all(scheduled.map((task) => task()));
    expect(mocks.endSession).toHaveBeenCalledWith(session.accessToken);
  });

  it('goes home for anything that is not a restaurant', async () => {
    mocks.readSession.mockResolvedValue(null);
    const form = new FormData();
    form.set('restaurant', 'https://evil.example');
    await expect(signOutToMenuAction(form)).rejects.toEqual(new Redirected('/'));
  });
});
