'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef } from 'react';

import { track } from '@/lib/analytics/client';

/** How often the order page asks for news while it is on screen (Q67). */
export const ORDER_POLL_MS = 5000;

/**
 * Keeps the order page (A7) current: while the order is still in progress and the page is on
 * screen and online, it asks the server for the page again every few seconds, and at once when
 * the diner comes back to it. The status line below announces each change. Also counts the visit.
 */
export function OrderLive({
  restaurant,
  status,
  fresh,
  live,
  claimed,
  gift,
  points,
}: {
  restaurant: string;
  status: string;
  fresh: boolean;
  /** False once the order is served or cancelled: nothing more will change. */
  live: boolean;
  /** Right after claiming what the order gives (`order_perks_claimed`). */
  claimed: boolean;
  /** What the page says about its gift and its points when it opens, or `none`. */
  gift: string;
  points: string;
}) {
  const router = useRouter();

  const viewed = useRef(false);
  useEffect(() => {
    if (viewed.current) return;
    viewed.current = true;
    track('order_viewed', { restaurant, status, fresh, gift, points });
    if (claimed) track('order_perks_claimed', { restaurant, gift, points });
  }, [restaurant, status, fresh, claimed, gift, points]);

  useEffect(() => {
    if (!live) return;
    const onScreen = () => document.visibilityState === 'visible' && navigator.onLine;
    const ask = () => {
      if (onScreen()) router.refresh();
    };
    const timer = window.setInterval(ask, ORDER_POLL_MS);
    document.addEventListener('visibilitychange', ask);
    window.addEventListener('online', ask);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', ask);
      window.removeEventListener('online', ask);
    };
  }, [live, router]);

  return null;
}
