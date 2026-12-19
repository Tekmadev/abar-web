/** @vitest-environment node */
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  areaBasePath,
  areaForHost,
  areaForPath,
  hasPrefix,
  normalizeHost,
  resolveRoute,
  type RouteDecision,
  stripPrefix,
} from './areas';

const root = 'abar.food';
const route = (host: string, pathname: string): RouteDecision =>
  resolveRoute({ host, pathname, rootDomain: root });

describe('normalizeHost', () => {
  it('lowercases and drops the port and a trailing dot', () => {
    expect(normalizeHost('Dashboard.Abar.Food:443')).toBe('dashboard.abar.food');
    expect(normalizeHost('abar.food.')).toBe('abar.food');
    expect(normalizeHost(' localhost:3000 ')).toBe('localhost');
  });
});

describe('prefix helpers', () => {
  it('matches a prefix only at a segment boundary', () => {
    expect(hasPrefix('/dashboard', '/dashboard')).toBe(true);
    expect(hasPrefix('/dashboard/menu', '/dashboard')).toBe(true);
    expect(hasPrefix('/dashboards', '/dashboard')).toBe(false);
    expect(hasPrefix('/', '/dashboard')).toBe(false);
  });

  it('strips a prefix and keeps the root path', () => {
    expect(stripPrefix('/dashboard', '/dashboard')).toBe('/');
    expect(stripPrefix('/dashboard/menu/items', '/dashboard')).toBe('/menu/items');
  });
});

describe('areaForHost and areaForPath', () => {
  it('maps production hosts to areas', () => {
    expect(areaForHost('abar.food', root)).toBe('diner');
    expect(areaForHost('www.abar.food', root)).toBe('diner');
    expect(areaForHost('dashboard.abar.food', root)).toBe('dashboard');
    expect(areaForHost('ORDERS.abar.food:443', root)).toBe('orders');
  });

  it('leaves other hosts to path prefixes', () => {
    expect(areaForHost('localhost', root)).toBeUndefined();
    expect(areaForHost('abar-web-git-x.vercel.app', root)).toBeUndefined();
    expect(areaForHost('evil-abar.food', root)).toBeUndefined();
    expect(areaForHost('dashboard.abar.food.evil.com', root)).toBeUndefined();
  });

  it('maps paths to areas', () => {
    expect(areaForPath('/dashboard/menu')).toBe('dashboard');
    expect(areaForPath('/orders')).toBe('orders');
    expect(areaForPath('/r/bella-casa')).toBe('diner');
    expect(areaForPath('/')).toBe('diner');
  });
});

describe('resolveRoute on the apex domain', () => {
  it('serves diner and home pages as they are', () => {
    expect(route('abar.food', '/')).toEqual({ kind: 'next' });
    expect(route('abar.food', '/r/bella-casa')).toEqual({ kind: 'next' });
  });

  it('redirects www to the apex', () => {
    expect(route('www.abar.food', '/r/bella-casa')).toEqual({
      kind: 'redirect',
      host: 'abar.food',
      pathname: '/r/bella-casa',
    });
  });

  it('sends dashboard and orders paths to their own hosts', () => {
    expect(route('abar.food', '/dashboard/menu')).toEqual({
      kind: 'redirect',
      host: 'dashboard.abar.food',
      pathname: '/menu',
    });
    expect(route('abar.food', '/orders')).toEqual({
      kind: 'redirect',
      host: 'orders.abar.food',
      pathname: '/',
    });
  });
});

describe('resolveRoute on area subdomains', () => {
  it('rewrites into the area route group', () => {
    expect(route('dashboard.abar.food', '/')).toEqual({ kind: 'rewrite', pathname: '/dashboard' });
    expect(route('dashboard.abar.food', '/menu')).toEqual({
      kind: 'rewrite',
      pathname: '/dashboard/menu',
    });
    expect(route('orders.abar.food', '/redeem')).toEqual({
      kind: 'rewrite',
      pathname: '/orders/redeem',
    });
  });

  it('canonicalises a duplicated prefix', () => {
    expect(route('dashboard.abar.food', '/dashboard/menu')).toEqual({
      kind: 'redirect',
      host: 'dashboard.abar.food',
      pathname: '/menu',
    });
    expect(route('orders.abar.food:443', '/orders')).toEqual({
      kind: 'redirect',
      host: 'orders.abar.food',
      pathname: '/',
    });
  });

  it('sends links for other areas to the right host', () => {
    expect(route('dashboard.abar.food', '/orders/redeem')).toEqual({
      kind: 'redirect',
      host: 'orders.abar.food',
      pathname: '/redeem',
    });
    expect(route('orders.abar.food', '/r/bella-casa')).toEqual({
      kind: 'redirect',
      host: 'abar.food',
      pathname: '/r/bella-casa',
    });
    // A table's QR code read on the wrong host still opens the menu.
    expect(route('dashboard.abar.food', '/q/7KQ2MXPA')).toEqual({
      kind: 'redirect',
      host: 'abar.food',
      pathname: '/q/7KQ2MXPA',
    });
    expect(route('abar.food', '/q/7KQ2MXPA')).toEqual({ kind: 'next' });
    // A host's link to a group order.
    expect(route('orders.abar.food', '/g/K7M3QP2AK7M3QP2A')).toEqual({
      kind: 'redirect',
      host: 'abar.food',
      pathname: '/g/K7M3QP2AK7M3QP2A',
    });
    expect(route('abar.food', '/g/K7M3QP2AK7M3QP2A')).toEqual({ kind: 'next' });
  });

  it('does not treat look-alike paths as area prefixes', () => {
    expect(route('dashboard.abar.food', '/ordersheet')).toEqual({
      kind: 'rewrite',
      pathname: '/dashboard/ordersheet',
    });
    expect(route('dashboard.abar.food', '/rewards')).toEqual({
      kind: 'rewrite',
      pathname: '/dashboard/rewards',
    });
  });
});

describe('resolveRoute on other hosts', () => {
  it('never rewrites or redirects localhost and previews', () => {
    expect(route('localhost:3000', '/dashboard')).toEqual({ kind: 'next' });
    expect(route('abar-web-git-x.vercel.app', '/orders/redeem')).toEqual({ kind: 'next' });
  });
});

describe('resolveRoute properties', () => {
  const segment = fc.stringMatching(/^[a-z0-9-]{1,12}$/);
  const pathArb = fc.array(segment, { maxLength: 4 }).map((parts) => `/${parts.join('/')}`);
  const hostArb = fc.constantFrom(
    'abar.food',
    'www.abar.food',
    'dashboard.abar.food',
    'orders.abar.food',
    'localhost:3000',
    'preview.vercel.app',
  );

  it('only ever redirects to abar.food hosts and always returns absolute paths', () => {
    fc.assert(
      fc.property(hostArb, pathArb, (host, pathname) => {
        const decision = route(host, pathname);
        if (decision.kind === 'redirect') {
          // Host routing always names the destination host and is always permanent.
          expect(decision.temporary).toBeUndefined();
          const target = decision.host ?? '';
          expect(target === root || target.endsWith(`.${root}`)).toBe(true);
          expect(decision.pathname.startsWith('/')).toBe(true);
        }
        if (decision.kind === 'rewrite') {
          expect(
            decision.pathname.startsWith('/dashboard') || decision.pathname.startsWith('/orders'),
          ).toBe(true);
        }
      }),
    );
  });

  it('settles in at most one redirect', () => {
    fc.assert(
      fc.property(hostArb, pathArb, (host, pathname) => {
        const first = route(host, pathname);
        if (first.kind === 'redirect') {
          expect(route(first.host ?? host, first.pathname).kind).not.toBe('redirect');
        }
      }),
    );
  });
});

describe('resolveRoute redirect chains', () => {
  it('sends www area links straight to the area host', () => {
    expect(route('www.abar.food', '/dashboard/menu')).toEqual({
      kind: 'redirect',
      host: 'dashboard.abar.food',
      pathname: '/menu',
    });
  });

  it('resolves a duplicated prefix that hides another area in one hop', () => {
    expect(route('dashboard.abar.food', '/dashboard/orders/redeem')).toEqual({
      kind: 'redirect',
      host: 'orders.abar.food',
      pathname: '/redeem',
    });
    expect(route('dashboard.abar.food', '/dashboard/dashboard')).toEqual({
      kind: 'redirect',
      host: 'dashboard.abar.food',
      pathname: '/',
    });
  });
});

describe('areaBasePath', () => {
  it("is empty on the area's own subdomain and the prefix elsewhere", () => {
    expect(areaBasePath('orders', 'orders.abar.food', root)).toBe('');
    expect(areaBasePath('orders', 'Orders.Abar.Food:443', root)).toBe('');
    expect(areaBasePath('orders', 'localhost:3000', root)).toBe('/orders');
    expect(areaBasePath('orders', 'abar-git-x.vercel.app', root)).toBe('/orders');
    expect(areaBasePath('orders', 'dashboard.abar.food', root)).toBe('/orders');
    expect(areaBasePath('dashboard', 'dashboard.abar.food', root)).toBe('');
  });
});
