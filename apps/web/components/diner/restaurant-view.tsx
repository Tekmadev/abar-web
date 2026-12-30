'use client';

import { t, tPlural } from '@tekmadev/abar-shared/copy';
import {
  buildMenuModel,
  type ItemView,
  type MenuRow as MenuRowModel,
  POPULAR_SECTION_ID,
  restaurantLink,
  type SectionView,
} from '@tekmadev/abar-shared/rules';
import type {
  CartLineInput,
  MenuItem,
  PublishedMenu,
  RestaurantProfile,
} from '@tekmadev/abar-shared/schemas';
import {
  ExternalLink,
  MapPin,
  MessageCircleQuestionMark,
  Search,
  Share2,
  Utensils,
} from 'lucide-react';
import { lazy, type ReactNode, Suspense, useEffect, useMemo, useRef, useState } from 'react';

import { Banner } from '@/components/ui/banner';
import { Button, IconButton } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { EmptyState } from '@/components/ui/empty-state';
import { keepFocusInView } from '@/components/ui/keep-focus-in-view';
import { SearchInput } from '@/components/ui/search-input';
import { Tag } from '@/components/ui/tag';
import { useToast } from '@/components/ui/toast';
import { WelcomeOffer, type WelcomeOfferView } from '@/components/welcome/welcome-offer';
import { track } from '@/lib/analytics/client';
import { cn } from '@/lib/cn';
import {
  addToCart,
  clearCart,
  needsNewOrder,
  setLineQuantity,
  useCart,
} from '@/lib/restaurants/cart';
import { formatMoney, mediaUrl, restaurantSubtitle, servedBetween } from '@/lib/restaurants/labels';
import { orderLines, orderSubtotalCents } from '@/lib/restaurants/order-lines';

import { MenuRow, type MenuRowProps } from './menu-row';
import { AllergenNotice, PhotoTile } from './parts';
import { useNow, useOnline } from './use-clock';

// The dish sheet, the order sheet, the chat and the modal (Radix Dialog) load when the diner first
// reaches for them, so the menu itself stays inside its JavaScript budget (200 KB, Q57).
// Pointing at or focusing the menu or the order bar starts the download, so a sheet is usually
// ready by the time the diner taps.
const loadItemSheet = () => import('./item-sheet');
const loadOrderSheet = () => import('./order-sheet');
const loadChatSheet = () => import('./chat-sheet');
const loadModal = () => import('@/components/ui/modal');
const ItemSheet = lazy(() => loadItemSheet().then((module) => ({ default: module.ItemSheet })));
const OrderSheet = lazy(() => loadOrderSheet().then((module) => ({ default: module.OrderSheet })));
const ChatSheet = lazy(() => loadChatSheet().then((module) => ({ default: module.ChatSheet })));
const Modal = lazy(() => loadModal().then((module) => ({ default: module.Modal })));

function preloadChat() {
  void loadChatSheet();
}

function preloadSheets() {
  void loadItemSheet();
  void loadOrderSheet();
}

/** True from the first time `value` is true: a lazy part stays mounted so it can animate out. */
function useOnceTrue(value: boolean): boolean {
  const [seen, setSeen] = useState(value);
  if (value && !seen) setSeen(true);
  return seen || value;
}

export interface RestaurantViewProps {
  profile: RestaurantProfile;
  /** Null when the restaurant has no published menu yet. */
  menu: PublishedMenu | null;
  /** When the server drew the page (ISO), so the browser draws the same page first. */
  renderedAt: string;
  /** The table from the QR code (`?t=12`), or null. */
  table: string | null;
  /** The restaurant's welcome gift (A1), or null when it has none to give. */
  welcome?: WelcomeOfferView | null;
  /** Guests can ask about the menu here (lib/chat): its service is on. */
  canAsk?: boolean;
  /** Its owner looks at it from the menu editor: nothing to share, and no visit to count. */
  preview?: boolean;
}

/** A4: a restaurant's page for diners on the web, in the restaurant's own colors. */
export function RestaurantView({
  profile,
  menu,
  renderedAt,
  table,
  welcome = null,
  canAsk = false,
  preview = false,
}: RestaurantViewProps) {
  const now = useNow(renderedAt);
  const online = useOnline();
  const [query, setQuery] = useState('');
  // How many times a dish went in, for the status line that says so to screen readers.
  const [added, setAdded] = useState(0);
  const [openItemId, setOpenItemId] = useState<string | null>(null);
  const [orderOpen, setOrderOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  // A dish waiting while the diner confirms clearing an order from another restaurant.
  const [pending, setPending] = useState<CartLineInput | null>(null);
  const cart = useCart();

  const model = useMemo(
    () => (menu === null ? null : buildMenuModel(menu, now, query)),
    [menu, now, query],
  );
  const sections = useMemo(() => (model === null ? [] : groupRows(model.rows)), [model]);
  const currency = menu?.currency ?? profile.currency;
  const canOrder = profile.status === 'live' && profile.ordering_mode !== 'loyalty_only';
  const lines = useMemo(
    () => (cart?.slug === profile.slug ? cart.lines : []),
    [cart, profile.slug],
  );
  const views = useMemo(
    () => (menu === null ? [] : orderLines(menu, lines, now)),
    [menu, lines, now],
  );
  const count = lines.reduce((sum, line) => sum + line.quantity, 0);

  // Pointing at or focusing anything in the menu starts loading the sheets (see above).
  const mainRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const main = mainRef.current;
    if (main === null) return;
    main.addEventListener('pointerover', preloadSheets, { once: true });
    main.addEventListener('focusin', preloadSheets, { once: true });
    return () => {
      main.removeEventListener('pointerover', preloadSheets);
      main.removeEventListener('focusin', preloadSheets);
    };
  }, []);

  const viewed = useRef(false);
  useEffect(() => {
    if (viewed.current || preview) return;
    viewed.current = true;
    track('restaurant_viewed', { restaurant: profile.slug, has_table: table !== null });
  }, [profile.slug, table, preview]);

  // From the chat a dish can be open that the menu's search leaves out.
  const openView = useMemo(
    () =>
      findView(model, openItemId) ??
      (menu === null || openItemId === null
        ? null
        : findView(buildMenuModel(menu, now, ''), openItemId)),
    [model, menu, now, openItemId],
  );
  const itemSheetUsed = useOnceTrue(openView !== null);
  const orderSheetUsed = useOnceTrue(orderOpen);
  const chatUsed = useOnceTrue(chatOpen);
  const modalUsed = useOnceTrue(pending !== null);

  const commit = (line: CartLineInput) => {
    addToCart({ slug: profile.slug, name: profile.name }, line);
    track('item_added', {
      restaurant: profile.slug,
      quantity: line.quantity,
      has_options: line.optionIds.length > 0 || line.variantId !== null,
    });
    // No toast: the "+" becomes a count and the order bar counts it too, so a toast would only
    // cover the bar. Screen readers hear it from the status line below.
    setAdded((count) => count + 1);
  };

  const add = (line: CartLineInput) => {
    setOpenItemId(null);
    if (needsNewOrder(cart, profile.slug)) setPending(line);
    else commit(line);
  };

  const plainQuantity = (itemId: string) =>
    lines.find(
      (line) => line.itemId === itemId && line.variantId === null && line.optionIds.length === 0,
    )?.quantity ?? 0;

  const changePlain = (item: MenuItem, quantity: number) => {
    const current = plainQuantity(item.id);
    if (quantity > current) {
      add({ itemId: item.id, variantId: null, optionIds: [], quantity: quantity - current });
      return;
    }
    const key = lines.find(
      (line) => line.itemId === item.id && line.variantId === null && line.optionIds.length === 0,
    )?.key;
    if (key !== undefined) setLineQuantity(key, quantity);
  };

  /** A dish as a row, on the menu and in the chat's answers alike. */
  const dishRow = (
    view: ItemView,
    {
      key,
      canAdd = true,
      ...look
    }: { key: string; canAdd?: boolean } & Pick<MenuRowProps, 'divider' | 'hideBadge' | 'compact'>,
  ) => {
    const { item } = view;
    const addable = canAdd && canOrder && view.state === 'available';
    const plain = item.variants.length === 0 && item.modifier_groups.length === 0;
    const open = () => {
      setOpenItemId(item.id);
    };
    return (
      <MenuRow
        key={key}
        view={view}
        currency={currency}
        quantity={addable && plain ? plainQuantity(item.id) : 0}
        onChangeQuantity={
          addable && plain
            ? (quantity) => {
                changePlain(item, quantity);
              }
            : undefined
        }
        onAdd={addable && !plain ? open : undefined}
        onOpen={open}
        {...look}
      />
    );
  };

  const hasMenu = menu !== null && model !== null && (model.itemCount > 0 || query.trim() !== '');
  const ordering = canOrder && count > 0;
  const asking = canAsk && hasMenu;

  return (
    <div className="flex min-h-dvh w-full flex-col pb-28">
      <RestaurantHeader
        profile={profile}
        subtitle={restaurantSubtitle(profile, now)}
        table={table}
        canShare={!preview}
        search={
          hasMenu ? (
            <SearchInput label={t('fields.searchMenu')} value={query} onValueChange={setQuery} />
          ) : null
        }
      />

      <main ref={mainRef} id="main" className="mx-auto flex w-full max-w-phone flex-1 flex-col">
        {welcome === null ? null : (
          <div className="px-screen pt-4 pb-2">
            <WelcomeOffer offer={welcome} />
          </div>
        )}
        <Notices profile={profile} online={online} />

        {!hasMenu ? (
          <EmptyState
            className="px-screen py-10"
            icon={<Utensils />}
            title={t('app.restaurant.menuEmpty')}
          />
        ) : (
          <>
            {query.trim() === '' && model.sections.length > 1 ? (
              <div className="sticky top-0 z-20 bg-bg px-screen pt-3 pb-2">
                <CategoryChips sections={model.sections} />
              </div>
            ) : null}

            {model.itemCount === 0 ? (
              <EmptyState
                className="px-screen py-10"
                icon={<Search />}
                title={t('app.restaurant.noResults', { query: query.trim() })}
                body={t('app.restaurant.noResultsHint')}
              />
            ) : (
              <div ref={keepFocusInView} className="flex flex-col px-screen">
                {sections.map(({ section, items }) => (
                  <MenuSection key={section.id} section={section}>
                    {items.map((row, index) =>
                      dishRow(row.view, {
                        key: row.key,
                        divider: index > 0,
                        hideBadge: section.id === POPULAR_SECTION_ID ? 'popular' : undefined,
                      }),
                    )}
                  </MenuSection>
                ))}
              </div>
            )}
            <AllergenNotice className="px-screen pt-6" />
          </>
        )}
        <p className="px-screen pt-8 text-caption text-muted">{t('brand.poweredBy')}</p>
      </main>

      {/* "Added to your order", said once per dish added: the words change each time (a
          no-break space comes and goes), so screen readers say it again. */}
      <p role="status" className="sr-only">
        {added === 0 ? '' : `${t('app.restaurant.addedToOrder')}${added % 2 === 0 ? '\u00a0' : ''}`}
      </p>

      <BottomBar
        ask={
          asking ? (
            <AskButton
              small={ordering}
              onOpen={() => {
                track('menu_chat_opened', { restaurant: profile.slug });
                setChatOpen(true);
              }}
            />
          ) : null
        }
        order={
          ordering ? (
            <OrderButton
              count={count}
              total={formatMoney(orderSubtotalCents(views), currency)}
              onOpen={() => {
                setOrderOpen(true);
              }}
            />
          ) : null
        }
      />

      {/* Each part has its own boundary, so one loading never hides another that is open. The
          chat comes first: a dish opened from an answer opens over it. */}
      <Suspense fallback={null}>
        {chatUsed && menu !== null ? (
          <ChatSheet
            open={chatOpen}
            onOpenChange={setChatOpen}
            restaurantSlug={profile.slug}
            menu={menu}
            now={now}
            renderDish={(view, look) =>
              dishRow(view, { key: view.item.id, compact: true, ...look })
            }
          />
        ) : null}
      </Suspense>
      <Suspense fallback={null}>
        {itemSheetUsed ? (
          <ItemSheet
            view={openView}
            currency={currency}
            canOrder={canOrder}
            pausedNotice={
              profile.status === 'paused'
                ? t('app.restaurant.paused', { restaurant: profile.name })
                : null
            }
            onClose={() => {
              setOpenItemId(null);
            }}
            onAdd={(_item, line) => {
              add(line);
            }}
          />
        ) : null}
      </Suspense>
      <Suspense fallback={null}>
        {orderSheetUsed ? (
          <OrderSheet
            open={orderOpen}
            onOpenChange={setOrderOpen}
            views={views}
            currency={currency}
            onChangeQuantity={setLineQuantity}
            onClear={() => {
              clearCart();
              setOrderOpen(false);
            }}
            restaurantSlug={profile.slug}
            table={table}
          />
        ) : null}
      </Suspense>
      <Suspense fallback={null}>
        {modalUsed ? (
          <Modal
            open={pending !== null}
            onOpenChange={(open) => {
              if (!open) setPending(null);
            }}
            title={t('app.restaurant.cartOtherRestaurantTitle')}
            description={t('app.restaurant.cartOtherRestaurantBody', {
              restaurant: cart?.restaurantName ?? '',
            })}
            actions={
              <>
                <Button
                  variant="secondary"
                  onClick={() => {
                    setPending(null);
                  }}
                >
                  {t('common.cancel')}
                </Button>
                <Button
                  onClick={() => {
                    if (pending !== null) commit(pending);
                    setPending(null);
                  }}
                >
                  {t('app.restaurant.cartOtherRestaurantConfirm')}
                </Button>
              </>
            }
          />
        ) : null}
      </Suspense>
    </div>
  );
}

interface SectionRows {
  section: SectionView;
  items: Extract<MenuRowModel, { type: 'item' }>[];
}

/** The model's flat rows as sections with their dishes, for headings and lists. */
function groupRows(rows: readonly MenuRowModel[]): SectionRows[] {
  const groups: SectionRows[] = [];
  for (const row of rows) {
    if (row.type === 'section') groups.push({ section: row.section, items: [] });
    else groups.at(-1)?.items.push(row);
  }
  return groups;
}

function findView(
  model: ReturnType<typeof buildMenuModel> | null,
  itemId: string | null,
): ItemView | null {
  if (model === null || itemId === null) return null;
  for (const row of model.rows) {
    if (row.type === 'item' && row.view.item.id === itemId) return row.view;
  }
  return null;
}

function sectionTitle(section: SectionView): string {
  return section.id === POPULAR_SECTION_ID ? t('badges.popular') : section.name;
}

function sectionAnchor(id: string): string {
  return `section-${id}`;
}

function RestaurantHeader({
  profile,
  subtitle,
  table,
  canShare,
  search,
}: {
  profile: RestaurantProfile;
  subtitle: string;
  table: string | null;
  canShare: boolean;
  search: ReactNode;
}) {
  const { toast } = useToast();
  const logo = mediaUrl(profile.logo_path, 'logo');
  const share = async () => {
    const url = restaurantLink(profile.slug);
    const text = t('app.restaurant.shareMessage', { restaurant: profile.name, url });
    try {
      if (typeof navigator.share === 'function') {
        await navigator.share({ title: profile.name, text, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      toast({ title: t('menu.linkCopied'), tone: 'success' });
    } catch {
      // The diner closed the share sheet, or the browser said no: nothing to do.
    }
  };
  // As in the app (canvas B6): the restaurant's header color, its logo, name and info line,
  // and the menu search. It scrolls away with the page; the section chips stay.
  return (
    <header className="bg-header-bg text-on-header">
      <div className="mx-auto flex w-full max-w-phone flex-col gap-4 px-screen pt-4 pb-5">
        <div className="flex flex-wrap items-start gap-4">
          {logo === null ? (
            <span
              aria-hidden="true"
              className="flex size-16 shrink-0 items-center justify-center rounded-logo bg-surface font-heading text-h1 text-ink"
            >
              {profile.name.charAt(0)}
            </span>
          ) : (
            <PhotoTile src={logo} className="size-16 rounded-logo bg-surface" />
          )}
          <div className="flex min-w-32 flex-1 flex-col gap-1">
            <h1 className="font-heading text-h1">{profile.name}</h1>
            {subtitle === '' ? null : <p className="text-small text-pretty">{subtitle}</p>}
            {table === null ? null : (
              <Tag variant="primary" icon={<MapPin />} className="mt-1 self-start">
                {t('app.restaurant.table', { table })}
              </Tag>
            )}
          </div>
          {canShare ? (
            <IconButton
              variant="surface"
              label={t('app.restaurant.share')}
              icon={<Share2 />}
              onClick={() => {
                void share();
              }}
            />
          ) : null}
        </div>
        {profile.whole_menu_halal ? (
          // The restaurant's own word, so no check mark: Abar did not look. The line beside it says
          // whose word it is, and names who certified the food when the restaurant told.
          <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-small">
            <Tag variant="primary">{t('app.restaurant.halal')}</Tag>{' '}
            <span className="min-w-40 flex-1 text-pretty wrap-anywhere">
              {profile.halal_certified_by === null
                ? t('app.restaurant.halalStated')
                : t('app.restaurant.halalCertifiedBy', { certifier: profile.halal_certified_by })}
            </span>
          </p>
        ) : null}
        {search}
      </div>
    </header>
  );
}

function Notices({ profile, online }: { profile: RestaurantProfile; online: boolean }) {
  const orderUrl = profile.external_order_url;
  const orderElsewhere =
    orderUrl === null ? undefined : (
      <Button asChild variant="secondary" size="sm">
        <a href={orderUrl} target="_blank" rel="noopener noreferrer">
          {t('app.restaurant.orderElsewhere')}
          <ExternalLink aria-hidden="true" className="size-4" />
        </a>
      </Button>
    );
  const notices = [
    profile.status === 'paused' ? (
      <Banner
        key="paused"
        tone="warning"
        title={t('app.restaurant.paused', { restaurant: profile.name })}
        action={orderElsewhere}
      />
    ) : null,
    profile.status !== 'paused' &&
    profile.ordering_mode === 'loyalty_only' &&
    orderElsewhere !== undefined ? (
      <div key="order-elsewhere">{orderElsewhere}</div>
    ) : null,
    online ? null : <Banner key="offline" tone="warning" title={t('errors.offline')} />,
  ].filter((notice) => notice !== null);
  if (notices.length === 0) return null;
  return <div className="flex flex-col gap-3 px-screen py-2">{notices}</div>;
}

function CategoryChips({ sections }: { sections: readonly SectionView[] }) {
  const [active, setActive] = useState<string | undefined>(sections[0]?.id);
  const listRef = useRef<HTMLDivElement>(null);

  // The chip of the section on screen is selected as the diner scrolls.
  useEffect(() => {
    const barHeight = () =>
      Math.ceil(
        listRef.current?.closest('nav')?.parentElement?.getBoundingClientRect().height ?? 0,
      );
    const headings = sections
      .map((section) => document.getElementById(sectionAnchor(section.id)))
      .filter((element): element is HTMLElement => element !== null);
    if (headings.length === 0 || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        const id = visible?.target.getAttribute('data-section-id');
        if (id) setActive(id);
      },
      // The band just under the sticky chips: the section whose heading is there is the one read.
      { rootMargin: `-${String(barHeight())}px 0% -60% 0%` },
    );
    for (const heading of headings) observer.observe(heading);
    return () => {
      observer.disconnect();
    };
  }, [sections]);

  // Keep the selected chip in view inside the row, without moving the page.
  useEffect(() => {
    const list = listRef.current;
    const chip = list?.querySelector<HTMLElement>(`[data-chip="${String(active)}"]`);
    if (!list || !chip) return;
    const left = chip.offsetLeft - list.clientWidth / 2 + chip.clientWidth / 2;
    list.scrollTo({ left, behavior: 'smooth' });
  }, [active]);

  if (sections.length < 2) return null;
  return (
    <nav ref={keepFocusInView} aria-label={t('menu.sections')}>
      <div
        ref={listRef}
        className="-mx-screen flex [scrollbar-width:none] gap-2 overflow-x-auto px-screen pb-1 *:scroll-mx-screen"
      >
        {sections.map((section) => (
          <Chip
            key={section.id}
            data-chip={section.id}
            selected={section.id === active}
            onClick={() => {
              setActive(section.id);
              const target = document.getElementById(sectionAnchor(section.id));
              const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
              target?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
            }}
          >
            {sectionTitle(section)}
          </Chip>
        ))}
      </div>
    </nav>
  );
}

function MenuSection({ section, children }: { section: SectionView; children: ReactNode }) {
  const headingId = `${sectionAnchor(section.id)}-title`;
  const hours = section.availability;
  return (
    <section aria-labelledby={headingId} className="flex flex-col pt-6">
      <div
        id={sectionAnchor(section.id)}
        data-section-id={section.id}
        className="flex scroll-mt-20 flex-col gap-1 pb-1"
      >
        <h2 id={headingId} className="font-heading text-h2 text-ink">
          {sectionTitle(section)}
        </h2>
        {section.description ? (
          <p className="text-small text-muted">{section.description}</p>
        ) : null}
        {hours === null ? null : (
          <p className="flex flex-wrap items-center gap-2 text-small text-muted">
            {servedBetween(hours.start_time, hours.end_time)}
            {section.serving ? null : <Tag>{t('app.restaurant.notServedNow')}</Tag>}
          </p>
        )}
      </div>
      {/* Clear of the chips that stay in view, when the keyboard goes back up. */}
      <ul className="flex flex-col **:scroll-mt-20">{children}</ul>
    </section>
  );
}

/**
 * What floats at the bottom of the menu: "Ask about the menu" and, once there is an order, the
 * order. Both share one row, so they never cover more of the menu than one of them would.
 */
function BottomBar({ ask, order }: { ask: ReactNode; order: ReactNode }) {
  const shown = ask !== null || order !== null;
  // Toasts ("Link copied") sit above the bar, not over it (toast-viewport.tsx).
  useEffect(() => {
    if (!shown) return;
    const root = document.documentElement;
    root.style.setProperty(
      '--abar-toast-offset',
      'calc(var(--abar-button-height-large) + var(--abar-screen-margin))',
    );
    return () => {
      root.style.removeProperty('--abar-toast-offset');
    };
  }, [shown]);
  if (!shown) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 mx-auto flex w-full max-w-phone gap-2 px-screen pb-[max(var(--abar-screen-margin),env(safe-area-inset-bottom))] *:pointer-events-auto">
      {ask}
      {order}
    </div>
  );
}

/** Opens the chat. `small`: an icon beside the order, which is then the main action. */
function AskButton({ small, onOpen }: { small: boolean; onOpen: () => void }) {
  const icon = <MessageCircleQuestionMark aria-hidden="true" className="size-6 shrink-0" />;
  return (
    <button
      type="button"
      onClick={onOpen}
      onPointerOver={preloadChat}
      onFocus={preloadChat}
      aria-label={small ? t('chat.title') : undefined}
      title={small ? t('chat.title') : undefined}
      className={cn(
        'flex h-button-lg items-center rounded-pill bg-surface text-ink shadow-float ring-line focus-visible:focus-ring',
        small ? 'w-button-lg shrink-0 justify-center' : 'w-full gap-3 px-5 font-semibold',
      )}
    >
      {icon}
      {small ? null : t('chat.title')}
    </button>
  );
}

function OrderButton({
  count,
  total,
  onOpen,
}: {
  count: number;
  total: string;
  onOpen: () => void;
}) {
  const items = tPlural('cart.itemCount', count);
  return (
    <button
      type="button"
      onClick={onOpen}
      onPointerOver={preloadSheets}
      onFocus={preloadSheets}
      // The words on the button come first and in order (WCAG 2.5.3), then the count, which
      // the badge only shows as a number.
      aria-label={`${t('cart.viewOrder')}, ${total}, ${items}`}
      className="flex h-button-lg min-w-0 flex-1 items-center gap-3 rounded-pill bg-primary pr-6 pl-2 text-on-primary shadow-float focus-visible:focus-ring large-text:h-auto large-text:min-h-touch large-text:flex-wrap large-text:justify-center large-text:gap-y-0 large-text:px-4 large-text:py-2"
    >
      {/* Drawn anew for each count, so the number pops in as a dish goes in. With large text
          there is room for the words and the price only. */}
      <span
        key={count}
        aria-hidden="true"
        className="flex size-10 animate-pop-in items-center justify-center rounded-pill bg-on-primary/15 font-semibold tabular-nums large-text:hidden"
      >
        {count}
      </span>
      <span className="flex-1 text-left font-semibold large-text:flex-none">
        {t('cart.viewOrder')}
      </span>{' '}
      <span className="font-semibold tabular-nums">{total}</span>
    </button>
  );
}
