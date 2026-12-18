/** @vitest-environment node */
import { existsSync, readFileSync } from 'node:fs';

import { describe, expect, it, vi } from 'vitest';

import { KEEP_ALIVE_PATH } from '@/lib/routing/prelaunch';

import {
  isCronAuthorized,
  keepAlive,
  KeepAliveConfigError,
  type KeepAliveDeps,
} from './keep-alive';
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
    chatUpkeep: () => Promise.resolve(),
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

describe('isCronAuthorized', () => {
  it('accepts exactly "Bearer <CRON_SECRET>"', () => {
    expect(isCronAuthorized(AUTH, SECRET)).toBe(true);
  });

  it.each([
    ['no header', null],
    ['an empty header', ''],
    ['the secret without Bearer', SECRET],
    ['another scheme', `Basic ${SECRET}`],
    ['a lowercase scheme', `bearer ${SECRET}`],
    ['a wrong secret of the same length', `Bearer ${'y'.repeat(SECRET.length)}`],
    ['the secret cut short', AUTH.slice(0, -1)],
    ['the secret with more after it', `${AUTH}x`],
    ['a trailing space', `${AUTH} `],
  ])('refuses %s', (_name, header) => {
    expect(isCronAuthorized(header, SECRET)).toBe(false);
  });
});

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

describe('the Vercel cron job', () => {
  const vercel = JSON.parse(
    readFileSync(new URL('../../vercel.json', import.meta.url), 'utf8'),
  ) as { crons?: { path: string; schedule: string }[] };

  it('calls the keep-alive route, which exists', () => {
    expect(vercel.crons?.map(({ path }) => path)).toEqual([KEEP_ALIVE_PATH]);
    expect(existsSync(new URL(`../../app${KEEP_ALIVE_PATH}/route.ts`, import.meta.url))).toBe(true);
  });

  it('runs once a day, the most the Hobby plan allows', () => {
    const [minute, hour, ...rest] = vercel.crons?.[0]?.schedule.split(' ') ?? [];
    expect(minute).toMatch(/^\d{1,2}$/);
    expect(hour).toMatch(/^\d{1,2}$/);
    expect(rest).toEqual(['*', '*', '*']);
  });
});
