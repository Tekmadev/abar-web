/**
 * Host-based routing for the one Next.js app that serves three sites:
 *
 * - `abar.food`            diner pages (`/r/[slug]`, `/q/[code]`, `/g/[code]`, `/rewards/[id]`,
 *                          `/auth/...`) and the home page
 * - `dashboard.abar.food`  owner dashboard, served from the `/dashboard` route group
 * - `orders.abar.food`     Orders screen and staff redeem, served from `/orders`
 *
 * Any other host (localhost, Vercel previews) reaches every area by path prefix, so tests
 * and previews need no custom domains. This module is pure so it can be unit tested.
 */

export const AREAS = ['diner', 'dashboard', 'orders'] as const;
export type Area = (typeof AREAS)[number];

/** Subdomain areas and the route prefix each one is served from. */
const SUBDOMAIN_AREAS = {
  dashboard: '/dashboard',
  orders: '/orders',
} as const satisfies Record<Exclude<Area, 'diner'>, `/${string}`>;

type SubdomainArea = keyof typeof SUBDOMAIN_AREAS;

export type RouteDecision =
  | { kind: 'next' }
  | { kind: 'rewrite'; pathname: string }
  /**
   * Without `host` the redirect stays on the request's own host. `temporary` redirects (307)
   * are for states that will change, such as the opening-soon page; the rest are 308.
   */
  | { kind: 'redirect'; host?: string; pathname: string; temporary?: boolean };

export interface RouteInput {
  /** The request's Host header, possibly with a port. */
  host: string;
  pathname: string;
  /** Production apex domain, for example `abar.food`. */
  rootDomain: string;
}

/** `Dashboard.Abar.Food:443` -> `dashboard.abar.food` */
export function normalizeHost(host: string): string {
  const trimmed = host.trim().toLowerCase();
  // IPv6 literals keep their brackets; only strip a trailing :port.
  return trimmed.replace(/:\d+$/, '').replace(/\.$/, '');
}

/** True when `pathname` is `prefix` itself or sits under it (`/dashboard`, `/dashboard/x`, not `/dashboards`). */
export function hasPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

/** `/dashboard/settings` without `/dashboard` -> `/settings`; the bare prefix becomes `/`. */
export function stripPrefix(pathname: string, prefix: string): string {
  const rest = pathname.slice(prefix.length);
  return rest === '' ? '/' : rest;
}

function subdomainAreaForPath(pathname: string): SubdomainArea | undefined {
  return (Object.keys(SUBDOMAIN_AREAS) as SubdomainArea[]).find((area) =>
    hasPrefix(pathname, SUBDOMAIN_AREAS[area]),
  );
}

/** Restaurant pages (`/r/<slug>`), QR codes (`/q/<code>`) and group links (`/g/<code>`) are abar.food's. */
function isDinerPath(pathname: string): boolean {
  return hasPrefix(pathname, '/r') || hasPrefix(pathname, '/q') || hasPrefix(pathname, '/g');
}

/** Which area a production host belongs to, or `undefined` for hosts that use path prefixes. */
export function areaForHost(host: string, rootDomain: string): Area | undefined {
  const name = normalizeHost(host);
  const root = normalizeHost(rootDomain);
  if (name === root || name === `www.${root}`) return 'diner';
  if (name === `dashboard.${root}`) return 'dashboard';
  if (name === `orders.${root}`) return 'orders';
  return undefined;
}

/**
 * Where an area's pages start on this host: nothing on its own subdomain (`orders.abar.food/`),
 * its prefix everywhere else (`localhost:3000/orders`). For links and addresses inside the area.
 */
export function areaBasePath(
  area: SubdomainArea,
  host: string,
  rootDomain: string,
): '' | `/${string}` {
  return areaForHost(host, rootDomain) === area ? '' : SUBDOMAIN_AREAS[area];
}

/** The area a path belongs to on hosts that route by prefix (localhost and previews). */
export function areaForPath(pathname: string): Area {
  return subdomainAreaForPath(pathname) ?? 'diner';
}

export function resolveRoute({ host, pathname, rootDomain }: RouteInput): RouteDecision {
  const name = normalizeHost(host);
  const root = normalizeHost(rootDomain);
  const area = areaForHost(name, root);

  // Local development and preview deployments: everything works by path prefix.
  if (area === undefined) return { kind: 'next' };

  if (area === 'diner') {
    if (name === `www.${root}`) {
      // Go straight to the final destination: never chain redirects.
      const onApex = resolveRoute({ host: root, pathname, rootDomain: root });
      return onApex.kind === 'redirect' ? onApex : { kind: 'redirect', host: root, pathname };
    }
    const target = subdomainAreaForPath(pathname);
    if (target) {
      return {
        kind: 'redirect',
        host: `${target}.${root}`,
        pathname: stripPrefix(pathname, SUBDOMAIN_AREAS[target]),
      };
    }
    return { kind: 'next' };
  }

  const ownPrefix = SUBDOMAIN_AREAS[area];

  // `dashboard.abar.food/dashboard/x` -> canonical `dashboard.abar.food/x`.
  if (hasPrefix(pathname, ownPrefix)) {
    const stripped = stripPrefix(pathname, ownPrefix);
    const onArea = resolveRoute({ host: name, pathname: stripped, rootDomain: root });
    return onArea.kind === 'redirect'
      ? onArea
      : { kind: 'redirect', host: name, pathname: stripped };
  }

  // A link into another area on the wrong host goes to the right host.
  const other = subdomainAreaForPath(pathname);
  if (other) {
    return {
      kind: 'redirect',
      host: `${other}.${root}`,
      pathname: stripPrefix(pathname, SUBDOMAIN_AREAS[other]),
    };
  }
  if (isDinerPath(pathname)) return { kind: 'redirect', host: root, pathname };

  return { kind: 'rewrite', pathname: pathname === '/' ? ownPrefix : `${ownPrefix}${pathname}` };
}
