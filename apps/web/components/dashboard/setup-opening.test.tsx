import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import { MAX_GIFT_LENGTH } from '@tekmadev/abar-shared/opening';
import type { RestaurantOpening } from '@tekmadev/abar-shared/schemas';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { cardRestaurantOf, fakeGift, fakeOpening, fakeTables } from '@/test/opening-fixture';
import { fakeManagedRestaurant } from '@/test/orders-board-fixture';
import { fakeSetupWithDetails } from '@/test/setup-fixture';

import { SetupGift } from './setup-gift';
import { SetupLive } from './setup-live';
import { SetupOpen } from './setup-open';

const track = vi.hoisted(() => vi.fn());
vi.mock('@/lib/analytics/client', () => ({ track }));
const push = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
const actions = vi.hoisted(() => ({ saveGiftAction: vi.fn(), openRestaurantAction: vi.fn() }));
vi.mock('@/lib/dashboard/opening-actions', () => actions);

const SETUP = fakeSetupWithDetails();
const BELLA = fakeManagedRestaurant({ status: 'draft' });
const button = (name: string) => screen.getByRole('button', { name });

beforeEach(() => {
  for (const action of Object.values(actions)) {
    action.mockResolvedValue({ ok: true, opening: fakeOpening() });
  }
});
afterEach(() => {
  vi.clearAllMocks();
});

describe('the gift step', () => {
  const HREFS = { next: '/setup?step=open', back: '/setup?step=menu', exit: '/dashboard' };
  const gift = (opening: RestaurantOpening = fakeOpening()) => (
    <SetupGift
      setup={SETUP}
      opening={opening}
      slug="bella-casa"
      card={cardRestaurantOf(opening)}
      logo={null}
      hrefs={HREFS}
    />
  );
  const field = (key: 'own' | 'minSpend' | 'expiry') =>
    screen.getByRole('textbox', { name: new RegExp(`^${tStaff(`setup.gift.${key}`)}`) });
  const saveAndGoOn = () => button(tStaff('setup.gift.save'));
  const idea = () => button(tStaff('setup.gift.ideas.dessert'));

  it('saves an idea with a minimum bill, shown on the card as it is typed', async () => {
    const user = userEvent.setup();
    render(gift());
    expect(screen.getByRole('heading', { level: 1 })).toHaveFocus();
    expect(screen.getByText('Scan to see the')).toBeInTheDocument();
    await user.click(idea());
    expect(idea()).toHaveAttribute('aria-pressed', 'true');
    await user.type(field('minSpend'), '20');
    expect(screen.getByText('On your next visit, on bills of $20 or more')).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: tStaff('setup.gift.dineIn') }));
    await user.click(saveAndGoOn());
    expect(actions.saveGiftAction).toHaveBeenCalledWith(SETUP.id, {
      description: 'A free dessert',
      min_spend_cents: 2000,
      dine_in_only: false,
      expiry_days: 14,
    });
    await waitFor(() => {
      expect(push).toHaveBeenCalledWith(HREFS.next);
    });
    expect(track).toHaveBeenCalledWith('setup_step_saved', { step: 'offer' });
  });

  it('goes to the first field that needs another look', async () => {
    const user = userEvent.setup();
    render(gift());
    await user.type(field('minSpend'), '99999');
    await user.clear(field('expiry'));
    await user.click(saveAndGoOn());
    expect(field('own')).toHaveFocus();
    expect(field('own')).toHaveAccessibleDescription(
      new RegExp(tStaff('setup.errors.gift', { max: MAX_GIFT_LENGTH })),
    );
    expect(field('minSpend')).toBeInvalid();
    expect(field('expiry')).toBeInvalid();
    await user.type(field('own'), 'A free coffee');
    expect(field('own')).toBeValid();
    expect(actions.saveGiftAction).not.toHaveBeenCalled();
  });

  it('can wait, and says when it could not be saved', async () => {
    const user = userEvent.setup();
    render(gift());
    await user.click(idea());
    actions.saveGiftAction.mockResolvedValueOnce({ ok: false, error: 'unavailable' });
    await user.click(saveAndGoOn());
    expect(await screen.findByText(tStaff('setup.errors.failed'))).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
    await user.click(button(tStaff('setup.gift.skip')));
    expect(push).toHaveBeenLastCalledWith(HREFS.next);
    expect(track).toHaveBeenCalledWith('setup_gift_skipped', { restaurant: 'bella-casa' });
    await user.click(button(tStaff('setup.back')));
    expect(push).toHaveBeenLastCalledWith(HREFS.back);
  });

  it('leaves without saving when there is nothing to save, and saves when there is', async () => {
    const user = userEvent.setup();
    render(gift());
    await user.click(button(tStaff('setup.saveAndExit')));
    expect(push).toHaveBeenLastCalledWith(HREFS.exit);
    expect(actions.saveGiftAction).not.toHaveBeenCalled();
    await user.click(idea());
    await user.click(button(tStaff('setup.saveAndExit')));
    expect(actions.saveGiftAction).toHaveBeenCalledOnce();
  });

  it('is a form of its own once the restaurant is open', () => {
    render(gift(fakeOpening({ status: 'live', needs: [], gift: fakeGift() })));
    expect(field('own')).toHaveValue('A free dessert');
    expect(button(tStaff('setup.gift.saveChange'))).toBeEnabled();
    expect(screen.getByRole('link', { name: tStaff('setup.exit') })).toHaveAttribute(
      'href',
      HREFS.back,
    );
    expect(
      screen.queryByRole('button', { name: tStaff('setup.gift.skip') }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: tStaff('setup.back') })).not.toBeInTheDocument();
    expect(screen.queryByText(/Step \d of/)).not.toBeInTheDocument();
  });
});

describe('the last look', () => {
  const HREFS = {
    details: '/setup?step=basics',
    menu: '/menu',
    gift: '/setup?step=offer',
    codes: '/codes',
    exit: '/dashboard',
  };
  const open = (opening: RestaurantOpening, restaurant = BELLA) => (
    <SetupOpen
      restaurant={restaurant}
      setup={SETUP}
      opening={opening}
      card={cardRestaurantOf(opening)}
      logo={null}
      hrefs={HREFS}
    />
  );
  const openNow = () => button(tStaff('setup.open.open'));
  const READY = fakeOpening({ needs: [], gift: fakeGift(), tables: fakeTables('1', '2') });

  it('says what is needed first, and leads to it', () => {
    render(open(fakeOpening({ has_draft_menu: true })));
    expect(openNow()).toBeDisabled();
    expect(openNow()).toHaveAccessibleDescription(tStaff('setup.open.first'));
    const menu = tStaff('setup.open.parts.menu');
    expect(
      screen.getByRole('link', { name: tStaff('setup.open.publishNamed', { part: menu }) }),
    ).toHaveAttribute('href', HREFS.menu);
    const codes = tStaff('setup.open.parts.codes');
    expect(
      screen.getByRole('link', { name: tStaff('setup.open.addNamed', { part: codes }) }),
    ).toHaveAttribute('href', HREFS.codes);
  });

  it('opens the restaurant, and stays busy until the page says so', async () => {
    const user = userEvent.setup();
    render(open(READY));
    await user.click(openNow());
    expect(actions.openRestaurantAction).toHaveBeenCalledWith(BELLA.id);
    expect(track).toHaveBeenCalledWith('restaurant_opened', {
      restaurant: 'bella-casa',
      gift: true,
      tables: 2,
      counter: false,
    });
    expect(screen.getByRole('button')).toBeDisabled();
  });

  it('says why it did not open', async () => {
    const user = userEvent.setup();
    actions.openRestaurantAction.mockResolvedValue({ ok: false, error: 'not_ready' });
    render(open(READY));
    await user.click(openNow());
    const why = await screen.findByText(tStaff('setup.errors.notReady'));
    expect(why.closest('[tabindex="-1"]')).toHaveFocus();
    expect(openNow()).toBeEnabled();
    expect(track).not.toHaveBeenCalled();
  });

  it('is for the owner to do', () => {
    render(open(READY, { ...BELLA, role: 'manager' }));
    expect(screen.getByText(tStaff('setup.open.ownerOnly'))).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: tStaff('setup.open.open') }),
    ).not.toBeInTheDocument();
  });
});

describe('an open restaurant', () => {
  const live = (
    <SetupLive
      name="Bella Casa"
      link="https://abar.food/r/bella-casa"
      hrefs={{
        codes: '/codes',
        guest: 'https://abar.food/r/bella-casa',
        rewards: '/dashboard/rewards',
        exit: '/dashboard',
      }}
    />
  );

  it('says so, and leads to the codes, its page, the rewards and the dashboard', () => {
    render(live);
    expect(screen.getByRole('heading', { level: 1, name: 'Bella Casa is open' })).toHaveFocus();
    expect(screen.getByRole('link', { name: tStaff('setup.live.print') })).toHaveAttribute(
      'href',
      '/codes',
    );
    expect(
      screen.getByRole('link', { name: new RegExp(`^${tStaff('setup.live.see')}`) }),
    ).toHaveAttribute('target', '_blank');
    expect(screen.getByRole('link', { name: tStaff('setup.live.addReward') })).toHaveAttribute(
      'href',
      '/dashboard/rewards',
    );
    expect(screen.getByText('abar.food/r/bella-casa')).toBeInTheDocument();
  });

  it('copies the link, or leaves it to be selected', async () => {
    const user = userEvent.setup();
    const write = vi.spyOn(navigator.clipboard, 'writeText');
    write.mockRejectedValueOnce(new Error('not allowed'));
    render(live);
    await user.click(button(tStaff('setup.live.copy')));
    expect(button(tStaff('setup.live.copy'))).toBeInTheDocument();
    write.mockResolvedValueOnce();
    await user.click(button(tStaff('setup.live.copy')));
    expect(write).toHaveBeenLastCalledWith('https://abar.food/r/bella-casa');
    expect(await screen.findByRole('status')).toHaveTextContent(tStaff('setup.live.copied'));
  });
});
