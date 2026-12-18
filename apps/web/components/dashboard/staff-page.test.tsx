import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { fakeManagedRestaurant } from '@/test/orders-board-fixture';
import { fakeActivity } from '@/test/redeem-fixture';
import { fakeStaffMember, fakeStaffPage, LEO } from '@/test/staff-fixture';

import { StaffPageView } from './staff-page';

const track = vi.hoisted(() => vi.fn());
vi.mock('@/lib/analytics/client', () => ({ track }));
const actions = vi.hoisted(() => ({
  addStaffAction: vi.fn(),
  setStaffPinAction: vi.fn(),
  removeStaffAction: vi.fn(),
}));
vi.mock('@/lib/dashboard/actions', () => actions);

afterEach(() => {
  vi.clearAllMocks();
});

const BELLA = fakeManagedRestaurant();
const ANA = fakeStaffMember();
const view = (page = fakeStaffPage()) => (
  <StaffPageView restaurant={BELLA} page={page} redeemHref="/orders/redeem" />
);
const button = (name: string) => screen.getByRole('button', { name });
const field = (key: 'name' | 'pin') =>
  screen.getByRole('textbox', { name: tStaff(`staffPage.form.${key}`) });
const save = () => button(tStaff('staffPage.form.save'));
const closed = () =>
  waitFor(() => {
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

describe('the Staff page', () => {
  it('lists people with what they redeemed, and what happened', () => {
    render(view());
    expect(screen.getByRole('heading', { level: 1, name: 'Staff' })).toBeInTheDocument();
    const ana = screen.getByRole('row', { name: /Ana/ });
    expect(within(ana).getByRole('cell', { name: '3' })).toBeInTheDocument();
    expect(within(ana).getByRole('cell', { name: 'Today, 8:14 p.m.' })).toBeInTheDocument();
    const leo = screen.getByRole('row', { name: /Leo/ });
    expect(within(leo).getByRole('cell', { name: 'Not yet' })).toBeInTheDocument();
    expect(screen.getByText('A free tiramisu with your first meal.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: tStaff('staffPage.openRedeem') })).toHaveAttribute(
      'href',
      '/orders/redeem',
    );
    expect(screen.queryByText(tStaff('staffPage.former.title'))).not.toBeInTheDocument();
  });

  it('starts with how to add someone when nobody is there yet', async () => {
    const user = userEvent.setup();
    render(view(fakeStaffPage({ staff: [], activity: [] })));
    expect(screen.getByText(tStaff('staffPage.empty.title'))).toBeInTheDocument();
    expect(screen.getByText(tStaff('staffPage.activity.empty'))).toBeInTheDocument();
    await user.click(button(tStaff('staffPage.add')));
    expect(screen.getByRole('dialog', { name: 'Add a person' })).toBeInTheDocument();
  });

  it('adds someone, says their PIN once, and gives the focus back', async () => {
    const user = userEvent.setup();
    actions.addStaffAction.mockResolvedValue({
      ok: true,
      staff: fakeStaffMember({ name: 'Priya' }),
    });
    render(view());
    await user.click(button(tStaff('staffPage.add')));
    expect(field('name')).toHaveFocus();
    await user.keyboard(' Priya ');
    // Letters are left out, and a PIN has at most six digits.
    await user.type(field('pin'), '73a021599');
    expect(field('pin')).toHaveValue('730215');
    await user.click(save());
    expect(actions.addStaffAction).toHaveBeenCalledWith(BELLA.id, 'Priya', '730215');
    expect(await screen.findByText('Priya can redeem now. Their PIN is 730215.')).toBeVisible();
    expect(screen.getByText(tStaff('staffPage.tellThem'))).toBeVisible();
    await closed();
    expect(button(tStaff('staffPage.add'))).toHaveFocus();
    expect(track).toHaveBeenCalledExactlyOnceWith('staff_added', { restaurant: BELLA.slug });

    await user.click(button('Dismiss'));
    expect(screen.queryByText(/730215/)).not.toBeInTheDocument();
  });

  it('says what is wrong at the field, before and after asking the database', async () => {
    const user = userEvent.setup();
    render(view());
    await user.click(button(tStaff('staffPage.add')));
    await user.click(save());
    // Both at once, so nobody fixes one only to hear about the other.
    expect(field('name')).toBeInvalid();
    expect(field('pin')).toBeInvalid();
    expect(field('name')).toHaveFocus();
    await user.type(field('name'), 'Priya');
    expect(field('name')).toBeValid();
    expect(field('pin')).toBeInvalid();
    await user.type(field('pin'), '1234');
    await user.click(save());
    expect(screen.getByText(tStaff('staffPage.errors.easy_pin'))).toBeInTheDocument();
    expect(field('pin')).toHaveFocus();
    expect(actions.addStaffAction).not.toHaveBeenCalled();

    actions.addStaffAction.mockResolvedValueOnce({ ok: false, error: 'pin_taken' });
    await user.clear(field('pin'));
    await user.type(field('pin'), '4827{Enter}');
    expect(await screen.findByText(tStaff('staffPage.errors.pin_taken'))).toBeInTheDocument();
    expect(field('pin')).toBeInvalid();

    await user.click(button(tStaff('staffPage.form.suggest')));
    expect(field('pin')).toBeValid();
    expect((field('pin') as HTMLInputElement).value).toMatch(/^\d{4}$/);

    actions.addStaffAction.mockResolvedValueOnce({ ok: false, error: 'too_many' });
    await user.click(save());
    expect(await screen.findByRole('alert')).toHaveTextContent('50');
    actions.addStaffAction.mockRejectedValueOnce(new Error('offline'));
    await user.click(save());
    expect(await screen.findByText(tStaff('staffPage.errors.failed'))).toBeInTheDocument();
    expect(track).not.toHaveBeenCalled();
  });

  it('gives someone a new PIN, with nothing left over from the last form', async () => {
    const user = userEvent.setup();
    actions.setStaffPinAction.mockResolvedValue({ ok: true, staff: ANA });
    render(view());
    await user.click(button('New PIN for Leo'));
    expect(field('pin')).toHaveFocus();
    await user.keyboard('99');
    await user.click(button(tStaff('staffPage.form.cancel')));
    await closed();
    await user.click(button('New PIN for Ana'));
    expect(screen.getByRole('dialog', { name: 'New PIN for Ana' })).toBeInTheDocument();
    expect(field('pin')).toHaveValue('');
    await user.type(field('pin'), '6148{Enter}');
    expect(actions.setStaffPinAction).toHaveBeenCalledWith(ANA.id, '6148');
    expect(await screen.findByText("Ana's new PIN is 6148.")).toBeVisible();
    expect(track).toHaveBeenCalledWith('staff_pin_set', { restaurant: BELLA.slug });
  });

  it('removes someone after asking, and can bring them back', async () => {
    const user = userEvent.setup();
    const gone = { ...LEO, active: false, has_pin: false };
    actions.removeStaffAction.mockResolvedValueOnce({ ok: false, error: 'unavailable' });
    actions.removeStaffAction.mockResolvedValueOnce({ ok: true, staff: gone });
    const { rerender } = render(view());
    await user.click(button('Remove Leo'));
    const ask = screen.getByRole('dialog', { name: 'Remove Leo?' });
    await user.click(within(ask).getByRole('button', { name: 'Remove' }));
    expect(await within(ask).findByRole('alert')).toHaveTextContent(
      tStaff('staffPage.errors.failed'),
    );
    await user.click(within(ask).getByRole('button', { name: 'Remove' }));
    expect(actions.removeStaffAction).toHaveBeenLastCalledWith(LEO.id);
    // As the action's answer brings the page up to date.
    rerender(view(fakeStaffPage({ staff: [ANA, gone] })));
    await closed();
    const notice = screen.getByText("Leo's PIN is off.");
    expect(document.activeElement).toContainElement(notice);

    expect(screen.queryByRole('row', { name: /Leo/ })).not.toBeInTheDocument();
    actions.setStaffPinAction.mockResolvedValue({ ok: true, staff: LEO });
    await user.click(button('Bring back Leo'));
    expect(screen.getByRole('dialog', { name: 'Bring back Leo' })).toBeInTheDocument();
    await user.type(field('pin'), '5093{Enter}');
    expect(await screen.findByText('Leo can redeem now. Their PIN is 5093.')).toBeVisible();
  });

  it('marks someone who has no PIN yet', () => {
    render(view(fakeStaffPage({ staff: [fakeStaffMember({ has_pin: false })] })));
    expect(screen.getByText(tStaff('staffPage.list.noPin'))).toBeInTheDocument();
  });

  it('shows the last ten things that happened, and all of them when asked', async () => {
    const user = userEvent.setup();
    const activity = Array.from({ length: 14 }, (_, index) =>
      fakeActivity({ id: String(index), guest_first_name: `Guest ${String(index)}` }),
    );
    render(view(fakeStaffPage({ activity })));
    expect(screen.getAllByText(/For Guest/)).toHaveLength(10);
    await user.click(button('Show all 14'));
    expect(screen.getAllByText(/For Guest/)).toHaveLength(14);
    expect(screen.queryByRole('button', { name: 'Show all 14' })).not.toBeInTheDocument();
  });
});
