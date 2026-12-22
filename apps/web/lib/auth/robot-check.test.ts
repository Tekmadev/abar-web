/** @vitest-environment node */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { isPerson, MAX_ROBOT_TOKEN_LENGTH } from './robot-check';

const on = {
  env: { TURNSTILE_SECRET_KEY: 'test-secret' },
  ip: '203.0.113.7',
};
const fetchMock = vi.fn<typeof fetch>();
const answer = (body: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

/** What Cloudflare was asked, per call. */
const asked = () =>
  fetchMock.mock.calls.map(
    ([, init]) => JSON.parse(init?.body as string) as Record<string, string>,
  );

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the check against robots', () => {
  it('asks nothing and lets everybody through while it is off', async () => {
    await expect(isPerson(undefined, { env: {}, ip: undefined })).resolves.toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('believes Cloudflare about a token', async () => {
    fetchMock.mockImplementation(() => answer({ success: true, 'error-codes': [] }));
    await expect(isPerson('a-token', on)).resolves.toBe(true);
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'https://challenges.cloudflare.com/turnstile/v0/siteverify',
    );
    expect(asked()[0]).toMatchObject({
      secret: 'test-secret',
      response: 'a-token',
      remoteip: '203.0.113.7',
    });
  });

  it('refuses a request without a token, or with one that cannot be one, without asking', async () => {
    for (const token of [undefined, '', 'x'.repeat(MAX_ROBOT_TOKEN_LENGTH + 1)]) {
      await expect(isPerson(token, on)).resolves.toBe(false);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each(['invalid-input-response', 'timeout-or-duplicate'])(
    'refuses a token that is no good (%s)',
    async (reason) => {
      fetchMock.mockImplementation(() => answer({ success: false, 'error-codes': [reason] }));
      await expect(isPerson('a-token', on)).resolves.toBe(false);
    },
  );

  it('asks once more about the same request when the first try gets no answer', async () => {
    fetchMock
      .mockImplementationOnce(() => Promise.reject(new Error('network')))
      .mockImplementationOnce(() => answer({ success: true }));
    await expect(isPerson('a-token', on)).resolves.toBe(true);
    const [first, second] = asked();
    expect(first?.idempotency_key).toBeTruthy();
    expect(second?.idempotency_key).toBe(first?.idempotency_key);
  });

  it('never passes when Cloudflare cannot say', async () => {
    fetchMock.mockImplementation(() => answer({}, 503));
    await expect(isPerson('a-token', on)).rejects.toThrow(/could not be asked/);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('says so when the keys are wrong, instead of calling a person a robot', async () => {
    fetchMock.mockImplementation(() =>
      answer({ success: false, 'error-codes': ['invalid-input-secret'] }),
    );
    await expect(isPerson('a-token', on)).rejects.toThrow(/invalid-input-secret/);
    fetchMock.mockImplementation(() => answer({ success: false }));
    await expect(isPerson('a-token', on)).rejects.toThrow(/no reason/);
  });
});
