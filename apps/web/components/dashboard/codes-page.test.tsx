import { tStaff, tStaffPlural } from '@tekmadev/abar-shared/copy/staff';
import { MAX_TABLES } from '@tekmadev/abar-shared/opening';
import type { RestaurantOpening } from '@tekmadev/abar-shared/schemas';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  cardRestaurantOf,
  FAKE_COUNTER,
  fakeGift,
  fakeOpening,
  fakeTables,
} from '@/test/opening-fixture';
import { fakeManagedRestaurant } from '@/test/orders-board-fixture';

import { CodesPageView } from './codes-page';

const track = vi.hoisted(() => vi.fn());
vi.mock('@/lib/analytics/client', () => ({ track }));
const actions = vi.hoisted(() => ({
  addCounterCodeAction: vi.fn(),
  addTablesAction: vi.fn(),
  removeTableAction: vi.fn(),
  renameTableAction: vi.fn(),
}));
vi.mock('@/lib/dashboard/opening-actions', () => actions);

const BELLA = fakeManagedRestaurant();
const LIVE: Partial<RestaurantOpening> = { status: 'live', needs: [] };
const done = (opening: RestaurantOpening) => ({ ok: true, opening });
const page = (opening: RestaurantOpening) => (
  <CodesPageView
    restaurant={BELLA}
    opening={opening}
    card={cardRestaurantOf(opening)}
    logo="https://media.example.test/logo.png"
    hrefs={{ codes: '/dashboard/codes', setup: '/dashboard/setup?restaurant=bella-casa' }}
  />
);
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const field = (name: string) => screen.getByRole('textbox', { name: new RegExp(`^${name}`) });
const closed = () =>
  waitFor(() => {
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

beforeEach(() => {
  for (const action of Object.values(actions)) action.mockResolvedValue(done(fakeOpening()));
});
afterEach(() => {
  vi.clearAllMocks();
});

describe('before there is a code', () => {
  const make = () => button(tStaff('codesPage.start.make'));

  it('makes the codes for as many tables as there are', async () => {
    const user = userEvent.setup();
    actions.addTablesAction.mockResolvedValue(
      done(fakeOpening({ tables: fakeTables('1', '2', '3') })),
    );
    render(page(fakeOpening()));
    await user.type(field(tStaff('codesPage.start.count')), '3');
    await user.click(make());
    expect(actions.addTablesAction).toHaveBeenCalledWith(BELLA.id, ['1', '2', '3']);
    const notice = await screen.findByText(tStaffPlural('codesPage.added', 3));
    expect(notice.closest('[tabindex="-1"]')).toHaveFocus();
    expect(track).toHaveBeenCalledWith('tables_added', { restaurant: 'bella-casa', added: 3 });
  });

  it('asks again for a number it can use, and says what went wrong', async () => {
    const user = userEvent.setup();
    render(page(fakeOpening()));
    await user.click(make());
    const count = field(tStaff('codesPage.start.count'));
    expect(count).toHaveFocus();
    expect(count).toHaveAccessibleDescription(
      new RegExp(tStaff('codesPage.errors.count', { max: MAX_TABLES })),
    );
    actions.addTablesAction.mockResolvedValue({ ok: false, error: 'unavailable' });
    await user.type(count, 'x4');
    expect(count).toHaveValue('4');
    await user.click(make());
    expect(await screen.findByText(tStaff('codesPage.errors.failed'))).toBeInTheDocument();
  });

  it('makes one code for a restaurant without tables', async () => {
    const user = userEvent.setup();
    render(page(fakeOpening()));
    await user.click(button(tStaff('codesPage.start.counter')));
    expect(actions.addCounterCodeAction).toHaveBeenCalledWith(BELLA.id);
    expect(track).toHaveBeenCalledWith('counter_code_added', { restaurant: 'bella-casa' });
    actions.addCounterCodeAction.mockResolvedValue({ ok: false, error: 'signed_out' });
    await user.click(button(tStaff('codesPage.start.counter')));
    expect(await screen.findByText(tStaff('codesPage.errors.failed'))).toBeInTheDocument();
  });
});

describe('the tables and their codes', () => {
  const TABLES = fakeTables('1', 'Patio 3');
  const opening = (overrides: Partial<RestaurantOpening> = {}) =>
    fakeOpening({ ...LIVE, tables: TABLES, counter: FAKE_COUNTER, gift: fakeGift(), ...overrides });

  it('lists them with their scans, and prints all or one', async () => {
    const user = userEvent.setup();
    render(page(opening()));
    const patio = screen.getByRole('row', { name: /Patio 3/ });
    expect(within(patio).getByRole('cell', { name: TABLES[1]?.code ?? '' })).toBeInTheDocument();
    const whole = screen.getByRole('row', { name: /whole restaurant/i });
    expect(within(whole).getByRole('cell', { name: '3' })).toBeInTheDocument();

    const all = screen.getByRole('link', {
      name: new RegExp(`^${tStaffPlural('codesPage.print.all', 3)}`),
    });
    expect(all).toHaveAttribute('href', '/dashboard/codes/print?restaurant=bella-casa');
    all.addEventListener('click', (event) => {
      event.preventDefault();
    });
    await user.click(all);
    expect(track).toHaveBeenLastCalledWith('codes_printed', { restaurant: 'bella-casa', codes: 3 });
    const one = within(patio).getByRole('link');
    expect(one).toHaveAttribute(
      'href',
      `/dashboard/codes/print?restaurant=bella-casa&code=${TABLES[1]?.code ?? ''}`,
    );
    expect(screen.queryByText(tStaff('codesPage.notOpen'))).not.toBeInTheDocument();
  });

  it('counts no scans before opening, and leads back to the setup', () => {
    render(page(opening({ status: 'draft' })));
    expect(
      screen.queryByRole('columnheader', { name: tStaff('codesPage.list.scans') }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: tStaff('dashboard.finishSetup') })).toHaveAttribute(
      'href',
      '/dashboard/setup?restaurant=bella-casa',
    );
  });

  it('adds tables by name or as a range', async () => {
    const user = userEvent.setup();
    render(page(opening()));
    await user.click(button(tStaff('codesPage.add.button')));
    const names = await screen.findByRole('textbox', {
      name: new RegExp(`^${tStaff('codesPage.add.names')}`),
    });
    await user.click(button(tStaff('codesPage.add.save')));
    expect(names).toHaveAccessibleDescription(new RegExp(tStaff('codesPage.errors.names')));
    actions.addTablesAction.mockResolvedValueOnce({ ok: false, error: 'too_many' });
    await user.type(names, '2-3, Bar');
    await user.click(button(tStaff('codesPage.add.save')));
    expect(actions.addTablesAction).toHaveBeenCalledWith(BELLA.id, ['2', '3', 'Bar']);
    await waitFor(() => {
      expect(names).toHaveAccessibleDescription(
        new RegExp(tStaff('codesPage.errors.too_many', { max: MAX_TABLES })),
      );
    });
    // Every one of them was there already.
    actions.addTablesAction.mockResolvedValueOnce(done(opening()));
    await user.click(button(tStaff('codesPage.add.save')));
    await closed();
    expect(screen.getByText(tStaff('codesPage.nothingNew'))).toBeInTheDocument();
    expect(track).not.toHaveBeenCalled();
  });

  it('renames a table, whose code stays', async () => {
    const user = userEvent.setup();
    render(page(opening()));
    const edit = tStaff('codesPage.list.editNamed', { table: 'Patio 3' });
    const name = () => screen.findByRole('textbox', { name: /./ });
    const save = () => button(tStaff('codesPage.editForm.save'));
    await user.click(button(edit));
    expect(await name()).toHaveValue('Patio 3');
    expect(screen.getByRole('link', { name: tStaff('codesPage.list.picture') })).toHaveAttribute(
      'href',
      `/dashboard/codes/picture?restaurant=bella-casa&code=${TABLES[1]?.code ?? ''}`,
    );
    // Nothing changed is nothing to save.
    await user.click(save());
    await closed();
    expect(actions.renameTableAction).not.toHaveBeenCalled();

    await user.click(button(edit));
    await user.clear(await name());
    await user.click(save());
    expect(await name()).toHaveAccessibleDescription(new RegExp(tStaff('codesPage.errors.name')));
    actions.renameTableAction.mockResolvedValueOnce({ ok: false, error: 'name_taken' });
    await user.type(await name(), '1');
    await user.click(save());
    expect(await screen.findByText(tStaff('codesPage.errors.name_taken'))).toBeInTheDocument();
    await user.type(await name(), '2');
    await user.click(save());
    await closed();
    expect(actions.renameTableAction).toHaveBeenLastCalledWith(TABLES[1]?.id, '12');
    expect(
      screen.getByText(tStaff('codesPage.renamed', { table: 'Table 12' })),
    ).toBeInTheDocument();
  });

  it('asks before it takes a table away, with the safe answer ready', async () => {
    const user = userEvent.setup();
    render(page(opening()));
    const remove = async () => {
      await user.click(button(tStaff('codesPage.list.editNamed', { table: 'Table 1' })));
      await user.click(
        await screen.findByRole('button', { name: tStaff('codesPage.editForm.remove') }),
      );
    };
    await remove();
    const keep = button(tStaff('codesPage.removeForm.cancel'));
    expect(keep).toHaveFocus();
    await user.click(keep);
    await closed();
    expect(actions.removeTableAction).not.toHaveBeenCalled();

    await remove();
    actions.removeTableAction.mockResolvedValueOnce({ ok: false, error: 'unavailable' });
    await user.click(button(tStaff('codesPage.removeForm.confirm')));
    expect(await screen.findByText(tStaff('codesPage.errors.failed'))).toBeInTheDocument();
    await user.click(button(tStaff('codesPage.removeForm.confirm')));
    await closed();
    expect(actions.removeTableAction).toHaveBeenLastCalledWith(TABLES[0]?.id);
    const notice = screen.getByText(tStaff('codesPage.removed', { table: 'Table 1' }));
    await user.click(button(/dismiss|close/i));
    expect(notice).not.toBeInTheDocument();
  });

  it('adds the code for the whole restaurant later', async () => {
    const user = userEvent.setup();
    render(page(opening({ counter: null })));
    await user.click(button(tStaff('codesPage.list.addWhole')));
    expect(actions.addCounterCodeAction).toHaveBeenCalledOnce();
  });
});
