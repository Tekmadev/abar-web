/** @vitest-environment node */
import { existsSync, readFileSync } from 'node:fs';

import { describe, expect, it, vi } from 'vitest';

import { KEEP_ALIVE_PATH, REMINDERS_PATH } from '@/lib/routing/prelaunch';

import { keepAlive, KeepAliveConfigError, type KeepAliveDeps } from './keep-alive';
import { LeadStoreError } from './store';

// A fictional, obviously fake secret.
const SECRET = 'fake-cron-secret-'.padEnd(40, 'x');
const AUTH = `Bearer ${SECRET}`;

function deps(overrides: Partial<KeepAliveDeps> = {}) {
  const keepAliveQuery = vi.fn(() => Promise.resolve(2));
  const reportError = vi.fn(() => Promise.resolve());
  const all: KeepAliveDeps = {
    enabled: true,
    cronSecret: SECRET,
    store: { keepAlive: keepAliveQuery },
    upkeep: () => Promise.resolve(),
    reportError,
    ...overrides,
  };
  return { deps: all, keepAliveQuery, reportError };
}

async function read(response: Response) {
  return {
    status: response.status,
    body: (await response.json()) as unknown,
    cache: response.headers.get('Cache-Control'),
  };
}

describe('keepAlive', () => {
  it('does nothing and answers 404 while the form is switched off', async () => {
    const {
      deps: d,
      keepAliveQuery,
      reportError,
    } = deps({ enabled: false, cronSecret: undefined });
    expect(await read(await keepAlive(AUTH, d))).toEqual({
      status: 404,
      body: { status: 'not_found' },
      cache: 'no-store',
    });
    expect(keepAliveQuery).not.toHaveBeenCalled();
    expect(reportError).not.toHaveBeenCalled();
  });

  it.each([
    ['no Authorization header', null],
    ['a wrong secret', `Bearer ${'y'.repeat(SECRET.length)}`],
  ])('answers 401 to %s, without touching the database', async (_name, header) => {
    const { deps: d, keepAliveQuery, reportError } = deps();
    expect(await read(await keepAlive(header, d))).toEqual({
      status: 401,
      body: { status: 'unauthorized' },
      cache: 'no-store',
    });
    expect(keepAliveQuery).not.toHaveBeenCalled();
    expect(reportError).not.toHaveBeenCalled();
  });

  it('refuses every call, and reports it, when CRON_SECRET is missing at runtime', async () => {
    const { deps: d, keepAliveQuery, reportError } = deps({ cronSecret: undefined });
    for (const header of [null, 'Bearer ', 'Bearer undefined']) {
      expect((await keepAlive(header, d)).status).toBe(401);
    }
    expect(keepAliveQuery).not.toHaveBeenCalled();
    expect(reportError).toHaveBeenCalledWith(expect.any(KeepAliveConfigError));
  });

  it('runs one query and answers 200, without saying how many leads there are', async () => {
    const { deps: d, keepAliveQuery, reportError } = deps();
    expect(await read(await keepAlive(AUTH, d))).toEqual({
      status: 200,
      body: { status: 'ok' },
      cache: 'no-store',
    });
    expect(keepAliveQuery).toHaveBeenCalledOnce();
    expect(reportError).not.toHaveBeenCalled();
  });

  it('answers 503 and reports it when the database cannot be reached', async () => {
    const failure = new LeadStoreError('lead_keep_alive answered 540', { unavailable: true });
    const { deps: d, reportError } = deps({
      store: { keepAlive: () => Promise.reject(failure) },
    });
    expect(await read(await keepAlive(AUTH, d))).toEqual({
      status: 503,
      body: { status: 'unavailable' },
      cache: 'no-store',
    });
    expect(reportError).toHaveBeenCalledExactlyOnceWith(failure);
  });

  it('answers 500 and reports any other failure', async () => {
    const failure = new LeadStoreError('lead_keep_alive answered 404 (PGRST202)');
    const { deps: d, reportError } = deps({
      store: { keepAlive: () => Promise.reject(failure) },
    });
    expect(await read(await keepAlive(AUTH, d))).toEqual({
      status: 500,
      body: { status: 'error' },
      cache: 'no-store',
    });
    expect(reportError).toHaveBeenCalledExactlyOnceWith(failure);
  });

  it('answers 500 and reports missing Supabase settings, only to an authorized call', async () => {
    const { deps: d, reportError } = deps({ store: undefined });
    expect((await keepAlive(null, d)).status).toBe(401);
    expect(reportError).not.toHaveBeenCalled();
    expect((await keepAlive(AUTH, d)).status).toBe(500);
    expect(reportError).toHaveBeenCalledWith(expect.any(KeepAliveConfigError));
  });
});

describe('the Vercel cron jobs', () => {
  const vercel = JSON.parse(
    readFileSync(new URL('../../vercel.json', import.meta.url), 'utf8'),
  ) as { crons: { path: string; schedule: string }[] };

  it('call the daily jobs, which exist', () => {
    expect(vercel.crons.map(({ path }) => path)).toEqual([KEEP_ALIVE_PATH, REMINDERS_PATH]);
    for (const { path } of vercel.crons) {
      expect(existsSync(new URL(`../../app${path}/route.ts`, import.meta.url))).toBe(true);
    }
  });

  it('run once a day, the most the Hobby plan allows', () => {
    for (const { schedule } of vercel.crons) {
      const [minute, hour, ...rest] = schedule.split(' ');
      expect(minute).toMatch(/^\d{1,2}$/);
      expect(hour).toMatch(/^\d{1,2}$/);
      expect(rest).toEqual(['*', '*', '*']);
    }
  });

  it('remind guests in the daytime all over Canada, whenever in its hour Vercel calls', () => {
    const [minute, hour] = vercel.crons[1]?.schedule.split(' ').map(Number) ?? [];
    for (const day of ['2027-01-15', '2027-07-15']) {
      const start = Date.parse(`${day}T00:00:00Z`) + ((hour ?? 0) * 60 + (minute ?? 0)) * 60_000;
      for (const timeZone of ['America/St_Johns', 'America/Toronto', 'America/Vancouver']) {
        for (const at of [start, start + 59 * 60_000]) {
          const local = new Intl.DateTimeFormat('en-CA', {
            hour: 'numeric',
            hourCycle: 'h23',
            timeZone,
          }).format(at);
          expect(Number(local)).toBeGreaterThanOrEqual(9);
          expect(Number(local)).toBeLessThan(16);
        }
      }
    }
  });
});
