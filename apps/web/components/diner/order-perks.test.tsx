import { t } from '@tekmadev/abar-shared/copy';
import { tOrderPerks } from '@tekmadev/abar-shared/copy/order-perks';
import type { OrderGift, OrderPoints } from '@tekmadev/abar-shared/schemas';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { fakeOrder, fakeOrderPerks } from '@/test/order-fixture';

import { OrderPerks, type OrderPerksProps } from './order-perks';

vi.mock('@/lib/welcome/actions', () => ({ claimOrderAction: vi.fn() }));

const orderId = fakeOrder().id;
const claimPage = `/r/bella-casa/order/${orderId}/claim`;
const view = (props: Partial<OrderPerksProps> = {}) =>
  render(
    <OrderPerks
      perks={fakeOrderPerks()}
      restaurant="bella-casa"
      orderId={orderId}
      giftOnOffer
      {...props}
    />,
  );
const gift = (overrides: Partial<OrderGift>) =>
  ({ ...fakeOrderPerks().gift, ...overrides }) as OrderGift;
const points = (overrides: Partial<OrderPoints>) =>
  ({ ...fakeOrderPerks().points, ...overrides }) as OrderPoints;

describe('what an order gives, on its page (A7)', () => {
  it('offers the gift and the points of an order placed without an account', () => {
    view();
    const card = screen.getByRole('region', { name: tOrderPerks('gift.offered') });
    expect(within(card).getByText('A free tiramisu')).toBeInTheDocument();
    expect(within(card).getByText(tOrderPerks('gift.offeredBody'))).toBeInTheDocument();
    expect(within(card).getByRole('heading', { name: '460 points for this order' })).toBeVisible();
    // With these points: 460 of the 1,000 a free espresso takes.
    const progress = within(card).getByRole('progressbar', { name: /Free espresso/ });
    expect(progress).toHaveAttribute('aria-valuenow', '460');
    const links = within(card).getAllByRole('link');
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAccessibleName(tOrderPerks('getGift'));
    expect(links[0]).toHaveAttribute('href', claimPage);
  });

  it('offers the points alone where there is no gift', () => {
    view({ perks: fakeOrderPerks({ gift: null }) });
    const card = screen.getByRole('region', { name: '460 points for this order' });
    expect(within(card).getByText(tOrderPerks('points.offered.body'))).toBeInTheDocument();
    expect(within(card).getByRole('link', { name: tOrderPerks('getPoints') })).toHaveAttribute(
      'href',
      claimPage,
    );
  });

  it('asks an account without an email for one', () => {
    view({ perks: fakeOrderPerks({ needs: 'email' }) });
    expect(screen.getByText(tOrderPerks('gift.emailBody'))).toBeInTheDocument();
    expect(screen.getByRole('link', { name: tOrderPerks('getGift') })).toBeInTheDocument();
  });

  it('takes one tap from a guest who has an account by now', () => {
    const { container, unmount } = view({ perks: fakeOrderPerks({ needs: 'claim' }) });
    const button = screen.getByRole('button', { name: tOrderPerks('getGift') });
    expect(button).toHaveAttribute('type', 'submit');
    const sent = new FormData(container.querySelector('form') ?? undefined);
    expect(Object.fromEntries(sent)).toEqual({ restaurantSlug: 'bella-casa', orderId });
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    unmount();

    view({ perks: fakeOrderPerks({ needs: 'claim', gift: null }), claim: 'failed' });
    expect(screen.getByRole('button', { name: tOrderPerks('addPoints') })).toBeInTheDocument();
    expect(screen.getByText(tOrderPerks('failed'))).toBeInTheDocument();
  });

  it('says where they are once claimed, and opens the gift when it is there', () => {
    const { unmount } = view({
      perks: { needs: null, gift: gift({ state: 'coming' }), points: points({ state: 'coming' }) },
      claim: 'claimed',
      googleLinked: true,
    });
    expect(screen.getByRole('region', { name: tOrderPerks('gift.coming') })).toBeInTheDocument();
    expect(screen.getByText('460 points are on the way')).toBeInTheDocument();
    expect(screen.getByText(t('welcome.googleLinked'))).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    unmount();

    const reward_id = '7d1e2f3a-4b5c-4d6e-8f70-8192a3b4c5d6';
    view({
      perks: {
        needs: null,
        gift: gift({ state: 'given', reward_id }),
        points: points({ state: 'given', points_balance: 460 }),
      },
    });
    expect(screen.getByRole('link', { name: tOrderPerks('gift.open') })).toHaveAttribute(
      'href',
      `/rewards/${reward_id}`,
    );
    expect(screen.getByText('You got 460 points')).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '460');
  });

  it('says when the number had the gift before, and when a bill gave the points', () => {
    view({
      perks: { needs: null, gift: null, points: points({ state: 'billed', points: 0 }) },
      claim: 'claimed',
    });
    expect(screen.getByText(tOrderPerks('gift.before'))).toBeInTheDocument();
    expect(screen.getByText(tOrderPerks('points.billed.title'))).toBeInTheDocument();
  });

  it('is nothing at all for an order that gives nothing', () => {
    const { container } = view({ perks: null });
    expect(container).toBeEmptyDOMElement();
  });
});
