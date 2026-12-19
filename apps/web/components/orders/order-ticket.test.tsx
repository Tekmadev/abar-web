import { t } from '@tekmadev/abar-shared/copy';
import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { fakeRound } from '@/test/board-group-fixture';
import { fakeOrder } from '@/test/order-fixture';

import { CancelOrderModal } from './cancel-order-modal';
import { OrderTicket } from './order-ticket';

const CREATED = '2026-12-17T01:13:00Z';
const NOW = Date.parse('2026-12-17T01:16:00Z');

function renderTicket(order = fakeOrder({ created_at: CREATED }), busy = false) {
  const onStep = vi.fn();
  const onCancel = vi.fn();
  const { unmount } = render(
    <OrderTicket order={order} nowMs={NOW} busy={busy} onStep={onStep} onCancel={onCancel} />,
  );
  return { onStep, onCancel, unmount, ticket: screen.getByRole('article', { name: 'Table 12' }) };
}

describe('an order on the Orders screen', () => {
  it('shows the table, the number and age, where it is, and every line with its choices', () => {
    const { ticket } = renderTicket(
      fakeOrder({ created_at: CREATED, notes: 'Birthday, bring a candle' }),
    );
    expect(within(ticket).getByText('#12 · 3 min')).toBeInTheDocument();
    expect(ticket).toHaveAccessibleDescription(tStaff('ordersScreen.stage.new'));
    expect(within(ticket).getByText('Margherita')).toBeInTheDocument();
    expect(within(ticket).getByText('Large, Mushrooms')).toBeInTheDocument();
    expect(within(ticket).getByText('2×')).toBeInTheDocument();
    expect(within(ticket).getByText('Birthday, bring a candle')).toBeInTheDocument();
  });

  it('names who each dish of a group’s round is for, and which round it is', () => {
    const { ticket } = renderTicket(fakeRound({ created_at: CREATED }));
    expect(within(ticket).getByText('Round 1 · 3 people')).toBeInTheDocument();
    const [pizza, tiramisu] = within(ticket).getAllByRole('listitem');
    expect(pizza).toHaveTextContent('Sam 2');
    expect(tiramisu).toHaveTextContent(tStaff('ordersScreen.round.everyone'));
  });

  it('says nothing of rounds or names on an order of one guest', () => {
    const { ticket } = renderTicket();
    expect(within(ticket).queryByText(/Round/)).not.toBeInTheDocument();
    expect(
      within(ticket).queryByText(tStaff('ordersScreen.round.unnamed')),
    ).not.toBeInTheDocument();
  });

  it('is outlined while new, until someone accepts it', () => {
    const { ticket } = renderTicket();
    expect(ticket).toHaveClass('ring-primary', 'animate-attention');
  });

  it('offers the one next step for each stage', async () => {
    const steps = [
      { status: 'new', action: 'accept', to: 'accepted', stage: 'new' },
      { status: 'accepted', action: 'markReady', to: 'ready', stage: 'preparing' },
      { status: 'preparing', action: 'markReady', to: 'ready', stage: 'preparing' },
      { status: 'ready', action: 'served', to: 'served', stage: 'ready' },
    ] as const;
    for (const step of steps) {
      const order = fakeOrder({ status: step.status, created_at: CREATED });
      const { onStep, ticket, unmount } = renderTicket(order);
      expect(ticket).toHaveAccessibleDescription(tStaff(`ordersScreen.stage.${step.stage}`));
      await userEvent.click(
        within(ticket).getByRole('button', { name: tStaff(`ordersScreen.action.${step.action}`) }),
      );
      expect(onStep).toHaveBeenCalledWith(order, step.to);
      unmount();
    }
  });

  it('can be cancelled before it is served', async () => {
    const order = fakeOrder({ created_at: CREATED });
    const { onCancel, ticket } = renderTicket(order);
    await userEvent.click(
      within(ticket).getByRole('button', { name: tStaff('ordersScreen.cancel.open') }),
    );
    expect(onCancel).toHaveBeenCalledWith(order);
  });

  it('has no step once served or cancelled, and shows why it was cancelled', () => {
    const { ticket } = renderTicket(
      fakeOrder({ status: 'cancelled', cancel_reason: 'Sorry, it sold out.', created_at: CREATED }),
    );
    expect(within(ticket).queryByRole('button')).not.toBeInTheDocument();
    expect(ticket).toHaveAccessibleDescription(tStaff('ordersScreen.stage.cancelled'));
    expect(within(ticket).getByText('Sorry, it sold out.')).toBeInTheDocument();
  });

  it('blocks its buttons while a step is being sent', () => {
    const { ticket } = renderTicket(fakeOrder({ created_at: CREATED }), true);
    for (const button of within(ticket).getAllByRole('button')) expect(button).toBeDisabled();
  });
});

describe('cancelling an order', () => {
  function renderModal() {
    const order = fakeOrder();
    const onConfirm = vi.fn();
    const onClose = vi.fn();
    render(<CancelOrderModal order={order} busy={false} onClose={onClose} onConfirm={onConfirm} />);
    return { order, onConfirm, onClose };
  }

  it('asks for a reason the guest will read, with a common one picked', async () => {
    const { order, onConfirm } = renderModal();
    const dialog = screen.getByRole('dialog', {
      name: tStaff('ordersScreen.cancel.title', { number: 12 }),
    });
    expect(
      within(dialog).getByRole('radio', { name: tStaff('ordersScreen.cancel.reasons.soldOut') }),
    ).toBeChecked();
    await userEvent.click(
      within(dialog).getByRole('radio', { name: tStaff('ordersScreen.cancel.reasons.closing') }),
    );
    await userEvent.click(
      within(dialog).getByRole('button', { name: tStaff('ordersScreen.cancel.confirm') }),
    );
    expect(onConfirm).toHaveBeenCalledWith(
      order,
      tStaff('ordersScreen.cancel.reasons.closing'),
      'closing',
    );
  });

  it('takes another reason in the staff’s own words, not an empty one', async () => {
    const { order, onConfirm } = renderModal();
    await userEvent.click(
      screen.getByRole('radio', { name: tStaff('ordersScreen.cancel.otherReason') }),
    );
    const field = screen.getByLabelText(tStaff('ordersScreen.cancel.otherReasonLabel'));
    await userEvent.click(
      screen.getByRole('button', { name: tStaff('ordersScreen.cancel.confirm') }),
    );
    expect(onConfirm).not.toHaveBeenCalled();
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText(t('errors.required'))).toBeInTheDocument();
    await userEvent.type(field, '  The oven is down  ');
    await userEvent.click(
      screen.getByRole('button', { name: tStaff('ordersScreen.cancel.confirm') }),
    );
    expect(onConfirm).toHaveBeenCalledWith(order, 'The oven is down', 'other');
  });

  it('keeps the order', async () => {
    const { onClose, onConfirm } = renderModal();
    await userEvent.click(screen.getByRole('button', { name: tStaff('ordersScreen.cancel.keep') }));
    expect(onClose).toHaveBeenCalled();
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
