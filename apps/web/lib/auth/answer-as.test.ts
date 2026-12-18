/** @vitest-environment node */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { fakeSession } from '@/test/auth-fixture';

import type * as UserApi from './user-api';

const scheduled: (() => unknown)[] = [];
vi.mock('server-only', () => ({}));
vi.mock('next/server', () => ({
  after: (task: () => unknown) => {
    scheduled.push(task);
  },
}));
const reportServerError = vi.hoisted(() => vi.fn(() => Promise.resolve()));
vi.mock('@/lib/report-server-error', () => ({ reportServerError }));
vi.mock('./user-api', async (original) => ({
  UserApiError: (await original<typeof UserApi>()).UserApiError,
}));

const { answerAs } = await import('./answer-as');
const { UserApiError } = await import('./user-api');

const SESSION = fakeSession();
const signedIn = () => Promise.resolve(SESSION);

beforeEach(() => {
  scheduled.length = 0;
  reportServerError.mockClear();
});

describe('answerAs', () => {
  it("runs the call with the session's token and gives its answer", async () => {
    const run = vi.fn((token: string) => Promise.resolve({ ok: true, token }));
    await expect(answerAs(signedIn, 'area', run)).resolves.toEqual({
      ok: true,
      token: SESSION.accessToken,
    });
  });

  it('answers signed_out without a session, and when the database refuses the caller', async () => {
    const run = vi.fn(() => Promise.reject(new UserApiError('signed_out', 'no')));
    const signedOut = { ok: false, error: 'signed_out' };
    await expect(answerAs(() => Promise.resolve(null), 'area', run)).resolves.toEqual(signedOut);
    expect(run).not.toHaveBeenCalled();
    await expect(answerAs(signedIn, 'area', run)).resolves.toEqual(signedOut);
    expect(scheduled).toHaveLength(0);
  });

  it('reports a bug or an answer of the wrong shape, not a dropped network', async () => {
    const unavailable = { ok: false, error: 'unavailable' };
    const offline = new UserApiError('unavailable', 'could not be reached');
    await expect(answerAs(signedIn, 'area', () => Promise.reject(offline))).resolves.toEqual(
      unavailable,
    );
    expect(scheduled).toHaveLength(0);

    const misshapen = new UserApiError('unavailable', 'did not match', {
      cause: z.string().safeParse(1).error,
    });
    for (const error of [misshapen, new UserApiError('refused', 'no'), new Error('boom')]) {
      await expect(answerAs(signedIn, 'area', () => Promise.reject(error))).resolves.toEqual(
        unavailable,
      );
      await scheduled.pop()?.();
      expect(reportServerError).toHaveBeenLastCalledWith(error, 'area');
    }
  });
});
