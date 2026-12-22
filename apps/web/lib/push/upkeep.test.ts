/** @vitest-environment node */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const serverVars = { SUPABASE_SECRET_KEY: 'sb_secret_fake' as string | undefined };
vi.mock('@/lib/env/server', () => ({ serverEnv: serverVars }));
vi.mock('@/lib/env/public', () => ({
  publicEnv: { NEXT_PUBLIC_SUPABASE_URL: 'https://exampleprodref.supabase.co/' },
}));
const reportServerError = vi.fn((_error: unknown, _area: string) => Promise.resolve());
vi.mock('@/lib/report-server-error', () => ({ reportServerError }));

const { runPushUpkeep } = await import('./upkeep');

let answers: Record<string, Response>;
const asked = vi.fn((url: string, _init: { body: string }) => {
  const answer = answers[url.split('/').at(-1) ?? ''];
  if (answer === undefined) throw new Error(`Unexpected call to ${url}`);
  return Promise.resolve(answer);
});

beforeEach(() => {
  serverVars.SUPABASE_SECRET_KEY = 'sb_secret_fake';
  asked.mockClear();
  reportServerError.mockClear();
  vi.stubGlobal('fetch', asked);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

it('reads the receipts of the last day, and turns phones without the app off', async () => {
  answers = {
    get_due_push_tickets: Response.json(['one', 'two']),
    getReceipts: Response.json({
      data: {
        one: { status: 'ok' },
        two: { status: 'error', details: { error: 'DeviceNotRegistered' } },
      },
    }),
    finish_push_tickets: new Response(null, { status: 204 }),
  };
  await runPushUpkeep();
  expect(JSON.parse(asked.mock.calls[2]?.[1].body ?? '')).toEqual({
    p_checked: ['one', 'two'],
    p_unregistered: ['two'],
  });
  expect(reportServerError).not.toHaveBeenCalled();
});

it('does nothing without a secret key, or while the migration waits', async () => {
  answers = { get_due_push_tickets: new Response(null, { status: 404 }) };
  await runPushUpkeep();
  serverVars.SUPABASE_SECRET_KEY = undefined;
  await runPushUpkeep();
  expect(asked).toHaveBeenCalledOnce();
  expect(reportServerError).not.toHaveBeenCalled();
});

it('reports what goes wrong, and never throws', async () => {
  answers = { get_due_push_tickets: new Response(null, { status: 500 }) };
  await runPushUpkeep();
  expect(reportServerError).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ message: 'get_due_push_tickets answered 500' }),
    'push-upkeep',
  );
});
