import { t } from '@tekmadev/abar-shared/copy';
import { tOrderPerks } from '@tekmadev/abar-shared/copy/order-perks';
import { act, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { fakeOrder, fakeOrderPerks } from '@/test/order-fixture';

import { ORDER_POLL_MS, OrderLive } from './order-live';
import { OrderView, type OrderViewProps } from './order-view';

const mocks = vi.hoisted(() => ({ refresh: vi.fn(), track: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: mocks.refresh }) }));
vi.mock('@/lib/analytics/client', () => ({ track: mocks.track }));
vi.mock('@/lib/welcome/actions', () => ({ claimOrderAction: vi.fn() }));

const profile = { slug: 'bella-casa', name: 'Bella Casa' };
const view = (props: Pick<OrderViewProps, 'order'> & Partial<OrderViewProps>) =>
  render(<OrderView profile={profile} perks={null} giftOnOffer={false} {...props} />);

beforeEach(() => {
  vi.clearAllMocks();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('OrderView (A7)', () => {
  it('shows a new order: its number, table, progress and lines', () => {
    view({ order: fakeOrder({ notes: 'No onions' }), notes: { fresh: true } });
    expect(
      screen.getByRole('heading', { level: 1, name: t('order.placedTitle') }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('region', { name: t('order.number', { number: 12 }) }),
    ).toBeInTheDocument();
    expect(screen.getByText(t('order.numberShort', { number: 12 }))).toBeInTheDocument();
    expect(screen.getByText(t('cart.table', { table: '12' }))).toBeInTheDocument();

    const progress = screen.getByRole('list', { name: t('order.progress') });
    expect(within(progress).getAllByRole('listitem')).toHaveLength(4);
    expect(within(progress).getByText(t('order.status.received')).closest('li')).toHaveAttribute(
      'aria-current',
      'step',
    );
    expect(screen.getByText(t('order.statusDetail.received'))).toBeInTheDocument();
    expect(screen.getByText(t('order.liveHint'))).toBeInTheDocument();

    expect(screen.getByText('Margherita')).toBeInTheDocument();
    expect(
      screen.getByText(t('cart.lineChoices', { choices: 'Large, Mushrooms' })),
    ).toBeInTheDocument();
    expect(screen.getByText(t('order.quantity', { count: 2 }))).toBeInTheDocument();
    expect(screen.getByText('$46.00')).toBeInTheDocument();
    expect(screen.getByText('No onions')).toBeInTheDocument();
    expect(screen.getByText(t('cart.payAtTable'))).toBeInTheDocument();
    expect(screen.getByRole('link', { name: t('order.backToMenu') })).toHaveAttribute(
      'href',
      '/r/bella-casa?t=12',
    );
  });

  it('names the restaurant when opened again later, and follows the kitchen', () => {
    view({ order: fakeOrder({ status: 'ready', table_label: null }) });
    expect(
      screen.getByRole('heading', {
        level: 1,
        name: t('order.activeTitle', { restaurant: 'Bella Casa' }),
      }),
    ).toBeInTheDocument();
    expect(screen.getByText(t('order.status.ready')).closest('li')).toHaveAttribute(
      'aria-current',
      'step',
    );
    expect(screen.getByText(t('order.statusDetail.ready'))).toBeInTheDocument();
    expect(screen.queryByText(t('cart.table', { table: '12' }))).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: t('order.backToMenu') })).toHaveAttribute(
      'href',
      '/r/bella-casa',
    );
  });

  it('stops saying it updates once served', () => {
    view({ order: fakeOrder({ status: 'served' }) });
    expect(screen.getByText(t('order.statusDetail.served'))).toBeInTheDocument();
    expect(screen.queryByText(t('order.liveHint'))).not.toBeInTheDocument();
    for (const item of within(screen.getByRole('list', { name: t('order.progress') })).getAllByRole(
      'listitem',
    )) {
      expect(item).not.toHaveAttribute('aria-current');
    }
  });

  it('says a cancelled order was cancelled, with the reason, and asks for nothing', () => {
    view({ order: fakeOrder({ status: 'cancelled', cancel_reason: 'Kitchen closed early' }) });
    expect(screen.getByText(t('order.statusDetail.cancelled'))).toBeInTheDocument();
    expect(screen.getByText('Kitchen closed early')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: t('order.progress') })).not.toBeInTheDocument();
    expect(screen.queryByText(t('cart.payAtTable'))).not.toBeInTheDocument();
    expect(screen.queryByText(t('order.liveHint'))).not.toBeInTheDocument();
  });

  it('says what the order gives, between its progress and what was ordered', () => {
    view({
      order: fakeOrder(),
      perks: fakeOrderPerks(),
      giftOnOffer: true,
      notes: { claim: 'claimed' },
    });
    const gift = screen.getByRole('region', { name: tOrderPerks('gift.offered') });
    const progress = screen.getByRole('list', { name: t('order.progress') });
    expect(gift.compareDocumentPosition(progress)).toBe(Node.DOCUMENT_POSITION_PRECEDING);
    expect(gift.compareDocumentPosition(screen.getByText('Margherita'))).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    const states = { restaurant: 'bella-casa', gift: 'offered', points: 'offered' };
    expect(mocks.track).toHaveBeenCalledWith('order_viewed', {
      ...states,
      status: 'new',
      fresh: false,
    });
    expect(mocks.track).toHaveBeenCalledWith('order_perks_claimed', states);
  });
});

const live = { restaurant: 'bella-casa', claimed: false, gift: 'none', points: 'none' };

describe('OrderLive', () => {
  it('asks for the page again every few seconds while it is on screen', () => {
    vi.useFakeTimers();
    render(<OrderLive {...live} status="new" fresh live />);
    expect(mocks.track).toHaveBeenCalledWith('order_viewed', {
      restaurant: 'bella-casa',
      status: 'new',
      fresh: true,
      gift: 'none',
      points: 'none',
    });
    act(() => {
      vi.advanceTimersByTime(ORDER_POLL_MS * 2);
    });
    expect(mocks.refresh).toHaveBeenCalledTimes(2);

    // Hidden: no asking. Back on screen: at once.
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    act(() => {
      vi.advanceTimersByTime(ORDER_POLL_MS * 3);
    });
    expect(mocks.refresh).toHaveBeenCalledTimes(2);
    visibility.mockReturnValue('visible');
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(mocks.refresh).toHaveBeenCalledTimes(3);
    visibility.mockRestore();
  });

  it('stops asking once nothing more will change', () => {
    vi.useFakeTimers();
    const { rerender } = render(<OrderLive {...live} status="ready" fresh={false} live />);
    rerender(<OrderLive {...live} status="served" fresh={false} live={false} />);
    act(() => {
      vi.advanceTimersByTime(ORDER_POLL_MS * 3);
    });
    expect(mocks.refresh).not.toHaveBeenCalled();
    expect(mocks.track).toHaveBeenCalledOnce();
  });
});
