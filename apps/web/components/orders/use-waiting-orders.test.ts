import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { fakeOrder } from '@/test/order-fixture';
import { fakeBoard } from '@/test/orders-board-fixture';

import type { OrdersLiveOptions } from './use-orders-live';
import { REMINDER_MS, useWaitingOrders } from './use-waiting-orders';

const loadBoardAction = vi.hoisted(() => vi.fn());
vi.mock('@/lib/orders-screen/actions', () => ({ loadBoardAction }));
const live = vi.hoisted(() => ({ options: null as OrdersLiveOptions | null }));
vi.mock('./use-orders-live', () => ({
  useOrdersLive: (options: OrdersLiveOptions) => {
    live.options = options;
    return 'live';
  },
}));

const first = fakeOrder({ id: '11111111-1111-4111-8111-111111111111', status: 'new' });
const second = fakeOrder({ id: '22222222-2222-4222-8222-222222222222', status: 'new' });
const board = (active: ReturnType<typeof fakeOrder>[]) => ({
  ok: true,
  board: fakeBoard({ active }),
});
const onNew = vi.fn();
const onSignedOut = vi.fn();
const start = () =>
  renderHook(() => useWaitingOrders({ realtime: null, restaurantId: 'bella', onNew, onSignedOut }));
const changed = async () => {
  await act(async () => {
    live.options?.onChange();
    await Promise.resolve();
  });
};

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
});
afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe('useWaitingOrders', () => {
  it('counts new orders, and chimes only for one that came in since', async () => {
    loadBoardAction.mockResolvedValue(
      board([first, fakeOrder({ id: '33333333-3333-4333-8333-333333333333', status: 'ready' })]),
    );
    const { result } = start();
    await waitFor(() => {
      expect(result.current).toBe(1);
    });
    expect(onNew).not.toHaveBeenCalled();

    loadBoardAction.mockResolvedValue(board([first, second]));
    await changed();
    await waitFor(() => {
      expect(result.current).toBe(2);
    });
    expect(onNew).toHaveBeenCalledOnce();
  });

  it('chimes again every minute until someone accepts', async () => {
    loadBoardAction.mockResolvedValue(board([first]));
    const { result } = start();
    await waitFor(() => {
      expect(result.current).toBe(1);
    });
    act(() => {
      vi.advanceTimersByTime(REMINDER_MS * 2);
    });
    expect(onNew).toHaveBeenCalledTimes(2);

    loadBoardAction.mockResolvedValue(board([]));
    await changed();
    await waitFor(() => {
      expect(result.current).toBe(0);
    });
    act(() => {
      vi.advanceTimersByTime(REMINDER_MS * 2);
    });
    expect(onNew).toHaveBeenCalledTimes(2);
  });

  it('says when the screen is signed out, and keeps the count when offline', async () => {
    loadBoardAction.mockResolvedValue(board([first]));
    const { result } = start();
    await waitFor(() => {
      expect(result.current).toBe(1);
    });
    loadBoardAction.mockRejectedValueOnce(new Error('offline'));
    await changed();
    expect(result.current).toBe(1);
    expect(onSignedOut).not.toHaveBeenCalled();
    loadBoardAction.mockResolvedValue({ ok: false, error: 'signed_out' });
    await changed();
    await waitFor(() => {
      expect(onSignedOut).toHaveBeenCalledOnce();
    });
  });
});
