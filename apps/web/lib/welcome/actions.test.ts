/** @vitest-environment node */
import { PROMO_CONSENT_VERSIONS } from '@tekmadev/abar-shared/consent-wordings';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type * as UserApi from '@/lib/auth/user-api';
import { UserApiError } from '@/lib/auth/user-api';
import { DINER_ID, DINER_PHONE, fakeSession } from '@/test/auth-fixture';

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
  sendSignInCode: vi.fn(),
  checkCode: vi.fn(),
  currentSession: vi.fn(),
  readSession: vi.fn(),
  writeSession: vi.fn(),
  clearSession: vi.fn(),
  readLink: vi.fn(),
  writeLink: vi.fn(),
  writeLinked: vi.fn(),
  clearLink: vi.fn(),
  endSession: vi.fn(),
  completeSignUp: vi.fn(),
  claimWelcome: vi.fn(),
  getMyProfile: vi.fn(),
  createMergeTicket: vi.fn(),
  redeemMergeTicket: vi.fn(),
  saveMyEmail: vi.fn(),
  mergeAnonymousOrders: vi.fn(() => Promise.resolve('skipped')),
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
  sendSignInCode: mocks.sendSignInCode,
  checkCode: mocks.checkCode,
  createCodeLimiters: () => ({}),
}));
vi.mock('@/lib/auth/server', () => ({
  currentSession: mocks.currentSession,
  readSession: mocks.readSession,
  writeSession: mocks.writeSession,
  clearSession: mocks.clearSession,
  readLink: mocks.readLink,
  writeLink: mocks.writeLink,
  writeLinked: mocks.writeLinked,
  clearLink: mocks.clearLink,
}));
vi.mock('@/lib/auth/gotrue', () => ({ endSession: mocks.endSession }));
vi.mock('@/lib/auth/user-api', async (original) => ({
  UserApiError: (await original<typeof UserApi>()).UserApiError,
  completeSignUp: mocks.completeSignUp,
  claimWelcome: mocks.claimWelcome,
  getMyProfile: mocks.getMyProfile,
  createMergeTicket: mocks.createMergeTicket,
  redeemMergeTicket: mocks.redeemMergeTicket,
  saveMyEmail: mocks.saveMyEmail,
}));
vi.mock('@/lib/env/auth', () => ({ readAuthEnv: () => mocks.env }));
vi.mock('@/lib/report-server-error', () => ({ reportServerError: mocks.reportServerError }));
vi.mock('@/lib/orders/anonymous', () => ({ mergeAnonymousOrders: mocks.mergeAnonymousOrders }));

const {
  finishClaimAction,
  saveEmailAction,
  sendCodeAction,
  signOutToMenuAction,
  verifyCodeAction,
} = await import('./actions');

const rewardId = '7d1e2f3a-4b5c-4d6e-8f70-8192a3b4c5d6';
const details = {
  firstName: 'Sam',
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
  mocks.readLink.mockResolvedValue(null);
});

/** A session that signed in with Google alone, and the merge ticket it makes. */
const googleSession = () => fakeSession({ phone: '', email: 'sam@example.com' });
const TICKET = 'a'.repeat(64);
const pendingLink = { token: TICKET, phone: DINER_PHONE, userId: DINER_ID };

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
    const session = fakeSession({ user_metadata: { full_name: 'Sam Example' } });
    mocks.checkCode.mockResolvedValue({ ok: true, value: session });
    mocks.getMyProfile.mockResolvedValue(null);
    await expect(verifyCodeAction({ phone: DINER_PHONE, code: '123456' })).resolves.toEqual({
      ok: true,
      defaults: { firstName: 'Sam', birthday: null },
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

  it('brings along the orders of the anonymous session it replaces', async () => {
    const anonymous = fakeSession({ phone: '', is_anonymous: true });
    const session = fakeSession();
    mocks.currentSession.mockResolvedValue(anonymous);
    mocks.checkCode.mockResolvedValue({ ok: true, value: session });
    mocks.getMyProfile.mockResolvedValue(null);
    const result = await verifyCodeAction({ phone: DINER_PHONE, code: '123456' });
    expect(result.ok).toBe(true);
    // An anonymous session signs in to the number's account: the code does not add a number.
    expect(mocks.checkCode).toHaveBeenCalledWith(DINER_PHONE, '123456', false, expect.anything());
    expect(mocks.mergeAnonymousOrders).toHaveBeenCalledWith(anonymous, session, 'welcome');
  });

  it('passes on a wrong code', async () => {
    mocks.checkCode.mockResolvedValue({ ok: false, error: 'invalid_code' });
    await expect(verifyCodeAction({ phone: DINER_PHONE, code: '123456' })).resolves.toEqual({
      ok: false,
      error: 'invalid_code',
    });
    expect(mocks.writeSession).not.toHaveBeenCalled();
    expect(mocks.mergeAnonymousOrders).not.toHaveBeenCalled();
  });
});

describe('connecting Google to the account a number already has', () => {
  it('makes a merge ticket as the Google account and texts a sign-in code instead', async () => {
    const google = googleSession();
    mocks.currentSession.mockResolvedValue(google);
    mocks.sendCode.mockResolvedValue({ ok: false, error: 'phone_exists' });
    mocks.createMergeTicket.mockResolvedValue(TICKET);
    mocks.sendSignInCode.mockResolvedValue({ ok: true, value: null });
    await expect(sendCodeAction({ phone: DINER_PHONE })).resolves.toEqual({
      ok: true,
      linking: true,
    });
    expect(mocks.sendCode).toHaveBeenCalledTimes(1);
    expect(mocks.sendCode).toHaveBeenCalledWith(DINER_PHONE, google, expect.anything());
    expect(mocks.createMergeTicket).toHaveBeenCalledWith(google.accessToken);
    expect(mocks.writeLink).toHaveBeenCalledWith(pendingLink);
    expect(mocks.sendSignInCode).toHaveBeenCalledWith(DINER_PHONE, expect.anything());
  });

  it('refuses the number as before when no ticket can be made', async () => {
    mocks.currentSession.mockResolvedValue(googleSession());
    mocks.sendCode.mockResolvedValue({ ok: false, error: 'phone_exists' });
    // An account with more than Google (a restaurant's, say): expected, not reported.
    mocks.createMergeTicket.mockRejectedValue(new UserApiError('signed_out', 'not google only'));
    await expect(sendCodeAction({ phone: DINER_PHONE })).resolves.toEqual({
      ok: false,
      error: 'phone_exists',
    });
    mocks.createMergeTicket.mockRejectedValue(new UserApiError('unavailable', 'down'));
    await expect(sendCodeAction({ phone: DINER_PHONE })).resolves.toEqual({
      ok: false,
      error: 'phone_exists',
    });
    await Promise.all(scheduled.map((task) => task()));
    expect(mocks.reportServerError).toHaveBeenCalledTimes(1);
    expect(mocks.writeLink).not.toHaveBeenCalled();
    expect(mocks.sendSignInCode).not.toHaveBeenCalled();
  });

  it('passes on why the sign-in code was not sent', async () => {
    mocks.currentSession.mockResolvedValue(googleSession());
    mocks.sendCode.mockResolvedValue({ ok: false, error: 'phone_exists' });
    mocks.createMergeTicket.mockResolvedValue(TICKET);
    mocks.sendSignInCode.mockResolvedValue({ ok: false, error: 'sms_failed' });
    await expect(sendCodeAction({ phone: DINER_PHONE })).resolves.toEqual({
      ok: false,
      error: 'sms_failed',
    });
  });

  it('sends a sign-in code again for a resend, counted, without another ticket', async () => {
    mocks.currentSession.mockResolvedValue(googleSession());
    mocks.readLink.mockResolvedValue(pendingLink);
    mocks.sendCode.mockResolvedValue({ ok: true, value: null });
    await expect(sendCodeAction({ phone: DINER_PHONE })).resolves.toEqual({
      ok: true,
      linking: true,
    });
    expect(mocks.sendCode).toHaveBeenCalledWith(DINER_PHONE, null, expect.anything());
    expect(mocks.createMergeTicket).not.toHaveBeenCalled();
  });

  it('adds another number to the Google account as usual', async () => {
    const google = googleSession();
    mocks.currentSession.mockResolvedValue(google);
    mocks.readLink.mockResolvedValue({ ...pendingLink, phone: '+14165550188' });
    mocks.sendCode.mockResolvedValue({ ok: true, value: null });
    await expect(sendCodeAction({ phone: DINER_PHONE })).resolves.toEqual({ ok: true });
    expect(mocks.sendCode).toHaveBeenCalledWith(DINER_PHONE, google, expect.anything());
  });

  it("signs in to the number's account with its code, then redeems the ticket there", async () => {
    mocks.currentSession.mockResolvedValue(googleSession());
    mocks.readLink.mockResolvedValue(pendingLink);
    const phoneAccount = fakeSession({ sub: '5e6f7a8b-9c0d-4e1f-8a2b-3c4d5e6f7a8b' });
    mocks.checkCode.mockResolvedValue({ ok: true, value: phoneAccount });
    mocks.redeemMergeTicket.mockResolvedValue({
      orders_moved: 0,
      orders_skipped: 0,
      push_tokens_moved: 0,
      chat_sessions_moved: 0,
      google_linked: true,
    });
    mocks.getMyProfile.mockResolvedValue({
      firstName: 'Sam',
      email: 'sam@example.com',
      birthday: null,
      signedUp: true,
    });
    await expect(verifyCodeAction({ phone: DINER_PHONE, code: '123456' })).resolves.toEqual({
      ok: true,
      defaults: { firstName: 'Sam', birthday: null },
      link: { googleLinked: true, signedInAs: 'Sam' },
    });
    // A sign-in code (`sms`), not one that adds the number to the Google account.
    expect(mocks.checkCode).toHaveBeenCalledWith(DINER_PHONE, '123456', false, expect.anything());
    expect(mocks.writeSession).toHaveBeenCalledWith(phoneAccount);
    expect(mocks.redeemMergeTicket).toHaveBeenCalledWith(phoneAccount.accessToken, TICKET);
    expect(mocks.clearLink).toHaveBeenCalled();
    // For the reward page, should the claim page go straight to a gift the account has.
    expect(mocks.writeLinked).toHaveBeenCalledWith(true);
    expect(mocks.writeSession.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.redeemMergeTicket.mock.invocationCallOrder[0] ?? 0,
    );
  });

  it('keeps the diner signed in when Google could not be connected', async () => {
    mocks.currentSession.mockResolvedValue(googleSession());
    mocks.readLink.mockResolvedValue(pendingLink);
    mocks.checkCode.mockResolvedValue({ ok: true, value: fakeSession() });
    mocks.getMyProfile.mockResolvedValue(null);
    mocks.redeemMergeTicket.mockResolvedValue({
      orders_moved: 0,
      orders_skipped: 0,
      push_tokens_moved: 0,
      chat_sessions_moved: 0,
      google_linked: false,
    });
    await expect(verifyCodeAction({ phone: DINER_PHONE, code: '123456' })).resolves.toMatchObject({
      ok: true,
      link: { googleLinked: false },
    });
    mocks.redeemMergeTicket.mockRejectedValue(new UserApiError('unavailable', 'down'));
    await expect(verifyCodeAction({ phone: DINER_PHONE, code: '123456' })).resolves.toMatchObject({
      ok: true,
      link: { googleLinked: false },
    });
    await Promise.all(scheduled.map((task) => task()));
    expect(mocks.reportServerError).toHaveBeenCalledTimes(1);
    expect(mocks.writeLinked).toHaveBeenLastCalledWith(false);
  });

  it('keeps the ticket for another try after a wrong code', async () => {
    mocks.currentSession.mockResolvedValue(googleSession());
    mocks.readLink.mockResolvedValue(pendingLink);
    mocks.checkCode.mockResolvedValue({ ok: false, error: 'invalid_code' });
    await expect(verifyCodeAction({ phone: DINER_PHONE, code: '123456' })).resolves.toEqual({
      ok: false,
      error: 'invalid_code',
    });
    expect(mocks.checkCode).toHaveBeenCalledWith(DINER_PHONE, '123456', false, expect.anything());
    expect(mocks.clearLink).not.toHaveBeenCalled();
    expect(mocks.redeemMergeTicket).not.toHaveBeenCalled();
  });

  it('ignores a ticket made by another session, or for another number', async () => {
    mocks.currentSession.mockResolvedValue(googleSession());
    mocks.readLink.mockResolvedValue({
      ...pendingLink,
      userId: '9f8e7d6c-5b4a-4392-8170-6f5e4d3c2b1a',
    });
    mocks.checkCode.mockResolvedValue({ ok: true, value: fakeSession() });
    mocks.getMyProfile.mockResolvedValue(null);
    const result = await verifyCodeAction({ phone: DINER_PHONE, code: '123456' });
    expect(result).not.toHaveProperty('link');
    // Adding the number to the Google account, as without a ticket.
    expect(mocks.checkCode).toHaveBeenCalledWith(DINER_PHONE, '123456', true, expect.anything());
    expect(mocks.redeemMergeTicket).not.toHaveBeenCalled();
  });

  it('reads no ticket when the diner signed in with the number itself', async () => {
    mocks.readLink.mockResolvedValue(pendingLink);
    mocks.checkCode.mockResolvedValue({ ok: true, value: fakeSession() });
    mocks.getMyProfile.mockResolvedValue(null);
    const result = await verifyCodeAction({ phone: DINER_PHONE, code: '123456' });
    expect(result).not.toHaveProperty('link');
    expect(mocks.redeemMergeTicket).not.toHaveBeenCalled();
    expect(mocks.writeLinked).not.toHaveBeenCalled();
  });
});

describe('finishing the claim', () => {
  const input = { restaurantSlug: 'bella-casa', details, promoConsent: true };

  it('names the fields to fix', async () => {
    const bad = { ...input, details: { ...details, firstName: ' ', acceptTerms: false } };
    await expect(finishClaimAction(bad)).resolves.toEqual({
      ok: false,
      error: 'invalid',
      fields: ['firstName', 'acceptTerms'],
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
    // The email is asked for on the gift's page instead; one saved before stays.
    expect(mocks.completeSignUp).toHaveBeenCalledWith(session.accessToken, {
      ...details,
      email: null,
    });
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
      fields: ['firstName'],
    });
    mocks.completeSignUp.mockRejectedValue(new UserApiError('unavailable', 'down'));
    await expect(finishClaimAction(input)).resolves.toEqual({ ok: false, error: 'unavailable' });
  });
});

describe('leaving an email under a new gift', () => {
  const idle = { status: 'idle' } as const;
  const form = (email?: string) => {
    const data = new FormData();
    if (email !== undefined) data.set('email', email);
    return data;
  };

  it('saves it to the account', async () => {
    const session = fakeSession();
    mocks.currentSession.mockResolvedValue(session);
    await expect(saveEmailAction(idle, form(' sam@example.com '))).resolves.toEqual({
      status: 'saved',
      email: 'sam@example.com',
    });
    expect(mocks.saveMyEmail).toHaveBeenCalledWith(session.accessToken, 'sam@example.com');
  });

  it('gives back what is not an email address, without asking the database', async () => {
    mocks.currentSession.mockResolvedValue(fakeSession());
    for (const typed of ['', 'sam', 'sam@example', `${'s'.repeat(250)}@example.com`]) {
      await expect(saveEmailAction(idle, form(typed))).resolves.toEqual({
        status: 'failed',
        error: 'invalid',
        email: typed,
      });
    }
    await expect(saveEmailAction(idle, form())).resolves.toMatchObject({ error: 'invalid' });
    expect(mocks.saveMyEmail).not.toHaveBeenCalled();
  });

  it('says when it could not be saved, and reports only what is not expected', async () => {
    const typed = form('sam@example.com');
    const failed = { status: 'failed', email: 'sam@example.com' };
    await expect(saveEmailAction(idle, typed)).resolves.toEqual({
      ...failed,
      error: 'unavailable',
    });

    mocks.currentSession.mockResolvedValue(fakeSession());
    mocks.saveMyEmail.mockRejectedValue(new UserApiError('refused', 'bad email'));
    await expect(saveEmailAction(idle, typed)).resolves.toEqual({ ...failed, error: 'invalid' });
    expect(scheduled).toHaveLength(0);

    mocks.saveMyEmail.mockRejectedValue(new UserApiError('unavailable', 'down'));
    await expect(saveEmailAction(idle, typed)).resolves.toEqual({
      ...failed,
      error: 'unavailable',
    });
    await Promise.all(scheduled.map((task) => task()));
    expect(mocks.reportServerError).toHaveBeenCalledTimes(1);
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
