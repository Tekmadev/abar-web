import { ROBOT_CHECK_PATH } from '@tekmadev/abar-shared/constants';

import {
  areaForHost,
  normalizeHost,
  resolveRoute,
  type RouteDecision,
  type RouteInput,
} from './areas';

/**
 * Before launch, the public site shows one opening-soon page while previews keep the real
 * app. This module decides when that applies and where each request goes. It is pure so it
 * can be unit tested; `proxy.ts` feeds it the environment.
 */

/** Route of the opening-soon page. */
export const OPENING_SOON_PATH = '/opening-soon';

/** Route of the privacy notice, which the opening-soon page's lead form links to. */
export const PRIVACY_PATH = '/privacy';

/** Route of the terms of use, which the lead form and the privacy notice link to. */
export const TERMS_PATH = '/terms';

/**
 * Route of team access (lib/access): the Abar team enters a code there to see the whole site
 * before launch. Linked from nowhere and not indexed.
 */
export const ACCESS_PATH = '/access';

/**
 * Route of the lead form's daily keep-alive job (app/api/cron/keep-alive), called by the Vercel
 * cron job in apps/web/vercel.json. Vercel's cron does not follow redirects, so a redirect to `/`
 * would stop the job without any error.
 */
export const KEEP_ALIVE_PATH = '/api/cron/keep-alive';

/** Route of the daily job that reminds guests of their rewards (app/api/cron/reminders). */
export const REMINDERS_PATH = '/api/cron/reminders';

/**
 * Paths the opening-soon page itself needs: the page, the privacy notice, the terms of use and
 * error reporting, plus team access, the app's check against robots (the team uses the app before
 * launch) and the daily jobs. proxy.ts never sees `/api/` (its matcher), nor the page's logo,
 * icons and images (files with an extension); the jobs are listed anyway, so a change to the
 * matcher cannot silently redirect them.
 */
const OPEN_PATHS = [
  OPENING_SOON_PATH,
  PRIVACY_PATH,
  TERMS_PATH,
  ACCESS_PATH,
  ROBOT_CHECK_PATH,
  '/sentry-tunnel',
  KEEP_ALIVE_PATH,
  REMINDERS_PATH,
] as const;

export interface PrelaunchInput {
  vercelEnv: 'production' | 'preview' | 'development' | undefined;
  /** ABAR_PRELAUNCH: `true` forces the page on, `false` turns it off, unset follows `vercelEnv`. */
  flag: boolean | undefined;
}

/** Whether the opening-soon page replaces the site. On by default in Vercel production only. */
export function isPrelaunch({ vercelEnv, flag }: PrelaunchInput): boolean {
  return flag ?? vercelEnv === 'production';
}

function isOpenPath(pathname: string): boolean {
  return OPEN_PATHS.some((open) => pathname === open || pathname.startsWith(`${open}/`));
}

/**
 * Routing while the opening-soon page is up, for everyone without team access (proxy.ts checks
 * that first):
 * - `/` shows the page (a rewrite, so the address stays `abar.food`);
 * - the page's own assets load as usual;
 * - every other address goes to `/` with a temporary redirect, so nothing is cached for
 *   after launch. On production subdomains (`www`, `dashboard`, `orders`) that is the apex.
 */
export function resolvePrelaunchRoute({ host, pathname, rootDomain }: RouteInput): RouteDecision {
  if (isOpenPath(pathname)) return { kind: 'next' };

  const name = normalizeHost(host);
  const root = normalizeHost(rootDomain);
  const onSubdomain = areaForHost(name, root) !== undefined && name !== root;

  if (onSubdomain) return { kind: 'redirect', host: root, pathname: '/', temporary: true };
  if (pathname === '/') return { kind: 'rewrite', pathname: OPENING_SOON_PATH };
  return { kind: 'redirect', pathname: '/', temporary: true };
}

/**
 * Routing before launch for a browser with team access (lib/access). On the root domain every
 * area also works by path, as on previews: `abar.food/orders` is the Orders screen and
 * `abar.food/dashboard` the dashboard, so the team can test them before `orders.abar.food` and
 * `dashboard.abar.food` point at the site (Q21). Those hosts, and `www`, route as they will after
 * launch. At launch the opening-soon page and team access go, and with them this rule.
 */
export function resolveTeamAccessRoute(input: RouteInput): RouteDecision {
  if (normalizeHost(input.host) === normalizeHost(input.rootDomain)) return { kind: 'next' };
  return resolveRoute(input);
}
