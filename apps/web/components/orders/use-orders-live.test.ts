import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BOARD_POLL_MS, type OrdersLiveOptions, useOrdersLive } from './use-orders-live';

type Status = 'SUBSCRIBED' | 'TIMED_OUT' | 'CHANNEL_ERROR' | 'CLOSED';

/** A stand-in for realtime-js: records what the hook asks of it. */
const realtime = vi.hoisted(() => ({
  clients: [] as {
    url: string;
    options: { params: { apikey: string }; accessToken: () => Promise<string | null> };
    topic: string | null;
    channelConfig: unknown;
    broadcast: (() => void) | null;
    status: ((status: Status) => void) | null;
    removed: boolean;
    disconnected: boolean;
  }[],
}));
vi.mock('@supabase/realtime-js', () => {
  class RealtimeClient {
    private readonly record;
    constructor(url: string, options: (typeof realtime.clients)[number]['options']) {
      this.record = {
        url,
        options,
        topic: null as string | null,
        channelConfig: null as unknown,
        broadcast: null as (() => void) | null,
        status: null as ((status: Status) => void) | null,
        removed: false,
        disconnected: false,
      };
      realtime.clients.push(this.record);
    }
    channel(topic: string, config: unknown) {
      const record = this.record;
      record.topic = topic;
      record.channelConfig = config;
      const channel = {
        on: (_type: string, _filter: unknown, callback: () => void) => {
          record.broadcast = callback;
          return channel;
        },
        subscribe: (callback: (status: Status) => void) => {
          record.status = callback;
          return channel;
        },
      };
      return channel;
    }
    setAuth() {
      return Promise.resolve();
    }
    removeAllChannels() {
      this.record.removed = true;
      return Promise.resolve([]);
    }
    disconnect() {
      this.record.disconnected = true;
    }
  }
  return {
    RealtimeClient,
    REALTIME_SUBSCRIBE_STATES: {
      SUBSCRIBED: 'SUBSCRIBED',
      TIMED_OUT: 'TIMED_OUT',
      CLOSED: 'CLOSED',
      CHANNEL_ERROR: 'CHANNEL_ERROR',
    },
  };
});

const realtimeTokenAction = vi.hoisted(() => vi.fn());
vi.mock('@/lib/orders-screen/actions', () => ({ realtimeTokenAction }));

const RESTAURANT = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';

function renderLive(overrides: Partial<OrdersLiveOptions> = {}) {
  const onChange = vi.fn();
  const onSignedOut = vi.fn();
  const view = renderHook(() =>
    useOrdersLive({
      realtime: { url: 'https://example.supabase.co/', key: 'sb_publishable_test' },
      restaurantId: RESTAURANT,
      onChange,
      onSignedOut,
      ...overrides,
    }),
  );
  return { ...view, onChange, onSignedOut };
}

const client = () => {
  const last = realtime.clients.at(-1);
  if (last === undefined) throw new Error('No Realtime client was made.');
  return last;
};

beforeEach(() => {
  realtime.clients.length = 0;
  realtimeTokenAction.mockResolvedValue({
    ok: true,
    token: 'screen-token',
    expiresAt: Math.floor(Date.now() / 1000) + 3600,
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("the Orders screen's live link", () => {
  it('joins the restaurant’s private topic with the publishable key', async () => {
    const { result } = renderLive();
    await act(() => Promise.resolve());
    expect(client()).toMatchObject({
      url: 'https://example.supabase.co/realtime/v1',
      topic: `orders:${RESTAURANT}`,
      channelConfig: { config: { private: true } },
    });
    expect(client().options.params.apikey).toBe('sb_publishable_test');
    expect(result.current).toBe('connecting');
  });

  it('is live once joined, and catches up then', async () => {
    const { result, onChange } = renderLive();
    await act(() => Promise.resolve());
    act(() => {
      client().status?.('SUBSCRIBED');
    });
    expect(result.current).toBe('live');
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('reads the board again on every message', async () => {
    const { onChange } = renderLive();
    await act(() => Promise.resolve());
    client().broadcast?.();
    client().broadcast?.();
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it('says it is reconnecting when the link drops, and live again when it is back', async () => {
    const { result } = renderLive();
    await act(() => Promise.resolve());
    act(() => {
      client().status?.('CHANNEL_ERROR');
    });
    expect(result.current).toBe('reconnecting');
    act(() => {
      client().status?.('SUBSCRIBED');
    });
    expect(result.current).toBe('live');
  });

  it('says it is reconnecting while the browser is offline, and catches up after', async () => {
    const { result, onChange } = renderLive({ realtime: null });
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    expect(result.current).toBe('reconnecting');
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    expect(result.current).toBe('connecting');
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('reads the board every 30 seconds anyway', () => {
    vi.useFakeTimers();
    const { onChange } = renderLive({ realtime: null });
    vi.advanceTimersByTime(BOARD_POLL_MS * 2);
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it('asks the server for the screen’s token, and keeps it while it is good', async () => {
    renderLive();
    await act(() => Promise.resolve());
    await expect(client().options.accessToken()).resolves.toBe('screen-token');
    await expect(client().options.accessToken()).resolves.toBe('screen-token');
    expect(realtimeTokenAction).toHaveBeenCalledTimes(1);
  });

  it('asks again for a token about to expire', async () => {
    realtimeTokenAction.mockResolvedValue({
      ok: true,
      token: 'short-token',
      expiresAt: Math.floor(Date.now() / 1000) + 60,
    });
    renderLive();
    await act(() => Promise.resolve());
    await client().options.accessToken();
    await client().options.accessToken();
    expect(realtimeTokenAction).toHaveBeenCalledTimes(2);
  });

  it('tells the board when the screen was signed out', async () => {
    realtimeTokenAction.mockResolvedValue({ ok: false, error: 'signed_out' });
    const { onSignedOut } = renderLive();
    await act(() => Promise.resolve());
    await expect(client().options.accessToken()).resolves.toBeNull();
    expect(onSignedOut).toHaveBeenCalled();
  });

  it('leaves and disconnects when the board goes away', async () => {
    const { unmount } = renderLive();
    await act(() => Promise.resolve());
    unmount();
    await act(() => Promise.resolve());
    expect(client()).toMatchObject({ removed: true, disconnected: true });
  });
});
