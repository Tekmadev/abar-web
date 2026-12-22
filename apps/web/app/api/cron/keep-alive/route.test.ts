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
  ABAR_LEAD_FORM: true,
  ABAR_MENU_CHAT: false,
  ABAR_MENU_IMPORT: false,
  CRON_SECRET: SECRET as string | undefined,
  SUPABASE_SECRET_KEY: 'sb_secret_fake' as string | undefined,
};
const publicVars = { NEXT_PUBLIC_SUPABASE_URL: 'https://exampleprodref.supabase.co' };
vi.mock('@/lib/env/server', () => ({ serverEnv: serverVars }));
vi.mock('@/lib/env/public', () => ({ publicEnv: publicVars }));

const reportServerError = vi.fn(() => Promise.resolve());
vi.mock('@/lib/report-server-error', () => ({ reportServerError }));

const { GET } = await import('./route');

function call(authorization?: string) {
  return GET(
    new Request('https://abar.food/api/cron/keep-alive', {
      headers: authorization === undefined ? {} : { authorization },
    }),
  );
}

let fetchSpy: MockInstance<typeof fetch>;
let databaseAnswer: () => Promise<Response>;
let upkeepAnswer: () => Promise<Response>;
let oldFilesAnswer: () => Promise<Response>;
let ticketsAnswer: () => Promise<Response>;

const RPC = `${publicVars.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/rpc`;

beforeEach(() => {
  databaseAnswer = () => Promise.resolve(Response.json(1));
  upkeepAnswer = () => Promise.resolve(Response.json({ conversations_deleted: 0, usage: [] }));
  // The import is off, and its migration is not in the database yet.
  oldFilesAnswer = () => Promise.resolve(new Response('', { status: 404 }));
  ticketsAnswer = () => Promise.resolve(Response.json([]));
  fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((url) => {
    if (url === `${RPC}/menu_chat_upkeep`) return upkeepAnswer();
    if (url === `${RPC}/old_menu_import_files`) return oldFilesAnswer();
    if (url === `${RPC}/get_due_push_tickets`) return ticketsAnswer();
    if (url === `${RPC}/forget_menu_import_files`) {
      return Promise.resolve(new Response(null, { status: 204 }));
    }
    return databaseAnswer();
  });
});

afterEach(() => {
  serverVars.ABAR_LEAD_FORM = true;
  serverVars.ABAR_MENU_CHAT = false;
  serverVars.ABAR_MENU_IMPORT = false;
  serverVars.CRON_SECRET = SECRET;
  serverVars.SUPABASE_SECRET_KEY = 'sb_secret_fake';
});

describe('GET /api/cron/keep-alive', () => {
  it('waits for a real request, so it is never prerendered or cached', async () => {
    await call(`Bearer ${SECRET}`);
    expect(connection).toHaveBeenCalled();
  });

  it('answers 404 and does nothing while the form is switched off', async () => {
    serverVars.ABAR_LEAD_FORM = false;
    const response = await call(`Bearer ${SECRET}`);
    expect(response.status).toBe(404);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(reportServerError).not.toHaveBeenCalled();
  });

  it('answers 401 without the cron secret, before any database call', async () => {
    for (const header of [undefined, 'Bearer wrong', `Bearer ${SECRET.toUpperCase()}`]) {
      expect((await call(header)).status).toBe(401);
    }
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('calls lead_keep_alive with the secret key in the apikey header, and answers 200', async () => {
    const response = await call(`Bearer ${SECRET}`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: 'ok' });
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    const [url, init] = fetchSpy.mock.calls[0] ?? [];
    expect(url).toBe('https://exampleprodref.supabase.co/rest/v1/rpc/lead_keep_alive');
    expect(new Headers(init?.headers).get('apikey')).toBe('sb_secret_fake');
    expect(reportServerError).not.toHaveBeenCalled();
  });

  it('runs the upkeep after it, also with the form off and the chat on', async () => {
    serverVars.ABAR_LEAD_FORM = false;
    serverVars.ABAR_MENU_CHAT = true;
    expect((await call(`Bearer ${SECRET}`)).status).toBe(200);
    expect(fetchSpy.mock.calls.map(([url]) => url)).toEqual([
      'https://exampleprodref.supabase.co/rest/v1/rpc/lead_keep_alive',
      'https://exampleprodref.supabase.co/rest/v1/rpc/menu_chat_upkeep',
      'https://exampleprodref.supabase.co/rest/v1/rpc/old_menu_import_files',
      'https://exampleprodref.supabase.co/rest/v1/rpc/get_due_push_tickets',
    ]);
  });

  it('deletes the files of old menu imports, also with only the import on', async () => {
    serverVars.ABAR_LEAD_FORM = false;
    serverVars.ABAR_MENU_IMPORT = true;
    oldFilesAnswer = () =>
      Promise.resolve(
        Response.json([
          { import_id: '00000000-0000-4000-8000-000000000001', files: ['a/b/1.pdf'] },
        ]),
      );
    expect((await call(`Bearer ${SECRET}`)).status).toBe(200);
    expect(fetchSpy.mock.calls.slice(3).map(([url]) => url)).toEqual([
      'https://exampleprodref.supabase.co/storage/v1/object/menu-imports',
      `${RPC}/forget_menu_import_files`,
      `${RPC}/get_due_push_tickets`,
    ]);
    expect(reportServerError).not.toHaveBeenCalled();
  });

  it('answers 200 and reports it when the old files cannot be listed', async () => {
    serverVars.ABAR_MENU_IMPORT = true;
    expect((await call(`Bearer ${SECRET}`)).status).toBe(200);
    expect(reportServerError).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ message: 'old_menu_import_files answered 404' }),
      'menu-import-upkeep',
    );
  });

  it('answers 200 and reports it when only the upkeep fails', async () => {
    upkeepAnswer = () => Promise.resolve(new Response('', { status: 500 }));
    expect((await call(`Bearer ${SECRET}`)).status).toBe(200);
    expect(reportServerError).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ message: 'menu_chat_upkeep answered 500' }),
      'menu-chat-upkeep',
    );
  });

  it('answers 200 and reports it when the receipts of notifications cannot be read', async () => {
    ticketsAnswer = () => Promise.resolve(new Response('', { status: 500 }));
    expect((await call(`Bearer ${SECRET}`)).status).toBe(200);
    expect(reportServerError).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ message: 'get_due_push_tickets answered 500' }),
      'push-upkeep',
    );
  });

  it('answers 503 and reports a paused project', async () => {
    databaseAnswer = () => Promise.resolve(new Response('', { status: 540 }));
    const response = await call(`Bearer ${SECRET}`);
    expect(response.status).toBe(503);
    expect(reportServerError).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ message: 'lead_keep_alive answered 540' }),
      'lead-keep-alive',
    );
  });

  it('answers 503 when the database does not answer at all', async () => {
    databaseAnswer = () => Promise.reject(new TypeError('fetch failed'));
    expect((await call(`Bearer ${SECRET}`)).status).toBe(503);
    expect(reportServerError).toHaveBeenCalledOnce();
  });

  it('reports missing Supabase settings instead of failing silently', async () => {
    serverVars.SUPABASE_SECRET_KEY = undefined;
    expect((await call(`Bearer ${SECRET}`)).status).toBe(500);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(reportServerError).toHaveBeenCalledWith(expect.any(Error), 'lead-keep-alive');
  });
});
