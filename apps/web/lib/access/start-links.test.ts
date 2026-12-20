import { describe, expect, it } from 'vitest';

import { teamStartLinks, teamStartOrigin } from './start-links';

const root = 'abar.food';

describe('teamStartOrigin', () => {
  it('points every production host at the root domain', () => {
    for (const host of [
      'abar.food',
      'www.abar.food',
      'orders.abar.food',
      'Dashboard.Abar.Food:443',
    ]) {
      expect(teamStartOrigin(host, root)).toBe('https://abar.food');
    }
  });

  it('keeps a local host, with its port, on plain http', () => {
    expect(teamStartOrigin('localhost:3101', root)).toBe('http://localhost:3101');
    expect(teamStartOrigin('127.0.0.1:3000', root)).toBe('http://127.0.0.1:3000');
  });

  it('keeps a preview host on https', () => {
    expect(teamStartOrigin('abar-web-git-x.vercel.app', root)).toBe(
      'https://abar-web-git-x.vercel.app',
    );
  });
});

describe('teamStartLinks', () => {
  it('lists the test restaurant, a table scan, the welcome gift, setting up, the staff screens and the opening-soon page', () => {
    expect(
      teamStartLinks({
        host: 'orders.abar.food',
        rootDomain: root,
        restaurantSlug: 'bella-casa',
        tableCode: '7KQ2MXPA',
      }),
    ).toEqual([
      { key: 'restaurant', href: 'https://abar.food/r/bella-casa' },
      { key: 'table', href: 'https://abar.food/q/7KQ2MXPA' },
      { key: 'welcome', href: 'https://abar.food/r/bella-casa/welcome' },
      { key: 'setup', href: 'https://abar.food/dashboard/setup' },
      { key: 'home', href: 'https://abar.food/dashboard' },
      { key: 'menu', href: 'https://abar.food/dashboard/menu' },
      { key: 'codes', href: 'https://abar.food/dashboard/codes' },
      { key: 'orders', href: 'https://abar.food/orders' },
      { key: 'staff', href: 'https://abar.food/dashboard/staff' },
      { key: 'rewards', href: 'https://abar.food/dashboard/rewards' },
      { key: 'settings', href: 'https://abar.food/dashboard/settings' },
      { key: 'redeem', href: 'https://abar.food/orders/redeem' },
      { key: 'openingSoon', href: 'https://abar.food/opening-soon' },
    ]);
  });

  it('leaves the restaurant out until its slug is set', () => {
    expect(
      teamStartLinks({
        host: 'localhost:3101',
        rootDomain: root,
        restaurantSlug: undefined,
        tableCode: undefined,
      }).map(({ key }) => key),
    ).toEqual([
      'setup',
      'home',
      'menu',
      'codes',
      'orders',
      'staff',
      'rewards',
      'settings',
      'redeem',
      'openingSoon',
    ]);
  });

  it('leaves the table scan out until its code is set, and lists it on its own', () => {
    expect(
      teamStartLinks({
        host: 'abar.food',
        rootDomain: root,
        restaurantSlug: 'bella-casa',
        tableCode: undefined,
      }).map(({ key }) => key),
    ).toEqual([
      'restaurant',
      'welcome',
      'setup',
      'home',
      'menu',
      'codes',
      'orders',
      'staff',
      'rewards',
      'settings',
      'redeem',
      'openingSoon',
    ]);
    expect(
      teamStartLinks({
        host: 'localhost:3101',
        rootDomain: root,
        restaurantSlug: undefined,
        tableCode: '7KQ2MXPA',
      }),
    ).toEqual([
      { key: 'table', href: 'http://localhost:3101/q/7KQ2MXPA' },
      { key: 'setup', href: 'http://localhost:3101/dashboard/setup' },
      { key: 'home', href: 'http://localhost:3101/dashboard' },
      { key: 'menu', href: 'http://localhost:3101/dashboard/menu' },
      { key: 'codes', href: 'http://localhost:3101/dashboard/codes' },
      { key: 'orders', href: 'http://localhost:3101/orders' },
      { key: 'staff', href: 'http://localhost:3101/dashboard/staff' },
      { key: 'rewards', href: 'http://localhost:3101/dashboard/rewards' },
      { key: 'settings', href: 'http://localhost:3101/dashboard/settings' },
      { key: 'redeem', href: 'http://localhost:3101/orders/redeem' },
      { key: 'openingSoon', href: 'http://localhost:3101/opening-soon' },
    ]);
  });
});
