'use client';

import { t } from '@tekmadev/abar-shared/copy';
import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import type { BoardGroup, OrdersBoard, PlacedOrder } from '@tekmadev/abar-shared/schemas';
import { defaultTheme } from '@tekmadev/abar-shared/theme';
import { ClipboardList, Gift, UsersRound, Volume2, VolumeOff } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { PhotoTile } from '@/components/diner/parts';
import { ThemeScope } from '@/components/theme/theme-scope';
import { Banner } from '@/components/ui/banner';
import { Button, IconButton } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Modal } from '@/components/ui/modal';
import {
  SegmentedTab,
  SegmentedTabs,
  SegmentedTabsContent,
  SegmentedTabsList,
} from '@/components/ui/segmented-tabs';
import { TextButton } from '@/components/ui/text-button';
import { useToast } from '@/components/ui/toast';
import { track } from '@/lib/analytics/client';
import {
  closeGroupAction,
  leaveScreenAction,
  loadBoardAction,
  setGroupMemberPaidAction,
  setOrderStatusAction,
} from '@/lib/orders-screen/actions';
import { boardClock, groupLeftCents, guestNames, ticketTable } from '@/lib/orders-screen/labels';
import { formatMoney } from '@/lib/restaurants/labels';

import { CancelOrderModal, type CancelReasonKey } from './cancel-order-modal';
import { GroupBill } from './group-bill';
import { OrderTicket } from './order-ticket';
import { ScreenSignedOut } from './screen-signed-out';
import { useKitchenSound } from './use-kitchen-sound';
import { useOneAtATime } from './use-one-at-a-time';
import { useOrdersLive } from './use-orders-live';
import { REMINDER_MS } from './use-waiting-orders';
import { useWakeLock } from './use-wake-lock';

/** The clock and the orders' ages move on this often. */
const TICK_MS = 15_000;

type Tab = 'active' | 'groups' | 'done';
const TABS = ['active', 'groups', 'done'] as const satisfies readonly Tab[];

const TAB_ON_PHONE = 'max-md:grow max-md:px-2';
const EMPTY = { active: 'emptyActive', groups: 'emptyGroups', done: 'emptyDone' } as const;

export interface OrdersBoardViewProps {
  initialBoard: OrdersBoard;
  /** Supabase's address and publishable key for Realtime; null where this build has none. */
  realtime: { url: string; key: string } | null;
  /** The restaurant's logo, or null for its initial. */
  logo: string | null;
  /** Staff redeem on this host: `/redeem` on orders.abar.food, `/orders/redeem` elsewhere. */
  redeemHref: string;
}

/** Moves an order on the board at once, before the board is read again. */
function withOrder(board: OrdersBoard, order: PlacedOrder): OrdersBoard {
  const done = order.status === 'served' || order.status === 'cancelled';
  const wasActive = board.active.some((item) => item.id === order.id);
  if (!done) {
    return {
      ...board,
      active: board.active.map((item) => (item.id === order.id ? order : item)),
    };
  }
  return {
    ...board,
    active: board.active.filter((item) => item.id !== order.id),
    done: [order, ...board.done.filter((item) => item.id !== order.id)],
    done_count: board.done_count + (wasActive ? 1 : 0),
  };
}

function withGroup(board: OrdersBoard, group: BoardGroup): OrdersBoard {
  return {
    ...board,
    groups: board.groups.map((item) => (item.id === group.id ? group : item)),
  };
}

/** A part staff ticked, or took the tick off, that the database has not answered for yet. */
interface Tick {
  groupId: string;
  memberId: string;
  cents: number | null;
}

/** The group with those ticks on it, so a tap shows at once, whatever the board reads meanwhile. */
function withTicks(group: BoardGroup, ticks: readonly Tick[]): BoardGroup {
  const own = ticks.filter((tick) => tick.groupId === group.id);
  if (own.length === 0) return group;
  const parts = group.bill.parts.map((part) => {
    const tick = own.findLast((item) => item.memberId === part.member_id);
    return tick === undefined ? part : { ...part, paid_cents: tick.cents ?? 0 };
  });
  return { ...group, bill: { ...group.bill, parts } };
}

/**
 * D1: the restaurant's Orders screen, made for a tablet in landscape at the pass. New orders
 * arrive live with a chime and stay outlined until accepted; each order has one next step.
 * "Groups" holds the bills of tables that order together, with who has paid.
 * "Done today" lists what was served or cancelled since the restaurant's midnight.
 */
export function OrdersBoardView({
  initialBoard,
  realtime,
  logo,
  redeemHref,
}: OrdersBoardViewProps) {
  const { toast } = useToast();
  const [board, setBoard] = useState(initialBoard);
  // The board's clock: the database's time when the board was read, moved on in the browser.
  const [now, setNow] = useState(() => Date.parse(initialBoard.server_time));
  const [tab, setTab] = useState<Tab>('active');
  const [busy, setBusy] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState<PlacedOrder | null>(null);
  const [closing, setClosing] = useState<BoardGroup | null>(null);
  const [ticks, setTicks] = useState<readonly Tick[]>([]);
  const [leaving, setLeaving] = useState(false);
  const [signedOut, setSignedOut] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const sound = useKitchenSound();
  useWakeLock();

  const skew = useRef(0);
  const seen = useRef(
    new Set(initialBoard.active.filter((order) => order.status === 'new').map((o) => o.id)),
  );
  const { play } = sound;
  const chime = useCallback(() => {
    play('order');
  }, [play]);

  const apply = useCallback(
    (next: OrdersBoard) => {
      skew.current = Date.parse(next.server_time) - Date.now();
      const arrived = next.active.filter(
        (order) => order.status === 'new' && !seen.current.has(order.id),
      );
      for (const order of arrived) seen.current.add(order.id);
      if (arrived.length > 0) {
        chime();
        setAnnouncement(
          arrived
            .map((order) =>
              tStaff('ordersScreen.newOrderAnnounced', {
                table: ticketTable(order),
                number: order.daily_number,
              }),
            )
            .join(' '),
        );
      }
      setBoard(next);
      setNow(Date.now() + skew.current);
    },
    [chime],
  );

  const load = useOneAtATime(
    useCallback(async () => {
      const result = await loadBoardAction();
      if (result.ok) apply(result.board);
      else if (result.error === 'signed_out') setSignedOut(true);
    }, [apply]),
  );

  const markSignedOut = useCallback(() => {
    setSignedOut(true);
  }, []);

  const live = useOrdersLive({
    realtime,
    restaurantId: initialBoard.restaurant.id,
    onChange: () => {
      void load();
    },
    onSignedOut: markSignedOut,
  });

  useEffect(() => {
    skew.current = Date.parse(initialBoard.server_time) - Date.now();
    const timer = window.setInterval(() => {
      setNow(Date.now() + skew.current);
    }, TICK_MS);
    return () => {
      window.clearInterval(timer);
    };
  }, [initialBoard.server_time]);

  const waiting = board.active.some((order) => order.status === 'new');
  useEffect(() => {
    if (!waiting) return;
    const timer = window.setInterval(chime, REMINDER_MS);
    return () => {
      window.clearInterval(timer);
    };
  }, [waiting, chime]);

  const move = async (
    order: PlacedOrder,
    to: PlacedOrder['status'],
    cancel?: { reason: string; key: CancelReasonKey },
  ) => {
    setBusy(order.id);
    try {
      const result = await setOrderStatusAction({
        orderId: order.id,
        from: order.status,
        to,
        reason: cancel?.reason,
      });
      if (result.ok) {
        setBoard((current) => withOrder(current, result.order));
        setCancelling(null);
        track('order_status_changed', {
          restaurant: board.restaurant.slug,
          to,
          ...(cancel === undefined ? {} : { reason: cancel.key }),
        });
      } else if (result.error === 'signed_out') {
        setSignedOut(true);
      } else if (result.error === 'changed' || result.error === 'not_allowed') {
        if (result.error === 'changed' && 'order' in result && result.order !== undefined) {
          setBoard((current) => withOrder(current, result.order as PlacedOrder));
        }
        setCancelling(null);
        toast({ title: tStaff('ordersScreen.errors.changed'), tone: 'info' });
      } else if (result.error === 'not_found') {
        setCancelling(null);
        toast({ title: tStaff('ordersScreen.errors.notFound'), tone: 'info' });
      } else {
        toast({ title: tStaff('ordersScreen.errors.failed'), tone: 'danger' });
      }
    } catch {
      toast({ title: tStaff('ordersScreen.errors.failed'), tone: 'danger' });
    } finally {
      setBusy(null);
      void load();
    }
  };

  /** Shows what went wrong with a group; the board is read again in any case. */
  const groupRefused = (error: string) => {
    if (error === 'signed_out') setSignedOut(true);
    else if (error === 'changed') {
      toast({ title: tStaff('ordersScreen.groups.errors.changed'), tone: 'info' });
    } else if (error === 'not_found' || error === 'member_not_found') {
      toast({ title: tStaff('ordersScreen.groups.errors.notFound'), tone: 'info' });
    } else {
      toast({ title: tStaff('ordersScreen.errors.failed'), tone: 'danger' });
    }
  };

  const setPaid = async (group: BoardGroup, memberId: string, cents: number | null) => {
    const tick: Tick = { groupId: group.id, memberId, cents };
    setTicks((current) => [...current, tick]);
    try {
      const result = await setGroupMemberPaidAction(tick);
      if ('group' in result) setBoard((current) => withGroup(current, result.group));
      if (result.ok) {
        track('group_paid', { restaurant: board.restaurant.slug, paid: cents !== null });
      } else {
        groupRefused(result.error);
      }
    } catch {
      groupRefused('unavailable');
    } finally {
      setTicks((current) => current.filter((item) => item !== tick));
      void load();
    }
  };

  const closeGroup = async (group: BoardGroup) => {
    setBusy(group.id);
    try {
      const result = await closeGroupAction(group.id);
      if (result.ok) {
        setBoard((current) => ({
          ...current,
          groups: current.groups.filter((item) => item.id !== group.id),
        }));
        track('group_closed', {
          restaurant: board.restaurant.slug,
          paid: groupLeftCents(group) === 0,
        });
      } else {
        groupRefused(result.error);
      }
    } catch {
      groupRefused('unavailable');
    } finally {
      setClosing(null);
      setBusy(null);
      void load();
    }
  };

  const groups = board.groups.map((group) => withTicks(group, ticks));
  const namesByGroup = useMemo(
    () => new Map(board.groups.map((group) => [group.id, guestNames(group.members)])),
    [board.groups],
  );

  if (signedOut) return <ScreenSignedOut />;

  const { restaurant } = board;
  // Wanted, but silent until the first tap on the page: then it is off, whatever was chosen.
  const audible = sound.wanted && sound.ready;
  const status = [
    boardClock(now, restaurant.timezone),
    audible ? tStaff('ordersScreen.soundOn') : tStaff('ordersScreen.soundOff'),
  ].join(' · ');
  const orders = tab === 'active' ? board.active : tab === 'done' ? board.done : [];
  const count = tab === 'groups' ? groups.length : orders.length;

  return (
    <ThemeScope
      theme={restaurant.theme?.colors ?? defaultTheme}
      className="flex min-h-dvh flex-col bg-bg"
    >
      <SegmentedTabs
        value={tab}
        onValueChange={(value) => {
          setTab(value as Tab);
        }}
        className="flex flex-1 flex-col"
      >
        <header className="bg-header-bg text-on-header">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3 px-screen py-3">
            {/* Wide enough to read before the tabs move to a row of their own. */}
            <div className="flex min-w-0 grow basis-64 items-center gap-3">
              {logo === null ? (
                <span
                  aria-hidden="true"
                  className="flex size-11 shrink-0 items-center justify-center rounded-logo bg-surface font-heading text-h3 text-ink"
                >
                  {restaurant.name.charAt(0)}
                </span>
              ) : (
                <PhotoTile src={logo} className="size-11 shrink-0 rounded-logo bg-surface" />
              )}
              <div className="flex min-w-0 flex-col">
                <h1 className="truncate font-heading text-h3">
                  {tStaff('ordersScreen.title', { restaurant: restaurant.name })}
                </h1>
                <p className="text-caption tabular-nums">{status}</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 max-md:w-full max-md:justify-between">
              <Link
                href={redeemHref}
                prefetch={false}
                className="inline-flex min-h-touch max-w-full shrink-0 items-center gap-2 rounded-pill px-4 text-small font-semibold ring-on-header-soft transition-colors duration-(--abar-duration-fast) ease-move hover:bg-on-header/10 focus-visible:focus-ring"
              >
                <Gift aria-hidden="true" className="size-5" />
                {tStaff('redeem.open')}
              </Link>
              {/* On a phone the three tabs take a row of their own, under the two buttons. */}
              <SegmentedTabsList
                label={tStaff('ordersScreen.tabs.label')}
                tone="header"
                className="max-md:order-last max-md:flex max-md:w-full max-md:gap-0"
              >
                <SegmentedTab value="active" tone="header" className={TAB_ON_PHONE}>
                  {tStaff('ordersScreen.tabs.active', { count: board.active.length })}
                </SegmentedTab>
                <SegmentedTab value="groups" tone="header" className={TAB_ON_PHONE}>
                  {tStaff('ordersScreen.tabs.groups', { count: board.groups.length })}
                </SegmentedTab>
                <SegmentedTab value="done" tone="header" className={TAB_ON_PHONE}>
                  {tStaff('ordersScreen.tabs.done', { count: board.done_count })}
                </SegmentedTab>
              </SegmentedTabsList>
              <IconButton
                label={
                  audible ? tStaff('ordersScreen.turnSoundOff') : tStaff('ordersScreen.turnSoundOn')
                }
                icon={audible ? <Volume2 /> : <VolumeOff />}
                onClick={audible ? sound.turnOff : sound.turnOn}
                className="hover:bg-on-header/10"
              />
            </div>
          </div>
        </header>

        <div className="flex flex-col gap-3 px-screen pt-4 empty:hidden">
          {live === 'reconnecting' ? (
            <Banner tone="warning" title={t('connection.reconnecting')} />
          ) : null}
          {sound.wanted && !sound.ready ? (
            <Banner
              tone="info"
              title={tStaff('ordersScreen.soundPrompt')}
              action={
                <Button size="sm" variant="secondary" onClick={sound.turnOn}>
                  {tStaff('ordersScreen.turnSoundOn')}
                </Button>
              }
            />
          ) : null}
        </div>

        <main id="main" data-live={live} className="flex flex-1 flex-col px-screen py-4">
          {TABS.map((value) => (
            <SegmentedTabsContent key={value} value={value} className="flex flex-1 flex-col">
              {tab !== value ? null : count === 0 ? (
                <EmptyState
                  icon={value === 'groups' ? <UsersRound /> : <ClipboardList />}
                  title={tStaff(`ordersScreen.${EMPTY[value]}.title`)}
                  body={tStaff(`ordersScreen.${EMPTY[value]}.body`)}
                  className="my-auto"
                />
              ) : value === 'groups' ? (
                <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {groups.map((group) => (
                    <li key={group.id} className="flex">
                      <GroupBill
                        group={group}
                        currency={restaurant.currency}
                        nowMs={now}
                        busy={busy === group.id}
                        onPaid={(item, memberId, cents) => {
                          void setPaid(item, memberId, cents);
                        }}
                        onClose={(item) => {
                          // Nothing to warn about once everyone has paid and the table is done.
                          if (groupLeftCents(item) === 0) void closeGroup(item);
                          else setClosing(item);
                        }}
                      />
                    </li>
                  ))}
                </ul>
              ) : (
                <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                  {orders.map((order) => (
                    <li key={order.id} className="flex">
                      <OrderTicket
                        order={order}
                        nowMs={now}
                        busy={busy === order.id}
                        onStep={(item, to) => {
                          void move(item, to);
                        }}
                        onCancel={setCancelling}
                        names={order.group ? namesByGroup.get(order.group.id) : undefined}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </SegmentedTabsContent>
          ))}
        </main>

        <footer className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 px-screen pb-4">
          <p className="text-caption text-muted">{tStaff('ordersScreen.footer')}</p>
          <TextButton
            size="touch"
            className="text-muted"
            onClick={() => {
              setLeaving(true);
            }}
          >
            {tStaff('ordersScreen.leave.open')}
          </TextButton>
        </footer>
      </SegmentedTabs>

      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>

      <CancelOrderModal
        order={cancelling}
        busy={cancelling !== null && busy === cancelling.id}
        onClose={() => {
          setCancelling(null);
        }}
        onConfirm={(order, reason, key) => {
          void move(order, 'cancelled', { reason, key });
        }}
      />

      <Modal
        open={closing !== null}
        onOpenChange={(open) => {
          if (!open) setClosing(null);
        }}
        title={
          closing === null
            ? ''
            : tStaff('ordersScreen.groups.closeTitle', { table: ticketTable(closing) })
        }
        description={
          closing === null
            ? undefined
            : tStaff('ordersScreen.groups.closeBody', {
                amount: formatMoney(groupLeftCents(closing), restaurant.currency),
              })
        }
        actions={
          closing === null ? null : (
            <>
              <Button
                variant="secondary"
                disabled={busy === closing.id}
                onClick={() => {
                  setClosing(null);
                }}
              >
                {tStaff('ordersScreen.groups.closeKeep')}
              </Button>
              <Button
                variant="destructive"
                loading={busy === closing.id}
                disabled={busy === closing.id}
                onClick={() => {
                  void closeGroup(closing);
                }}
              >
                {tStaff('ordersScreen.groups.closeConfirm')}
              </Button>
            </>
          )
        }
      />

      <Modal
        open={leaving}
        onOpenChange={setLeaving}
        title={tStaff('ordersScreen.leave.title')}
        description={tStaff('ordersScreen.leave.body')}
        actions={
          <>
            <Button
              variant="secondary"
              onClick={() => {
                setLeaving(false);
              }}
            >
              {tStaff('ordersScreen.leave.keep')}
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                void leaveScreenAction().then(() => {
                  track('orders_screen_left', { restaurant: restaurant.slug });
                  setLeaving(false);
                  setSignedOut(true);
                });
              }}
            >
              {tStaff('ordersScreen.leave.confirm')}
            </Button>
          </>
        }
      />
    </ThemeScope>
  );
}
