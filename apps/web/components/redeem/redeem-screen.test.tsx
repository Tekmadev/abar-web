import { tStaff, tStaffPlural } from '@tekmadev/abar-shared/copy/staff';
import type { RedeemScreen } from '@tekmadev/abar-shared/schemas';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  ANA,
  fakeActivity,
  fakeBill,
  fakeFoundGuest,
  fakeRedeemScreen,
  fakeStaffReward,
} from '@/test/redeem-fixture';

import type { ScannedCode } from './qr-scanner';
import { RedeemScreenView } from './redeem-screen';

const track = vi.hoisted(() => vi.fn());
vi.mock('@/lib/analytics/client', () => ({ track }));
const router = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));
vi.mock('@/lib/orders-screen/actions', () => ({ forgetScreenAction: vi.fn() }));
const actions = vi.hoisted(() => ({
  loadRedeemScreenAction: vi.fn(),
  unlockRedeemAction: vi.fn(),
  lockRedeemAction: vi.fn(() => Promise.resolve()),
  checkRewardAction: vi.fn(),
  redeemRewardAction: vi.fn(),
  findGuestAction: vi.fn(),
  addBillAction: vi.fn(),
  undoBillAction: vi.fn(),
}));
vi.mock('@/lib/redeem/actions', () => actions);
const play = vi.hoisted(() => vi.fn());
vi.mock('@/components/orders/use-kitchen-sound', () => ({ useKitchenSound: () => ({ play }) }));
vi.mock('@/components/orders/use-wake-lock', () => ({ useWakeLock: () => undefined }));
const waiting = vi.hoisted(() => ({ count: 0 }));
vi.mock('@/components/orders/use-waiting-orders', () => ({
  useWaitingOrders: () => waiting.count,
}));
vi.mock('./qr-scanner', () => ({
  QrScanner: ({ onCode }: { onCode: (scanned: ScannedCode) => void }) => (
    <>
      <button
        type="button"
        onClick={() => {
          onCode({ kind: 'reward', code: 'K7M4XP' });
        }}
      >
        the camera sees a reward
      </button>
      <button
        type="button"
        onClick={() => {
          onCode({ kind: 'points', code: 'K7M4XP2H' });
        }}
      >
        the camera sees an account
      </button>
    </>
  ),
}));

const REWARD = fakeStaffReward();
const user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date('2026-12-17T01:16:00Z') });
  waiting.count = 0;
  actions.loadRedeemScreenAction.mockResolvedValue({
    ok: true,
    screen: fakeRedeemScreen({ staff: ANA, today: [fakeActivity()] }),
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

function show(overrides: Partial<RedeemScreen> = {}) {
  return render(
    <RedeemScreenView
      initial={fakeRedeemScreen(overrides)}
      realtime={null}
      logo={null}
      ordersHref="/orders"
      staffHref="/dashboard/staff"
    />,
  );
}
const heading = (name: string) => screen.findByRole('heading', { level: 1, name });
const button = (name: string) => screen.getByRole('button', { name });
const code = () => screen.getByLabelText(tStaff('redeem.code.label'));
async function typePin(pin = '4827') {
  for (const digit of pin) await user.click(button(digit));
  await user.click(button(tStaff('redeem.pin.unlock')));
}

describe('the redeem screen', () => {
  it('goes from the PIN to "Redeemed" and on to the next guest', async () => {
    actions.unlockRedeemAction.mockResolvedValue({ ok: true, staff: ANA, today: [] });
    actions.checkRewardAction.mockResolvedValue({ ok: true, reward: REWARD });
    actions.redeemRewardAction.mockResolvedValue({
      ok: true,
      reward: { ...REWARD, redeemed_at: '2026-12-17T01:16:00Z', redeemed_by: 'Ana' },
    });
    show();
    expect(screen.getByText(tStaff('redeem.locked'))).toBeInTheDocument();
    await typePin();
    expect(actions.unlockRedeemAction).toHaveBeenCalledExactlyOnceWith('4827');

    await heading(tStaff('redeem.code.title'));
    expect(screen.getByText('Signed in as Ana')).toBeInTheDocument();
    expect(code()).toHaveFocus();
    await user.type(code(), 'k7m4xp');
    expect(await heading(REWARD.description)).toHaveFocus();
    expect(actions.checkRewardAction).toHaveBeenCalledExactlyOnceWith('K7M4XP');
    expect(screen.getByText('Sam')).toBeInTheDocument();
    expect(screen.getByText('Expires December 29, 2026 · 14 days left')).toBeInTheDocument();
    expect(actions.redeemRewardAction).not.toHaveBeenCalled();

    await user.click(button(tStaff('redeem.verify.redeem')));
    expect(await heading(tStaff('redeem.done.title'))).toHaveFocus();
    expect(actions.redeemRewardAction).toHaveBeenCalledExactlyOnceWith({
      code: 'K7M4XP',
      minSpendConfirmed: false,
    });
    expect(screen.getByText('8:16 p.m. by Ana')).toBeInTheDocument();
    expect(screen.getByText('For Sam')).toBeInTheDocument();
    expect(play).toHaveBeenCalledWith('redeemed');

    await user.click(button(tStaff('redeem.done.next')));
    await heading(tStaff('redeem.code.title'));
    expect(code()).toHaveValue('');
    expect(await screen.findByText('8:14 p.m.')).toBeInTheDocument();
  });

  it('tells staff to check the bill, and confirms it with the button', async () => {
    actions.checkRewardAction.mockResolvedValue({
      ok: true,
      reward: { ...REWARD, rules: { ...REWARD.rules, minSpendCents: 3000, dineInOnly: true } },
    });
    actions.redeemRewardAction.mockResolvedValue({ ok: false, error: 'unavailable' });
    show({ staff: ANA });
    await user.type(code(), 'K7M4XP');
    expect(await screen.findByText('Check that the bill is $30 or more')).toBeInTheDocument();
    expect(screen.getByText(tStaff('redeem.verify.dineIn'))).toBeInTheDocument();
    await user.click(button(tStaff('redeem.verify.redeem')));
    expect(actions.redeemRewardAction).toHaveBeenCalledWith({
      code: 'K7M4XP',
      minSpendConfirmed: true,
    });
    // The network failed: the reward stays on the screen to try again.
    expect(await screen.findByText(tStaff('redeem.failed'))).toBeInTheDocument();
    expect(button(tStaff('redeem.verify.redeem'))).toBeEnabled();
  });

  it('uses nothing up when staff choose not to redeem', async () => {
    actions.checkRewardAction.mockResolvedValue({ ok: true, reward: REWARD });
    show({ staff: ANA });
    await user.type(code(), 'K7M4XP');
    await heading(REWARD.description);
    await user.click(button(tStaff('redeem.verify.cancel')));
    await heading(tStaff('redeem.code.title'));
    expect(actions.redeemRewardAction).not.toHaveBeenCalled();
  });

  it('counts the tries left for a wrong PIN, then waits', async () => {
    actions.unlockRedeemAction.mockResolvedValueOnce({
      ok: false,
      error: 'invalid_pin',
      tries_left: 1,
    });
    show();
    await typePin('1234');
    expect(
      (await screen.findAllByText(tStaffPlural('redeem.pin.wrong', 1))).length,
    ).toBeGreaterThan(0);
    expect(play).toHaveBeenCalledWith('refused');
    actions.unlockRedeemAction.mockResolvedValueOnce({
      ok: false,
      error: 'rate_limited',
      retry_at: '2026-12-17T01:31:00Z',
    });
    await typePin('1234');
    await heading(tStaff('redeem.wait.pinTitle'));
    expect(screen.getByText('You can try again at 8:31 p.m.')).toBeInTheDocument();
    // The wait ends by itself.
    act(() => {
      vi.advanceTimersByTime(15 * 60_000);
    });
    await heading(tStaff('redeem.pin.title'));
  });

  it('says nobody has a PIN yet, with the way to the Staff page', () => {
    show({ staff_ready: false });
    expect(screen.getByRole('link', { name: tStaff('redeem.noStaff.action') })).toHaveAttribute(
      'href',
      '/dashboard/staff',
    );
    expect(screen.queryByLabelText(tStaff('redeem.pin.label'))).not.toBeInTheDocument();
  });

  it('keeps an unknown code on the screen to fix a letter', async () => {
    actions.checkRewardAction.mockResolvedValue({ ok: false, error: 'not_found' });
    show({ staff: ANA });
    await user.type(code(), 'K7M4XR');
    expect(
      await screen.findByText(new RegExp(tStaff('redeem.refused.not_found.title'))),
    ).toBeInTheDocument();
    expect(code()).toHaveValue('K7M4XR');
    await user.type(code(), '{Backspace}P');
    expect(actions.checkRewardAction).toHaveBeenLastCalledWith('K7M4XP');
  });

  it('says why a reward cannot be used', async () => {
    const cases = [
      {
        answer: {
          error: 'already_redeemed',
          reward: { ...REWARD, redeemed_at: '2026-12-16T17:33:00Z', redeemed_by: 'Leo' },
        },
        title: 'Already used',
        line: 'Leo redeemed it today at 12:33 p.m.',
      },
      {
        answer: {
          error: 'expired',
          reward: { ...REWARD, expires_at: '2026-12-13T04:59:00Z' },
        },
        title: 'This reward has expired',
        line: 'It was good until December 12, 2026.',
      },
      {
        answer: { error: 'void', reward: REWARD },
        title: 'This reward was cancelled',
        line: tStaff('redeem.refused.void.body'),
      },
    ];
    show({ staff: ANA });
    for (const { answer, title, line } of cases) {
      actions.checkRewardAction.mockResolvedValueOnce({ ok: false, ...answer });
      await user.type(code(), 'K7M4XP');
      await heading(title);
      expect(screen.getByText(line)).toBeInTheDocument();
      await user.click(button(tStaff('redeem.refused.another')));
      await heading(tStaff('redeem.code.title'));
    }
    expect(actions.redeemRewardAction).not.toHaveBeenCalled();
  });

  it('gives the days a reward is for when today is not one', async () => {
    actions.checkRewardAction.mockResolvedValue({
      ok: false,
      error: 'not_valid_now',
      reward: {
        ...REWARD,
        rules: { ...REWARD.rules, validDays: [2, 4], validTime: { start: '17:00', end: '21:00' } },
      },
    });
    show({ staff: ANA });
    await user.type(code(), 'K7M4XP');
    await heading(tStaff('redeem.refused.not_valid_now.title'));
    expect(screen.getByText(/Tuesday/)).toBeInTheDocument();
    expect(screen.getByText(/5.*9 p\.m\./)).toBeInTheDocument();
  });

  it('hears at the last moment that another screen redeemed it first', async () => {
    actions.checkRewardAction.mockResolvedValue({ ok: true, reward: REWARD });
    actions.redeemRewardAction.mockResolvedValue({
      ok: false,
      error: 'already_redeemed',
      reward: { ...REWARD, redeemed_at: '2026-12-17T01:15:00Z', redeemed_by: 'Leo' },
    });
    show({ staff: ANA });
    await user.type(code(), 'K7M4XP');
    await user.click(await screen.findByRole('button', { name: tStaff('redeem.verify.redeem') }));
    await heading(tStaff('redeem.refused.already_redeemed.title'));
    expect(play).toHaveBeenCalledWith('refused');
    expect(play).not.toHaveBeenCalledWith('redeemed');
  });

  it('checks a scanned code', async () => {
    actions.checkRewardAction.mockResolvedValue({ ok: true, reward: REWARD });
    show({ staff: ANA });
    await user.click(button(tStaff('redeem.code.scan')));
    await heading(tStaff('redeem.scan.title'));
    await user.click(button('the camera sees a reward'));
    await heading(REWARD.description);
    expect(track).toHaveBeenCalledWith('reward_checked', {
      restaurant: 'bella-casa',
      method: 'scanned',
      result: 'valid',
    });
  });

  it('asks for the PIN again when it locked itself, and then goes on with the code', async () => {
    actions.checkRewardAction
      .mockResolvedValueOnce({ ok: false, error: 'locked' })
      .mockResolvedValueOnce({ ok: true, reward: REWARD });
    actions.unlockRedeemAction.mockResolvedValue({ ok: true, staff: ANA, today: [] });
    show({ staff: ANA });
    await user.type(code(), 'K7M4XP');
    expect(await screen.findByText(tStaff('redeem.lockedAgain'))).toBeInTheDocument();
    await typePin();
    await heading(REWARD.description);
  });

  it('locks with the button, when it is left, and goes back to the orders when nobody is there', async () => {
    const { unmount } = show({ staff: ANA });
    await user.click(button(tStaff('redeem.lock')));
    await heading(tStaff('redeem.pin.title'));
    expect(actions.lockRedeemAction).toHaveBeenCalledOnce();
    unmount();
    // Locked already: nothing to lock.
    expect(actions.lockRedeemAction).toHaveBeenCalledOnce();

    const again = show({ staff: ANA });
    act(() => {
      vi.advanceTimersByTime(5 * 60_000);
    });
    expect(router.push).toHaveBeenCalledWith('/orders');
    again.unmount();
    await waitFor(() => {
      expect(actions.lockRedeemAction).toHaveBeenCalledTimes(2);
    });
  });

  it('shows how many orders wait on the way back, and when the screen is signed out', async () => {
    waiting.count = 2;
    actions.checkRewardAction.mockResolvedValue({ ok: false, error: 'signed_out' });
    show({ staff: ANA });
    expect(screen.getByRole('link', { name: '2 new orders' })).toHaveAttribute('href', '/orders');
    await user.type(code(), 'K7M4XP');
    await heading(tStaff('ordersScreen.signedOut.title'));
  });
});

describe('points for a bill', () => {
  const bill = () => screen.getByLabelText(tStaff('redeem.points.bill'));
  const accountCode = () => screen.getByLabelText(tStaff('redeem.points.label'));
  const give = (points: number) => button(tStaffPlural('redeem.points.give', points));
  async function scanAccount() {
    await user.click(button(tStaff('redeem.code.scan')));
    await user.click(button('the camera sees an account'));
    await heading('Sam');
  }

  it('goes from the account code to the points, then on to the next guest', async () => {
    actions.findGuestAction.mockResolvedValue({ ok: true, ...fakeFoundGuest() });
    actions.addBillAction.mockResolvedValue({ ok: true, bill: fakeBill() });
    show({ staff: ANA });
    await user.click(screen.getByRole('tab', { name: tStaff('redeem.modes.points') }));
    await heading(tStaff('redeem.points.title'));
    await user.type(accountCode(), 'k7m4xp2h');
    await heading('Sam');
    expect(actions.findGuestAction).toHaveBeenCalledExactlyOnceWith('K7M4XP2H');
    expect(screen.getByText(/1,280 points here/)).toBeInTheDocument();
    expect(bill()).toHaveFocus();
    expect(button(tStaff('redeem.points.giveNone'))).toBeDisabled();

    // The points show before they are given, so a mistyped amount does too.
    await user.type(bill(), '64.95');
    expect(give(649)).toBeEnabled();
    await user.type(bill(), '{Enter}');
    expect(await heading('649 points given')).toHaveFocus();
    expect(actions.addBillAction).toHaveBeenCalledExactlyOnceWith({
      code: 'K7M4XP2H',
      amountCents: 6495,
      requestId: expect.stringMatching(/^[0-9a-f-]{36}$/) as string,
      again: false,
      forTable: false,
    });
    expect(screen.getByText('They have 1,929 points here now.')).toBeInTheDocument();
    expect(screen.getByText('Bill of $64.95')).toBeInTheDocument();
    expect(play).toHaveBeenCalledWith('redeemed');

    await user.click(button(tStaff('redeem.done.next')));
    await heading(tStaff('redeem.points.title'));
    expect(accountCode()).toHaveValue('');
  });

  it('reads an account whichever code staff were about to scan', async () => {
    actions.findGuestAction.mockResolvedValue({ ok: true, ...fakeFoundGuest() });
    show({ staff: ANA });
    await scanAccount();
    expect(track).toHaveBeenCalledWith('guest_scanned', {
      restaurant: 'bella-casa',
      method: 'scanned',
      result: 'found',
    });
    await user.click(button(tStaff('redeem.points.cancel')));
    await heading(tStaff('redeem.points.title'));
    expect(actions.addBillAction).not.toHaveBeenCalled();
  });

  it('takes off what was ordered through Abar', async () => {
    actions.findGuestAction.mockResolvedValue({
      ok: true,
      ...fakeFoundGuest({ order_cents: 2000 }),
    });
    show({ staff: ANA });
    await scanAccount();
    expect(screen.getByText(/^\$20\.00 ordered through Abar comes off/)).toBeInTheDocument();
    await user.type(bill(), '20');
    expect(button(tStaff('redeem.points.giveNone'))).toBeDisabled();
    await user.type(bill(), '{Backspace}{Backspace}64.95');
    expect(give(449)).toBeEnabled();
  });

  it('asks whether a bill is for one guest or their whole table', async () => {
    actions.findGuestAction.mockResolvedValue({
      ok: true,
      ...fakeFoundGuest({ order_cents: 2000, table_order_cents: 6000 }),
    });
    actions.addBillAction.mockResolvedValue({ ok: true, bill: fakeBill() });
    show({ staff: ANA });
    await scanAccount();
    // The question is read first, and nothing is picked for them.
    const who = screen.getByRole('group', { name: tStaff('redeem.points.covers.label') });
    for (const choice of within(who).getAllByRole('radio')) expect(choice).not.toBeChecked();
    expect(screen.getByRole('heading', { name: 'Sam' })).toHaveFocus();
    expect(screen.queryByText(/ordered through Abar comes off/)).not.toBeInTheDocument();
    await user.type(bill(), '80');
    expect(button(tStaff('redeem.points.giveNone'))).toBeDisabled();

    await user.click(within(who).getByRole('radio', { name: 'Just Sam' }));
    expect(screen.getByText(/^\$20\.00 ordered through Abar comes off/)).toBeInTheDocument();
    expect(give(600)).toBeEnabled();
    await user.click(within(who).getByRole('radio', { name: 'The whole table' }));
    expect(screen.getByText(/^\$60\.00 ordered through Abar comes off/)).toBeInTheDocument();
    await user.click(give(200));
    await heading('649 points given');
    expect(actions.addBillAction).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ amountCents: 8000, again: false, forTable: true }),
    );
  });

  it('asks nothing when the rest of the table had nothing', async () => {
    actions.findGuestAction.mockResolvedValue({
      ok: true,
      ...fakeFoundGuest({ order_cents: 2000, table_order_cents: 2000 }),
    });
    show({ staff: ANA });
    await scanAccount();
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    expect(bill()).toHaveFocus();
  });

  it('keeps the request id when the network fails, so trying again gives the points once', async () => {
    actions.findGuestAction.mockResolvedValue({ ok: true, ...fakeFoundGuest() });
    actions.addBillAction
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ ok: true, bill: fakeBill() });
    show({ staff: ANA });
    await scanAccount();
    await user.type(bill(), '64.95');
    await user.click(give(649));
    expect(await screen.findByText(tStaff('redeem.failed'))).toBeInTheDocument();
    expect(bill()).toHaveValue('64.95');
    await user.click(give(649));
    await heading('649 points given');
    const ids = actions.addBillAction.mock.calls.map(
      ([input]) => (input as { requestId: string }).requestId,
    );
    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(1);
  });

  it('asks whether a second bill on one visit is another one', async () => {
    const recent = {
      at: '2026-12-17T01:10:00Z',
      amount_cents: 4000,
      points: 400,
      staff_name: 'Leo',
    };
    actions.findGuestAction.mockResolvedValue({
      ok: true,
      ...fakeFoundGuest({ recent_bill: recent }),
    });
    actions.addBillAction.mockResolvedValue({ ok: true, bill: fakeBill() });
    show({ staff: ANA });
    await scanAccount();
    expect(screen.getByText('This visit already has a bill of $40.00')).toBeInTheDocument();
    expect(screen.getByText('Leo gave the points at 8:10 p.m.')).toBeInTheDocument();
    expect(screen.queryByLabelText(tStaff('redeem.points.bill'))).not.toBeInTheDocument();
    await user.click(button(tStaff('redeem.points.recent.again')));
    expect(bill()).toHaveFocus();
    await user.type(bill(), '64.95{Enter}');
    await heading('649 points given');
    expect(actions.addBillAction).toHaveBeenCalledWith(expect.objectContaining({ again: true }));
  });

  it('shows the bill another screen typed first, and keeps the amount', async () => {
    const recent = {
      at: '2026-12-17T01:15:30Z',
      amount_cents: 6495,
      points: 649,
      staff_name: null,
    };
    actions.findGuestAction.mockResolvedValue({ ok: true, ...fakeFoundGuest() });
    actions.addBillAction.mockResolvedValue({
      ok: false,
      error: 'confirm_again',
      recent_bill: recent,
    });
    show({ staff: ANA });
    await scanAccount();
    await user.type(bill(), '64.95{Enter}');
    expect(await screen.findByText('The points were given at 8:15 p.m.')).toBeInTheDocument();
    await user.click(button(tStaff('redeem.points.recent.again')));
    expect(bill()).toHaveValue('64.95');
  });

  it('takes the points back, or says why it cannot', async () => {
    actions.findGuestAction.mockResolvedValue({ ok: true, ...fakeFoundGuest() });
    actions.addBillAction.mockResolvedValue({ ok: true, bill: fakeBill() });
    actions.undoBillAction
      .mockResolvedValueOnce({ ok: false, error: 'spent' })
      .mockResolvedValueOnce({ ok: false, error: 'too_late' })
      .mockResolvedValueOnce({ ok: true, bill: fakeBill({ undone: true }) });
    show({ staff: ANA });
    await scanAccount();
    await user.type(bill(), '64.95{Enter}');
    await heading('649 points given');
    const undo = () => user.click(button(tStaff('redeem.points.done.undo')));
    await undo();
    expect(await screen.findByText(tStaff('redeem.points.errors.spent'))).toBeInTheDocument();
    await undo();
    expect(
      await screen.findByText('It has been more than 10 minutes, so these points stay.'),
    ).toBeInTheDocument();
    await undo();
    expect(await screen.findByText(tStaff('redeem.points.done.undone'))).toBeInTheDocument();
    expect(actions.undoBillAction).toHaveBeenLastCalledWith(fakeBill().id);
    expect(track).toHaveBeenCalledWith('points_undone', { restaurant: 'bella-casa' });
  });

  it('goes on with the account after the PIN when the screen had locked itself', async () => {
    actions.findGuestAction
      .mockResolvedValueOnce({ ok: false, error: 'locked' })
      .mockResolvedValueOnce({ ok: true, ...fakeFoundGuest() });
    actions.unlockRedeemAction.mockResolvedValue({ ok: true, staff: ANA, today: [] });
    show({ staff: ANA });
    await user.click(button(tStaff('redeem.code.scan')));
    await user.click(button('the camera sees an account'));
    expect(await screen.findByText(tStaff('redeem.lockedAgain'))).toBeInTheDocument();
    await typePin();
    await heading('Sam');
  });

  it('keeps an unknown account code to fix a letter, and refuses a bill that is too big', async () => {
    actions.findGuestAction
      .mockResolvedValueOnce({ ok: false, error: 'not_found' })
      .mockResolvedValueOnce({ ok: true, ...fakeFoundGuest() });
    show({ staff: ANA });
    await user.click(screen.getByRole('tab', { name: tStaff('redeem.modes.points') }));
    await user.type(accountCode(), 'K7M4XP2J');
    expect(await screen.findByText(tStaff('redeem.points.notFound'))).toBeInTheDocument();
    expect(accountCode()).toHaveValue('K7M4XP2J');
    await user.type(accountCode(), '{Backspace}H');
    await heading('Sam');
    await user.type(bill(), '5000.01');
    expect(screen.getByText('Enter a bill of up to $5,000.')).toBeInTheDocument();
    expect(button(tStaff('redeem.points.giveNone'))).toBeDisabled();
  });

  it('only redeems where the restaurant gives no points', async () => {
    show({ staff: ANA, cents_per_point: null });
    expect(screen.queryByRole('tab')).not.toBeInTheDocument();
    await user.click(button(tStaff('redeem.code.scan')));
    await user.click(button('the camera sees an account'));
    expect(await screen.findByText(tStaff('redeem.points.off'))).toBeInTheDocument();
    expect(actions.findGuestAction).not.toHaveBeenCalled();
  });
});
