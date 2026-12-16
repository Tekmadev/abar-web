import { t } from '@tekmadev/abar-shared/copy';
import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { fakeManagedRestaurant } from '@/test/orders-board-fixture';

import { OrdersSetup } from './orders-setup';

const track = vi.hoisted(() => vi.fn());
vi.mock('@/lib/analytics/client', () => ({ track }));
const refresh = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));
const actions = vi.hoisted(() => ({
  sendOwnerCodeAction: vi.fn(),
  verifyOwnerCodeAction: vi.fn(),
  signOutOwnerAction: vi.fn(() => Promise.resolve()),
  pairDeviceAction: vi.fn(),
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

describe('setting up the Orders screen', () => {
  it('signs an owner in with a texted code, then makes this device the screen', async () => {
    const user = userEvent.setup();
    actions.sendOwnerCodeAction.mockResolvedValue({ ok: true });
    actions.verifyOwnerCodeAction.mockResolvedValue({
      ok: true,
      signedInAs: '+1 (416) 555-0150',
      restaurants: [BELLA, CAFE],
    });
    actions.pairDeviceAction.mockResolvedValue({ ok: true });
    render(<OrdersSetup start={{ step: 'phone' }} />);

    expect(
      screen.getByRole('heading', { level: 1, name: tStaff('ordersScreen.setup.title') }),
    ).toBeInTheDocument();
    await user.type(screen.getByLabelText(t('fields.mobileNumber')), '4165550150');
    await user.click(screen.getByRole('button', { name: t('signIn.sendCode') }));
    expect(actions.sendOwnerCodeAction).toHaveBeenCalledWith({ phone: '+14165550150' });

    await screen.findByRole('heading', { name: t('signIn.codeTitle') });
    expect(screen.getByLabelText(t('fields.code'))).toHaveFocus();
    await user.keyboard('123456');
    expect(actions.verifyOwnerCodeAction).toHaveBeenCalledWith({
      phone: '+14165550150',
      code: '123456',
    });

    await screen.findByRole('heading', { name: tStaff('ordersScreen.setup.chooseTitle') });
    expect(screen.getByText(/\+1 \(416\) 555-0150/)).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Bella Casa' })).toBeChecked();
    await user.click(screen.getByRole('radio', { name: 'Café Example' }));
    const name = screen.getByLabelText(tStaff('ordersScreen.setup.nameLabel'));
    expect(name).toHaveValue(tStaff('ordersScreen.setup.defaultName'));
    await user.clear(name);
    await user.type(name, 'Pass ');
    await user.click(screen.getByRole('button', { name: tStaff('ordersScreen.setup.use') }));
    expect(actions.pairDeviceAction).toHaveBeenCalledWith({ restaurantId: CAFE.id, label: 'Pass' });
    expect(track).toHaveBeenCalledWith('orders_screen_paired', { restaurant: 'cafe-example' });
    expect(refresh).toHaveBeenCalled();
  });

  it('starts at the restaurant picker for an owner already signed in here', () => {
    render(
      <OrdersSetup
        start={{ step: 'choose', signedInAs: '+1 (416) 555-0150', restaurants: [BELLA] }}
      />,
    );
    expect(
      screen.getByRole('heading', { name: tStaff('ordersScreen.setup.chooseTitle') }),
    ).toBeInTheDocument();
  });

  it('needs a screen name', async () => {
    render(<OrdersSetup start={{ step: 'choose', signedInAs: null, restaurants: [BELLA] }} />);
    await userEvent.clear(screen.getByLabelText(tStaff('ordersScreen.setup.nameLabel')));
    await userEvent.click(screen.getByRole('button', { name: tStaff('ordersScreen.setup.use') }));
    expect(actions.pairDeviceAction).not.toHaveBeenCalled();
    expect(screen.getByLabelText(tStaff('ordersScreen.setup.nameLabel'))).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    expect(screen.getByText(t('errors.required'))).toBeInTheDocument();
  });

  it('explains when the person runs no restaurant, and offers another account', async () => {
    render(
      <OrdersSetup start={{ step: 'choose', signedInAs: '+1 (416) 555-0150', restaurants: [] }} />,
    );
    expect(
      screen.getByRole('heading', { name: tStaff('ordersScreen.setup.notOwnerTitle') }),
    ).toBeInTheDocument();
    expect(screen.getByText(/\+1 \(416\) 555-0150/)).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole('button', { name: tStaff('ordersScreen.setup.useAnother') }),
    );
    expect(actions.signOutOwnerAction).toHaveBeenCalled();
    expect(await screen.findByLabelText(t('fields.mobileNumber'))).toBeInTheDocument();
  });

  it('goes back to the number when the sign-in ran out', async () => {
    actions.pairDeviceAction.mockResolvedValue({ ok: false, error: 'signed_out' });
    render(<OrdersSetup start={{ step: 'choose', signedInAs: null, restaurants: [BELLA] }} />);
    await userEvent.click(screen.getByRole('button', { name: tStaff('ordersScreen.setup.use') }));
    expect(await screen.findByText(t('signInError.session_expired'))).toBeInTheDocument();
    expect(screen.getByLabelText(t('fields.mobileNumber'))).toBeInTheDocument();
  });

  it('says why the screen could not be set up', async () => {
    actions.pairDeviceAction.mockResolvedValue({ ok: false, error: 'unavailable' });
    render(<OrdersSetup start={{ step: 'choose', signedInAs: null, restaurants: [BELLA] }} />);
    await userEvent.click(screen.getByRole('button', { name: tStaff('ordersScreen.setup.use') }));
    expect(await screen.findByText(tStaff('ordersScreen.setup.failed'))).toBeInTheDocument();
    expect(refresh).not.toHaveBeenCalled();
  });
});
