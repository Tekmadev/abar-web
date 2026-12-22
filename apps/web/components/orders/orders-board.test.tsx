import { t } from '@tekmadev/abar-shared/copy';
import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { fakeBoardGroup, GROUP_GUESTS } from '@/test/board-group-fixture';
import { FakeAudioContext } from '@/test/fake-audio-context';
import { fakeOrder } from '@/test/order-fixture';
import { fakeBoard } from '@/test/orders-board-fixture';

import { OrdersBoardView } from './orders-board';
import type { LiveState, OrdersLiveOptions } from './use-orders-live';

const track = vi.hoisted(() => vi.fn());
vi.mock('@/lib/analytics/client', () => ({ track }));
const toast = vi.hoisted(() => vi.fn());
vi.mock('@/components/ui/toast', () => ({ useToast: () => ({ toast }) }));
const refresh = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));
const actions = vi.hoisted(() => ({
  loadBoardAction: vi.fn(),
  setOrderStatusAction: vi.fn(),
  setGroupMemberPaidAction: vi.fn(),
  closeGroupAction: vi.fn(),
  leaveScreenAction: vi.fn(() => Promise.resolve()),
  forgetScreenAction: vi.fn(() => Promise.resolve()),
  realtimeTokenAction: vi.fn(),
}));
vi.mock('@/lib/orders-screen/actions', () => actions);

/** Realtime stands still in these tests: they say when it changed. */
const live = vi.hoisted(() => {
  const value: { state: LiveState; options: OrdersLiveOptions | null } = {
    state: 'live',
    options: null,
  };
  return value;
});
vi.mock('./use-orders-live', () => ({
  useOrdersLive: (options: OrdersLiveOptions) => {
    live.options = options;
    return live.state;
  },
}));

const REALTIME = { url: 'https://example.supabase.co', key: 'sb_publishable_test' };

beforeEach(() => {
  FakeAudioContext.made = [];
  vi.stubGlobal('AudioContext', FakeAudioContext);
  live.state = 'live';
  live.options = null;
  actions.loadBoardAction.mockResolvedValue({ ok: true, board: fakeBoard() });
});

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

function renderBoard(board = fakeBoard()) {
  render(
    <OrdersBoardView
      initialBoard={board}
      realtime={REALTIME}
      logo={null}
      redeemHref="/orders/redeem"
    />,
  );
}

const ticket = (table: string) => screen.getByRole('article', { name: `Table ${table}` });

describe('the Orders screen (D1)', () => {
  it('names the restaurant, the time there, the sound, and counts both lists', () => {
    renderBoard(fakeBoard({ done_count: 38 }));
    fireEvent.pointerDown(window);
    fireEvent.click(window);
    expect(
      screen.getByRole('heading', { level: 1, name: 'Bella Casa · Orders' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(`Wednesday 8:16 p.m. · ${tStaff('ordersScreen.soundOn')}`),
    ).toBeInTheDocument();
    const tabs = screen.getByRole('tablist', { name: tStaff('ordersScreen.tabs.label') });
    expect(within(tabs).getByRole('tab', { name: 'Active · 1' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(within(tabs).getByRole('tab', { name: 'Done today · 38' })).toBeInTheDocument();
    expect(within(ticket('12')).getByText('#12 · 3 min')).toBeInTheDocument();
  });

  it('accepts an order: it moves on at once, and the board is read again', async () => {
    const accepted = fakeOrder({ status: 'accepted', created_at: '2026-12-17T01:13:00Z' });
    actions.setOrderStatusAction.mockResolvedValue({ ok: true, order: accepted });
    // The read that follows has not come back yet.
    actions.loadBoardAction.mockReturnValue(new Promise(() => undefined));
    renderBoard();
    await userEvent.click(
      within(ticket('12')).getByRole('button', { name: tStaff('ordersScreen.action.accept') }),
    );
    expect(actions.setOrderStatusAction).toHaveBeenCalledWith({
      orderId: accepted.id,
      from: 'new',
      to: 'accepted',
      reason: undefined,
    });
    expect(ticket('12')).toHaveAccessibleDescription(tStaff('ordersScreen.stage.preparing'));
    expect(track).toHaveBeenCalledWith('order_status_changed', {
      restaurant: 'bella-casa',
      to: 'accepted',
    });
    expect(actions.loadBoardAction).toHaveBeenCalled();
  });

  it('moves a served order to "Done today"', async () => {
    const ready = fakeOrder({ status: 'ready' });
    actions.setOrderStatusAction.mockResolvedValue({
      ok: true,
      order: { ...ready, status: 'served' },
    });
    actions.loadBoardAction.mockReturnValue(new Promise(() => undefined));
    renderBoard(fakeBoard({ active: [ready], done_count: 3 }));
    await userEvent.click(
      screen.getByRole('button', { name: tStaff('ordersScreen.action.served') }),
    );
    expect(screen.getByRole('tab', { name: 'Active · 0' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: 'Done today · 4' }));
    expect(ticket('12')).toHaveAccessibleDescription(tStaff('ordersScreen.stage.served'));
  });

  it('says when someone else moved the order first', async () => {
    const order = fakeOrder();
    actions.setOrderStatusAction.mockResolvedValue({
      ok: false,
      error: 'changed',
      order: { ...order, status: 'cancelled' },
    });
    actions.loadBoardAction.mockReturnValue(new Promise(() => undefined));
    renderBoard();
    await userEvent.click(
      screen.getByRole('button', { name: tStaff('ordersScreen.action.accept') }),
    );
    expect(toast).toHaveBeenCalledWith({
      title: tStaff('ordersScreen.errors.changed'),
      tone: 'info',
    });
    expect(screen.getByRole('tab', { name: 'Active · 0' })).toBeInTheDocument();
  });

  it('says when a step could not be sent', async () => {
    actions.setOrderStatusAction.mockResolvedValue({ ok: false, error: 'unavailable' });
    renderBoard();
    await userEvent.click(
      screen.getByRole('button', { name: tStaff('ordersScreen.action.accept') }),
    );
    expect(toast).toHaveBeenCalledWith({
      title: tStaff('ordersScreen.errors.failed'),
      tone: 'danger',
    });
    expect(ticket('12')).toHaveAccessibleDescription(tStaff('ordersScreen.stage.new'));
  });

  it('cancels with the reason chosen, never sending the typed words to analytics', async () => {
    const order = fakeOrder();
    actions.setOrderStatusAction.mockResolvedValue({
      ok: true,
      order: { ...order, status: 'cancelled', cancel_reason: 'The oven is down' },
    });
    renderBoard();
    await userEvent.click(screen.getByRole('button', { name: tStaff('ordersScreen.cancel.open') }));
    await userEvent.click(
      screen.getByRole('radio', { name: tStaff('ordersScreen.cancel.otherReason') }),
    );
    await userEvent.type(
      screen.getByLabelText(tStaff('ordersScreen.cancel.otherReasonLabel')),
      'The oven is down',
    );
    await userEvent.click(
      screen.getByRole('button', { name: tStaff('ordersScreen.cancel.confirm') }),
    );
    expect(actions.setOrderStatusAction).toHaveBeenCalledWith({
      orderId: order.id,
      from: 'new',
      to: 'cancelled',
      reason: 'The oven is down',
    });
    expect(track).toHaveBeenCalledWith('order_status_changed', {
      restaurant: 'bella-casa',
      to: 'cancelled',
      reason: 'other',
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('announces a new order that arrives live', async () => {
    renderBoard();
    const arrived = fakeOrder({
      id: '7b8c9d0e-1f2a-4b3c-8d4e-5f6a7b8c9d0e',
      daily_number: 13,
      table_label: '5',
    });
    actions.loadBoardAction.mockResolvedValue({
      ok: true,
      board: fakeBoard({ active: [...fakeBoard().active, arrived] }),
    });
    await act(async () => {
      live.options?.onChange();
      await Promise.resolve();
    });
    expect(await screen.findByRole('article', { name: 'Table 5' })).toBeInTheDocument();
    expect(screen.getByText('New order: Table 5, #13.')).toHaveAttribute('aria-live', 'polite');
  });

  it('says it is reconnecting while the live link is down', () => {
    live.state = 'reconnecting';
    renderBoard();
    expect(screen.getByText(t('connection.reconnecting'))).toBeInTheDocument();
  });

  it('shows what to do with nothing to make, and nothing done yet', async () => {
    renderBoard(fakeBoard({ active: [] }));
    expect(screen.getByText(tStaff('ordersScreen.emptyActive.title'))).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: 'Done today · 0' }));
    expect(screen.getByText(tStaff('ordersScreen.emptyDone.title'))).toBeInTheDocument();
  });

  it('says the sound is off until the browser can play it, then turns it off and on', async () => {
    renderBoard();
    // Wanted, but silent before the first tap: the header and the prompt say the same.
    expect(
      screen.getByText(`Wednesday 8:16 p.m. · ${tStaff('ordersScreen.soundOff')}`),
    ).toBeInTheDocument();
    expect(screen.getByText(tStaff('ordersScreen.soundPrompt'))).toBeInTheDocument();
    const [turnOn] = screen.getAllByRole('button', { name: tStaff('ordersScreen.turnSoundOn') });
    if (turnOn === undefined) throw new Error('no button to turn the sound on');
    await userEvent.click(turnOn);
    expect(
      screen.getByText(`Wednesday 8:16 p.m. · ${tStaff('ordersScreen.soundOn')}`),
    ).toBeInTheDocument();
    expect(screen.queryByText(tStaff('ordersScreen.soundPrompt'))).not.toBeInTheDocument();

    await userEvent.click(
      screen.getByRole('button', { name: tStaff('ordersScreen.turnSoundOff') }),
    );
    expect(
      screen.getByText(`Wednesday 8:16 p.m. · ${tStaff('ordersScreen.soundOff')}`),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: tStaff('ordersScreen.turnSoundOn') }));
    expect(
      screen.getByText(`Wednesday 8:16 p.m. · ${tStaff('ordersScreen.soundOn')}`),
    ).toBeInTheDocument();
  });

  it('shows the signed-out screen when the screen was signed out elsewhere', async () => {
    renderBoard();
    actions.loadBoardAction.mockResolvedValue({ ok: false, error: 'signed_out' });
    await act(async () => {
      live.options?.onChange();
      await Promise.resolve();
    });
    expect(
      await screen.findByRole('heading', { name: tStaff('ordersScreen.signedOut.title') }),
    ).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole('button', { name: tStaff('ordersScreen.signedOut.action') }),
    );
    expect(actions.forgetScreenAction).toHaveBeenCalled();
    expect(refresh).toHaveBeenCalled();
  });

  it('signs this screen out after asking', async () => {
    renderBoard();
    await userEvent.click(screen.getByRole('button', { name: tStaff('ordersScreen.leave.open') }));
    const dialog = screen.getByRole('dialog', { name: tStaff('ordersScreen.leave.title') });
    await userEvent.click(
      within(dialog).getByRole('button', { name: tStaff('ordersScreen.leave.confirm') }),
    );
    expect(actions.leaveScreenAction).toHaveBeenCalled();
    expect(
      await screen.findByRole('heading', { name: tStaff('ordersScreen.signedOut.title') }),
    ).toBeInTheDocument();
    expect(track).toHaveBeenCalledWith('orders_screen_left', { restaurant: 'bella-casa' });
  });
});

describe('the Groups tab', () => {
  const group = fakeBoardGroup();
  const paidIn = (cents: number) => ({
    ...group,
    bill: {
      ...group.bill,
      parts: group.bill.parts.map((part) =>
        part.member_id === GROUP_GUESTS.maya ? { ...part, paid_cents: cents } : part,
      ),
    },
  });
  const allPaid = {
    ...group,
    bill: {
      ...group.bill,
      parts: group.bill.parts.map((part) => ({ ...part, paid_cents: part.cents })),
    },
  };
  async function openGroups(board = fakeBoard({ groups: [group] })) {
    renderBoard(board);
    await userEvent.click(
      screen.getByRole('tab', { name: `Groups · ${String(board.groups.length)}` }),
    );
  }
  const maya = () => screen.getByRole('checkbox', { name: 'Maya $24.00' });
  const closeButton = () =>
    screen.getByRole('button', { name: tStaff('ordersScreen.groups.close') });

  it('says what it is for while no table orders together', async () => {
    await openGroups(fakeBoard());
    expect(screen.getByText(tStaff('ordersScreen.emptyGroups.title'))).toBeInTheDocument();
    expect(screen.getByText(tStaff('ordersScreen.emptyGroups.body'))).toBeInTheDocument();
  });

  it('ticks a part at once, then reads the board again', async () => {
    let answer: (value: unknown) => void = () => undefined;
    actions.setGroupMemberPaidAction.mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    actions.loadBoardAction.mockResolvedValue({
      ok: true,
      board: fakeBoard({ groups: [paidIn(2400)] }),
    });
    await openGroups();
    await userEvent.click(maya());
    expect(maya()).toBeChecked();
    expect(actions.setGroupMemberPaidAction).toHaveBeenCalledExactlyOnceWith({
      groupId: group.id,
      memberId: GROUP_GUESTS.maya,
      cents: 2400,
    });
    expect(track).not.toHaveBeenCalled();
    await act(async () => {
      answer({ ok: true, group: paidIn(2400) });
      await Promise.resolve();
    });
    expect(track).toHaveBeenCalledWith('group_paid', { restaurant: 'bella-casa', paid: true });
    expect(actions.loadBoardAction).toHaveBeenCalled();
    expect(maya()).toBeChecked();
  });

  it('shows the new part when the bill changed under the tick', async () => {
    const grown = {
      ...group,
      bill: {
        ...group.bill,
        parts: [{ member_id: GROUP_GUESTS.maya, cents: 3100, paid_cents: 0 }],
      },
    };
    actions.setGroupMemberPaidAction.mockResolvedValue({
      ok: false,
      error: 'changed',
      group: grown,
    });
    actions.loadBoardAction.mockReturnValue(new Promise(() => undefined));
    await openGroups();
    await userEvent.click(maya());
    expect(await screen.findByRole('checkbox', { name: 'Maya $31.00' })).not.toBeChecked();
    expect(toast).toHaveBeenCalledWith({
      title: tStaff('ordersScreen.groups.errors.changed'),
      tone: 'info',
    });
  });

  it('takes the tick back when it did not get through', async () => {
    actions.setGroupMemberPaidAction.mockRejectedValue(new Error('offline'));
    actions.loadBoardAction.mockResolvedValue({ ok: false, error: 'unavailable' });
    await openGroups();
    await userEvent.click(maya());
    expect(toast).toHaveBeenCalledWith({
      title: tStaff('ordersScreen.errors.failed'),
      tone: 'danger',
    });
    expect(maya()).not.toBeChecked();
  });

  it('asks before closing a group that still owes', async () => {
    actions.closeGroupAction.mockResolvedValue({ ok: true });
    actions.loadBoardAction.mockReturnValue(new Promise(() => undefined));
    await openGroups();
    await userEvent.click(closeButton());
    const dialog = screen.getByRole('dialog', { name: 'Close the group at Table 12?' });
    expect(dialog).toHaveAccessibleDescription(/^\$46\.00 isn't ticked as paid\./);
    expect(actions.closeGroupAction).not.toHaveBeenCalled();
    await userEvent.click(
      within(dialog).getByRole('button', { name: tStaff('ordersScreen.groups.closeConfirm') }),
    );
    expect(actions.closeGroupAction).toHaveBeenCalledExactlyOnceWith(group.id);
    expect(await screen.findByRole('tab', { name: 'Groups · 0' })).toBeInTheDocument();
    expect(track).toHaveBeenCalledWith('group_closed', { restaurant: 'bella-casa', paid: false });
  });

  it('closes a group that has paid without asking', async () => {
    actions.closeGroupAction.mockResolvedValue({ ok: true });
    actions.loadBoardAction.mockReturnValue(new Promise(() => undefined));
    await openGroups(fakeBoard({ groups: [allPaid] }));
    await userEvent.click(closeButton());
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(await screen.findByRole('tab', { name: 'Groups · 0' })).toBeInTheDocument();
    expect(track).toHaveBeenCalledWith('group_closed', { restaurant: 'bella-casa', paid: true });
  });

  it('says when another screen closed it first', async () => {
    actions.closeGroupAction.mockResolvedValue({ ok: false, error: 'not_found' });
    actions.loadBoardAction.mockResolvedValue({ ok: true, board: fakeBoard() });
    await openGroups(fakeBoard({ groups: [allPaid] }));
    await userEvent.click(closeButton());
    expect(toast).toHaveBeenCalledWith({
      title: tStaff('ordersScreen.groups.errors.notFound'),
      tone: 'info',
    });
    expect(await screen.findByRole('tab', { name: 'Groups · 0' })).toBeInTheDocument();
  });
});
