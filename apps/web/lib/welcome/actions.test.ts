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
  clearLink: vi.fn(),
  endSession: vi.fn(),
  completeSignUp: vi.fn(),
  claimOrderPerks: vi.fn(),
  getMyOrderPerks: vi.fn(),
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
  clearLink: mocks.clearLink,
}));
vi.mock('@/lib/auth/gotrue', () => ({ endSession: mocks.endSession }));
vi.mock('@/lib/auth/user-api', async (original) => ({
  UserApiError: (await original<typeof UserApi>()).UserApiError,
  completeSignUp: mocks.completeSignUp,
  claimOrderPerks: mocks.claimOrderPerks,
  getMyOrderPerks: mocks.getMyOrderPerks,
  getMyProfile: mocks.getMyProfile,
  createMergeTicket: mocks.createMergeTicket,
  redeemMergeTicket: mocks.redeemMergeTicket,
  saveMyEmail: mocks.saveMyEmail,
}));
vi.mock('@/lib/env/auth', () => ({ readAuthEnv: () => mocks.env }));
vi.mock('@/lib/report-server-error', () => ({ reportServerError: mocks.reportServerError }));
vi.mock('@/lib/orders/anonymous', () => ({ mergeAnonymousOrders: mocks.mergeAnonymousOrders }));

const {
  claimOrderAction,
  finishClaimAction,
  sendCodeAction,
  signOutToMenuAction,
  verifyCodeAction,
} = await import('./actions');

const order = { restaurantSlug: 'bella-casa', orderId: '4a3b2c1d-5e6f-4708-9a1b-2c3d4e5f6071' };
const ORDER_PAGE = `/r/bella-casa/order/${order.orderId}`;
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
  mocks.readLink.mockResolvedValue(null);
  mocks.claimOrderPerks.mockResolvedValue({ ok: true, perks: null });
});

/** The code step, as the claim screen sends it. */
const verify = (input: Record<string, unknown> = {}) =>
  verifyCodeAction({
    phone: DINER_PHONE,
    code: '123456',
    order,
    acceptTerms: false,
    promoConsent: false,
    ...input,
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
    await expect(sendCodeAction({ phone: DINER_PHONE, robotToken: 'a-token' })).resolves.toEqual({
      ok: true,
    });
    expect(mocks.sendCode).toHaveBeenLastCalledWith(
      DINER_PHONE,
      null,
      expect.objectContaining({ ip: undefined }),
      'a-token',
    );
    mocks.env.VERCEL = true;
    await sendCodeAction({ phone: DINER_PHONE });
    expect(mocks.sendCode).toHaveBeenLastCalledWith(
      DINER_PHONE,
      null,
      expect.objectContaining({ ip: '203.0.113.7' }),
      undefined,
    );
  });

  it('adds the number to an account signed in with Google', async () => {
    const google = fakeSession({ phone: '', email: 'sam@example.com' });
    mocks.currentSession.mockResolvedValue(google);
    mocks.sendCode.mockResolvedValue({ ok: true, value: null });
    await sendCodeAction({ phone: DINER_PHONE });
    expect(mocks.sendCode).toHaveBeenLastCalledWith(
      DINER_PHONE,
      google,
      expect.anything(),
      undefined,
    );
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
    await expect(verify({ code: '12a456' })).resolves.toEqual({
      ok: false,
      error: 'invalid_code',
    });
    expect(mocks.checkCode).not.toHaveBeenCalled();
  });

  it('saves the session and fills in what the account knows', async () => {
    const session = fakeSession({ user_metadata: { full_name: 'Sam Example' } });
    mocks.checkCode.mockResolvedValue({ ok: true, value: session });
    mocks.getMyProfile.mockResolvedValue(null);
    await expect(verify()).resolves.toEqual({
      ok: true,
      defaults: { firstName: 'Sam', email: '', birthday: null, emailOnly: false },
      googleLinked: null,
    });
    expect(mocks.checkCode).toHaveBeenCalledWith(DINER_PHONE, '123456', false, expect.anything());
    expect(mocks.writeSession).toHaveBeenCalledWith(session);
    expect(mocks.claimOrderPerks).not.toHaveBeenCalled();
  });

  const signedUp = {
    firstName: 'Sam',
    email: 'sam@example.com',
    birthday: null,
    signedUp: true,
  };

  it('is all it takes for a guest who signed up before', async () => {
    const session = fakeSession();
    mocks.checkCode.mockResolvedValue({ ok: true, value: session });
    mocks.getMyProfile.mockResolvedValue(signedUp);
    await expect(verify()).rejects.toEqual(new Redirected(`${ORDER_PAGE}?claim=claimed`));
    expect(mocks.completeSignUp).not.toHaveBeenCalled();
    expect(mocks.saveMyEmail).not.toHaveBeenCalled();
    expect(mocks.claimOrderPerks).toHaveBeenCalledWith(
      session.accessToken,
      { orderId: order.orderId, promoConsent: false, qrCode: null },
      PROMO_CONSENT_VERSIONS,
    );
  });

  it('asks an account without an email for one, unless the order has no gift to give', async () => {
    mocks.checkCode.mockResolvedValue({ ok: true, value: fakeSession() });
    mocks.getMyProfile.mockResolvedValue({ ...signedUp, email: null });
    mocks.getMyOrderPerks.mockResolvedValue({ needs: 'email', gift: null, points: null });
    await expect(verify()).resolves.toMatchObject({ ok: true, defaults: { emailOnly: true } });
    // Not known: asking is the way on that always works.
    mocks.getMyOrderPerks.mockRejectedValue(new UserApiError('unavailable', 'down'));
    await expect(verify()).resolves.toMatchObject({ ok: true, defaults: { emailOnly: true } });
    expect(mocks.claimOrderPerks).not.toHaveBeenCalled();

    mocks.getMyOrderPerks.mockResolvedValue({ needs: 'claim', gift: null, points: null });
    await expect(verify()).rejects.toEqual(new Redirected(`${ORDER_PAGE}?claim=claimed`));
    expect(mocks.saveMyEmail).not.toHaveBeenCalled();
  });

  it('leaves the button on the order when it could not be claimed', async () => {
    mocks.checkCode.mockResolvedValue({ ok: true, value: fakeSession() });
    mocks.getMyProfile.mockResolvedValue(signedUp);
    mocks.claimOrderPerks.mockRejectedValue(new UserApiError('unavailable', 'down'));
    await expect(verify()).rejects.toEqual(new Redirected(`${ORDER_PAGE}?claim=failed`));
    await Promise.all(scheduled.map((task) => task()));
    expect(mocks.reportServerError).toHaveBeenCalledTimes(1);
    // Nothing to give any more (cancelled meanwhile): the order's page has nothing to add.
    mocks.claimOrderPerks.mockResolvedValue({ ok: false, error: 'unavailable' });
    await expect(verify()).rejects.toEqual(new Redirected(ORDER_PAGE));
  });

  it('stays signed in when the profile cannot be read', async () => {
    mocks.checkCode.mockResolvedValue({ ok: true, value: fakeSession() });
    mocks.getMyProfile.mockRejectedValue(new UserApiError('unavailable', 'down'));
    const result = await verify();
    expect(result.ok).toBe(true);
    expect(mocks.writeSession).toHaveBeenCalled();
  });

  it('brings along the orders of the anonymous session it replaces', async () => {
    const anonymous = fakeSession({ phone: '', is_anonymous: true });
    const session = fakeSession();
    mocks.currentSession.mockResolvedValue(anonymous);
    mocks.checkCode.mockResolvedValue({ ok: true, value: session });
    mocks.getMyProfile.mockResolvedValue(null);
    const result = await verify();
    expect(result.ok).toBe(true);
    // An anonymous session signs in to the number's account: the code does not add a number.
    expect(mocks.checkCode).toHaveBeenCalledWith(DINER_PHONE, '123456', false, expect.anything());
    expect(mocks.mergeAnonymousOrders).toHaveBeenCalledWith(anonymous, session, 'welcome');
  });

  it('passes on a wrong code', async () => {
    mocks.checkCode.mockResolvedValue({ ok: false, error: 'invalid_code' });
    await expect(verify()).resolves.toEqual({
      ok: false,
      error: 'invalid_code',
    });
    expect(mocks.writeSession).not.toHaveBeenCalled();
    expect(mocks.mergeAnonymousOrders).not.toHaveBeenCalled();
  });
});

describe('signing up with Google and a number', () => {
  const google = () =>
    fakeSession({
      phone: '',
      email: 'sam@example.com',
      user_metadata: { full_name: 'Sam Example' },
    });

  it("takes the name and email from Google: the number's code is the last step", async () => {
    mocks.currentSession.mockResolvedValue(google());
    const session = fakeSession({ email: 'sam@example.com' });
    mocks.checkCode.mockResolvedValue({ ok: true, value: session });
    mocks.getMyProfile.mockResolvedValue(null);
    await expect(verify({ acceptTerms: true, promoConsent: true })).rejects.toEqual(
      new Redirected(`${ORDER_PAGE}?claim=claimed`),
    );
    expect(mocks.checkCode).toHaveBeenCalledWith(DINER_PHONE, '123456', true, expect.anything());
    expect(mocks.completeSignUp).toHaveBeenCalledWith(session.accessToken, {
      firstName: 'Sam',
      email: 'sam@example.com',
      birthday: null,
      acceptTerms: true,
    });
    expect(mocks.claimOrderPerks).toHaveBeenCalledWith(
      session.accessToken,
      expect.objectContaining({ promoConsent: true }),
      PROMO_CONSENT_VERSIONS,
    );
  });

  it('asks for what is missing: a name, or the terms', async () => {
    mocks.currentSession.mockResolvedValue(fakeSession({ phone: '', email: 'sam@example.com' }));
    mocks.checkCode.mockResolvedValue({ ok: true, value: fakeSession() });
    mocks.getMyProfile.mockResolvedValue(null);
    await expect(verify({ acceptTerms: true })).resolves.toMatchObject({
      ok: true,
      defaults: { firstName: '', email: 'sam@example.com' },
    });
    mocks.currentSession.mockResolvedValue(google());
    await expect(verify()).resolves.toMatchObject({ ok: true, defaults: { firstName: 'Sam' } });
    expect(mocks.completeSignUp).not.toHaveBeenCalled();
  });

  it('falls back to the details when they could not be saved', async () => {
    mocks.currentSession.mockResolvedValue(google());
    mocks.checkCode.mockResolvedValue({ ok: true, value: fakeSession() });
    mocks.getMyProfile.mockResolvedValue(null);
    mocks.completeSignUp.mockRejectedValueOnce(new UserApiError('unavailable', 'down'));
    await expect(verify({ acceptTerms: true })).resolves.toMatchObject({
      ok: true,
      defaults: { firstName: 'Sam', email: 'sam@example.com' },
    });
    expect(mocks.claimOrderPerks).not.toHaveBeenCalled();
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
    expect(mocks.sendCode).toHaveBeenCalledWith(DINER_PHONE, google, expect.anything(), undefined);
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
    expect(mocks.sendCode).toHaveBeenCalledWith(DINER_PHONE, null, expect.anything(), undefined);
    expect(mocks.createMergeTicket).not.toHaveBeenCalled();
  });

  it('adds another number to the Google account as usual', async () => {
    const google = googleSession();
    mocks.currentSession.mockResolvedValue(google);
    mocks.readLink.mockResolvedValue({ ...pendingLink, phone: '+14165550188' });
    mocks.sendCode.mockResolvedValue({ ok: true, value: null });
    await expect(sendCodeAction({ phone: DINER_PHONE })).resolves.toEqual({ ok: true });
    expect(mocks.sendCode).toHaveBeenCalledWith(DINER_PHONE, google, expect.anything(), undefined);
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
    // That account has all it takes, so the order is claimed; its page says Google is connected.
    await expect(verify()).rejects.toEqual(
      new Redirected(`${ORDER_PAGE}?claim=claimed&google=linked`),
    );
    // A sign-in code (`sms`), not one that adds the number to the Google account.
    expect(mocks.checkCode).toHaveBeenCalledWith(DINER_PHONE, '123456', false, expect.anything());
    expect(mocks.writeSession).toHaveBeenCalledWith(phoneAccount);
    expect(mocks.redeemMergeTicket).toHaveBeenCalledWith(phoneAccount.accessToken, TICKET);
    expect(mocks.clearLink).toHaveBeenCalled();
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
    await expect(verify()).resolves.toMatchObject({
      ok: true,
      googleLinked: false,
    });
    mocks.redeemMergeTicket.mockRejectedValue(new UserApiError('unavailable', 'down'));
    await expect(verify()).resolves.toMatchObject({
      ok: true,
      googleLinked: false,
    });
    await Promise.all(scheduled.map((task) => task()));
    expect(mocks.reportServerError).toHaveBeenCalledTimes(1);
  });

  it('keeps the ticket for another try after a wrong code', async () => {
    mocks.currentSession.mockResolvedValue(googleSession());
    mocks.readLink.mockResolvedValue(pendingLink);
    mocks.checkCode.mockResolvedValue({ ok: false, error: 'invalid_code' });
    await expect(verify()).resolves.toEqual({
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
    const result = await verify();
    expect(result).toMatchObject({ ok: true, googleLinked: null });
    // Adding the number to the Google account, as without a ticket.
    expect(mocks.checkCode).toHaveBeenCalledWith(DINER_PHONE, '123456', true, expect.anything());
    expect(mocks.redeemMergeTicket).not.toHaveBeenCalled();
  });

  it('reads no ticket when the diner signed in with the number itself', async () => {
    mocks.readLink.mockResolvedValue(pendingLink);
    mocks.checkCode.mockResolvedValue({ ok: true, value: fakeSession() });
    mocks.getMyProfile.mockResolvedValue(null);
    const result = await verify();
    expect(result).toMatchObject({ ok: true, googleLinked: null });
    expect(mocks.redeemMergeTicket).not.toHaveBeenCalled();
  });
});

describe('finishing the claim', () => {
  const input = { order, details, emailOnly: false, promoConsent: true };

  it('names the fields to fix', async () => {
    const bad = { ...input, details: { ...details, firstName: ' ', acceptTerms: false } };
    await expect(finishClaimAction(bad)).resolves.toEqual({
      ok: false,
      error: 'invalid',
      fields: ['firstName', 'acceptTerms'],
    });
    // The gift asks for an email, which an account can do without.
    const noEmail = { ...input, details: { ...details, email: null } };
    await expect(finishClaimAction(noEmail)).resolves.toMatchObject({ fields: ['email'] });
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
    await expect(finishClaimAction(input)).rejects.toEqual(
      new Redirected(`${ORDER_PAGE}?claim=claimed`),
    );
    expect(mocks.completeSignUp).toHaveBeenCalledWith(session.accessToken, details);
    expect(mocks.claimOrderPerks).toHaveBeenCalledWith(
      session.accessToken,
      { orderId: order.orderId, promoConsent: true, qrCode: '7KQ2MXPA' },
      PROMO_CONSENT_VERSIONS,
    );
    expect(mocks.completeSignUp.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.claimOrderPerks.mock.invocationCallOrder[0] ?? 0,
    );
  });

  it('saves only an email for an account that has the rest', async () => {
    const session = fakeSession();
    mocks.currentSession.mockResolvedValue(session);
    const only = { ...input, emailOnly: true, details: { email: 'sam@example.com' } };
    await expect(finishClaimAction(only)).rejects.toEqual(
      new Redirected(`${ORDER_PAGE}?claim=claimed`),
    );
    expect(mocks.saveMyEmail).toHaveBeenCalledWith(session.accessToken, 'sam@example.com');
    expect(mocks.completeSignUp).not.toHaveBeenCalled();
    await expect(
      finishClaimAction({ ...only, details: { email: 'sam@example' } }),
    ).resolves.toEqual({ ok: false, error: 'invalid', fields: ['email'] });
  });

  it('ignores a scanned code that is not one', async () => {
    mocks.currentSession.mockResolvedValue(fakeSession());
    requestCookies.set('abar_qr', '<script>');
    await expect(finishClaimAction(input)).rejects.toBeInstanceOf(Redirected);
    expect(mocks.claimOrderPerks).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ qrCode: null }),
      expect.anything(),
    );
  });

  it('takes no order that is not one', async () => {
    mocks.currentSession.mockResolvedValue(fakeSession());
    for (const bad of [
      { ...order, orderId: '../../rewards' },
      { ...order, restaurantSlug: '//evil.example' },
    ]) {
      await expect(finishClaimAction({ ...input, order: bad })).resolves.toMatchObject({
        ok: false,
      });
    }
    expect(mocks.completeSignUp).not.toHaveBeenCalled();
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
    expect(mocks.claimOrderPerks).not.toHaveBeenCalled();
  });
});

describe('one tap on the order, for a guest who has all it takes', () => {
  const form = (fields: Record<string, string> = order) => {
    const data = new FormData();
    // As Next.js sends it.
    data.set('$ACTION_ID_0123', '');
    for (const [name, value] of Object.entries(fields)) data.set(name, value);
    return data;
  };

  it('claims it and goes back to its page', async () => {
    const session = fakeSession();
    mocks.currentSession.mockResolvedValue(session);
    await expect(claimOrderAction(form())).rejects.toEqual(
      new Redirected(`${ORDER_PAGE}?claim=claimed`),
    );
    // No offers box here: nothing is agreed to.
    expect(mocks.claimOrderPerks).toHaveBeenCalledWith(
      session.accessToken,
      expect.objectContaining({ orderId: order.orderId, promoConsent: false }),
      PROMO_CONSENT_VERSIONS,
    );
  });

  it('says when it did not work, and goes home for anything that is not an order', async () => {
    await expect(claimOrderAction(form())).rejects.toEqual(
      new Redirected(`${ORDER_PAGE}?claim=failed`),
    );
    mocks.currentSession.mockRejectedValue(new Error('down'));
    await expect(claimOrderAction(form())).rejects.toEqual(
      new Redirected(`${ORDER_PAGE}?claim=failed`),
    );
    await expect(claimOrderAction(form({ restaurantSlug: 'x', orderId: 'y' }))).rejects.toEqual(
      new Redirected('/'),
    );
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
