import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { fakeBoardGroup, GROUP_GUESTS } from '@/test/board-group-fixture';

import { GroupBill } from './group-bill';

const NOW = Date.parse('2026-12-17T01:16:00Z');

function show(group = fakeBoardGroup(), busy = false) {
  const onPaid = vi.fn();
  const onClose = vi.fn();
  render(
    <GroupBill
      group={group}
      currency="CAD"
      nowMs={NOW}
      busy={busy}
      onPaid={onPaid}
      onClose={onClose}
    />,
  );
  return { group, onPaid, onClose, bill: screen.getByRole('article', { name: 'Table 12' }) };
}

const withBill = (bill: Partial<ReturnType<typeof fakeBoardGroup>['bill']>) => {
  const group = fakeBoardGroup();
  return { ...group, bill: { ...group.bill, ...bill } };
};

describe('a group’s bill on the Orders screen', () => {
  it('shows each guest’s part, who has paid, and what is left', () => {
    const { bill } = show();
    // The cancelled round is not counted.
    expect(within(bill).getByText('1 round · 42 min')).toBeInTheDocument();
    expect(within(bill).getByText('Everyone pays their own')).toBeInTheDocument();
    const parts = within(bill).getByRole('group', { name: 'Tick who has paid' });
    expect(within(parts).getByRole('checkbox', { name: 'Maya $24.00' })).not.toBeChecked();
    expect(within(parts).getByRole('checkbox', { name: 'Sam $22.00' })).toBeChecked();
    expect(within(parts).getByRole('checkbox', { name: 'Sam 2 $22.00' })).not.toBeChecked();
    expect(within(bill).getByText('Nothing to pay: Leo')).toBeInTheDocument();
    expect(within(bill).getByText('Before tax and tip')).toBeInTheDocument();
    expect(within(bill).getByText('$68.00')).toBeInTheDocument();
    expect(within(bill).getByText('Still to pay').parentElement).toHaveTextContent('$46.00');
  });

  it('sends the part as it was shown, or takes the tick back', async () => {
    const { group, onPaid } = show();
    await userEvent.click(screen.getByRole('checkbox', { name: 'Maya $24.00' }));
    expect(onPaid).toHaveBeenLastCalledWith(group, GROUP_GUESTS.maya, 2400);
    await userEvent.click(screen.getByRole('checkbox', { name: 'Sam $22.00' }));
    expect(onPaid).toHaveBeenLastCalledWith(group, GROUP_GUESTS.sam, null);
  });

  it('says what a part that grew after its tick still needs', () => {
    show(
      withBill({
        parts: [{ member_id: GROUP_GUESTS.sam, cents: 3000, paid_cents: 2200 }],
      }),
    );
    const part = screen.getByRole('checkbox', { name: 'Sam $30.00' });
    expect(part).not.toBeChecked();
    expect(part).toHaveAccessibleDescription('Paid $22.00, $8.00 to go');
  });

  it('names who pays for everyone, and the total the guests typed', () => {
    show(withBill({ split: 'host', total_cents: 8900 }));
    expect(screen.getByText('Maya pays for everyone')).toBeInTheDocument();
    expect(screen.getByText(tStaff('ordersScreen.groups.asTyped'))).toBeInTheDocument();
    expect(screen.getByText('$89.00')).toBeInTheDocument();
  });

  it('says when everyone has paid, and closes the group', async () => {
    const { group, onClose, bill } = show(
      withBill({ parts: [{ member_id: GROUP_GUESTS.maya, cents: 2400, paid_cents: 2400 }] }),
    );
    expect(within(bill).getByText(tStaff('ordersScreen.groups.allPaid'))).toBeInTheDocument();
    await userEvent.click(
      within(bill).getByRole('button', { name: tStaff('ordersScreen.groups.close') }),
    );
    expect(onClose).toHaveBeenCalledWith(group);
  });

  it('shows a group the guests ended, and waits while it is being closed', () => {
    const { bill } = show(fakeBoardGroup({ status: 'closed' }), true);
    expect(within(bill).getByText(tStaff('ordersScreen.groups.status.closed'))).toBeInTheDocument();
    expect(within(bill).getByRole('button')).toBeDisabled();
  });
});
