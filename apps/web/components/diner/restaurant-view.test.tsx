import { t, tPlural } from '@tekmadev/abar-shared/copy';
import type { PublishedMenu, RestaurantProfile } from '@tekmadev/abar-shared/schemas';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { ToastProvider } from '@/components/ui/toast';
import { addToCart, getCart, resetCartCache } from '@/lib/restaurants/cart';
import { seedMenu, seedProfile } from '@/test/restaurant-fixture';

import { RestaurantView } from './restaurant-view';

const env = vi.hoisted(() => ({
  NEXT_PUBLIC_SUPABASE_URL: 'https://example.supabase.co',
}));
vi.mock('@/lib/env/public', () => ({ publicEnv: env }));
const track = vi.hoisted(() => vi.fn());
vi.mock('@/lib/analytics/client', () => ({ track }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

/** Tuesday 15 December 2026, 12:30 in Toronto: Bella Casa is open and serving lunch. */
const LUNCHTIME = '2026-12-15T17:30:00.000Z';

function renderView({
  profile = seedProfile('bella-casa'),
  menu = seedMenu('bella-casa'),
  table = null,
}: {
  profile?: RestaurantProfile;
  menu?: PublishedMenu | null;
  table?: string | null;
} = {}) {
  return render(
    <ToastProvider>
      <RestaurantView profile={profile} menu={menu} renderedAt={LUNCHTIME} table={table} />
    </ToastProvider>,
  );
}

/** Popular dishes are listed twice: first under Popular, then in their own section. */
function first(role: string, name: string | RegExp) {
  const [element] = screen.getAllByRole(role, { name });
  if (element === undefined) throw new Error(`No ${role} named ${String(name)}`);
  return element;
}

function orderBar() {
  return screen.queryByRole('button', { name: /^View order,/ });
}

const scrollIntoView = vi.fn();

beforeAll(() => {
  // jsdom draws no layout: the page's scrolling calls do nothing here.
  Element.prototype.scrollTo = vi.fn();
  Element.prototype.scrollIntoView = scrollIntoView;
  window.matchMedia = vi.fn().mockReturnValue({ matches: false });
});

beforeEach(() => {
  window.localStorage.clear();
  resetCartCache();
  track.mockClear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('RestaurantView', () => {
  it("shows the restaurant in its header, with the table and the menu's sections", () => {
    renderView({ table: '12' });
    expect(screen.getByRole('heading', { level: 1, name: 'Bella Casa' })).toBeInTheDocument();
    expect(screen.getByText(t('app.restaurant.table', { table: '12' }))).toBeInTheDocument();
    expect(screen.getByRole('searchbox', { name: t('fields.searchMenu') })).toBeInTheDocument();

    const chips = within(screen.getByRole('navigation', { name: t('menu.sections') }));
    expect(chips.getByRole('button', { name: 'Pasta' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Pasta' })).toBeInTheDocument();
    // Lunch is served on weekdays until 3 PM.
    expect(screen.getByRole('heading', { level: 2, name: 'Pranzo' })).toBeInTheDocument();
    expect(screen.getByText(t('brand.poweredBy'))).toBeInTheDocument();
    expect(track).toHaveBeenCalledWith('restaurant_viewed', {
      restaurant: 'bella-casa',
      has_table: true,
    });
    expect(orderBar()).not.toBeInTheDocument();
  });

  it('says a whole menu is halal, and whose word that is', () => {
    const { unmount } = renderView();
    expect(screen.queryByText('100% Halal')).not.toBeInTheDocument();
    unmount();
    const halal = { ...seedProfile('bella-casa'), whole_menu_halal: true };
    const own = renderView({ profile: halal });
    expect(screen.getByText('100% Halal').closest('p')).toHaveTextContent(
      '100% Halal Stated by the restaurant',
    );
    own.unmount();
    renderView({ profile: { ...halal, halal_certified_by: 'Example Halal Board' } });
    const badge = screen.getByText('100% Halal').closest('p');
    expect(badge).toHaveTextContent('100% Halal Certified by Example Halal Board');
    expect(screen.getByRole('banner')).toContainElement(badge);
  });

  it('moves to a section from its chip', async () => {
    const user = userEvent.setup();
    renderView();
    const chips = within(screen.getByRole('navigation', { name: t('menu.sections') }));
    await user.click(chips.getByRole('button', { name: 'Dolci' }));
    expect(chips.getByRole('button', { name: 'Dolci' })).toHaveAttribute('aria-pressed', 'true');
    expect(scrollIntoView).toHaveBeenCalledWith({
      behavior: 'smooth',
      block: 'start',
    });
  });

  it('adds a plain dish from its "+", then counts it in the order bar', async () => {
    const user = userEvent.setup();
    renderView();
    await user.click(first('button', 'Add Tiramisu'));
    expect(await screen.findByText(t('app.restaurant.addedToOrder'))).toBeInTheDocument();
    expect(track).toHaveBeenCalledWith('item_added', {
      restaurant: 'bella-casa',
      quantity: 1,
      has_options: false,
    });
    expect(orderBar()).toHaveAccessibleName(/^View order, \$\d+\.\d{2}, 1 item$/);

    const tiramisu = within(first('group', 'Tiramisu'));
    await user.click(tiramisu.getByRole('button', { name: t('quantity.increase') }));
    expect(orderBar()).toHaveAccessibleName(/^View order, \$\d+\.\d{2}, 2 items$/);
    await user.click(tiramisu.getByRole('button', { name: t('quantity.decrease') }));
    await user.click(
      within(first('group', 'Tiramisu')).getByRole('button', {
        name: 'Remove Tiramisu',
      }),
    );
    expect(orderBar()).not.toBeInTheDocument();
    expect(getCart()).toBeNull();
  });

  it('opens a dish with choices, adds it with the picks, and lists it in the order', async () => {
    const user = userEvent.setup();
    renderView();
    await user.click(first('button', 'Add Margherita'));
    const sheet = within(await screen.findByRole('dialog', { name: 'Margherita' }));
    expect(sheet.getByRole('radio', { name: 'Classic' })).toBeChecked();
    await user.click(sheet.getByRole('checkbox', { name: /^Mushrooms/ }));
    await user.click(sheet.getByRole('button', { name: t('quantity.increase') }));
    await user.click(sheet.getByRole('button', { name: /^Add to order · \$/ }));

    expect(screen.queryByRole('dialog', { name: 'Margherita' })).not.toBeInTheDocument();
    expect(track).toHaveBeenCalledWith('item_added', {
      restaurant: 'bella-casa',
      quantity: 2,
      has_options: true,
    });
    await user.click(screen.getByRole('button', { name: /^View order,/ }));
    const order = within(await screen.findByRole('dialog', { name: t('cart.title') }));
    expect(order.getByRole('button', { name: /^Place order · \$/ })).toBeInTheDocument();
    expect(order.getByText('Margherita')).toBeInTheDocument();
    expect(
      order.getByText(/^With Classic, Mushrooms|^With Mushrooms, Classic/),
    ).toBeInTheDocument();
    expect(order.getByText('2 items')).toBeInTheDocument();

    await user.click(order.getByRole('button', { name: t('cart.clear') }));
    expect(getCart()).toBeNull();
    expect(orderBar()).not.toBeInTheDocument();
  });

  it('picks a size, and an optional single choice that can be unticked', async () => {
    const user = userEvent.setup();
    renderView();
    await user.click(first('button', 'Add Spaghetti al pomodoro'));
    const sheet = within(await screen.findByRole('dialog', { name: 'Spaghetti al pomodoro' }));
    expect(sheet.getAllByRole('radio')).toHaveLength(2);
    const second = sheet.getAllByRole('radio')[1] ?? document.body;
    await user.click(second);
    expect(second).toBeChecked();
    const swap = sheet.getByRole('checkbox', { name: /^Gluten-free penne/ });
    await user.click(swap);
    expect(swap).toBeChecked();
    await user.click(swap);
    expect(swap).not.toBeChecked();
    await user.click(sheet.getByRole('button', { name: /^Add to order · \$/ }));
    expect(getCart()?.lines[0]).toMatchObject({ optionIds: [], quantity: 1 });
    expect(getCart()?.lines[0]?.variantId).not.toBeNull();
  });

  it('selects the chip of the section being read', () => {
    let report: IntersectionObserverCallback = () => undefined;
    const observe = vi.fn();
    const disconnect = vi.fn();
    vi.stubGlobal(
      'IntersectionObserver',
      vi.fn(function FakeObserver(callback: IntersectionObserverCallback) {
        report = callback;
        return { observe, disconnect };
      }),
    );
    try {
      const { unmount } = renderView();
      expect(observe).toHaveBeenCalled();
      const heading = screen.getByRole('heading', { level: 2, name: 'Secondi' }).parentElement;
      act(() => {
        report(
          [
            {
              isIntersecting: true,
              target: heading as Element,
              boundingClientRect: { top: 120 } as DOMRectReadOnly,
            } as IntersectionObserverEntry,
          ],
          {} as IntersectionObserver,
        );
      });
      const chips = within(screen.getByRole('navigation', { name: t('menu.sections') }));
      expect(chips.getByRole('button', { name: 'Secondi' })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      unmount();
      expect(disconnect).toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('says which required choice is missing instead of adding the dish', async () => {
    const user = userEvent.setup();
    const menu = seedMenu('bella-casa');
    // A steak with no cooking picked for the diner.
    const bistecca = menu.menus
      .flatMap((section) => section.sections)
      .flatMap((section) => section.items)
      .find((item) => item.name === 'Bistecca');
    for (const option of bistecca?.modifier_groups[0]?.options ?? []) {
      Object.assign(option, { is_default: false });
    }
    renderView({ menu });
    await user.click(screen.getByRole('button', { name: 'Add Bistecca' }));
    const sheet = within(await screen.findByRole('dialog', { name: 'Bistecca' }));
    await user.click(sheet.getByRole('button', { name: /^Add to order · \$/ }));
    expect(sheet.getByRole('alert')).toHaveTextContent(tPlural('cartIssue.too_few_options', 1));
    expect(getCart()).toBeNull();
    await user.click(sheet.getByRole('radio', { name: 'Medium' }));
    await user.click(sheet.getByRole('button', { name: /^Add to order · \$/ }));
    expect(getCart()?.lines).toHaveLength(1);
  });

  it('searches the menu, and says so when nothing matches', async () => {
    const user = userEvent.setup();
    renderView();
    const search = screen.getByRole('searchbox', { name: t('fields.searchMenu') });
    await user.type(search, 'tirami');
    expect(first('button', 'Add Tiramisu')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add Espresso' })).not.toBeInTheDocument();
    // The chips are for browsing the whole menu.
    expect(screen.queryByRole('navigation', { name: t('menu.sections') })).not.toBeInTheDocument();

    await user.clear(search);
    await user.type(search, 'sushi');
    expect(
      screen.getByRole('heading', { name: t('app.restaurant.noResults', { query: 'sushi' }) }),
    ).toBeInTheDocument();
  });

  it("says when the menu isn't ready yet", () => {
    renderView({ menu: null });
    expect(
      screen.getByRole('heading', { name: t('app.restaurant.menuEmpty') }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
  });

  it('shows the menu without "+" when the restaurant is paused', async () => {
    const user = userEvent.setup();
    renderView({ profile: { ...seedProfile('bella-casa'), status: 'paused' } });
    const paused = t('app.restaurant.paused', { restaurant: 'Bella Casa' });
    expect(screen.getByText(paused)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add Tiramisu' })).not.toBeInTheDocument();

    await user.click(first('button', /(^|, )Tiramisu, /));
    const sheet = within(await screen.findByRole('dialog', { name: 'Tiramisu' }));
    expect(sheet.getByText(paused)).toBeInTheDocument();
    expect(sheet.queryByRole('button', { name: /^Add to order/ })).not.toBeInTheDocument();
  });

  it("links to the restaurant's own ordering when Abar is for rewards only", () => {
    renderView({ profile: seedProfile('harbour'), menu: seedMenu('harbour') });
    const link = screen.getByRole('link', { name: t('app.restaurant.orderElsewhere') });
    expect(link).toHaveAttribute('target', '_blank');
    expect(screen.queryByRole('button', { name: /^Add / })).not.toBeInTheDocument();
  });

  it('asks before starting over when the order is from another restaurant', async () => {
    const user = userEvent.setup();
    addToCart(
      { slug: 'noir', name: 'Noir' },
      { itemId: 'some-dish', variantId: null, optionIds: [], quantity: 1 },
    );
    renderView();
    await user.click(first('button', 'Add Tiramisu'));
    const dialog = within(await screen.findByRole('dialog', { name: /Start a new order/ }));
    expect(dialog.getByText(/Your order at Noir will be cleared/)).toBeInTheDocument();
    await user.click(dialog.getByRole('button', { name: t('common.cancel') }));
    expect(getCart()?.slug).toBe('noir');

    await user.click(first('button', 'Add Tiramisu'));
    const again = within(await screen.findByRole('dialog', { name: /Start a new order/ }));
    await user.click(
      again.getByRole('button', { name: t('app.restaurant.cartOtherRestaurantConfirm') }),
    );
    expect(getCart()?.slug).toBe('bella-casa');
    expect(orderBar()).toHaveAccessibleName(/^View order, \$\d+\.\d{2}, 1 item$/);
  });

  it('says when the phone is offline', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    renderView();
    expect(screen.getByText(t('errors.offline'))).toBeInTheDocument();
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    expect(screen.queryByText(t('errors.offline'))).not.toBeInTheDocument();
  });

  it("shares the restaurant's link, or copies it where sharing is not offered", async () => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    renderView();
    await user.click(screen.getByRole('button', { name: t('app.restaurant.share') }));
    expect(writeText).toHaveBeenCalledWith('https://abar.food/r/bella-casa');
    expect(await screen.findByText(t('menu.linkCopied'))).toBeInTheDocument();

    const share = vi.fn().mockRejectedValue(new DOMException('Closed', 'AbortError'));
    Object.defineProperty(navigator, 'share', { value: share, configurable: true });
    try {
      await user.click(screen.getByRole('button', { name: t('app.restaurant.share') }));
      expect(share).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'Bella Casa', url: 'https://abar.food/r/bella-casa' }),
      );
    } finally {
      Reflect.deleteProperty(navigator, 'share');
    }
  });
});
