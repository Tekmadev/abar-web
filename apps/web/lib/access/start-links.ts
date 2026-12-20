import { areaForHost, normalizeHost } from '@/lib/routing/areas';
import { OPENING_SOON_PATH } from '@/lib/routing/prelaunch';

/** The parts of the site the team can test before launch, in the order the page lists them. */
export type TeamStartLinkKey =
  | 'restaurant'
  | 'table'
  | 'welcome'
  | 'setup'
  | 'home'
  | 'menu'
  | 'codes'
  | 'orders'
  | 'staff'
  | 'rewards'
  | 'settings'
  | 'redeem'
  | 'openingSoon';

export interface TeamStartLink {
  key: TeamStartLinkKey;
  /** The full address: the page shows it as well as linking it, so it can go to another device. */
  href: string;
}

export interface TeamStartInput {
  /** The request's Host header, possibly with a port. */
  host: string;
  /** Production apex domain, for example `abar.food`. */
  rootDomain: string;
  /** ABAR_TEAM_RESTAURANT_SLUG: the restaurant the team tests with, if set. */
  restaurantSlug: string | undefined;
  /** ABAR_TEAM_TABLE_CODE: one of its table QR codes, if set. */
  tableCode: string | undefined;
}

function isLocalHost(name: string): boolean {
  return (
    name === 'localhost' || name.endsWith('.localhost') || name === '127.0.0.1' || name === '[::1]'
  );
}

/**
 * Where the links point. From any production host (`abar.food`, `www.`, `orders.`, `dashboard.`)
 * that is the root domain, where team access opens every area by path
 * (`resolveTeamAccessRoute`). Elsewhere (local, previews) it is this host, which routes by path
 * already.
 */
export function teamStartOrigin(host: string, rootDomain: string): string {
  const name = normalizeHost(host);
  if (areaForHost(name, rootDomain) !== undefined) return `https://${normalizeHost(rootDomain)}`;
  const withPort = host.trim().toLowerCase();
  return `${isLocalHost(name) ? 'http' : 'https'}://${withPort}`;
}

/**
 * The /access page's start list once team access is on: the test restaurant's page and welcome
 * gift (when ABAR_TEAM_RESTAURANT_SLUG is set), a table's QR code link (`/q/<code>`, when
 * ABAR_TEAM_TABLE_CODE is set: the menu with the table set, as after a scan), setting up a new
 * restaurant, its dashboard's Home, Menu and QR codes pages, the Orders screen, the Staff, Rewards and Settings pages, staff
 * redeem, and the opening-soon page as everyone else sees it.
 * Only parts that are built: the leads list joins when it exists.
 */
export function teamStartLinks({
  host,
  rootDomain,
  restaurantSlug,
  tableCode,
}: TeamStartInput): TeamStartLink[] {
  const origin = teamStartOrigin(host, rootDomain);
  const page: TeamStartLink[] =
    restaurantSlug === undefined
      ? []
      : [{ key: 'restaurant', href: `${origin}/r/${restaurantSlug}` }];
  const table: TeamStartLink[] =
    tableCode === undefined ? [] : [{ key: 'table', href: `${origin}/q/${tableCode}` }];
  const welcome: TeamStartLink[] =
    restaurantSlug === undefined
      ? []
      : [{ key: 'welcome', href: `${origin}/r/${restaurantSlug}/welcome` }];
  return [
    ...page,
    ...table,
    ...welcome,
    { key: 'setup', href: `${origin}/dashboard/setup` },
    { key: 'home', href: `${origin}/dashboard` },
    { key: 'menu', href: `${origin}/dashboard/menu` },
    { key: 'codes', href: `${origin}/dashboard/codes` },
    { key: 'orders', href: `${origin}/orders` },
    { key: 'staff', href: `${origin}/dashboard/staff` },
    { key: 'rewards', href: `${origin}/dashboard/rewards` },
    { key: 'settings', href: `${origin}/dashboard/settings` },
    { key: 'redeem', href: `${origin}/orders/redeem` },
    { key: 'openingSoon', href: `${origin}${OPENING_SOON_PATH}` },
  ];
}
