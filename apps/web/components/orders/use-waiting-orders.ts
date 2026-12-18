'use client';

import type { OrdersBoard } from '@tekmadev/abar-shared/schemas';
import { useCallback, useEffect, useRef, useState } from 'react';

import { loadBoardAction } from '@/lib/orders-screen/actions';

import { useOneAtATime } from './use-one-at-a-time';
import { type OrdersLiveOptions, useOrdersLive } from './use-orders-live';

/** While an order waits as New, the chime plays again this often. */
export const REMINDER_MS = 60_000;

const isNew = (order: OrdersBoard['active'][number]) => order.status === 'new';

/**
 * How many orders wait to be accepted while the Orders screen shows something else, such as
 * redeeming a reward. A new one chimes, and chimes again every minute until someone accepts it,
 * as on the board itself.
 */
export function useWaitingOrders({
  realtime,
  restaurantId,
  onNew,
  onSignedOut,
}: Pick<OrdersLiveOptions, 'realtime' | 'restaurantId' | 'onSignedOut'> & {
  /** An order came in, or one still waits. Keep it stable. */
  onNew: () => void;
}): number {
  const [waiting, setWaiting] = useState(0);
  const seen = useRef<Set<string> | null>(null);
  const read = useCallback(async () => {
    const result = await loadBoardAction();
    if (!result.ok) {
      if (result.error === 'signed_out') onSignedOut();
      return;
    }
    const fresh = result.board.active.filter(isNew).map((order) => order.id);
    // The ones already waiting when the page opened have chimed on the board.
    if (seen.current !== null && fresh.some((id) => !seen.current?.has(id))) onNew();
    seen.current = new Set([...(seen.current ?? []), ...fresh]);
    setWaiting(fresh.length);
  }, [onNew, onSignedOut]);
  const load = useOneAtATime(read);

  useOrdersLive({ realtime, restaurantId, onChange: () => void load(), onSignedOut });
  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (waiting === 0) return;
    const timer = window.setInterval(onNew, REMINDER_MS);
    return () => {
      window.clearInterval(timer);
    };
  }, [waiting, onNew]);

  return waiting;
}
