import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { giftOnCard } from '@/lib/dashboard/opening-flow';
import { fakeGift } from '@/test/opening-fixture';
import { fakeManagedRestaurant } from '@/test/orders-board-fixture';
import { ESPRESSO, fakePointsReward, fakePointsRewardsPage } from '@/test/rewards-fixture';

import { RewardsPageView } from './rewards-page';

const track = vi.hoisted(() => vi.fn());
vi.mock('@/lib/analytics/client', () => ({ track }));
const actions = vi.hoisted(() => ({
  savePointsRewardAction: vi.fn(),
  setPointsRewardActiveAction: vi.fn(),
}));
vi.mock('@/lib/dashboard/actions', () => actions);
const automationsActions = vi.hoisted(() => ({
  saveBirthdayGiftAction: vi.fn(),
  saveWinbackGiftAction: vi.fn(),
  setRemindersAction: vi.fn(),
}));
vi.mock('@/lib/dashboard/automations-actions', () => automationsActions);

afterEach(() => {
  vi.clearAllMocks();
});

const BELLA = fakeManagedRestaurant();
const TIRAMISU = fakePointsReward();
const view = (page = fakePointsRewardsPage()) => <RewardsPageView restaurant={BELLA} page={page} />;
const button = (name: string) => screen.getByRole('button', { name });
const field = (key: 'name' | 'details' | 'price' | 'expiry' | 'minSpend') =>
  screen.getByRole('textbox', { name: new RegExp(`^${tStaff(`rewardsPage.form.${key}`)}`) });
const save = () => button(tStaff('rewardsPage.form.save'));
const closed = () =>
  waitFor(() => {
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

describe('the Rewards page', () => {
  it('lists what is on offer with its price in points and in money, and the rest apart', () => {
    render(view());
    expect(screen.getByRole('heading', { level: 1, name: 'Rewards' })).toBeInTheDocument();
    expect(screen.getByText(/They earn 10 points for every \$1 they spend\./)).toBeInTheDocument();
    const tiramisu = screen.getByRole('row', { name: /Free tiramisu/ });
    expect(within(tiramisu).getByRole('cell', { name: /1,000 points/ })).toHaveTextContent(
      '$100 spent',
    );
    expect(within(tiramisu).getByRole('cell', { name: '12' })).toBeInTheDocument();
    expect(screen.getByRole('row', { name: /Any pizza, on us/ })).toHaveTextContent(
      'Use within 14 days · On a bill of $30 or more · Only when they eat here',
    );
    expect(screen.queryByRole('row', { name: /Free espresso/ })).not.toBeInTheDocument();
    expect(button('Offer again: Free espresso')).toBeInTheDocument();
  });

  it('starts with what to add when there is nothing yet', async () => {
    const user = userEvent.setup();
    render(view(fakePointsRewardsPage({ rewards: [] })));
    expect(screen.getByText(tStaff('rewardsPage.empty.title'))).toBeInTheDocument();
    await user.click(button(tStaff('rewardsPage.add')));
    expect(screen.getByRole('dialog', { name: 'Add a reward' })).toBeInTheDocument();
    expect(field('price')).toHaveValue('1000');
    expect(field('price')).toHaveAccessibleDescription('Reached after spending $100.');
  });

  it('suggests a price for the first reward that fits the kind of place', async () => {
    const user = userEvent.setup();
    render(view(fakePointsRewardsPage({ rewards: [] })));
    await user.click(button(tStaff('rewardsPage.add')));
    const cafe = button(tStaff('rewardsPage.form.places.cafe'));
    const sitDown = button(tStaff('rewardsPage.form.places.sitDown'));
    expect(sitDown).toHaveAttribute('aria-pressed', 'true');
    await user.click(cafe);
    expect(field('price')).toHaveValue('500');
    expect(field('price')).toHaveAccessibleDescription('Reached after spending $50.');
    expect(cafe).toHaveAttribute('aria-pressed', 'true');
    expect(sitDown).toHaveAttribute('aria-pressed', 'false');
    // A price of the owner's own is neither.
    await user.clear(field('price'));
    await user.type(field('price'), '750');
    expect(cafe).toHaveAttribute('aria-pressed', 'false');
    expect(sitDown).toHaveAttribute('aria-pressed', 'false');
  });

  it('asks for the kind of place only for the first reward', async () => {
    const user = userEvent.setup();
    render(view());
    await user.click(button(tStaff('rewardsPage.add')));
    expect(field('price')).toHaveValue('1000');
    expect(
      screen.queryByRole('group', { name: tStaff('rewardsPage.form.place') }),
    ).not.toBeInTheDocument();
  });

  it('says nothing about spending at a restaurant that gives no points', () => {
    render(view(fakePointsRewardsPage({ cents_per_point: null })));
    expect(screen.getByText(/gives no points right now/)).toBeInTheDocument();
    expect(screen.queryByText(/\$\d+ spent/)).not.toBeInTheDocument();
  });

  it('shows the gift new guests get, and where to change it', () => {
    const href = '/dashboard/setup?restaurant=bella-casa&step=offer';
    const welcome = (gift: ReturnType<typeof giftOnCard>, takesOrders = true) => (
      <RewardsPageView
        restaurant={BELLA}
        page={fakePointsRewardsPage()}
        welcome={{ gift, takesOrders, href }}
      />
    );
    const { rerender } = render(view());
    const section = () => screen.queryByRole('region', { name: tStaff('rewardsPage.given.title') });
    expect(section()).not.toBeInTheDocument();

    rerender(welcome(giftOnCard(fakeGift())));
    expect(section()).toHaveTextContent('A free dessert');
    expect(section()).toHaveTextContent(tStaff('rewardsPage.welcome.bodyFrom', { amount: '$20' }));
    expect(
      screen.getByRole('link', { name: tStaff('rewardsPage.welcome.change') }),
    ).toHaveAttribute('href', href);

    rerender(welcome(giftOnCard(fakeGift({ min_spend_cents: null }))));
    expect(section()).toHaveTextContent(tStaff('rewardsPage.welcome.body'));

    rerender(welcome(null));
    expect(section()).toHaveTextContent(tStaff('rewardsPage.welcome.none'));
    expect(screen.getByRole('link', { name: tStaff('rewardsPage.welcome.add') })).toHaveAttribute(
      'href',
      href,
    );

    // Where guests cannot order through Abar, a bill brings it.
    rerender(welcome(giftOnCard(fakeGift()), false));
    expect(section()).toHaveTextContent('first bill, for their next visit, on a bill of $20');
    rerender(welcome(giftOnCard(fakeGift({ min_spend_cents: null })), false));
    expect(section()).toHaveTextContent(tStaff('rewardsPage.welcome.noOrders.body'));
    rerender(welcome(null, false));
    expect(section()).toHaveTextContent(tStaff('rewardsPage.welcome.noOrders.none'));
  });

  describe('gifts and reminders', () => {
    const CAKE = fakeGift({ title: 'Happy birthday from Bella Casa', description: 'A free cake' });
    const { id: _id, title: _title, ...KEPT } = CAKE;
    const given = (birthday_gift: typeof CAKE | null, reminders = true) => (
      <RewardsPageView
        restaurant={BELLA}
        page={fakePointsRewardsPage()}
        automations={{ birthday_gift, reminders }}
      />
    );
    const say = (key: 'none' | 'body' | 'stopped' | 'title') =>
      tStaff(`rewardsPage.birthday.${key}`);
    const dialog = () => screen.getByRole('dialog', { name: say('title') });

    it('sets a birthday gift: only what is typed is sent, and the page says so', async () => {
      const user = userEvent.setup();
      automationsActions.saveBirthdayGiftAction.mockResolvedValue({
        ok: true,
        automations: { birthday_gift: CAKE, reminders: true },
      });
      render(given(null));
      expect(screen.getByText(say('none'))).toBeInTheDocument();
      await user.click(button('Add a gift for birthdays'));
      expect(dialog()).toHaveAccessibleDescription(/been here before/);
      await user.click(save());
      expect(automationsActions.saveBirthdayGiftAction).not.toHaveBeenCalled();
      expect(field('name')).toHaveFocus();
      expect(field('name')).toBeInvalid();

      await user.type(field('name'), ' A free  cake ');
      await user.type(field('minSpend'), '20');
      await user.click(save());
      expect(automationsActions.saveBirthdayGiftAction).toHaveBeenCalledWith(BELLA.id, KEPT);
      await closed();
      expect(screen.getByText('Guests get "A free cake" for their birthday now.')).toBeVisible();
      expect(track).toHaveBeenCalledWith('birthday_gift_saved', { restaurant: BELLA.slug });
    });

    it('keeps the form and what is in it when saving fails', async () => {
      const user = userEvent.setup();
      automationsActions.saveBirthdayGiftAction.mockRejectedValue(new Error('offline'));
      render(given(CAKE));
      expect(screen.getByText(/on a bill of \$20 or more/)).toBeInTheDocument();
      await user.click(button('Change the birthday gift'));
      await user.click(save());
      expect(await screen.findByText(tStaff('rewardsPage.errors.failed'))).toBeInTheDocument();
      expect(field('name')).toHaveValue('A free cake');
      expect(track).not.toHaveBeenCalled();
    });

    it('stops it, and still knows what it was when it is added again', async () => {
      const user = userEvent.setup();
      automationsActions.saveBirthdayGiftAction.mockResolvedValue({
        ok: true,
        automations: { birthday_gift: null, reminders: true },
      });
      const { rerender } = render(given(CAKE));
      await user.click(button('Stop the birthday gift'));
      expect(automationsActions.saveBirthdayGiftAction).toHaveBeenCalledWith(BELLA.id, null);
      expect(await screen.findByText(say('stopped'))).toBeInTheDocument();
      expect(track).toHaveBeenCalledWith('birthday_gift_stopped', { restaurant: BELLA.slug });
      rerender(given(null));
      await user.click(button('Add a gift for birthdays'));
      expect(field('name')).toHaveValue('A free cake');
    });

    describe('the win-back gift', () => {
      const LASSI = {
        ...fakeGift({ title: 'We miss you at Bella Casa', description: 'A free mango lassi' }),
        min_spend_cents: null,
        days_since_visit: 45,
      };
      const winback = (winback_gift?: typeof LASSI | null) => (
        <RewardsPageView
          restaurant={BELLA}
          page={fakePointsRewardsPage()}
          automations={{ birthday_gift: null, reminders: true, winback_gift }}
        />
      );
      const row = () =>
        screen
          .getByRole('heading', { level: 3, name: tStaff('rewardsPage.winback.title') })
          .closest('li');
      const since = () =>
        screen.getByRole('textbox', { name: tStaff('rewardsPage.winback.since') });

      it('asks after how many days, thirty at first, and refuses less than a week', async () => {
        const user = userEvent.setup();
        automationsActions.saveWinbackGiftAction.mockResolvedValue({
          ok: true,
          automations: { birthday_gift: null, reminders: true, winback_gift: LASSI },
        });
        const { rerender } = render(winback(null));
        expect(row()).toHaveTextContent(tStaff('rewardsPage.winback.none'));
        await user.click(button('Add a gift for guests who stop coming'));
        expect(
          screen.getByRole('dialog', { name: tStaff('rewardsPage.winback.title') }),
        ).toHaveAccessibleDescription(/hear "We miss you at Bella Casa" from the Abar app/);
        expect(since()).toHaveValue('30');
        await user.clear(since());
        await user.type(since(), '6');
        await user.click(save());
        expect(field('name')).toHaveFocus();
        await user.type(field('name'), 'A free mango lassi');
        await user.click(save());
        expect(since()).toHaveFocus();
        expect(since()).toHaveAccessibleDescription(/from 7 to 365/);
        expect(automationsActions.saveWinbackGiftAction).not.toHaveBeenCalled();

        await user.type(since(), '{Backspace}45');
        await user.click(save());
        expect(automationsActions.saveWinbackGiftAction).toHaveBeenCalledWith(BELLA.id, {
          description: 'A free mango lassi',
          min_spend_cents: null,
          dine_in_only: true,
          expiry_days: 14,
          days_since_visit: 45,
        });
        await closed();
        expect(
          screen.getByText('From now on, guests who stop coming get "A free mango lassi".'),
        ).toBeVisible();
        expect(track).toHaveBeenCalledWith('winback_gift_saved', { restaurant: BELLA.slug });
        rerender(winback(LASSI));
        expect(row()).toHaveTextContent("Guests get it when they haven't been here for 45 days.");
      });

      it('stops it, and starts again from what it was', async () => {
        const user = userEvent.setup();
        automationsActions.saveWinbackGiftAction.mockResolvedValue({
          ok: true,
          automations: { birthday_gift: null, reminders: true, winback_gift: null },
        });
        const { rerender } = render(winback(LASSI));
        await user.click(button('Stop the win-back gift'));
        expect(automationsActions.saveWinbackGiftAction).toHaveBeenCalledWith(BELLA.id, null);
        expect(await screen.findByText(tStaff('rewardsPage.winback.stopped'))).toBeInTheDocument();
        expect(track).toHaveBeenCalledWith('winback_gift_stopped', { restaurant: BELLA.slug });
        rerender(winback(null));
        // The other gift's form knows nothing of it.
        await user.click(button('Add a gift for birthdays'));
        expect(field('name')).toHaveValue('');
        await user.click(button(tStaff('rewardsPage.form.cancel')));
        await closed();
        await user.click(button('Add a gift for guests who stop coming'));
        expect(field('name')).toHaveValue('A free mango lassi');
        expect(since()).toHaveValue('45');
      });

      it('has no row while the database cannot give it yet', () => {
        render(winback(undefined));
        expect(
          screen.queryByRole('heading', { name: tStaff('rewardsPage.winback.title') }),
        ).not.toBeInTheDocument();
        expect(screen.getByText(tStaff('rewardsPage.birthday.none'))).toBeInTheDocument();
      });
    });

    it('switches reminders, and says when that failed', async () => {
      const user = userEvent.setup();
      automationsActions.setRemindersAction.mockResolvedValueOnce({
        ok: true,
        automations: { birthday_gift: null, reminders: false },
      });
      const { rerender } = render(given(null));
      const reminders = () =>
        screen.getByRole('switch', { name: tStaff('rewardsPage.reminders.title') });
      expect(reminders()).toBeChecked();
      await user.click(reminders());
      expect(automationsActions.setRemindersAction).toHaveBeenCalledWith(BELLA.id, false);
      expect(track).toHaveBeenCalledWith('reminders_switched', {
        restaurant: BELLA.slug,
        on: false,
      });
      rerender(given(null, false));
      expect(reminders()).not.toBeChecked();

      automationsActions.setRemindersAction.mockResolvedValueOnce({
        ok: false,
        error: 'unavailable',
      });
      await user.click(reminders());
      expect(await screen.findByText(tStaff('rewardsPage.errors.failed'))).toBeInTheDocument();
      expect(reminders()).not.toBeChecked();
    });
  });

  it('adds a reward with its rules, says so, and gives the focus back', async () => {
    const user = userEvent.setup();
    actions.savePointsRewardAction.mockResolvedValue({
      ok: true,
      reward: fakePointsReward({ title: 'Free coffee', points_price: 450 }),
    });
    render(view());
    await user.click(button(tStaff('rewardsPage.add')));
    await user.type(field('name'), ' Free coffee ');
    await user.clear(field('price'));
    await user.type(field('price'), '4a50');
    expect(field('price')).toHaveValue('450');
    expect(field('price')).toHaveAccessibleDescription('Reached after spending $45.');
    await user.type(field('minSpend'), '12.50');
    await user.click(screen.getByRole('checkbox', { name: tStaff('rewardsPage.form.dineIn') }));
    await user.click(screen.getByRole('checkbox', { name: tStaff('rewardsPage.form.someDays') }));
    await user.click(button('Tue'));
    await user.click(button('Mon'));
    await user.click(save());
    expect(actions.savePointsRewardAction).toHaveBeenCalledWith(BELLA.id, null, {
      title: 'Free coffee',
      details: '',
      pointsPrice: 450,
      minSpendCents: 1250,
      dineInOnly: true,
      validDays: [1, 2],
      expiryDays: 30,
    });
    await closed();
    expect(screen.getByText('Guests can pick "Free coffee" now.')).toBeInTheDocument();
    expect(button(tStaff('rewardsPage.add'))).toHaveFocus();
    expect(track).toHaveBeenCalledWith('points_reward_added', {
      restaurant: BELLA.slug,
      points_price: 450,
    });
  });

  it('says everything that is wrong at its field, and goes to the first', async () => {
    const user = userEvent.setup();
    render(view());
    await user.click(button(tStaff('rewardsPage.add')));
    await user.clear(field('price'));
    await user.clear(field('expiry'));
    await user.type(field('expiry'), '400');
    await user.type(field('minSpend'), '6000');
    await user.click(screen.getByRole('checkbox', { name: tStaff('rewardsPage.form.someDays') }));
    await user.click(save());
    expect(actions.savePointsRewardAction).not.toHaveBeenCalled();
    expect(field('name')).toHaveFocus();
    expect(field('name')).toBeInvalid();
    expect(field('price')).toBeInvalid();
    expect(field('expiry')).toHaveAccessibleDescription(/from 1 to 365/);
    expect(field('minSpend')).toHaveAccessibleDescription(/up to \$5,000/);
    expect(
      screen.getByRole('group', { name: tStaff('rewardsPage.form.days') }),
    ).toHaveAccessibleDescription(tStaff('rewardsPage.errors.invalid_days'));
    await user.type(field('name'), 'Free coffee');
    expect(field('name')).toBeValid();
    expect(field('price')).toBeInvalid();
  });

  it('changes a reward, and keeps the form open when the database refuses', async () => {
    const user = userEvent.setup();
    actions.savePointsRewardAction.mockResolvedValueOnce({ ok: false, error: 'not_found' });
    actions.savePointsRewardAction.mockRejectedValueOnce(new Error('offline'));
    actions.savePointsRewardAction.mockResolvedValueOnce({ ok: true, reward: TIRAMISU });
    render(view());
    await user.click(button('Edit Any pizza, on us'));
    expect(screen.getByRole('dialog', { name: 'Edit reward' })).toBeInTheDocument();
    expect(field('name')).toHaveValue('Any pizza, on us');
    expect(field('details')).toHaveValue('Pick any pizza on the menu.');
    expect(field('minSpend')).toHaveValue('30');
    expect(button('Mon')).toHaveAttribute('aria-pressed', 'true');
    expect(button('Sun')).toHaveAttribute('aria-pressed', 'false');
    await user.click(save());
    expect(await screen.findByText(tStaff('rewardsPage.errors.not_found'))).toBeInTheDocument();
    await user.click(save());
    expect(await screen.findByText(tStaff('rewardsPage.errors.failed'))).toBeInTheDocument();
    await user.click(save());
    await closed();
    expect(screen.getByText('"Free tiramisu" is saved.')).toBeInTheDocument();
  });

  it('stops offering a reward at once, offers one again, and says when it cannot', async () => {
    const user = userEvent.setup();
    actions.setPointsRewardActiveAction.mockResolvedValueOnce({ ok: true, reward: TIRAMISU });
    render(view());
    await user.click(button('Stop offering Free tiramisu'));
    expect(actions.setPointsRewardActiveAction).toHaveBeenLastCalledWith(TIRAMISU.id, false);
    expect(await screen.findByText('"Free tiramisu" is off the list.')).toBeInTheDocument();
    expect(track).toHaveBeenCalledWith('points_reward_stopped', {
      restaurant: BELLA.slug,
      points_price: 1000,
    });

    actions.setPointsRewardActiveAction.mockResolvedValueOnce({ ok: false, error: 'too_many' });
    await user.click(button('Offer again: Free espresso'));
    expect(actions.setPointsRewardActiveAction).toHaveBeenLastCalledWith(ESPRESSO.id, true);
    expect(
      await screen.findByText('A restaurant can offer 20 rewards. Stop offering one first.'),
    ).toBeInTheDocument();
    expect(track).toHaveBeenCalledTimes(1);
  });
});
