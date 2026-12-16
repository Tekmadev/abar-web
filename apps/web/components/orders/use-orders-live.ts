'use client';

import { REALTIME_SUBSCRIBE_STATES, RealtimeClient } from '@supabase/realtime-js';
import { restaurantOrdersTopic } from '@tekmadev/abar-shared/schemas';
import { useEffect, useRef, useState } from 'react';

import { realtimeTokenAction } from '@/lib/orders-screen/actions';
import { REALTIME_TOKEN_MIN_SECONDS } from '@/lib/orders-screen/device-session';

/** `live`: Realtime is joined; `reconnecting`: offline, or Realtime dropped and is retrying. */
export type LiveState = 'connecting' | 'live' | 'reconnecting';

/** Asks for the board again this often anyway, so a missed message is never missed for long. */
export const BOARD_POLL_MS = 30_000;

export interface OrdersLiveOptions {
  /** Supabase's address and publishable key; null where this build has none. */
  realtime: { url: string; key: string } | null;
  restaurantId: string;
  /** Read the board again: an order came in or changed, or the screen is back. */
  onChange: () => void;
  /** The screen's session is gone. */
  onSignedOut: () => void;
}

/**
 * Follows the restaurant's orders live: the private Realtime topic `orders:<restaurant id>`,
 * joined as the screen (its access token comes from a server action, refreshed before it
 * expires). Each message only says "something changed": the board is read again, with the
 * lines and notes the message leaves out. The board is also read every 30 seconds, when the
 * tab shows again and when the network comes back.
 */
export function useOrdersLive({
  realtime,
  restaurantId,
  onChange,
  onSignedOut,
}: OrdersLiveOptions): LiveState {
  const [channel, setChannel] = useState<'connecting' | 'joined' | 'down'>('connecting');
  const [online, setOnline] = useState(true);
  // Strings, so a new object with the same values does not reconnect.
  const url = realtime?.url ?? null;
  const key = realtime?.key ?? null;
  const handlers = useRef({ onChange, onSignedOut });
  useEffect(() => {
    handlers.current = { onChange, onSignedOut };
  }, [onChange, onSignedOut]);

  useEffect(() => {
    const refresh = () => {
      handlers.current.onChange();
    };
    const poll = window.setInterval(refresh, BOARD_POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    const onOnline = () => {
      setOnline(true);
      refresh();
    };
    const onOffline = () => {
      setOnline(false);
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    let client: RealtimeClient | null = null;
    if (url !== null && key !== null) {
      let token: { value: string; expiresAt: number } | null = null;
      const accessToken = async (): Promise<string | null> => {
        const nowSeconds = Date.now() / 1000;
        if (token !== null && token.expiresAt - nowSeconds > REALTIME_TOKEN_MIN_SECONDS) {
          return token.value;
        }
        const result = await realtimeTokenAction();
        if (result.ok) {
          token = { value: result.token, expiresAt: result.expiresAt };
        } else if (result.error === 'signed_out') {
          handlers.current.onSignedOut();
        }
        return token?.value ?? null;
      };
      const live = new RealtimeClient(`${url.replace(/\/+$/, '')}/realtime/v1`, {
        params: { apikey: key },
        accessToken,
      });
      client = live;
      const channel = live.channel(restaurantOrdersTopic(restaurantId), {
        config: { private: true },
      });
      channel.on('broadcast', { event: '*' }, refresh);
      // The token first: a private topic refuses a join without one.
      void live.setAuth().then(() => {
        channel.subscribe((status) => {
          if (status === REALTIME_SUBSCRIBE_STATES.SUBSCRIBED) {
            setChannel('joined');
            // Joined, or back after a drop: catch up on what changed meanwhile.
            refresh();
          } else {
            setChannel('down');
          }
        });
      });
    }

    return () => {
      window.clearInterval(poll);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      if (client !== null) {
        const ending = client;
        void ending.removeAllChannels().then(() => ending.disconnect());
      }
    };
  }, [url, key, restaurantId]);

  if (!online || channel === 'down') return 'reconnecting';
  return channel === 'joined' ? 'live' : 'connecting';
}
