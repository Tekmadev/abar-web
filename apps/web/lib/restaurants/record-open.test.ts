/** @vitest-environment node */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type * as UserApi from '@/lib/auth/user-api';
import { UserApiError } from '@/lib/auth/user-api';

import { recordOpenAfterResponse } from './record-open';

const { scheduled, readSession, recordRestaurantOpen, reportServerError } = vi.hoisted(() => ({
  scheduled: [] as (() => unknown)[],
  readSession: vi.fn<() => Promise<{ accessToken: string } | null>>(),
  recordRestaurantOpen: vi.fn<(accessToken: string, slug: string) => Promise<void>>(),
  reportServerError: vi.fn<(error: unknown, area: string) => Promise<void>>(),
}));

vi.mock('next/server', () => ({
  after: (task: () => unknown) => {
    scheduled.push(task);
  },
}));

vi.mock('@/lib/auth/server', () => ({ readSession }));

vi.mock('@/lib/auth/user-api', async (importOriginal) => ({
  ...(await importOriginal<typeof UserApi>()),
  recordRestaurantOpen,
}));

vi.mock('@/lib/report-server-error', () => ({ reportServerError }));

/** Runs what was left for after the response. */
async function afterResponse() {
  for (const task of scheduled.splice(0)) await task();
}

beforeEach(() => {
  scheduled.length = 0;
  readSession.mockReset();
  recordRestaurantOpen.mockReset();
  reportServerError.mockReset();
});

describe('recording a menu opened on the web', () => {
  it('records it as the signed-in diner, after the page is sent', async () => {
    readSession.mockResolvedValue({ accessToken: 'token-1' });
    recordRestaurantOpen.mockResolvedValue();
    await recordOpenAfterResponse('bella-casa');
    // Nothing is sent while the page renders.
    expect(recordRestaurantOpen).not.toHaveBeenCalled();
    await afterResponse();
    expect(recordRestaurantOpen).toHaveBeenCalledWith('token-1', 'bella-casa');
    expect(reportServerError).not.toHaveBeenCalled();
  });

  it('does nothing for a signed-out browser', async () => {
    readSession.mockResolvedValue(null);
    await recordOpenAfterResponse('bella-casa');
    expect(scheduled).toHaveLength(0);
    expect(recordRestaurantOpen).not.toHaveBeenCalled();
  });

  it('ignores an expired session and reports anything else, never throwing', async () => {
    readSession.mockResolvedValue({ accessToken: 'token-1' });
    recordRestaurantOpen.mockRejectedValueOnce(new UserApiError('signed_out', 'JWT expired'));
    await recordOpenAfterResponse('bella-casa');
    await afterResponse();
    expect(reportServerError).not.toHaveBeenCalled();

    const failure = new UserApiError('unavailable', 'rpc/record_restaurant_open answered 500.');
    recordRestaurantOpen.mockRejectedValueOnce(failure);
    await recordOpenAfterResponse('bella-casa');
    await afterResponse();
    expect(reportServerError).toHaveBeenCalledWith(failure, 'recent-restaurants');
  });
});
