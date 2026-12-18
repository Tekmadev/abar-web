import { t, tPlural } from '@tekmadev/abar-shared/copy';
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { lineKey } from '@/lib/restaurants/cart';
import { orderLines, orderSubtotalCents } from '@/lib/restaurants/order-lines';
import { seedMenu } from '@/test/restaurant-fixture';

import { MenuLoadError } from './menu-load-error';
import { OrderSheet } from './order-sheet';
import { DishFactsLine, PhotoTile } from './parts';
import { RestaurantSkeleton } from './restaurant-skeleton';
import { MENU_CLOCK_MS, useNow } from './use-clock';

const refresh = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));

afterEach(() => {
  vi.useRealTimers();
});

describe('MenuLoadError', () => {
  it('says the menu did not load and tries again', async () => {
    const user = userEvent.setup();
    render(<MenuLoadError />);
    expect(
      screen.getByRole('heading', { level: 1, name: t('app.restaurant.loadError') }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: t('common.retry') }));
    expect(refresh).toHaveBeenCalledOnce();
  });
});

describe('RestaurantSkeleton', () => {
  it('tells screen readers the page is loading', () => {
    render(<RestaurantSkeleton />);
    expect(screen.getByRole('status')).toHaveTextContent(t('a11y.loading'));
  });
});

describe('PhotoTile', () => {
  it('shows the photo, and the utensils tile only when the photo fails', () => {
    const { container, rerender } = render(
      <PhotoTile src="https://example.supabase.co/dish.webp" />,
    );
    const img = screen.getByRole('presentation', { hidden: true });
    expect(img).toHaveAttribute('alt', '');
    fireEvent.error(img);
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('svg')).not.toBeNull();

    // A new photo gets its chance.
    rerender(<PhotoTile src="https://example.supabase.co/other.webp" />);
    expect(container.querySelector('img')).not.toBeNull();
  });
});

describe('DishFactsLine', () => {
  const facts = {
    badge: { code: 'chef_pick' as const, label: t('badges.chef_pick') },
    claims: [t('tags.vegetarian')],
    spice: t('badges.spicy_level_2'),
    notes: [],
    warnings: [t('tagStatus.contains', { tag: 'gluten and egg' })],
    ask: [t('safety.askStaff')],
  };

  it('says everything in words, on a line each for the dish, its allergens and asking', () => {
    const { container } = render(
      <DishFactsLine price="$16" facts={facts} state={t('app.restaurant.soldOut')} />,
    );
    // One line, with dots between the facts that screen readers skip. A dot stays with the fact
    // before it when the line wraps.
    expect(container.textContent).toContain(
      ['$16', t('badges.chef_pick'), t('tags.vegetarian'), t('badges.spicy_level_2')].join(
        '\u00a0· ',
      ),
    );
    expect(screen.getByText(t('app.restaurant.soldOut'))).toBeInTheDocument();
    expect(
      screen.getByText(t('tagStatus.contains', { tag: 'gluten and egg' })),
    ).toBeInTheDocument();
    expect(screen.getByText(t('safety.askStaff'))).toBeInTheDocument();
    // No tag pills.
    expect(container.querySelector('.rounded-pill')).toBeNull();
  });

  it('draws nothing for a dish with no facts and no price', () => {
    const { container } = render(
      <DishFactsLine
        price=""
        facts={{ badge: undefined, claims: [], spice: undefined, notes: [], warnings: [], ask: [] }}
        state={null}
      />,
    );
    expect(container.textContent.trim()).toBe('');
  });
});

describe('useNow', () => {
  it('starts at the time the server drew the page, then follows the clock', () => {
    vi.useFakeTimers({ now: new Date('2026-12-15T17:30:20.000Z') });
    const { result } = renderHook(() => useNow('2026-12-15T17:30:00.000Z'));
    expect(result.current.toISOString()).toBe('2026-12-15T17:30:00.000Z');

    act(() => {
      vi.advanceTimersByTime(40_000);
    });
    expect(result.current.toISOString()).toBe('2026-12-15T17:31:00.000Z');
    act(() => {
      vi.advanceTimersByTime(MENU_CLOCK_MS);
    });
    expect(result.current.toISOString()).toBe('2026-12-15T17:32:00.000Z');

    // Back to the tab after a while.
    vi.setSystemTime(new Date('2026-12-15T19:00:05.000Z'));
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(result.current.toISOString()).toBe('2026-12-15T19:00:05.000Z');
  });
});

describe('the order list', () => {
  const menu = seedMenu('bella-casa');
  const lunch = new Date('2026-12-15T17:30:00.000Z');
  const evening = new Date('2026-12-15T23:30:00.000Z');
  const dishes = menu.menus.flatMap((m) => m.sections).flatMap((section) => section.items);
  const byName = (name: string) => {
    const item = dishes.find((dish) => dish.name === name);
    if (item === undefined) throw new Error(name);
    return item;
  };
  const line = (itemId: string, optionIds: string[] = [], variantId: string | null = null) => ({
    key: lineKey({ itemId, variantId, optionIds }),
    itemId,
    variantId,
    optionIds,
    quantity: 1,
  });

  it('names each line and its choices, and prices what can be ordered now', () => {
    const spaghetti = byName('Spaghetti al pomodoro');
    const variant = spaghetti.variants[0];
    const panino = byName('Panino caprese');
    const views = orderLines(
      menu,
      [
        line(spaghetti.id, [], variant?.id ?? null),
        line(panino.id),
        line('00000000-0000-4000-8000-00000000dead'),
      ],
      evening,
    );
    expect(views[0]?.name).toBe('Spaghetti al pomodoro');
    expect(views[0]?.choices).toBe(t('cart.lineChoices', { choices: variant?.name ?? '' }));
    expect(views[0]?.price.ok).toBe(true);
    // Lunch is over in the evening.
    expect(views[1]?.price).toEqual({
      ok: false,
      reason: t('cartIssue.not_available_now', { section: 'Pranzo' }),
    });
    expect(views[2]).toMatchObject({ name: null, choices: null, price: { ok: false } });
    expect(orderSubtotalCents(views)).toBe(views[0]?.price.ok ? views[0].price.cents : -1);
    expect(orderLines(menu, [line(panino.id)], lunch)[0]?.price.ok).toBe(true);
  });

  it('shows the lines with their problems, and an empty list', async () => {
    const user = userEvent.setup();
    const onChangeQuantity = vi.fn();
    const views = orderLines(menu, [line('00000000-0000-4000-8000-00000000dead')], lunch);
    const { rerender } = render(
      <OrderSheet
        open
        onOpenChange={vi.fn()}
        views={views}
        currency="CAD"
        onChangeQuantity={onChangeQuantity}
        onClear={vi.fn()}
        restaurantSlug="bella-casa"
        table={null}
      />,
    );
    expect(screen.getByText(t('cartIssue.item_not_found'))).toBeInTheDocument();
    await user.click(
      screen.getByRole('button', {
        name: t('quantity.remove', { item: t('cartIssue.item_not_found') }),
      }),
    );
    expect(onChangeQuantity).toHaveBeenCalledWith(views[0]?.line.key, 0);
    expect(screen.getByText(tPlural('cart.itemCount', 1))).toBeInTheDocument();

    rerender(
      <OrderSheet
        open
        onOpenChange={vi.fn()}
        views={[]}
        currency="CAD"
        onChangeQuantity={onChangeQuantity}
        onClear={vi.fn()}
        restaurantSlug="bella-casa"
        table={null}
      />,
    );
    expect(screen.getByText(t('cartIssue.cart_empty'))).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t('cart.clear') })).not.toBeInTheDocument();
  });
});
