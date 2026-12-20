/** @vitest-environment node */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  ANA,
  fakeBill,
  fakeFoundGuest,
  fakeRedeemScreen,
  fakeStaffReward,
} from '@/test/redeem-fixture';

import {
  addBill,
  checkReward,
  findGuest,
  getRedeemScreen,
  lockRedeem,
  redeemReward,
  undoBill,
  unlockRedeem,
} from './api';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/env/public', () => ({
  publicEnv: {
    NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:3199',
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
  },
}));

const fetchMock = vi.fn<typeof fetch>();
const respond = (body: unknown) => {
  fetchMock.mockImplementation(() => Promise.resolve(new Response(JSON.stringify(body))));
};
function lastCall() {
  const [url, init] = fetchMock.mock.calls.at(-1) ?? [];
  return {
    path: new URL(url as string | URL).pathname,
    authorization: new Headers(init?.headers).get('authorization'),
    body: typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined,
  };
}

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

describe('staff redeem database calls', () => {
  it('reads the screen as the screen itself, and null when it is not one', async () => {
    respond(fakeRedeemScreen());
    await expect(getRedeemScreen('screen-token')).resolves.toEqual(fakeRedeemScreen());
    expect(lastCall()).toEqual({
      path: '/rest/v1/rpc/get_redeem_screen',
      authorization: 'Bearer screen-token',
      body: {},
    });
    respond(null);
    await expect(getRedeemScreen('screen-token')).resolves.toBeNull();
  });

  it('reads a screen from before bills, until the database has them', async () => {
    const { cents_per_point, ...before } = fakeRedeemScreen();
    expect(cents_per_point).toBe(10);
    respond(before);
    await expect(getRedeemScreen('screen-token')).resolves.toMatchObject({ cents_per_point: null });
  });

  it('finds a guest, gives the points for their bill and takes them back', async () => {
    respond({ ok: true, ...fakeFoundGuest() });
    await expect(findGuest('screen-token', 'K7M4XP2H')).resolves.toMatchObject({
      guest: { first_name: 'Sam' },
    });
    expect(lastCall()).toMatchObject({
      path: '/rest/v1/rpc/find_guest',
      body: { p_code: 'K7M4XP2H' },
    });
    const requestId = 'a2f1c1de-5b52-4d0e-9f53-0c7a1f8b6d11';
    respond({ ok: true, bill: fakeBill() });
    await expect(
      addBill('screen-token', {
        code: 'K7M4XP2H',
        amountCents: 6495,
        requestId,
        again: false,
        forTable: false,
      }),
    ).resolves.toEqual({ ok: true, bill: fakeBill() });
    // A database from before group orders does not know p_for_table, so it goes only when it counts.
    const body = {
      p_code: 'K7M4XP2H',
      p_amount_cents: 6495,
      p_request_id: requestId,
      p_again: false,
    };
    expect(lastCall()).toMatchObject({ path: '/rest/v1/rpc/add_bill' });
    expect(lastCall().body).toEqual(body);
    await addBill('screen-token', {
      code: 'K7M4XP2H',
      amountCents: 6495,
      requestId,
      again: false,
      forTable: true,
    });
    expect(lastCall().body).toEqual({ ...body, p_for_table: true });
    respond({ ok: false, error: 'spent' });
    await expect(undoBill('screen-token', fakeBill().id)).resolves.toEqual({
      ok: false,
      error: 'spent',
    });
    expect(lastCall()).toMatchObject({
      path: '/rest/v1/rpc/undo_bill',
      body: { p_bill_id: fakeBill().id },
    });
  });

  it('unlocks with a PIN and locks', async () => {
    respond({ ok: true, staff: ANA, today: [] });
    await expect(unlockRedeem('screen-token', '4827')).resolves.toMatchObject({ staff: ANA });
    expect(lastCall()).toMatchObject({
      path: '/rest/v1/rpc/unlock_redeem',
      body: { p_pin: '4827' },
    });
    respond(true);
    await expect(lockRedeem('screen-token')).resolves.toBe(true);
    expect(lastCall().path).toBe('/rest/v1/rpc/lock_redeem');
  });

  it('checks and redeems a code, with the bill confirmed or not', async () => {
    respond({ ok: true, reward: fakeStaffReward() });
    await expect(checkReward('screen-token', 'K7M4XP')).resolves.toMatchObject({ ok: true });
    expect(lastCall()).toMatchObject({
      path: '/rest/v1/rpc/check_reward',
      body: { p_code: 'K7M4XP' },
    });
    respond({ ok: false, error: 'confirm_min_spend', reward: fakeStaffReward() });
    await expect(
      redeemReward('screen-token', { code: 'K7M4XP', minSpendConfirmed: false }),
    ).resolves.toMatchObject({ error: 'confirm_min_spend' });
    expect(lastCall()).toMatchObject({
      path: '/rest/v1/rpc/redeem_reward',
      body: { p_code: 'K7M4XP', p_min_spend_confirmed: false },
    });
  });

  it('refuses an answer it does not know', async () => {
    respond({ ok: true });
    await expect(checkReward('screen-token', 'K7M4XP')).rejects.toThrow();
  });
});
