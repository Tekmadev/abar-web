/** @vitest-environment node */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { AuthEnv } from '@/lib/env/auth';
import { DINER_PHONE, fakeSession } from '@/test/auth-fixture';

import {
  authCallOptions,
  CHECK_CODE_LIMITS,
  checkCode,
  type CodeRequestContext,
  createCodeLimiters,
  SEND_CODE_LIMITS,
  sendCode,
  sendSignInCode,
} from './codes';

const gotrue = vi.hoisted(() => ({
  sendPhoneCode: vi.fn(() => Promise.resolve({ ok: true as const, value: null })),
  requestPhoneChange: vi.fn(() => Promise.resolve({ ok: true as const, value: null })),
  verifyPhoneCode: vi.fn(() =>
    Promise.resolve({
      ok: true as const,
      value: { accessToken: 'a.b.c', refreshToken: 'r', expiresAt: 1 },
    }),
  ),
}));
vi.mock('./gotrue', () => gotrue);

const robot = vi.hoisted(() => ({ isPerson: vi.fn(() => Promise.resolve(true)) }));
vi.mock('./robot-check', () => robot);

const off: AuthEnv = {
  ABAR_GOOGLE_SIGN_IN: false,
  ABAR_AUTH_FORWARD_IP: false,
  SUPABASE_SECRET_KEY: undefined,
  VERCEL: false,
};

let context: CodeRequestContext;

beforeEach(() => {
  vi.clearAllMocks();
  context = { env: off, ip: '203.0.113.7', limiters: createCodeLimiters(), now: 1_000_000 };
});

/** Fictional numbers in the 555-01xx range. */
const phone = (n: number) => `+1416555${String(100 + n).padStart(4, '0')}`;

describe('texting a code', () => {
  it('signs in with the number, or adds it to a signed-in account', async () => {
    await sendCode(DINER_PHONE, null, context);
    expect(gotrue.sendPhoneCode).toHaveBeenCalledWith(DINER_PHONE, {});
    const google = fakeSession({ phone: '' });
    await sendCode(DINER_PHONE, google, context);
    expect(gotrue.requestPhoneChange).toHaveBeenCalledWith(google.accessToken, DINER_PHONE, {});
  });

  it('limits codes to one number', async () => {
    for (let i = 0; i < SEND_CODE_LIMITS.perPhone.perKey.max; i += 1) {
      expect(
        (await sendCode(DINER_PHONE, null, { ...context, ip: `203.0.113.${String(i)}` })).ok,
      ).toBe(true);
    }
    await expect(sendCode(DINER_PHONE, null, { ...context, ip: '198.51.100.1' })).resolves.toEqual({
      ok: false,
      error: 'too_many_attempts',
    });
    expect(gotrue.sendPhoneCode).toHaveBeenCalledTimes(SEND_CODE_LIMITS.perPhone.perKey.max);
  });

  it('limits codes from one address', async () => {
    for (let i = 0; i < SEND_CODE_LIMITS.perIp.perKey.max; i += 1) {
      expect((await sendCode(phone(i), null, context)).ok).toBe(true);
    }
    await expect(sendCode(phone(50), null, context)).resolves.toEqual({
      ok: false,
      error: 'too_many_attempts',
    });
  });

  it('counts again once the window has passed', async () => {
    for (let i = 0; i < SEND_CODE_LIMITS.perPhone.perKey.max; i += 1) {
      await sendCode(DINER_PHONE, null, { ...context, ip: undefined });
    }
    const later = {
      ...context,
      ip: undefined,
      now: context.now + SEND_CODE_LIMITS.perPhone.perKey.windowMs + 1,
    };
    expect((await sendCode(DINER_PHONE, null, later)).ok).toBe(true);
  });
});

describe('the check against robots before a text', () => {
  it("hands on what the page got, with the request's address", async () => {
    await sendCode(DINER_PHONE, null, context, 'a-token');
    expect(robot.isPerson).toHaveBeenCalledWith('a-token', context);
  });

  it('texts nothing to a robot, and does not count its request', async () => {
    robot.isPerson.mockResolvedValue(false);
    for (let i = 0; i < SEND_CODE_LIMITS.perPhone.perKey.max * 2; i += 1) {
      await expect(sendCode(DINER_PHONE, null, context)).resolves.toEqual({
        ok: false,
        error: 'robot_check',
      });
    }
    expect(gotrue.sendPhoneCode).not.toHaveBeenCalled();
    robot.isPerson.mockResolvedValue(true);
    expect((await sendCode(DINER_PHONE, null, context)).ok).toBe(true);
  });
});

describe('a sign-in code after adding the number found its account', () => {
  it('texts a sign-in code without counting the request again', async () => {
    for (let i = 0; i < SEND_CODE_LIMITS.perPhone.perKey.max; i += 1) {
      await sendCode(DINER_PHONE, null, context);
    }
    expect((await sendCode(DINER_PHONE, null, context)).ok).toBe(false);
    // The request that found the account was counted; this one is its text, not a new request.
    await expect(sendSignInCode(DINER_PHONE, context)).resolves.toEqual({ ok: true, value: null });
    expect(gotrue.sendPhoneCode).toHaveBeenLastCalledWith(DINER_PHONE, {});
  });
});

describe('checking a code', () => {
  it('checks a sign-in code, or one that adds a number', async () => {
    await checkCode(DINER_PHONE, '123456', false, context);
    expect(gotrue.verifyPhoneCode).toHaveBeenLastCalledWith(DINER_PHONE, '123456', 'sms', {});
    await checkCode(DINER_PHONE, '123456', true, context);
    expect(gotrue.verifyPhoneCode).toHaveBeenLastCalledWith(
      DINER_PHONE,
      '123456',
      'phone_change',
      {},
    );
  });

  it('limits tries on one number', async () => {
    for (let i = 0; i < CHECK_CODE_LIMITS.perPhone.perKey.max; i += 1) {
      await checkCode(DINER_PHONE, '000000', false, context);
    }
    await expect(checkCode(DINER_PHONE, '123456', false, context)).resolves.toEqual({
      ok: false,
      error: 'too_many_attempts',
    });
  });
});

describe("passing the diner's address to Supabase", () => {
  const on: AuthEnv = { ...off, ABAR_AUTH_FORWARD_IP: true, SUPABASE_SECRET_KEY: 'sb_secret_test' };

  it('uses the secret key and the address when switched on', () => {
    expect(authCallOptions({ env: on, ip: '203.0.113.7' })).toEqual({
      apiKey: 'sb_secret_test',
      forwardedFor: '203.0.113.7',
    });
  });

  it('does nothing when off, without the key, or without an address', () => {
    expect(authCallOptions({ env: off, ip: '203.0.113.7' })).toEqual({});
    expect(
      authCallOptions({ env: { ...on, SUPABASE_SECRET_KEY: undefined }, ip: '203.0.113.7' }),
    ).toEqual({});
    expect(authCallOptions({ env: on, ip: undefined })).toEqual({});
  });

  it('uses the secret key while the site checks for robots, so Supabase does not ask again', () => {
    const checks = { ...on, TURNSTILE_SECRET_KEY: 'test-secret' };
    expect(authCallOptions({ env: checks, ip: undefined })).toEqual({ apiKey: 'sb_secret_test' });
    expect(
      authCallOptions({ env: { ...checks, ABAR_AUTH_FORWARD_IP: false }, ip: '203.0.113.7' }),
    ).toEqual({ apiKey: 'sb_secret_test' });
    expect(authCallOptions({ env: checks, ip: '203.0.113.7' })).toEqual({
      apiKey: 'sb_secret_test',
      forwardedFor: '203.0.113.7',
    });
  });
});
