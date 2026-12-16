/** @vitest-environment node */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type * as UserApi from '@/lib/auth/user-api';
import { UserApiError } from '@/lib/auth/user-api';
import { fakeSession } from '@/test/auth-fixture';

import {
  ANONYMOUS_SESSION_LIMITS,
  createAnonymousLimiter,
  mergeAnonymousOrders,
  startAnonymousSession,
} from './anonymous';

const scheduled: (() => unknown)[] = [];
vi.mock('next/server', () => ({
  after: (task: () => unknown) => {
    scheduled.push(task);
  },
}));

const mocks = vi.hoisted(() => ({
  signInAnonymously: vi.fn(),
  refreshSession: vi.fn(),
  createMergeTicket: vi.fn(),
  redeemMergeTicket: vi.fn(),
  reportServerError: vi.fn(() => Promise.resolve()),
}));
vi.mock('@/lib/auth/gotrue', () => ({
  signInAnonymously: mocks.signInAnonymously,
  refreshSession: mocks.refreshSession,
}));
vi.mock('@/lib/auth/user-api', async (original) => ({
  ...(await original<typeof UserApi>()),
  createMergeTicket: mocks.createMergeTicket,
  redeemMergeTicket: mocks.redeemMergeTicket,
}));
vi.mock('@/lib/report-server-error', () => ({ reportServerError: mocks.reportServerError }));

const env = {
  ABAR_GOOGLE_SIGN_IN: false,
  ABAR_AUTH_FORWARD_IP: true,
  SUPABASE_SECRET_KEY: 'sb_secret_test',
  VERCEL: true,
};
const TICKET = 'b'.repeat(64);
const anonymous = () =>
  fakeSession({ sub: 'a0a0a0a0-0000-4000-8000-000000000001', phone: '', is_anonymous: true });

beforeEach(() => {
  vi.clearAllMocks();
  scheduled.length = 0;
});

describe('starting an anonymous session', () => {
  it("asks Supabase with the diner's address when forwarding is on", async () => {
    const session = anonymous();
    mocks.signInAnonymously.mockResolvedValue({ ok: true, value: session });
    const context = { env, ip: '203.0.113.7', limiter: createAnonymousLimiter(), now: 0 };
    await expect(startAnonymousSession(context)).resolves.toEqual({ ok: true, value: session });
    expect(mocks.signInAnonymously).toHaveBeenCalledWith({
      apiKey: 'sb_secret_test',
      forwardedFor: '203.0.113.7',
    });
  });

  it('stops an address after its hourly limit, while others still get one', async () => {
    mocks.signInAnonymously.mockResolvedValue({ ok: true, value: anonymous() });
    const limiter = createAnonymousLimiter();
    const at = (ip: string) => ({ env, ip, limiter, now: 1000 });
    for (let index = 0; index < ANONYMOUS_SESSION_LIMITS.perKey.max; index += 1) {
      await startAnonymousSession(at('203.0.113.7'));
    }
    await expect(startAnonymousSession(at('203.0.113.7'))).resolves.toEqual({
      ok: false,
      error: 'too_many_attempts',
    });
    await expect(startAnonymousSession(at('198.51.100.4'))).resolves.toMatchObject({ ok: true });
    expect(mocks.signInAnonymously).toHaveBeenCalledTimes(ANONYMOUS_SESSION_LIMITS.perKey.max + 1);
  });
});

describe('bringing anonymous orders along on sign-in', () => {
  it('makes a ticket as the anonymous session and redeems it as the new one', async () => {
    const from = anonymous();
    const into = fakeSession();
    mocks.createMergeTicket.mockResolvedValue(TICKET);
    mocks.redeemMergeTicket.mockResolvedValue({ orders_moved: 1, google_linked: false });
    await expect(mergeAnonymousOrders(from, into, 'welcome')).resolves.toBe('merged');
    expect(mocks.createMergeTicket).toHaveBeenCalledWith(from.accessToken);
    expect(mocks.redeemMergeTicket).toHaveBeenCalledWith(into.accessToken, TICKET);
  });

  it('does nothing without an anonymous session before', async () => {
    await expect(mergeAnonymousOrders(null, fakeSession(), 'welcome')).resolves.toBe('skipped');
    await expect(mergeAnonymousOrders(fakeSession(), fakeSession(), 'welcome')).resolves.toBe(
      'skipped',
    );
    expect(mocks.createMergeTicket).not.toHaveBeenCalled();
  });

  it('refreshes an anonymous session about to expire first', async () => {
    const stale = { ...anonymous(), expiresAt: 0 };
    const fresh = anonymous();
    mocks.refreshSession.mockResolvedValue({ ok: true, value: fresh });
    mocks.createMergeTicket.mockResolvedValue(TICKET);
    mocks.redeemMergeTicket.mockResolvedValue({ orders_moved: 0, google_linked: false });
    await expect(mergeAnonymousOrders(stale, fakeSession(), 'welcome')).resolves.toBe('merged');
    expect(mocks.refreshSession).toHaveBeenCalledWith(stale.refreshToken);
    expect(mocks.createMergeTicket).toHaveBeenCalledWith(fresh.accessToken);
  });

  it('skips one that has ended, and reports a failure without throwing', async () => {
    mocks.refreshSession.mockResolvedValue({ ok: false, error: 'session_expired' });
    await expect(
      mergeAnonymousOrders({ ...anonymous(), expiresAt: 0 }, fakeSession(), 'welcome'),
    ).resolves.toBe('skipped');

    mocks.createMergeTicket.mockRejectedValue(new UserApiError('unavailable', 'down'));
    await expect(mergeAnonymousOrders(anonymous(), fakeSession(), 'welcome')).resolves.toBe(
      'failed',
    );
    await Promise.all(scheduled.map((task) => task()));
    expect(mocks.reportServerError).toHaveBeenCalledWith(expect.any(UserApiError), 'welcome');
  });
});
