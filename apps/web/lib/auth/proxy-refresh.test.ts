/** @vitest-environment node */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { fakeSession } from '@/test/auth-fixture';

import type { AuthResult } from './gotrue';
import { sessionCookieChange } from './proxy-refresh';
import { decodeSession, encodeSession, type Session } from './session';

const refreshSession = vi.hoisted(() => vi.fn<(token: string) => Promise<AuthResult<Session>>>());
vi.mock('./gotrue', () => ({ refreshSession }));

const now = Date.UTC(2026, 11, 15, 12);
const fresh = fakeSession({}, now / 1000 + 3600);
const stale = fakeSession({}, now / 1000 + 30);

beforeEach(() => {
  refreshSession.mockReset();
});

describe("the proxy's session refresh", () => {
  it('leaves no session and a fresh one alone', async () => {
    await expect(sessionCookieChange(undefined, now)).resolves.toEqual({ kind: 'keep' });
    await expect(sessionCookieChange(encodeSession(fresh), now)).resolves.toEqual({ kind: 'keep' });
    expect(refreshSession).not.toHaveBeenCalled();
  });

  it('removes a cookie that is not a session', async () => {
    await expect(sessionCookieChange('garbage', now)).resolves.toEqual({ kind: 'clear' });
  });

  it('refreshes one about to expire', async () => {
    const next = fakeSession({}, now / 1000 + 3600);
    refreshSession.mockResolvedValue({ ok: true, value: next });
    const change = await sessionCookieChange(encodeSession(stale), now);
    expect(refreshSession).toHaveBeenCalledWith(stale.refreshToken);
    expect(change.kind).toBe('set');
    expect(change.kind === 'set' ? decodeSession(change.value) : null).toEqual(next);
  });

  it('removes one Supabase ended, and keeps one when Supabase is down', async () => {
    refreshSession.mockResolvedValue({ ok: false, error: 'session_expired' });
    await expect(sessionCookieChange(encodeSession(stale), now)).resolves.toEqual({
      kind: 'clear',
    });
    refreshSession.mockResolvedValue({ ok: false, error: 'unavailable' });
    await expect(sessionCookieChange(encodeSession(stale), now)).resolves.toEqual({ kind: 'keep' });
  });
});
