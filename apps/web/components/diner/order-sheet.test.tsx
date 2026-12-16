import { t } from '@tekmadev/abar-shared/copy';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Activity } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type * as Cart from '@/lib/restaurants/cart';
import { lineKey } from '@/lib/restaurants/cart';
import { formatMoney } from '@/lib/restaurants/labels';
import { orderLines, orderSubtotalCents } from '@/lib/restaurants/order-lines';
import { seedMenu } from '@/test/restaurant-fixture';

import { OrderSheet, type OrderSheetProps } from './order-sheet';

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  placeOrderAction: vi.fn(),
  clearCart: vi.fn(),
  track: vi.fn(),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock('@/lib/orders/actions', () => ({ placeOrderAction: mocks.placeOrderAction }));
vi.mock('@/lib/analytics/client', () => ({ track: mocks.track }));
vi.mock('@/lib/restaurants/cart', async (original) => ({
  ...(await original<typeof Cart>()),
  clearCart: mocks.clearCart,
}));

const ORDER_ID = '3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

const menu = seedMenu('bella-casa');
const lunch = new Date('2026-12-15T17:30:00.000Z');
const dishes = menu.menus.flatMap((m) => m.sections).flatMap((section) => section.items);
const byName = (name: string) => {
  const item = dishes.find((dish) => dish.name === name);
  if (item === undefined) throw new Error(name);
  return item;
};
const line = (itemId: string, quantity = 1, variantId: string | null = null) => ({
  key: lineKey({ itemId, variantId, optionIds: [] }),
  itemId,
  variantId,
  optionIds: [],
  quantity,
});
const spaghetti = byName('Spaghetti al pomodoro');
const panino = byName('Panino caprese');
const views = orderLines(
  menu,
  [line(spaghetti.id, 2, spaghetti.variants[0]?.id ?? null), line(panino.id)],
  lunch,
);
const price = formatMoney(orderSubtotalCents(views), 'CAD');

function sheet(props: Partial<OrderSheetProps> = {}) {
  return render(
    <OrderSheet
      open
      onOpenChange={vi.fn()}
      views={views}
      currency="CAD"
      onChangeQuantity={vi.fn()}
      onClear={vi.fn()}
      restaurantSlug="bella-casa"
      table="12"
      {...props}
    />,
  );
}

const placeButton = () => screen.getByRole('button', { name: t('cart.placeOrder', { price }) });

beforeEach(() => {
  vi.clearAllMocks();
});

describe('placing an order (A6)', () => {
  it('sends the lines, the table from the QR code and the notes, then opens the order', async () => {
    const user = userEvent.setup();
    mocks.placeOrderAction.mockResolvedValue({ ok: true, orderId: ORDER_ID });
    sheet();
    expect(screen.getByText(t('cart.table', { table: '12' }))).toBeInTheDocument();
    expect(screen.getByText(t('cart.payAtTable'))).toBeInTheDocument();
    await user.type(
      screen.getByRole('textbox', { name: new RegExp(t('cart.notesLabel')) }),
      '  No onions ',
    );
    await user.click(placeButton());

    await waitFor(() => {
      expect(mocks.push).toHaveBeenCalledWith(`/r/bella-casa/order/${ORDER_ID}?new=1`);
    });
    expect(mocks.placeOrderAction).toHaveBeenCalledOnce();
    const [sent] = mocks.placeOrderAction.mock.calls[0] as [{ idempotencyKey: string }];
    expect(sent.idempotencyKey).toMatch(UUID);
    expect(sent).toEqual({
      idempotencyKey: sent.idempotencyKey,
      restaurantSlug: 'bella-casa',
      tableId: null,
      tableLabel: '12',
      channel: 'web',
      lines: [
        { itemId: spaghetti.id, variantId: spaghetti.variants[0]?.id, optionIds: [], quantity: 2 },
        { itemId: panino.id, variantId: null, optionIds: [], quantity: 1 },
      ],
      notes: 'No onions',
    });
    expect(mocks.clearCart).toHaveBeenCalledOnce();
    expect(mocks.track).toHaveBeenCalledWith('order_placed', {
      restaurant: 'bella-casa',
      lines: 2,
      items: 3,
      table: 'qr',
      has_notes: true,
    });
    // The sheet keeps the order on screen while the order page opens.
    expect(screen.getByRole('button', { name: t('cart.sending') })).toBeDisabled();
    expect(screen.getByText('Spaghetti al pomodoro')).toBeInTheDocument();
  });

  it('starts afresh when the menu comes back after the order went through', async () => {
    const user = userEvent.setup();
    mocks.placeOrderAction.mockResolvedValue({ ok: true, orderId: ORDER_ID });
    const onOpenChange = vi.fn();
    const page = (mode: 'visible' | 'hidden', lines = views) => (
      <Activity mode={mode}>
        <OrderSheet
          open
          onOpenChange={onOpenChange}
          views={lines}
          currency="CAD"
          onChangeQuantity={vi.fn()}
          onClear={vi.fn()}
          restaurantSlug="bella-casa"
          table="12"
        />
      </Activity>
    );
    const { rerender } = render(page('visible'));
    await user.type(screen.getByRole('textbox', { name: new RegExp(t('cart.notesLabel')) }), 'Hi');
    await user.click(placeButton());
    await waitFor(() => {
      expect(mocks.push).toHaveBeenCalled();
    });

    // Next hides the menu while the order page shows, then brings it back with a new order.
    act(() => {
      rerender(page('hidden', []));
    });
    expect(onOpenChange).toHaveBeenCalledWith(false);
    const next = orderLines(menu, [line(panino.id)], lunch);
    act(() => {
      rerender(page('visible', next));
    });
    const nextPrice = formatMoney(orderSubtotalCents(next), 'CAD');
    expect(
      screen.getByRole('button', { name: t('cart.placeOrder', { price: nextPrice }) }),
    ).toBeEnabled();
    expect(screen.getByRole('textbox', { name: new RegExp(t('cart.notesLabel')) })).toHaveValue('');

    await user.click(
      screen.getByRole('button', { name: t('cart.placeOrder', { price: nextPrice }) }),
    );
    await waitFor(() => {
      expect(mocks.placeOrderAction).toHaveBeenCalledTimes(2);
    });
    // A new order, so a new key: the first one would get the first order back.
    const [first, second] = mocks.placeOrderAction.mock.calls.map(
      ([input]) => (input as { idempotencyKey: string }).idempotencyKey,
    );
    expect(second).not.toBe(first);
  });

  it('asks for the table when there was no QR code', async () => {
    const user = userEvent.setup();
    mocks.placeOrderAction.mockResolvedValue({ ok: true, orderId: ORDER_ID });
    sheet({ table: null });
    await user.type(screen.getByRole('textbox', { name: t('cart.tableLabel') }), 'Patio 4');
    await user.click(placeButton());
    await waitFor(() => {
      expect(mocks.track).toHaveBeenCalledWith(
        'order_placed',
        expect.objectContaining({ table: 'typed', has_notes: false }),
      );
    });
    expect(mocks.placeOrderAction).toHaveBeenCalledWith(
      expect.objectContaining({ tableLabel: 'Patio 4', notes: undefined }),
    );
  });

  it('lets the diner change the table from the QR code', async () => {
    const user = userEvent.setup();
    sheet();
    const change = screen.getByRole('button', { name: t('cart.change') });
    expect(change).toHaveAccessibleDescription(t('cart.table', { table: '12' }));
    await user.click(change);
    expect(screen.getByRole('textbox', { name: t('cart.tableLabel') })).toHaveValue('12');
  });

  it('shows what the restaurant found where the diner fixes it', async () => {
    const user = userEvent.setup();
    mocks.placeOrderAction.mockResolvedValue({
      ok: false,
      issues: [
        { line: 1, code: 'item_sold_out', until: '2026-12-15T23:00:00Z' },
        { line: -1, code: 'table_not_found' },
        { line: -1, code: 'restaurant_closed' },
      ],
    });
    sheet();
    await user.click(placeButton());

    expect(await screen.findByText(t('cartIssue.restaurant_closed'))).toBeInTheDocument();
    expect(screen.getByText(t('cartIssue.item_sold_out'))).toBeInTheDocument();
    const table = screen.getByRole('textbox', { name: t('cart.tableLabel') });
    expect(table).toHaveAccessibleDescription(t('cartIssue.table_not_found'));
    // Once the sheet takes input again, the diner is put in the field.
    await waitFor(() => {
      expect(table).toHaveFocus();
    });
    expect(mocks.push).not.toHaveBeenCalled();
    expect(mocks.clearCart).not.toHaveBeenCalled();
    expect(mocks.track).toHaveBeenCalledWith('order_failed', {
      restaurant: 'bella-casa',
      error: 'issues',
      issues: ['item_sold_out', 'table_not_found', 'restaurant_closed'],
    });

    // Fixing the table clears its message.
    await user.type(table, 'A');
    expect(table).not.toHaveAccessibleDescription(t('cartIssue.table_not_found'));
  });

  it('tries again with the same key after a lost connection, so the order is never doubled', async () => {
    const user = userEvent.setup();
    mocks.placeOrderAction
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce({ ok: true, orderId: ORDER_ID });
    sheet();
    await user.click(placeButton());
    expect(await screen.findByText(t('cart.failed'))).toBeInTheDocument();
    expect(mocks.track).toHaveBeenCalledWith('order_failed', {
      restaurant: 'bella-casa',
      error: 'network',
      issues: [],
    });

    // The button comes back once the first try has ended.
    await waitFor(() => {
      expect(placeButton()).toBeEnabled();
    });
    await user.click(placeButton());
    await waitFor(() => {
      expect(mocks.push).toHaveBeenCalled();
    });
    const [first, second] = mocks.placeOrderAction.mock.calls.map(
      ([input]) => (input as { idempotencyKey: string }).idempotencyKey,
    );
    expect(second).toBe(first);
  });

  it('says when ordering is limited for a while', async () => {
    const user = userEvent.setup();
    mocks.placeOrderAction.mockResolvedValue({ ok: false, error: 'too_many_attempts' });
    sheet();
    await user.click(placeButton());
    expect(await screen.findByText(t('cartIssue.too_many_orders'))).toBeInTheDocument();
  });

  it('sends nothing while a dish cannot be ordered, and says why', async () => {
    const user = userEvent.setup();
    const evening = new Date('2026-12-15T23:30:00.000Z');
    // Lunch is over in the evening, so the panino cannot be ordered.
    sheet({ views: orderLines(menu, [line(panino.id)], evening) });
    await user.click(
      screen.getByRole('button', { name: new RegExp(t('cart.placeOrder', { price: '' }).trim()) }),
    );
    expect(screen.getByText(t('cart.itemsChanged'))).toBeInTheDocument();
    expect(mocks.placeOrderAction).not.toHaveBeenCalled();
  });
});
