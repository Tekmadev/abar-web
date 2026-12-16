import { areaForHost, normalizeHost } from '@/lib/routing/areas';
import { OPENING_SOON_PATH } from '@/lib/routing/prelaunch';

/** The parts of the site the team can test before launch, in the order the page lists them. */
export type TeamStartLinkKey = 'restaurant' | 'welcome' | 'orders' | 'openingSoon';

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
 * gift (when ABAR_TEAM_RESTAURANT_SLUG is set), the Orders screen, and the opening-soon page as
 * everyone else sees it. Only parts that are built: the dashboard, staff redeem and the leads list
 * join when they exist.
 */
export function teamStartLinks({
  host,
  rootDomain,
  restaurantSlug,
}: TeamStartInput): TeamStartLink[] {
  const origin = teamStartOrigin(host, rootDomain);
  const restaurant: TeamStartLink[] =
    restaurantSlug === undefined
      ? []
      : [
          { key: 'restaurant', href: `${origin}/r/${restaurantSlug}` },
          { key: 'welcome', href: `${origin}/r/${restaurantSlug}/welcome` },
        ];
  return [
    ...restaurant,
    { key: 'orders', href: `${origin}/orders` },
    { key: 'openingSoon', href: `${origin}${OPENING_SOON_PATH}` },
  ];
}
