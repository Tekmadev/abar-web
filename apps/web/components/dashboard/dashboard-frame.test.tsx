import { t } from '@tekmadev/abar-shared/copy';
import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { fakeManagedRestaurant } from '@/test/orders-board-fixture';

import { DashboardFrame, DashboardLoading } from './dashboard-frame';
import { DashboardSignIn, NoRestaurant } from './dashboard-sign-in';

const router = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));
const actions = vi.hoisted(() => ({
  sendOwnerCodeAction: vi.fn(),
  verifyOwnerCodeAction: vi.fn(),
  signOutOwnerAction: vi.fn(() => Promise.resolve()),
}));
vi.mock('@/lib/orders-screen/actions', () => actions);

afterEach(() => {
  vi.clearAllMocks();
});

const BELLA = fakeManagedRestaurant();
const CAFE = fakeManagedRestaurant({
  id: '8b9c0d1e-2f3a-4b4c-9d5e-6f7a8b9c0d1f',
  slug: 'cafe-example',
  name: 'Café Example',
  role: 'manager',
});
const frame = (restaurants = [BELLA], setup: string | null = null) => (
  <DashboardFrame
    restaurant={BELLA}
    restaurants={restaurants}
    signedInAs="+1 (416) 555-0150"
    current="staff"
    hrefs={{
      setup,
      home: '/dashboard',
      menu: '/dashboard/menu',
      codes: '/dashboard/codes',
      rewards: '/dashboard/rewards',
      staff: '/dashboard/staff',
      settings: '/dashboard/settings',
      orders: '/orders',
    }}
  >
    <h1>Staff</h1>
  </DashboardFrame>
);

describe('the dashboard', () => {
  it('names the restaurant and marks the page in its menu', () => {
    render(frame());
    expect(screen.getByText('Bella Casa')).toBeInTheDocument();
    expect(screen.getByText('Owner')).toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Staff' })).toHaveAttribute('aria-current', 'page');
    const rewards = screen.getByRole('link', { name: 'Rewards' });
    expect(rewards).toHaveAttribute('href', '/dashboard/rewards');
    expect(rewards).not.toHaveAttribute('aria-current');
    const orders = screen.getByRole('link', { name: 'Orders' });
    expect(orders).toHaveAttribute('href', '/orders');
    expect(orders).not.toHaveAttribute('aria-current');
    expect(screen.getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/dashboard');
    expect(screen.queryByRole('link', { name: 'Set up' })).not.toBeInTheDocument();
  });

  it('leads back to the setup while the restaurant is not live', () => {
    render(frame([BELLA], '/dashboard/setup?restaurant=bella-casa'));
    expect(screen.getByRole('link', { name: 'Set up' })).toHaveAttribute(
      'href',
      '/dashboard/setup?restaurant=bella-casa',
    );
    // In the place of the home page, which has nothing to show yet.
    expect(screen.queryByRole('link', { name: 'Home' })).not.toBeInTheDocument();
  });

  it('keeps its frame while a page loads, with the page marked and nowhere to press yet', () => {
    render(<DashboardLoading current="staff" title="Staff" />);
    expect(screen.getByRole('heading', { level: 1, name: 'Staff' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(t('a11y.loading'));
    const menu = screen.getByRole('navigation', { name: tStaff('dashboard.nav.label') });
    expect(within(menu).getByText('Staff').closest('[aria-current="page"]')).not.toBeNull();
    expect(within(menu).getByText('Rewards').closest('[aria-current]')).toBeNull();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('switches between restaurants for someone who runs several', async () => {
    const user = userEvent.setup();
    render(frame([BELLA, CAFE]));
    const picker = screen.getByRole('combobox', { name: 'Restaurant' });
    expect(picker).toHaveValue('bella-casa');
    await user.selectOptions(picker, 'Café Example');
    expect(router.push).toHaveBeenCalledWith('?restaurant=cafe-example');
  });

  it('signs out here', async () => {
    const user = userEvent.setup();
    render(frame());
    // One in the side menu, one at the top on a phone: styles show one of them.
    for (const signOut of screen
      .getAllByRole('button', { name: tStaff('dashboard.signOut') })
      .slice(0, 1)) {
      await user.click(signOut);
    }
    expect(actions.signOutOwnerAction).toHaveBeenCalledOnce();
    await waitFor(() => {
      expect(router.refresh).toHaveBeenCalledOnce();
    });
  });

  it('opens after signing in with a texted code', async () => {
    const user = userEvent.setup();
    actions.sendOwnerCodeAction.mockResolvedValue({ ok: true });
    actions.verifyOwnerCodeAction.mockResolvedValue({
      ok: true,
      signedInAs: '+1 (416) 555-0150',
      restaurants: [BELLA],
    });
    render(<DashboardSignIn setupHref="/dashboard/setup" />);
    expect(
      screen.getByRole('heading', { level: 1, name: tStaff('dashboard.signIn.title') }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: tStaff('dashboard.signIn.setUp') })).toHaveAttribute(
      'href',
      '/dashboard/setup',
    );
    await user.type(screen.getByLabelText(t('fields.mobileNumber')), '4165550150');
    await user.click(screen.getByRole('button', { name: t('signIn.sendCode') }));
    await screen.findByRole('heading', { level: 2, name: t('signIn.codeTitle') });
    await user.keyboard('123456');
    expect(actions.verifyOwnerCodeAction).toHaveBeenCalledWith({
      phone: '+14165550150',
      code: '123456',
    });
    await waitFor(() => {
      expect(router.refresh).toHaveBeenCalledOnce();
    });
  });

  it('lets a diner whose account runs no restaurant set one up, or switch', async () => {
    const user = userEvent.setup();
    render(<NoRestaurant signedInAs="+1 (416) 555-0123" setupHref="/dashboard/setup" />);
    expect(screen.getByText(/555-0123/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: tStaff('dashboard.signIn.setUp') })).toHaveAttribute(
      'href',
      '/dashboard/setup',
    );
    await user.click(screen.getByRole('button', { name: tStaff('ordersScreen.setup.useAnother') }));
    expect(actions.signOutOwnerAction).toHaveBeenCalledOnce();
    await waitFor(() => {
      expect(router.refresh).toHaveBeenCalledOnce();
    });
  });
});
