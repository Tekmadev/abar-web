import type { RestaurantNumbers } from '@tekmadev/abar-shared/schemas';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { fakeNumbers, NO_NUMBERS } from '@/test/numbers-fixture';
import { fakeManagedRestaurant } from '@/test/orders-board-fixture';

import { type HomeHrefs, HomePageView } from './home-page';

const track = vi.hoisted(() => vi.fn());
vi.mock('@/lib/analytics/client', () => ({ track }));
afterEach(() => {
  vi.clearAllMocks();
});

const HREFS: HomeHrefs = {
  setup: '/dashboard/setup?restaurant=bella-casa',
  codes: '/dashboard/codes',
  gift: '/dashboard/setup?restaurant=bella-casa&step=offer',
  rewards: '/dashboard/rewards',
  staff: '/dashboard/staff',
  settings: '/dashboard/settings',
  days: { 7: '/dashboard', 30: '/dashboard?days=30', 90: '/dashboard?days=90' },
};
const show = (
  numbers: RestaurantNumbers | null,
  restaurant: Parameters<typeof fakeManagedRestaurant>[0] = {},
) =>
  render(
    <HomePageView
      restaurant={fakeManagedRestaurant(restaurant)}
      days={numbers?.days ?? 7}
      numbers={numbers}
      hrefs={HREFS}
    />,
  );
const missing = (next: Partial<RestaurantNumbers['next']>) =>
  fakeNumbers({ next: { ...fakeNumbers().next, ...next } });

describe("the dashboard's home", () => {
  it('shows the numbers in groups, each with what it was before', () => {
    show(fakeNumbers());
    expect(screen.getByRole('heading', { level: 1, name: 'How it is going' })).toBeInTheDocument();
    const guests = screen.getByRole('region', { name: 'Guests' });
    expect(
      within(guests)
        .getAllByRole('term')
        .map((term) => term.textContent),
    ).toEqual(['Codes scanned', 'New guests', 'Came back']);
    expect(within(guests).getByText('1,312')).toBeInTheDocument();
    expect(within(guests).getByText('Up from 1,272')).toBeInTheDocument();
    expect(within(guests).getByText('Down from 52')).toBeInTheDocument();
    expect(
      within(screen.getByRole('region', { name: 'Orders' })).getByText('$3,420.50'),
    ).toBeInTheDocument();
    // Nothing is missing and nothing waits.
    expect(screen.getAllByRole('region')).toHaveLength(3);
  });

  it('says first that the restaurant is closed for now', () => {
    show({ ...missing({ staff: false }), status: 'paused' });
    const next = screen.getByRole('region', { name: 'You are closed for now' });
    expect(within(next).getByRole('link', { name: 'Go to settings' })).toHaveAttribute(
      'href',
      '/dashboard/settings',
    );
  });

  it('leads to other days', () => {
    show(fakeNumbers({ days: 30 }));
    const days = screen.getByRole('navigation', { name: 'Days to look at' });
    expect(within(days).getByRole('link', { name: '30 days' })).toHaveAttribute(
      'aria-current',
      'true',
    );
    const week = within(days).getByRole('link', { name: '7 days' });
    expect(week).toHaveAttribute('href', '/dashboard');
    expect(week).not.toHaveAttribute('aria-current');
  });

  it.each([
    [{ codes: false }, 'Put a code on every table', 'Make your QR codes', HREFS.codes, 'codes'],
    [{ staff: false }, 'Give your staff a PIN', 'Add your staff', HREFS.staff, 'staff'],
    [{ scanned: false }, 'Put your cards on the tables', 'Print the cards', HREFS.codes, 'scanned'],
    [{ gift: false }, 'Offer a welcome gift', 'Pick a gift', HREFS.gift, 'gift'],
    [
      { rewards: false },
      'Add something to spend points on',
      'Add a reward',
      HREFS.rewards,
      'rewards',
    ],
  ])('says what to do next: %o', async (next, title, action, href, step) => {
    const user = userEvent.setup();
    show(missing(next));
    const link = within(screen.getByRole('region', { name: title })).getByRole('link', {
      name: action,
    });
    expect(link).toHaveAttribute('href', href);
    link.addEventListener('click', (event) => {
      event.preventDefault();
    });
    await user.click(link);
    expect(track).toHaveBeenCalledExactlyOnceWith('next_step_opened', {
      restaurant: 'bella-casa',
      step,
    });
  });

  it('speaks of the rewards that wait, with nothing to press', () => {
    show(missing({ waiting: 24 }));
    const next = screen.getByRole('region', { name: '24 rewards are waiting to be used' });
    expect(next).toHaveTextContent('Ask your staff to bring it up with the bill.');
    expect(within(next).queryByRole('link')).not.toBeInTheDocument();
  });

  it('waits for the first guest', () => {
    show({ ...missing({ scanned: false }), now: NO_NUMBERS, before: NO_NUMBERS });
    expect(
      screen.getByRole('heading', { name: 'Your numbers start with your first guest' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Print the cards' })).toBeInTheDocument();
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    expect(screen.queryByRole('term')).not.toBeInTheDocument();
  });

  it('leads a restaurant that is not open back to its setup', () => {
    show(fakeNumbers({ status: 'draft', opened_on: null }), { status: 'draft' });
    expect(
      screen.getByRole('heading', { level: 1, name: 'Bella Casa is not open yet' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Finish setting up' })).toHaveAttribute(
      'href',
      HREFS.setup,
    );
    expect(screen.queryByRole('term')).not.toBeInTheDocument();
  });

  it('says so when the numbers cannot be read', () => {
    show(null);
    expect(screen.getByText(/^We cannot show your numbers right now/)).toBeInTheDocument();
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
  });
});
