/** @vitest-environment node */
import { describe, expect, it, vi } from 'vitest';

import { createSupabaseLeadStore, type LeadRecord, LeadStoreError, rpcArguments } from './store';

const LEAD_ID = '6f1c2a54-3b1e-4c1f-9d2a-1b2c3d4e5f60';

const minimal: LeadRecord = {
  restaurantName: 'Bella Casa',
  contactName: 'Mary Example',
  email: 'mary@example.com',
  locale: 'en',
  sourcePath: '/opening-soon',
  invite: { version: 'invite-v1', sha256: 'a'.repeat(64) },
};

const full: LeadRecord = {
  ...minimal,
  phone: '+14165550182',
  city: 'Toronto',
  news: { version: 'news-v1', sha256: 'b'.repeat(64) },
  ipHmac: 'c'.repeat(64),
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function storeWith(response: Response | Error) {
  const fetch = vi.fn<typeof globalThis.fetch>(() =>
    response instanceof Error ? Promise.reject(response) : Promise.resolve(response),
  );
  const store = createSupabaseLeadStore({
    url: 'https://exampleprodref.supabase.co/',
    secretKey: 'sb_secret_example',
    fetch,
  });
  return { store, fetch };
}

describe('rpcArguments', () => {
  it('leaves out what was not given instead of sending empty strings', () => {
    expect(rpcArguments(minimal)).toEqual({
      p_restaurant_name: 'Bella Casa',
      p_contact_name: 'Mary Example',
      p_email: 'mary@example.com',
      p_locale: 'en',
      p_source_path: '/opening-soon',
      p_invite_wording_version: 'invite-v1',
      p_invite_wording_hash: 'a'.repeat(64),
      p_news_opt_in: false,
    });
  });

  it('sends the news consent, phone, city and IP hash when there are some', () => {
    expect(rpcArguments(full)).toMatchObject({
      p_news_opt_in: true,
      p_news_wording_version: 'news-v1',
      p_news_wording_hash: 'b'.repeat(64),
      p_phone: '+14165550182',
      p_city: 'Toronto',
      p_ip_hmac: 'c'.repeat(64),
    });
  });
});

describe('createSupabaseLeadStore', () => {
  it('calls the database function with the secret key in the apikey header only', async () => {
    const { store, fetch } = storeWith(json({ outcome: 'created', lead_id: LEAD_ID }));
    await expect(store.submit(full)).resolves.toEqual({ outcome: 'created', leadId: LEAD_ID });

    const [url, init] = fetch.mock.calls[0] ?? [];
    expect(url).toBe('https://exampleprodref.supabase.co/rest/v1/rpc/submit_restaurant_lead');
    expect(init?.method).toBe('POST');
    const headers = new Headers(init?.headers);
    expect(headers.get('apikey')).toBe('sb_secret_example');
    // Supabase refuses a secret key as a Bearer token: it is not a JWT.
    expect(headers.has('Authorization')).toBe(false);
    expect(headers.get('Accept')).toBe('application/vnd.pgrst.object+json');
    expect(headers.get('Content-Type')).toBe('application/json');
    expect(JSON.parse(typeof init?.body === 'string' ? init.body : 'null')).toEqual(
      rpcArguments(full),
    );
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it.each(['duplicate', 'rate_limited'] as const)('passes on a %s outcome', async (outcome) => {
    const { store } = storeWith(json({ outcome, lead_id: null }));
    await expect(store.submit(minimal)).resolves.toEqual({ outcome });
  });

  it.each([
    { outcome: 'created', lead_id: null },
    { outcome: 'created', lead_id: 'not-a-uuid' },
    { outcome: 'something else' },
    null,
    [],
  ])('refuses an answer it does not understand: %j', async (body) => {
    const { store } = storeWith(json(body));
    await expect(store.submit(minimal)).rejects.toThrow(
      new LeadStoreError('submit_restaurant_lead answered with an unexpected result'),
    );
  });

  it('reports only the status and the error code, never the response body', async () => {
    const { store } = storeWith(
      json(
        {
          code: '23514',
          message: 'new row violates check constraint',
          details: 'Failing row contains (Bella Casa, mary@example.com)',
        },
        400,
      ),
    );
    const error = await store.submit(minimal).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(LeadStoreError);
    expect((error as Error).message).toBe('submit_restaurant_lead answered 400 (23514)');
  });

  it('keeps a PostgREST code, and drops anything that does not look like one', async () => {
    const pgrst = storeWith(json({ code: 'PGRST202', message: 'x' }, 404));
    await expect(pgrst.store.submit(minimal)).rejects.toThrow(
      'submit_restaurant_lead answered 404 (PGRST202)',
    );
    const odd = storeWith(json({ code: 'mary@example.com' }, 500));
    await expect(odd.store.submit(minimal)).rejects.toThrow(
      /^submit_restaurant_lead answered 500$/,
    );
    const text = storeWith(new Response('Bad gateway', { status: 502 }));
    await expect(text.store.submit(minimal)).rejects.toThrow(
      /^submit_restaurant_lead answered 502$/,
    );
    const noCode = storeWith(json({ message: 'x' }, 401));
    await expect(noCode.store.submit(minimal)).rejects.toThrow(/answered 401$/);
  });

  it('lets a network failure through for the caller to handle', async () => {
    const { store } = storeWith(new TypeError('fetch failed'));
    await expect(store.submit(minimal)).rejects.toThrow('fetch failed');
  });

  it('marks a lead as notified', async () => {
    const { store, fetch } = storeWith(new Response(null, { status: 204 }));
    await store.markNotified(LEAD_ID);
    const [url, init] = fetch.mock.calls[0] ?? [];
    expect(url).toBe(
      'https://exampleprodref.supabase.co/rest/v1/rpc/mark_restaurant_lead_notified',
    );
    expect(JSON.parse(typeof init?.body === 'string' ? init.body : 'null')).toEqual({
      p_lead_id: LEAD_ID,
    });
    expect(new Headers(init?.headers).get('apikey')).toBe('sb_secret_example');
  });

  it('reports a failed notified mark', async () => {
    const { store } = storeWith(json({ code: '42501' }, 403));
    await expect(store.markNotified(LEAD_ID)).rejects.toThrow(
      'mark_restaurant_lead_notified answered 403 (42501)',
    );
  });

  it('uses the global fetch by default', async () => {
    const spy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(json({ outcome: 'duplicate', lead_id: null }));
    const store = createSupabaseLeadStore({
      url: 'https://exampleprodref.supabase.co',
      secretKey: 'sb_secret_example',
    });
    await expect(store.submit(minimal)).resolves.toEqual({ outcome: 'duplicate' });
    expect(spy).toHaveBeenCalledOnce();
  });
});
