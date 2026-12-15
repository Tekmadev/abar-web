/** @vitest-environment node */
import { describe, expect, it } from 'vitest';

import { createWindowLimiter } from '@/lib/rate-limit';

import { enterTeamAccess, type EnterTeamAccessDeps, TEAM_ACCESS_LIMITS } from './enter';
import { TEAM_ACCESS_FIELD } from './state';
import { type TeamAccessConfig, verifyTeamAccess } from './token';

const config: TeamAccessConfig = { code: 'example-team-code', secret: 'x'.repeat(32) };
const NOW = Date.parse('2026-12-15T16:00:00.000Z');
const MINUTE = 60_000;

function form(code?: string | Blob): FormData {
  const data = new FormData();
  if (code !== undefined) data.set(TEAM_ACCESS_FIELD, code);
  return data;
}

function deps(overrides: Partial<EnterTeamAccessDeps> = {}): EnterTeamAccessDeps {
  return {
    config,
    ip: '203.0.113.7',
    limiter: createWindowLimiter(TEAM_ACCESS_LIMITS),
    now: NOW,
    ...overrides,
  };
}

describe('enterTeamAccess', () => {
  it('gives a cookie for the right code', () => {
    const result = enterTeamAccess(form('example-team-code'), deps());
    expect(result.status).toBe('granted');
    if (result.status !== 'granted') return;
    expect(verifyTeamAccess(result.cookie, config, NOW)).toBeDefined();
  });

  it('says wrong for any other code', () => {
    expect(enterTeamAccess(form('not-the-code'), deps())).toEqual({ status: 'wrong' });
  });

  it('says empty for an empty or missing field, without counting a try', () => {
    const limiter = createWindowLimiter({ perKey: { max: 1, windowMs: MINUTE }, instance: [] });
    expect(enterTeamAccess(form('   '), deps({ limiter }))).toEqual({ status: 'empty' });
    expect(enterTeamAccess(form(), deps({ limiter }))).toEqual({ status: 'empty' });
    expect(enterTeamAccess(form(new Blob(['x'])), deps({ limiter }))).toEqual({ status: 'empty' });
    expect(enterTeamAccess(form('example-team-code'), deps({ limiter })).status).toBe('granted');
  });

  it('is off without a code and a secret, and checks nothing', () => {
    expect(enterTeamAccess(form('example-team-code'), deps({ config: undefined }))).toEqual({
      status: 'off',
    });
  });

  it('reads no more of the field than a code can be', () => {
    const long = `example-team-code${' '.repeat(183)}tail`;
    expect(long.length).toBeGreaterThan(200);
    // The first 200 characters are the code and spaces, which are trimmed.
    expect(enterTeamAccess(form(long), deps()).status).toBe('granted');
  });

  it('allows five tries per address in fifteen minutes, then checks no code at all', () => {
    const shared = deps();
    for (let i = 0; i < 5; i += 1) {
      expect(enterTeamAccess(form(`guess-${String(i)}`), { ...shared, now: NOW + i })).toEqual({
        status: 'wrong',
      });
    }
    // Even the right code is refused while the address is limited.
    expect(enterTeamAccess(form('example-team-code'), { ...shared, now: NOW + 5 })).toEqual({
      status: 'rate_limited',
    });
    // Another address still has its tries.
    expect(
      enterTeamAccess(form('example-team-code'), { ...shared, ip: '198.51.100.4', now: NOW + 6 })
        .status,
    ).toBe('granted');
    // Fifteen minutes after the first try, the address may try again.
    expect(
      enterTeamAccess(form('example-team-code'), { ...shared, now: NOW + 15 * MINUTE }).status,
    ).toBe('granted');
  });

  it('allows sixty tries an hour on one server, from any address or none', () => {
    const shared = deps({ ip: undefined });
    for (let i = 0; i < 60; i += 1) {
      expect(enterTeamAccess(form('nope'), { ...shared, now: NOW + i }).status).toBe('wrong');
    }
    expect(enterTeamAccess(form('example-team-code'), { ...shared, now: NOW + 60 })).toEqual({
      status: 'rate_limited',
    });
    expect(
      enterTeamAccess(form('example-team-code'), { ...shared, ip: '198.51.100.4', now: NOW + 61 }),
    ).toEqual({ status: 'rate_limited' });
    expect(
      enterTeamAccess(form('example-team-code'), { ...shared, now: NOW + 60 * MINUTE }).status,
    ).toBe('granted');
  });
});
