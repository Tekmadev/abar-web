/** @vitest-environment node */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { encodeSession } from '@/lib/auth/session';
import { fakeSession } from '@/test/auth-fixture';

import { DEVICE_COOKIE, DEVICE_COOKIE_DAYS } from './device-session';
import { clearDevice, currentDevice, readDevice, writeDevice } from './server';

vi.mock('server-only', () => ({}));

const jar = vi.hoisted(() => ({
  values: new Map<string, string>(),
  set: vi.fn<(name: string, value: string, options: Record<string, unknown>) => void>(),
}));
vi.mock('next/headers', () => ({
  cookies: () =>
    Promise.resolve({
      get: (name: string) => {
        const value = jar.values.get(name);
        return value === undefined ? undefined : { name, value };
      },
      set: jar.set,
    }),
  headers: () => Promise.resolve(new Headers({ host: 'orders.abar.test' })),
}));

const refreshSession = vi.hoisted(() => vi.fn());
vi.mock('@/lib/auth/gotrue', () => ({ refreshSession }));

const NOW_SECONDS = Math.floor(Date.now() / 1000);

beforeEach(() => {
  jar.values.clear();
  jar.set.mockReset();
  refreshSession.mockReset();
});

describe("the Orders screen's own session", () => {
  it('is read from its own cookie, apart from a person’s', async () => {
    expect(await readDevice()).toBeNull();
    const screen = fakeSession({ is_anonymous: true });
    jar.values.set(DEVICE_COOKIE, encodeSession(screen));
    expect(await readDevice()).toEqual(screen);
  });

  it('is kept for 180 days, httpOnly', async () => {
    await writeDevice(fakeSession());
    const [name, , options] = jar.set.mock.calls.at(-1) ?? [];
    expect(name).toBe(DEVICE_COOKIE);
    expect(options).toMatchObject({ httpOnly: true, maxAge: DEVICE_COOKIE_DAYS * 24 * 60 * 60 });
  });

  it('is removed by clearDevice', async () => {
    await clearDevice();
    expect(jar.set).toHaveBeenCalledWith(DEVICE_COOKIE, '', expect.objectContaining({ maxAge: 0 }));
  });

  it('is used as it is while it has time left', async () => {
    const screen = fakeSession({}, NOW_SECONDS + 3600);
    jar.values.set(DEVICE_COOKIE, encodeSession(screen));
    expect(await currentDevice()).toEqual(screen);
    expect(refreshSession).not.toHaveBeenCalled();
  });

  it('is refreshed first when it has less time left than asked for', async () => {
    const screen = fakeSession({}, NOW_SECONDS + 240);
    const fresh = fakeSession({}, NOW_SECONDS + 3600);
    jar.values.set(DEVICE_COOKIE, encodeSession(screen));
    refreshSession.mockResolvedValue({ ok: true, value: fresh });
    expect(await currentDevice(300)).toEqual(fresh);
    expect(refreshSession).toHaveBeenCalledWith(screen.refreshToken);
    expect(jar.set).toHaveBeenCalled();
  });

  it('is forgotten when it can no longer be refreshed', async () => {
    jar.values.set(DEVICE_COOKIE, encodeSession(fakeSession({}, NOW_SECONDS - 10)));
    refreshSession.mockResolvedValue({ ok: false, error: 'session_expired' });
    expect(await currentDevice()).toBeNull();
    expect(jar.set).toHaveBeenCalledWith(DEVICE_COOKIE, '', expect.objectContaining({ maxAge: 0 }));
  });

  it('is kept when Supabase cannot be reached', async () => {
    const screen = fakeSession({}, NOW_SECONDS - 10);
    jar.values.set(DEVICE_COOKIE, encodeSession(screen));
    refreshSession.mockResolvedValue({ ok: false, error: 'unavailable' });
    expect(await currentDevice()).toEqual(screen);
    expect(jar.set).not.toHaveBeenCalled();
  });
});
