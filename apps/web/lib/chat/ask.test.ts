import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Session } from '@/lib/auth/session';

import { type AskDeps, askMenuChat } from './ask';

const session: Session = { accessToken: 'a.b.c', refreshToken: 'r', expiresAt: 4_000_000_000 };
const fetchMock = vi.fn<typeof fetch>();

function setUp(deps: Partial<AskDeps> = {}) {
  const signOut = vi.fn(() => Promise.resolve());
  const reportError = vi.fn(() => Promise.resolve());
  return {
    signOut,
    reportError,
    deps: {
      env: { ABAR_MENU_CHAT: true, SUPABASE_SECRET_KEY: 'sb_secret_for_tests', VERCEL: true },
      supabase: { url: 'https://example.supabase.co/', publishableKey: 'sb_publishable_test' },
      session: () => Promise.resolve(null),
      signOut,
      reportError,
      ...deps,
    } satisfies AskDeps,
  };
}

function question(
  body: unknown = { sessionId: null, message: 'What is good?' },
  headers: Record<string, string> = {},
) {
  return new Request('https://abar.food/r/bella-casa/ask', {
    method: 'POST',
    headers: { 'sec-fetch-site': 'same-origin', 'x-real-ip': '203.0.113.7', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

function sent() {
  const [url, init] = fetchMock.mock.calls[0] ?? [];
  const body: unknown = JSON.parse(init?.body as string);
  return { url, headers: new Headers(init?.headers), body };
}

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockImplementation(() =>
    Promise.resolve(
      new Response('data: {"type":"text","text":"Hi"}\n\n', {
        headers: { 'content-type': 'text/event-stream' },
      }),
    ),
  );
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('askMenuChat', () => {
  it("passes a question on with the guest's address, and the answer back as it comes", async () => {
    const { deps } = setUp();
    const response = await askMenuChat(question(), 'bella-casa', deps);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('text/event-stream; charset=utf-8');
    expect(await response.text()).toContain('"Hi"');

    const { url, headers, body } = sent();
    expect(url).toBe('https://example.supabase.co/functions/v1/menu-chat');
    expect(headers.get('apikey')).toBe('sb_secret_for_tests');
    expect(headers.get('x-abar-client-address')).toBe('203.0.113.7');
    expect(headers.get('authorization')).toBeNull();
    expect(body).toEqual({
      restaurantSlug: 'bella-casa',
      sessionId: null,
      message: 'What is good?',
    });
  });

  it("asks as the guest when they are signed in, and for the address's restaurant only", async () => {
    const { deps } = setUp({ session: () => Promise.resolve(session) });
    await askMenuChat(
      question({ sessionId: null, message: 'Hi', restaurantSlug: 'noir' }),
      'bella-casa',
      deps,
    );
    expect(sent().headers.get('authorization')).toBe('Bearer a.b.c');
    expect(sent().body).toMatchObject({ restaurantSlug: 'bella-casa' });
  });

  it('trusts x-real-ip only on Vercel, and goes without the secret key elsewhere', async () => {
    const { deps } = setUp({
      env: { ABAR_MENU_CHAT: true, SUPABASE_SECRET_KEY: undefined, VERCEL: false },
    });
    await askMenuChat(question(), 'bella-casa', deps);
    expect(sent().headers.get('apikey')).toBe('sb_publishable_test');
    expect(sent().headers.get('x-abar-client-address')).toBeNull();
  });

  it.each([
    ['another site', question(undefined, { 'sec-fetch-site': 'cross-site' }), 403],
    ['no question', question({ sessionId: null, message: '  ' }), 400],
    ['a question too long', question({ sessionId: null, message: 'a'.repeat(501) }), 400],
    ['a made-up conversation', question({ sessionId: 'x', message: 'Hi' }), 400],
    ['not JSON', question('hello'), 400],
  ])('refuses %s without asking anyone', async (_name, request, status) => {
    const response = await askMenuChat(request, 'bella-casa', setUp().deps);
    expect(response.status).toBe(status);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('compares the origin with the host when the browser does not say which site it is', async () => {
    const from = (origin: string) => {
      const request = question(undefined, { origin, host: 'abar.food' });
      request.headers.delete('sec-fetch-site');
      return askMenuChat(request, 'bella-casa', setUp().deps);
    };
    expect((await from('https://abar.food')).status).toBe(200);
    expect((await from('https://example.test')).status).toBe(403);
    expect((await from('null')).status).toBe(403);
  });

  it('does not exist while it is off', async () => {
    const { deps } = setUp({
      env: { ABAR_MENU_CHAT: false, SUPABASE_SECRET_KEY: undefined, VERCEL: true },
    });
    expect((await askMenuChat(question(), 'bella-casa', deps)).status).toBe(404);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('passes a limit on, without reporting it', async () => {
    fetchMock.mockResolvedValue(Response.json({ error: 'daily_limit' }, { status: 429 }));
    const { deps, reportError } = setUp();
    const response = await askMenuChat(question(), 'bella-casa', deps);
    expect(response.status).toBe(429);
    expect(await response.json()).toEqual({ error: 'daily_limit' });
    expect(reportError).not.toHaveBeenCalled();
  });

  it('signs out a guest whose session Supabase no longer takes', async () => {
    fetchMock.mockResolvedValue(Response.json({ error: 'signed_out' }, { status: 401 }));
    const { deps, signOut } = setUp({ session: () => Promise.resolve(session) });
    const response = await askMenuChat(question(), 'bella-casa', deps);
    expect(await response.json()).toEqual({ error: 'signed_out' });
    expect(signOut).toHaveBeenCalledOnce();
  });

  it.each([
    ['cannot be reached', () => Promise.reject(new TypeError('failed'))],
    ['fails', () => Promise.resolve(new Response('Boom', { status: 500 }))],
    [
      'does not know the key',
      () => Promise.resolve(Response.json({ error: 'unauthorized' }, { status: 401 })),
    ],
  ])('reports a service that %s, without what was asked', async (_name, answer) => {
    fetchMock.mockImplementation(answer);
    const { deps, reportError, signOut } = setUp();
    const response = await askMenuChat(question(), 'bella-casa', deps);
    expect(await response.json()).toEqual({ error: 'unavailable' });
    expect(reportError).toHaveBeenCalledOnce();
    expect(String(reportError.mock.calls)).not.toContain('What is good');
    expect(signOut).not.toHaveBeenCalled();
  });
});
