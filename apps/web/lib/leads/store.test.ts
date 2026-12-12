/** @vitest-environment node */
import { describe, expect, it, vi } from 'vitest';

import {
  createSupabaseLeadStore,
  isDatabaseUnavailable,
  type LeadRecord,
  LeadStoreError,
  rpcArguments,
} from './store';

const LEAD_ID = '6f1c2a54-3b1e-4c1f-9d2a-1b2c3d4e5f60';

const minimal: LeadRecord = {
  restaurantName: 'Bella Casa',
  contactName: 'Mary Example',
  email: 'mary@example.com',
  locale: 'en',
  sourcePath: '/opening-soon',
  invite: { version: 'invite-v2', sha256: 'a'.repeat(64) },
  accepted: { terms: 'terms-2026-12', privacy: 'privacy-2026-12' },
  attribution: {},
};

const full: LeadRecord = {
  ...minimal,
  phone: '+14165550182',
  city: 'Toronto',
  news: { version: 'news-v4', sha256: 'b'.repeat(64) },
  ipHmac: 'c'.repeat(64),
  attribution: {
    utmSource: 'instagram',
    utmMedium: 'social',
    utmCampaign: 'spring launch',
    utmTerm: 'loyalty app',
    utmContent: 'story-1',
    referrerHost: 'l.instagram.com',
    deviceClass: 'phone',
    browserLanguage: 'fr-ca',
  },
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
      p_invite_wording_version: 'invite-v2',
      p_invite_wording_hash: 'a'.repeat(64),
      p_terms_version: 'terms-2026-12',
      p_privacy_version: 'privacy-2026-12',
      p_news_opt_in: false,
    });
  });

  it('sends the news consent, phone, city and IP hash when there are some', () => {
    expect(rpcArguments(full)).toMatchObject({
      p_news_opt_in: true,
      p_news_wording_version: 'news-v4',
      p_news_wording_hash: 'b'.repeat(64),
      p_phone: '+14165550182',
      p_city: 'Toronto',
      p_ip_hmac: 'c'.repeat(64),
    });
  });

  it('sends where the lead came from, each value only when the server could tell', () => {
    expect(rpcArguments(full)).toMatchObject({
      p_utm_source: 'instagram',
      p_utm_medium: 'social',
      p_utm_campaign: 'spring launch',
      p_utm_term: 'loyalty app',
      p_utm_content: 'story-1',
      p_referrer_host: 'l.instagram.com',
      p_device_class: 'phone',
      p_browser_language: 'fr-ca',
    });
    expect(rpcArguments({ ...minimal, attribution: { deviceClass: 'desktop' } })).toEqual({
      ...rpcArguments(minimal),
      p_device_class: 'desktop',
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

  it('lets a network failure through for the caller to handle, marked unavailable', async () => {
    const failure = new TypeError('fetch failed');
    const { store } = storeWith(failure);
    const error = await store.submit(minimal).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(LeadStoreError);
    expect((error as Error).message).toBe(
      'submit_restaurant_lead could not be reached (TypeError: fetch failed)',
    );
    expect((error as Error).cause).toBe(failure);
    expect(isDatabaseUnavailable(error)).toBe(true);
  });

  it('marks a timeout as unavailable', async () => {
    const { store } = storeWith(new DOMException('The operation timed out.', 'TimeoutError'));
    const error = await store.submit(minimal).catch((caught: unknown) => caught);
    expect((error as Error).message).toBe(
      'submit_restaurant_lead could not be reached (TimeoutError: The operation timed out.)',
    );
    expect(isDatabaseUnavailable(error)).toBe(true);
  });

  it('gives up after its timeout when the database never answers', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(
      (_input, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(init.signal?.reason as Error);
          });
        }),
    );
    const store = createSupabaseLeadStore({
      url: 'https://exampleprodref.supabase.co',
      secretKey: 'sb_secret_example',
      fetch,
      timeoutMs: 5,
    });
    const error = await store.submit(minimal).catch((caught: unknown) => caught);
    expect(isDatabaseUnavailable(error)).toBe(true);
    expect((error as Error).message).toMatch(/could not be reached \(TimeoutError/);
  });

  it.each([500, 502, 503, 504, 540, 544])(
    'marks an HTTP %i (a paused or failing project) as unavailable',
    async (status) => {
      const { store } = storeWith(new Response('', { status }));
      const error = await store.submit(minimal).catch((caught: unknown) => caught);
      expect((error as Error).message).toBe(`submit_restaurant_lead answered ${String(status)}`);
      expect(isDatabaseUnavailable(error)).toBe(true);
    },
  );

  it.each([400, 401, 403, 404, 409, 429])(
    'does not mark a refusal (HTTP %i) as unavailable',
    async (status) => {
      const { store } = storeWith(json({ code: '23514' }, status));
      const error = await store.submit(minimal).catch((caught: unknown) => caught);
      expect(error).toBeInstanceOf(LeadStoreError);
      expect(isDatabaseUnavailable(error)).toBe(false);
    },
  );

  it('does not mark an answer it does not understand, or another error, as unavailable', async () => {
    const { store } = storeWith(json({ outcome: 'something else' }));
    const error = await store.submit(minimal).catch((caught: unknown) => caught);
    expect(isDatabaseUnavailable(error)).toBe(false);
    expect(isDatabaseUnavailable(new Error('fetch failed'))).toBe(false);
    expect(isDatabaseUnavailable('unavailable')).toBe(false);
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

  it('runs the daily keep-alive query and reads its count', async () => {
    const { store, fetch } = storeWith(json(3));
    await expect(store.keepAlive()).resolves.toBe(3);
    const [url, init] = fetch.mock.calls[0] ?? [];
    expect(url).toBe('https://exampleprodref.supabase.co/rest/v1/rpc/lead_keep_alive');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(typeof init?.body === 'string' ? init.body : 'null')).toEqual({});
    const headers = new Headers(init?.headers);
    expect(headers.get('apikey')).toBe('sb_secret_example');
    expect(headers.has('Authorization')).toBe(false);
    await expect(storeWith(json(0)).store.keepAlive()).resolves.toBe(0);
  });

  it.each([null, -1, 1.5, '3', { count: 3 }])(
    'refuses a keep-alive answer it does not understand: %j',
    async (body) => {
      const { store } = storeWith(json(body));
      const error = await store.keepAlive().catch((caught: unknown) => caught);
      expect(error).toEqual(
        new LeadStoreError('lead_keep_alive answered with an unexpected result'),
      );
      expect(isDatabaseUnavailable(error)).toBe(false);
    },
  );

  it('marks a paused project on the keep-alive as unavailable', async () => {
    const { store } = storeWith(new Response('', { status: 540 }));
    const error = await store.keepAlive().catch((caught: unknown) => caught);
    expect((error as Error).message).toBe('lead_keep_alive answered 540');
    expect(isDatabaseUnavailable(error)).toBe(true);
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
