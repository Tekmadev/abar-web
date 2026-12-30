/** @vitest-environment node */
import type * as NextServer from 'next/server';
import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from 'vitest';

const connection = vi.fn(() => Promise.resolve());
vi.mock('next/server', async (importOriginal) => ({
  ...(await importOriginal<typeof NextServer>()),
  connection,
}));

// Fictional, obviously fake values.
const SECRET = 'fake-cron-secret-'.padEnd(40, 'x');
const serverVars = {
  CRON_SECRET: SECRET as string | undefined,
  SUPABASE_SECRET_KEY: 'sb_secret_fake' as string | undefined,
};
vi.mock('@/lib/env/server', () => ({ serverEnv: serverVars }));
vi.mock('@/lib/env/public', () => ({
  publicEnv: { NEXT_PUBLIC_SUPABASE_URL: 'https://exampleprodref.supabase.co' },
}));
const reportServerError = vi.fn(() => Promise.resolve());
vi.mock('@/lib/report-server-error', () => ({ reportServerError }));

const { GET } = await import('./route');

function call(authorization?: string) {
  return GET(
    new Request('https://abar.food/api/cron/reminders', {
      headers: authorization === undefined ? {} : { authorization },
    }),
  );
}

const RPC = 'https://exampleprodref.supabase.co/rest/v1/rpc';
const GIFTS_URLS = [`${RPC}/give_birthday_gifts`, `${RPC}/give_winback_gifts`];

let fetchSpy: MockInstance<typeof fetch>;
let answer: () => Response;

beforeEach(() => {
  serverVars.CRON_SECRET = SECRET;
  serverVars.SUPABASE_SECRET_KEY = 'sb_secret_fake';
  answer = () => Response.json([]);
  // No gift is due; `answer` is what the reminders get.
  fetchSpy = vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation((url) =>
      Promise.resolve(GIFTS_URLS.some((gifts) => gifts === url) ? Response.json(0) : answer()),
    );
});
afterEach(() => {
  reportServerError.mockClear();
  vi.restoreAllMocks();
});

describe('GET /api/cron/reminders', () => {
  it('waits for a real request, so it is never prerendered or cached', async () => {
    await call(`Bearer ${SECRET}`);
    expect(connection).toHaveBeenCalled();
  });

  it('gives the gifts, asks whom to remind, with the secret key, and answers 200', async () => {
    const response = await call(`Bearer ${SECRET}`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: 'done' });
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(fetchSpy.mock.calls.map(([url]) => url)).toEqual([
      ...GIFTS_URLS,
      `${RPC}/begin_reward_reminders`,
    ]);
    for (const [, init] of fetchSpy.mock.calls) {
      expect(new Headers(init?.headers).get('apikey')).toBe('sb_secret_fake');
    }
  });

  it('answers 401 without the cron secret, before any database call', async () => {
    for (const header of [undefined, 'Bearer wrong', `Bearer ${SECRET.toUpperCase()}`]) {
      expect((await call(header)).status).toBe(401);
    }
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it.each(['CRON_SECRET', 'SUPABASE_SECRET_KEY'] as const)(
    'is not there without %s, as on a preview',
    async (name) => {
      serverVars[name] = undefined;
      expect((await call(`Bearer ${SECRET}`)).status).toBe(404);
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(reportServerError).not.toHaveBeenCalled();
    },
  );

  it('answers 200 while the migration waits for approval', async () => {
    answer = () => new Response(null, { status: 404 });
    const response = await call(`Bearer ${SECRET}`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: 'not_ready' });
    expect(reportServerError).not.toHaveBeenCalled();
  });

  it('answers 500 and reports it when something goes wrong', async () => {
    answer = () => new Response(null, { status: 500 });
    expect((await call(`Bearer ${SECRET}`)).status).toBe(500);
    expect(reportServerError).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ message: 'begin_reward_reminders answered 500' }),
      'reward-reminders',
    );
  });
});
