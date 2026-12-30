import type { ManagedRestaurant, SettingsPage } from '@tekmadev/abar-shared/schemas';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { fakeManagedRestaurant } from '@/test/orders-board-fixture';
import { FAKE_SCREEN, fakeSettings } from '@/test/settings-fixture';
import { fakeSetupWithDetails } from '@/test/setup-fixture';

import { SettingsPageView } from './settings-page';

const router = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));
const track = vi.hoisted(() => vi.fn());
vi.mock('@/lib/analytics/client', () => ({ track }));
const actions = vi.hoisted(() => ({
  deleteRestaurantAction: vi.fn(),
  saveHalalAction: vi.fn(),
  saveOrderingAction: vi.fn(),
  setOrderAnyTimeAction: vi.fn(),
  setPausedAction: vi.fn(),
  signOutScreenAction: vi.fn(),
}));
vi.mock('@/lib/dashboard/settings-actions', () => actions);

const LINK = 'https://order.example.test/bella';
const HREFS = {
  details: '/dashboard/setup?restaurant=bella-casa&step=basics',
  look: '/dashboard/setup?restaurant=bella-casa&step=brand',
  orders: '/orders',
  dashboard: '/dashboard',
};
const view = (
  settings: Partial<SettingsPage> = {},
  restaurant: Partial<ManagedRestaurant> = {},
) => (
  <SettingsPageView
    restaurant={fakeManagedRestaurant(restaurant)}
    settings={fakeSettings(settings)}
    setup={fakeSetupWithDetails({ address_line1: '12 Example St' })}
    hrefs={HREFS}
  />
);
const part = (name: string) => screen.getByRole('region', { name });
const button = (name: string) => screen.getByRole('button', { name });

beforeEach(() => {
  vi.clearAllMocks();
  actions.deleteRestaurantAction.mockResolvedValue({ ok: true });
  for (const each of ['saveOrderingAction', 'setPausedAction', 'signOutScreenAction'] as const) {
    actions[each].mockResolvedValue({ ok: true, settings: fakeSettings() });
  }
});

describe('the settings page', () => {
  it('shows the restaurant, with the way to change each part of it', () => {
    render(view());
    expect(screen.getByRole('heading', { level: 1, name: 'Settings' })).toBeInTheDocument();
    const about = within(part('Your restaurant'));
    expect(about.getByText('Bella Casa · 12 Example St · Toronto')).toBeInTheDocument();
    expect(about.getByText('No colors yet')).toBeInTheDocument();
    expect(about.getByRole('link', { name: 'Change: Details and opening hours' })).toHaveAttribute(
      'href',
      HREFS.details,
    );
    expect(about.getByRole('link', { name: 'Change: Logo and colors' })).toHaveAttribute(
      'href',
      HREFS.look,
    );
    expect(part('What guests agree to')).toHaveTextContent(
      /Bella Casa may send me offers and news by text and email/,
    );
  });

  it('leaves out what does not apply: closing a draft, and deleting for a manager', () => {
    const { rerender } = render(view({ status: 'draft' }, { status: 'draft' }));
    expect(screen.queryByRole('region', { name: 'Close for a while' })).not.toBeInTheDocument();
    expect(part('Delete this restaurant')).toBeInTheDocument();
    rerender(view({}, { role: 'manager' }));
    expect(part('Close for a while')).toBeInTheDocument();
    expect(
      screen.queryByRole('region', { name: 'Delete this restaurant' }),
    ).not.toBeInTheDocument();
  });
});

describe('a halal menu', () => {
  const BOARD = 'Example Halal Board';
  const { id } = fakeManagedRestaurant();
  const says = (whole_menu: boolean, certified_by: string | null = null, dishes: string[] = []) =>
    fakeSettings({ halal: { whole_menu, certified_by, dishes_to_check: dishes } });
  const toggle = () => screen.getByRole('switch', { name: 'Our whole menu is halal' });
  const field = () => screen.getByRole('textbox', { name: /^Who certified your food/ });

  it('is shown to guests on "Show it to guests", also without who certified it', async () => {
    const user = userEvent.setup();
    actions.saveHalalAction.mockResolvedValue({ ok: true, settings: says(true) });
    const { rerender } = render(view());
    expect(toggle()).not.toBeChecked();
    await user.click(toggle());
    expect(toggle()).toBeChecked();
    expect(field()).toHaveAccessibleName(/optional/i);
    expect(actions.saveHalalAction).not.toHaveBeenCalled();
    await user.click(button('Show it to guests'));
    expect(actions.saveHalalAction).toHaveBeenCalledExactlyOnceWith(id, true, '');
    rerender(view(says(true)));
    expect(part('Halal')).toContainElement(await screen.findByText('Saved. Guests see it now.'));
    expect(screen.queryByRole('button', { name: 'Show it to guests' })).not.toBeInTheDocument();
    expect(track).toHaveBeenCalledExactlyOnceWith('halal_changed', {
      restaurant: 'bella-casa',
      on: true,
    });
  });

  it('takes who certified it later, and never tells analytics', async () => {
    const user = userEvent.setup();
    actions.saveHalalAction.mockResolvedValue({ ok: true, settings: says(true, BOARD) });
    const { rerender } = render(view(says(true)));
    expect(within(part('Halal')).queryByRole('button', { name: 'Save' })).toBeNull();
    await user.type(field(), ' Example  Halal Board');
    await user.click(within(part('Halal')).getByRole('button', { name: 'Save' }));
    expect(actions.saveHalalAction).toHaveBeenCalledExactlyOnceWith(
      id,
      true,
      ' Example  Halal Board',
    );
    rerender(view(says(true, BOARD)));
    expect(await screen.findByText('Saved. Guests see it now.')).toBeInTheDocument();
    expect(field()).toHaveValue(BOARD);
    expect(within(part('Halal')).queryByRole('button', { name: 'Save' })).toBeNull();
    expect(track).not.toHaveBeenCalled();
  });

  it('goes off at once, and saves nothing that guests never saw', async () => {
    const user = userEvent.setup();
    const { rerender } = render(view());
    await user.click(toggle());
    await user.click(toggle());
    expect(screen.queryByRole('textbox', { name: /^Who certified your food/ })).toBeNull();
    expect(actions.saveHalalAction).not.toHaveBeenCalled();

    rerender(<div />);
    actions.saveHalalAction.mockResolvedValue({ ok: true, settings: says(false) });
    rerender(view(says(true, BOARD)));
    expect(toggle()).toBeChecked();
    await user.click(toggle());
    expect(actions.saveHalalAction).toHaveBeenCalledExactlyOnceWith(id, false, BOARD);
    expect(await screen.findByText('Guests no longer see it.')).toBeInTheDocument();
    expect(toggle()).not.toBeChecked();
    expect(track).toHaveBeenCalledWith('halal_changed', { restaurant: 'bella-casa', on: false });
  });

  it('stays on when switching it off failed', async () => {
    const user = userEvent.setup();
    actions.saveHalalAction.mockRejectedValue(new Error('offline'));
    render(view(says(true, BOARD)));
    await user.click(toggle());
    expect(await within(part('Halal')).findByRole('alert')).toHaveTextContent('That did not work.');
    expect(toggle()).toBeChecked();
    expect(field()).toHaveValue(BOARD);
    expect(track).not.toHaveBeenCalled();
  });

  it('names the dishes to look at before guests see it', async () => {
    const user = userEvent.setup();
    render(view(says(false, null, ['Bacon burger', 'Beef stew'])));
    expect(part('Halal')).not.toHaveTextContent('Bacon burger');
    await user.click(toggle());
    expect(part('Halal')).toHaveTextContent(
      'Make sure these are halal too: Bacon burger, Beef stew.',
    );
    expect(actions.saveHalalAction).not.toHaveBeenCalled();
  });

  it('is not there while the database does not know it', () => {
    render(view({ halal: null }));
    expect(screen.queryByRole('region', { name: 'Halal' })).not.toBeInTheDocument();
  });
});

describe('ordering', () => {
  it('sends guests to a link instead, once there is one', async () => {
    const user = userEvent.setup();
    const settings = fakeSettings({ takes_orders: false, order_url: LINK });
    actions.saveOrderingAction.mockResolvedValue({ ok: true, settings });
    const { rerender } = render(view());
    expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'Menu and rewards only' }));
    await user.click(button('Save'));
    const link = screen.getByRole('textbox', { name: 'Your ordering page' });
    expect(link).toBeInvalid();
    expect(link).toHaveFocus();
    expect(actions.saveOrderingAction).not.toHaveBeenCalled();
    await user.type(link, 'order.example.test/bella');
    expect(link).toBeValid();
    await user.click(button('Save'));
    expect(actions.saveOrderingAction).toHaveBeenCalledWith(fakeManagedRestaurant().id, {
      takes_orders: false,
      order_url: LINK,
    });
    rerender(view(settings));
    const notice = await screen.findByText('Saved. Guests see it now.');
    expect(part('Ordering')).toContainElement(notice);
    expect(link).toHaveValue(LINK);
    expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();
    expect(track).toHaveBeenCalledWith('ordering_changed', {
      restaurant: 'bella-casa',
      takes_orders: false,
    });
  });

  it('offers no ordering where Abar takes none, and a link that may stay empty', async () => {
    const user = userEvent.setup();
    const held = { can_take_orders: false, takes_orders: false };
    actions.saveOrderingAction.mockResolvedValue({ ok: true, settings: fakeSettings(held) });
    render(view({ ...held, order_url: LINK }));
    expect(part('Ordering')).toHaveTextContent('Abar takes no orders in your province yet.');
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    const link = screen.getByRole('textbox', { name: /^Your ordering page/ });
    expect(link).toHaveValue(LINK);
    await user.clear(link);
    await user.click(button('Save'));
    expect(actions.saveOrderingAction).toHaveBeenCalledWith(fakeManagedRestaurant().id, {
      takes_orders: false,
      order_url: null,
    });
  });

  it('keeps what was typed when it could not be saved', async () => {
    const user = userEvent.setup();
    actions.saveOrderingAction.mockRejectedValue(new Error('offline'));
    render(view({ takes_orders: false, order_url: LINK }));
    await user.click(screen.getByRole('radio', { name: 'Guests order on their phone' }));
    await user.click(button('Save'));
    expect(
      await screen.findByText('That did not work. Check the connection and try again.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Guests order on their phone' })).toBeChecked();
    expect(button('Save')).toBeEnabled();
  });
});

describe('the Orders screens', () => {
  it('are signed out one by one, after a question', async () => {
    const user = userEvent.setup();
    const { rerender } = render(
      view({
        screens: [FAKE_SCREEN, { ...FAKE_SCREEN, id: 'other', label: 'Bar', last_seen_at: null }],
      }),
    );
    expect(part('Orders screens')).toHaveTextContent('KitchenLast used: Dec 19');
    await user.click(button('Sign out: Kitchen'));
    const question = screen.getByRole('dialog', { name: 'Sign out Kitchen?' });
    await user.click(within(question).getByRole('button', { name: 'Cancel' }));
    expect(actions.signOutScreenAction).not.toHaveBeenCalled();
    await user.click(button('Sign out: Kitchen'));
    await user.click(
      within(screen.getByRole('dialog', { name: 'Sign out Kitchen?' })).getByRole('button', {
        name: 'Sign out',
      }),
    );
    expect(actions.signOutScreenAction).toHaveBeenCalledWith(FAKE_SCREEN.id);
    rerender(view({ screens: [] }));
    expect(await screen.findByText('Kitchen is signed out.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Set one up' })).toHaveAttribute('href', '/orders');
    // Its name may say more than it should.
    expect(track).toHaveBeenCalledWith('screen_signed_out', { restaurant: 'bella-casa' });
  });

  it('say when one was gone already', async () => {
    const user = userEvent.setup();
    actions.signOutScreenAction.mockResolvedValue({ ok: false, error: 'not_found' });
    render(view());
    await user.click(button('Sign out: Kitchen'));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Sign out' }));
    expect(
      await screen.findByText('This is not there any more. The page shows what is.'),
    ).toBeInTheDocument();
  });
});

describe('closing for a while', () => {
  it('asks first, and puts opening again at the top', async () => {
    const user = userEvent.setup();
    const { rerender } = render(view());
    await user.click(button('Close for now'));
    const question = screen.getByRole('dialog', { name: 'Close Bella Casa for now?' });
    expect(within(question).getByRole('button', { name: 'Stay open' })).toBeInTheDocument();
    await user.click(within(question).getByRole('button', { name: 'Close for now' }));
    expect(actions.setPausedAction).toHaveBeenCalledWith(fakeManagedRestaurant().id, true);
    rerender(view({ status: 'paused' }, { status: 'paused' }));
    const [first] = screen.getAllByRole('region');
    expect(first).toHaveAccessibleName('You are closed for now');
    await waitFor(() => {
      expect(first).toHaveFocus();
    });

    await user.click(button('Open again'));
    expect(actions.setPausedAction).toHaveBeenLastCalledWith(fakeManagedRestaurant().id, false);
    rerender(view());
    expect(await screen.findByText('You are open again.')).toBeInTheDocument();
    expect(track.mock.calls.map(([event]) => event as string)).toEqual([
      'restaurant_paused',
      'restaurant_resumed',
    ]);
  });
});

describe('deleting the restaurant', () => {
  const open = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(button('Delete'));
    return within(screen.getByRole('dialog', { name: 'Delete Bella Casa?' }));
  };

  it('says what is lost, takes the name, and leaves for the dashboard', async () => {
    const user = userEvent.setup();
    render(view({ guests: 48, waiting_rewards: 5 }));
    const dialog = await open(user);
    expect(
      dialog.getByText(
        '48 guests lose their points and 5 unused rewards. You cannot undo this yourself.',
      ),
    ).toBeInTheDocument();
    const name = dialog.getByRole('textbox', { name: "Type the restaurant's name" });
    await user.type(name, 'Bella');
    await user.click(dialog.getByRole('button', { name: 'Delete the restaurant' }));
    expect(name).toBeInvalid();
    expect(name).toHaveFocus();
    expect(dialog.getByText('Type the name as it is: Bella Casa')).toBeInTheDocument();
    expect(actions.deleteRestaurantAction).not.toHaveBeenCalled();
    await user.type(name, ' casa{Enter}');
    expect(actions.deleteRestaurantAction).toHaveBeenCalledWith(
      fakeManagedRestaurant().id,
      'Bella casa',
    );
    await waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith('/dashboard');
    });
    expect(track).toHaveBeenCalledWith('restaurant_deleted', {
      restaurant: 'bella-casa',
      guests: 48,
    });
  });

  it('waits for the orders that are on their way, and starts afresh the next time', async () => {
    const user = userEvent.setup();
    actions.deleteRestaurantAction.mockResolvedValue({ ok: false, error: 'orders_open' });
    render(view());
    let dialog = await open(user);
    expect(dialog.getByText('You cannot undo this yourself.')).toBeInTheDocument();
    await user.type(dialog.getByRole('textbox'), 'Bella Casa{Enter}');
    expect(
      await dialog.findByText('Guests are waiting for their orders. Finish those first.'),
    ).toBeInTheDocument();
    expect(router.replace).not.toHaveBeenCalled();
    await user.click(dialog.getByRole('button', { name: 'Cancel' }));
    dialog = await open(user);
    expect(dialog.getByRole('textbox')).toHaveValue('');
  });
});

describe('a test restaurant', () => {
  const anyTime = () => screen.getByRole('switch', { name: 'Take orders at any time' });

  it('is the only one with a switch for its hours', () => {
    const { rerender } = render(view());
    expect(screen.queryByRole('region', { name: 'Testing' })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('switch', { name: 'Take orders at any time' }),
    ).not.toBeInTheDocument();
    rerender(view({ order_any_time: false }));
    expect(within(part('Testing')).getByRole('switch')).not.toBeChecked();
    expect(anyTime()).toHaveAccessibleDescription(/Guests can order while you are closed/);
  });

  it('takes orders at any time once it is switched on', async () => {
    let answer: (result: unknown) => void = () => undefined;
    actions.setOrderAnyTimeAction.mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    const { rerender } = render(view({ order_any_time: false }));
    await userEvent.click(anyTime());
    expect(actions.setOrderAnyTimeAction).toHaveBeenCalledWith(fakeManagedRestaurant().id, true);
    // It moves at once, and a second press waits for the answer.
    expect(anyTime()).toBeChecked();
    await userEvent.click(anyTime());
    expect(actions.setOrderAnyTimeAction).toHaveBeenCalledTimes(1);
    rerender(view({ order_any_time: true }));
    answer({ ok: true, settings: fakeSettings({ order_any_time: true }) });
    await waitFor(() => {
      expect(anyTime()).toBeChecked();
    });
    await userEvent.click(anyTime());
    expect(actions.setOrderAnyTimeAction).toHaveBeenLastCalledWith(
      fakeManagedRestaurant().id,
      false,
    );
  });

  it('goes back and says so when it could not be switched', async () => {
    actions.setOrderAnyTimeAction.mockResolvedValue({ ok: false, error: 'unavailable' });
    render(view({ order_any_time: false }));
    await userEvent.click(anyTime());
    expect(await within(part('Testing')).findByText(/That did not work/)).toBeInTheDocument();
    expect(anyTime()).not.toBeChecked();
  });
});
