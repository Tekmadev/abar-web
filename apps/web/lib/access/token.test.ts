/** @vitest-environment node */
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { TEAM_ACCESS_DAYS } from './state';
import {
  newTeamAccess,
  signTeamAccess,
  teamAccessCodeMatches,
  type TeamAccessConfig,
  teamAccessCookieOptions,
  verifyTeamAccess,
} from './token';

// Fictional values: never a real code or secret in this public repo.
const config: TeamAccessConfig = { code: 'example-team-code', secret: 'x'.repeat(32) };
const NOW = Date.parse('2026-12-15T16:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;
const nowSeconds = Math.floor(NOW / 1000);

describe('teamAccessCodeMatches', () => {
  it('accepts the code, with spaces at either end', () => {
    expect(teamAccessCodeMatches('example-team-code', config)).toBe(true);
    expect(teamAccessCodeMatches('  example-team-code\n', config)).toBe(true);
  });

  it('refuses anything else, case included', () => {
    for (const input of ['', 'example-team-cod', 'Example-team-code', 'example-team-code!']) {
      expect(teamAccessCodeMatches(input, config)).toBe(false);
    }
    fc.assert(
      fc.property(fc.string(), (input) => {
        fc.pre(input.trim() !== config.code);
        return !teamAccessCodeMatches(input, config);
      }),
    );
  });
});

describe('team access cookie', () => {
  it('lasts the set number of days from now', () => {
    expect(TEAM_ACCESS_DAYS).toBe(30);
    const value = newTeamAccess(config, NOW);
    expect(value).toMatch(/^v1\.\d+\.[A-Za-z0-9_-]{43}$/);
    expect(verifyTeamAccess(value, config, NOW)).toBe(nowSeconds + 30 * 24 * 60 * 60);
  });

  it('holds nothing but the version, the expiry and the signature', () => {
    const value = newTeamAccess(config, NOW);
    expect(value).not.toContain(config.code);
    expect(value.split('.')).toHaveLength(3);
  });

  it('works until it expires, and not after', () => {
    const value = newTeamAccess(config, NOW);
    expect(verifyTeamAccess(value, config, NOW + 30 * DAY - 1000)).toBeDefined();
    expect(verifyTeamAccess(value, config, NOW + 30 * DAY)).toBeUndefined();
  });

  it('stops working when the code or the secret changes', () => {
    const value = newTeamAccess(config, NOW);
    expect(verifyTeamAccess(value, { ...config, code: 'another-team-code' }, NOW)).toBeUndefined();
    expect(verifyTeamAccess(value, { ...config, secret: 'y'.repeat(32) }, NOW)).toBeUndefined();
  });

  it('refuses a changed expiry or signature', () => {
    const [version, expiry, signature = ''] = newTeamAccess(config, NOW).split('.');
    const later = String(Number(expiry) + 1);
    expect(
      verifyTeamAccess(`${String(version)}.${later}.${signature}`, config, NOW),
    ).toBeUndefined();
    // The first character: the last one of a 32-byte signature also carries two unused bits.
    const flipped = `${signature.startsWith('A') ? 'Q' : 'A'}${signature.slice(1)}`;
    expect(
      verifyTeamAccess(`${String(version)}.${String(expiry)}.${flipped}`, config, NOW),
    ).toBeUndefined();
  });

  it('refuses a cookie that ends further ahead than any this code makes', () => {
    const tooFar = nowSeconds + 32 * 24 * 60 * 60;
    expect(verifyTeamAccess(signTeamAccess(config, tooFar), config, NOW)).toBeUndefined();
    const justInside = nowSeconds + 31 * 24 * 60 * 60;
    expect(verifyTeamAccess(signTeamAccess(config, justInside), config, NOW)).toBe(justInside);
  });

  it('refuses missing and malformed values', () => {
    const value = newTeamAccess(config, NOW);
    for (const bad of [
      undefined,
      '',
      'v1',
      'v1..',
      value.replace(/^v1/, 'v2'),
      `${value}.extra`,
      value.replace(/\.\d+\./, '.12x45.'),
      `v1.${String(nowSeconds + 60)}.`,
      `v1.${String(nowSeconds + 60)}.${'A'.repeat(200)}`,
    ]) {
      expect(verifyTeamAccess(bad, config, NOW)).toBeUndefined();
    }
    fc.assert(fc.property(fc.string(), (bad) => verifyTeamAccess(bad, config, NOW) === undefined));
  });
});

describe('teamAccessCookieOptions', () => {
  it('shares the cookie with every host of the production site', () => {
    for (const host of [
      'abar.food',
      'www.abar.food',
      'Dashboard.Abar.Food',
      'orders.abar.food:443',
    ]) {
      expect(teamAccessCookieOptions(host, 'abar.food')).toEqual({
        httpOnly: true,
        secure: true,
        sameSite: 'lax',
        path: '/',
        maxAge: 30 * 24 * 60 * 60,
        domain: 'abar.food',
      });
    }
  });

  it('keeps the cookie on its own host elsewhere', () => {
    const preview = teamAccessCookieOptions('abar-web-git-x.vercel.app', 'abar.food');
    expect(preview.domain).toBeUndefined();
    expect(preview.secure).toBe(true);
    // Not a subdomain of abar.food, only a name that ends like it.
    expect(teamAccessCookieOptions('notabar.food', 'abar.food').domain).toBeUndefined();
  });

  it('drops Secure on local hosts, which run on plain http', () => {
    for (const host of ['localhost:3100', 'app.localhost', '127.0.0.1:3000', '[::1]:3000']) {
      const options = teamAccessCookieOptions(host, 'abar.food');
      expect(options.secure).toBe(false);
      expect(options.domain).toBeUndefined();
    }
  });

  it('removes the cookie with a max age of 0', () => {
    expect(teamAccessCookieOptions('abar.food', 'abar.food', 0)).toMatchObject({
      maxAge: 0,
      domain: 'abar.food',
    });
  });
});
