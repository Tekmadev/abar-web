/** @vitest-environment node */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { fakeReward } from '@/test/auth-fixture';
import { CHECKOUT_ATTEMPT, fakeOrder, fakeOrderPerks } from '@/test/order-fixture';

import {
  claimOrderPerks,
  completeSignUp,
  createMergeTicket,
  getMyOrder,
  getMyOrderPerks,
  getMyProfile,
  getMyRewards,
  placeOrder,
  recordRestaurantOpen,
  redeemMergeTicket,
  request,
  saveMyEmail,
  UserApiError,
} from './user-api';

const env = vi.hoisted(() => ({
  NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:3199',
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
}));
vi.mock('@/lib/env/public', () => ({ publicEnv: env }));

const fetchMock = vi.fn<typeof fetch>();

/** The address of a fetch call, whichever form it was given in. */
function urlOf(input: Parameters<typeof fetch>[0] | undefined): string {
  if (input === undefined) return '';
  if (typeof input === 'string') return input;
  return input instanceof URL ? input.href : input.url;
}

const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
/** Every call gets its own response: a body can only be read once. */
const respond = (body: unknown, status = 200) => {
  fetchMock.mockImplementation(() => Promise.resolve(answer(body, status)));
};

function call(index = -1) {
  const [url, init] = fetchMock.mock.calls.at(index) ?? [];
  return {
    url: urlOf(url),
    headers: new Headers(init?.headers),
    body: typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined,
  };
}

async function failureOf(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    return error instanceof UserApiError ? error.failure : 'not a UserApiError';
  }
  return 'resolved';
}

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

describe("the diner's own data", () => {
  it('is asked for as the diner', async () => {
    respond([]);
    await getMyRewards('access-token');
    expect(call().url).toBe('http://127.0.0.1:3199/rest/v1/rpc/get_my_rewards');
    expect(call().headers.get('apikey')).toBe('sb_publishable_test');
    expect(call().headers.get('authorization')).toBe('Bearer access-token');
  });

  it('checks rewards against the shared schema', async () => {
    respond([fakeReward()]);
    await expect(getMyRewards('t')).resolves.toEqual([fakeReward()]);
    respond([{ ...fakeReward(), code: 'bad' }]);
    await expect(failureOf(getMyRewards('t'))).resolves.toBe('unavailable');
  });

  it('reads a refused token or a missing phone as signed out', async () => {
    respond({ code: 'PGRST301', message: 'JWT expired' }, 401);
    await expect(failureOf(getMyRewards('t'))).resolves.toBe('signed_out');
    respond({ code: '42501', message: 'not allowed' }, 403);
    await expect(failureOf(getMyRewards('t'))).resolves.toBe('signed_out');
    respond({ code: '22023', message: 'bad email' }, 400);
    await expect(failureOf(getMyRewards('t'))).resolves.toBe('refused');
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));
    await expect(failureOf(getMyRewards('t'))).resolves.toBe('unavailable');
  });
});

describe('the profile', () => {
  it('is none before sign-up', async () => {
    respond([]);
    await expect(getMyProfile('t')).resolves.toBeNull();
  });

  it('says whether sign-up is complete', async () => {
    fetchMock.mockImplementation((url) =>
      Promise.resolve(
        urlOf(url).includes('/guests?')
          ? answer([
              { first_name: 'Sam', email: 'sam@example.com', birthday_month: 3, birthday_day: 9 },
            ])
          : answer([{ id: 'acceptance' }]),
      ),
    );
    await expect(getMyProfile('t')).resolves.toEqual({
      firstName: 'Sam',
      email: 'sam@example.com',
      birthday: { month: 3, day: 9 },
      signedUp: true,
    });
  });

  it('needs the accepted terms, not an email', async () => {
    const guest = { first_name: 'Sam', email: null, birthday_month: null, birthday_day: null };
    const answers = (acceptances: unknown[]) => {
      fetchMock.mockImplementation((url) =>
        Promise.resolve(answer(urlOf(url).includes('/guests?') ? [guest] : acceptances)),
      );
    };
    answers([{ id: 'acceptance' }]);
    await expect(getMyProfile('t')).resolves.toMatchObject({ email: null, signedUp: true });
    answers([]);
    await expect(getMyProfile('t')).resolves.toMatchObject({ signedUp: false });
  });
});

describe('signing up and claiming', () => {
  it('leaves out an email that was not given, and saves one later', async () => {
    respond(null);
    await completeSignUp('t', {
      firstName: 'Sam',
      email: null,
      birthday: null,
      acceptTerms: true,
    });
    expect(call().body).toMatchObject({ p_email: null });
    await saveMyEmail('t', 'sam@example.com');
    expect(call().url).toBe('http://127.0.0.1:3199/rest/v1/rpc/save_my_email');
    expect(call().body).toEqual({ p_email: 'sam@example.com' });
  });

  it('records the published terms and privacy versions from the web', async () => {
    respond(null);
    await completeSignUp('t', {
      firstName: 'Sam',
      email: 'sam@example.com',
      birthday: null,
      acceptTerms: true,
    });
    expect(call().url).toBe('http://127.0.0.1:3199/rest/v1/rpc/complete_sign_up');
    expect(call().body).toEqual({
      p_first_name: 'Sam',
      p_email: 'sam@example.com',
      p_terms_version: 'terms-2026-12',
      p_privacy_version: 'privacy-2026-12',
      p_source: 'web_sign_up',
      p_birthday_month: null,
      p_birthday_day: null,
    });
  });

  it('reads what an order gives, or that it gives nothing', async () => {
    respond(fakeOrderPerks());
    await expect(getMyOrderPerks('t', fakeOrder().id)).resolves.toEqual(fakeOrderPerks());
    expect(call().url).toBe('http://127.0.0.1:3199/rest/v1/rpc/get_my_order_perks');
    expect(call().body).toEqual({ p_order_id: fakeOrder().id });
    respond(null);
    await expect(getMyOrderPerks('t', fakeOrder().id)).resolves.toBeNull();
  });

  it('sends the offers box as wording versions, and none when unticked', async () => {
    respond({ ok: true, perks: null });
    const claim = { orderId: fakeOrder().id, promoConsent: true, qrCode: null };
    await expect(claimOrderPerks('t', claim, ['promo-sms', 'promo-email'])).resolves.toEqual({
      ok: true,
      perks: null,
    });
    expect(call().url).toBe('http://127.0.0.1:3199/rest/v1/rpc/claim_order_perks');
    expect(call().body).toEqual({
      p_order_id: fakeOrder().id,
      p_source: 'web_claim',
      p_promo_wording_versions: ['promo-sms', 'promo-email'],
      p_qr_code: null,
    });
    await claimOrderPerks('t', { ...claim, promoConsent: false }, ['promo-sms']);
    expect(call().body).toMatchObject({ p_promo_wording_versions: [] });
  });
});

describe('merge tickets (connecting Google to a phone account)', () => {
  const token = 'b'.repeat(64);

  it('makes a ticket as the Google account', async () => {
    respond(token);
    await expect(createMergeTicket('google-token')).resolves.toBe(token);
    expect(call().url).toBe('http://127.0.0.1:3199/rest/v1/rpc/create_merge_ticket');
    expect(call().headers.get('authorization')).toBe('Bearer google-token');
    respond('not a token');
    expect(await failureOf(createMergeTicket('google-token'))).toBe('unavailable');
  });

  it('reads an account that may not make one as signed out', async () => {
    respond({ code: '42501', message: 'Only an anonymous session can do this' }, 403);
    expect(await failureOf(createMergeTicket('member-token'))).toBe('signed_out');
  });

  it('redeems it as the phone account and says whether Google is connected', async () => {
    const moved = {
      orders_moved: 0,
      orders_skipped: 0,
      push_tokens_moved: 1,
      chat_sessions_moved: 0,
      google_linked: true,
    };
    respond(moved);
    await expect(redeemMergeTicket('phone-token', token)).resolves.toEqual(moved);
    expect(call().url).toBe('http://127.0.0.1:3199/rest/v1/rpc/redeem_merge_ticket');
    expect(call().headers.get('authorization')).toBe('Bearer phone-token');
    expect(call().body).toEqual({ p_token: token });
  });
});

describe('recently opened restaurants', () => {
  it('records an open as the diner, and reads the empty answer as done', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    await expect(recordRestaurantOpen('token-1', 'bella-casa')).resolves.toBeUndefined();
    const sent = call();
    expect(sent.url).toBe('http://127.0.0.1:3199/rest/v1/rpc/record_restaurant_open');
    expect(sent.headers.get('authorization')).toBe('Bearer token-1');
    expect(sent.body).toEqual({ p_slug: 'bella-casa' });
  });

  it('reads a refused token as signed out', async () => {
    respond({ code: 'PGRST301', message: 'JWT expired' }, 401);
    expect(await failureOf(recordRestaurantOpen('token-1', 'bella-casa'))).toBe('signed_out');
  });
});

describe('orders', () => {
  const input = {
    restaurantSlug: 'bella-casa',
    tableId: null,
    tableLabel: '12',
    channel: 'web' as const,
    lines: [
      { itemId: fakeOrder().items[1]?.item_id ?? '', variantId: null, optionIds: [], quantity: 2 },
    ],
    idempotencyKey: CHECKOUT_ATTEMPT,
  };

  it('places one as the diner and reads the answer with the shared schema', async () => {
    respond({ ok: true, replayed: false, order: fakeOrder() });
    await expect(placeOrder('access-token', input)).resolves.toEqual({
      ok: true,
      replayed: false,
      order: fakeOrder(),
    });
    expect(call().url).toBe('http://127.0.0.1:3199/rest/v1/rpc/place_order');
    expect(call().headers.get('authorization')).toBe('Bearer access-token');
    expect(call().body).toEqual({ p_order: input });
  });

  it('passes on the problems the database found', async () => {
    respond({ ok: false, issues: [{ line: -1, code: 'table_not_found' }] });
    await expect(placeOrder('access-token', input)).resolves.toEqual({
      ok: false,
      issues: [{ line: -1, code: 'table_not_found' }],
    });
  });

  it('reads a malformed order as refused, and an answer it does not know as unavailable', async () => {
    respond({ code: '22023', message: 'Unknown key in the order' }, 400);
    await expect(failureOf(placeOrder('access-token', input))).resolves.toBe('refused');
    respond({ ok: true, order: { id: 'not an order' } });
    await expect(failureOf(placeOrder('access-token', input))).resolves.toBe('unavailable');
  });

  it("reads an order back, or none when it is not the diner's", async () => {
    respond(fakeOrder({ status: 'ready' }));
    await expect(getMyOrder('access-token', fakeOrder().id)).resolves.toMatchObject({
      status: 'ready',
    });
    expect(call().url).toBe('http://127.0.0.1:3199/rest/v1/rpc/get_my_order');
    expect(call().body).toEqual({ p_order_id: fakeOrder().id });
    respond(null);
    await expect(getMyOrder('access-token', fakeOrder().id)).resolves.toBeNull();
  });
});

describe('what Postgres refuses', () => {
  it('tells a value that is taken from one that is wrong', async () => {
    respond({ code: '23505', message: 'duplicate key value' }, 409);
    await expect(request('menus?id=eq.1', 'token', { method: 'DELETE' })).rejects.toMatchObject({
      failure: 'taken',
    });
    respond({ code: '22023', message: 'Invalid' }, 400);
    await expect(request('menus?id=eq.1', 'token', { method: 'DELETE' })).rejects.toMatchObject({
      failure: 'refused',
    });
  });
});
