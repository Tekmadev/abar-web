/** @vitest-environment node */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { fakeReward } from '@/test/auth-fixture';

import { claimWelcome, completeSignUp, getMyProfile, getMyRewards, UserApiError } from './user-api';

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
});

describe('signing up and claiming', () => {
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

  it('sends the offers box as wording versions, and none when unticked', async () => {
    const reward = fakeReward();
    respond([{ result: 'claimed', reward_id: reward.id }]);
    const claim = { restaurantSlug: 'bella-casa', promoConsent: true, qrCode: null };
    await expect(claimWelcome('t', claim, ['promo-sms', 'promo-email'])).resolves.toEqual({
      result: 'claimed',
      reward_id: reward.id,
    });
    expect(call().body).toEqual({
      p_slug: 'bella-casa',
      p_source: 'web_claim',
      p_promo_wording_versions: ['promo-sms', 'promo-email'],
      p_qr_code: null,
    });
    await claimWelcome('t', { ...claim, promoConsent: false }, ['promo-sms']);
    expect(call().body).toMatchObject({ p_promo_wording_versions: [] });
  });
});
