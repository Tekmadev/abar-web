import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import type { ManagedRestaurant } from '@tekmadev/abar-shared/schemas';
import { headers } from 'next/headers';
import type { ReactNode } from 'react';

import { MenuLoadError } from '@/components/diner/menu-load-error';
import { startDashboard } from '@/lib/dashboard/start';
import { publicEnv } from '@/lib/env/public';
import { areaBasePath } from '@/lib/routing/areas';

import { DashboardFrame, type DashboardPageKey } from './dashboard-frame';
import { DashboardSignIn, NoRestaurant } from './dashboard-sign-in';

/** A page's `?restaurant=`, and whatever else its address holds. */
export type DashboardSearchParams = Promise<Record<string, string | string[] | undefined>>;

/** `${list}/<menu id>${query}` is a menu's editor, whichever host the dashboard is on. */
export interface MenuLinks {
  list: string;
  /** "?restaurant=bella-casa" for someone who runs several, else empty. */
  query: string;
}

/**
 * One page of the dashboard, or signing in to it: the frame around it, for the restaurant the
 * address names, with what `load` reads about it.
 */
export async function DashboardArea<T>({
  current,
  bare = false,
  searchParams,
  load,
  render,
}: {
  current: DashboardPageKey;
  /** Without the frame: a page that shows what guests see. */
  bare?: boolean;
  searchParams: DashboardSearchParams;
  load: (accessToken: string, restaurantId: string) => Promise<T>;
  render: (view: {
    restaurant: ManagedRestaurant;
    page: T;
    /** Where the Orders screen is on this host. */
    orders: string;
    /** The Menu pages: the list of menus, and what comes after a menu's id in its address. */
    menus: MenuLinks;
    /** Where the dashboard is on this host (empty on its own), and the setup pages. */
    dashboard: string;
    setup: string;
  }) => ReactNode;
}) {
  const wanted = (await searchParams).restaurant;
  const start = await startDashboard(typeof wanted === 'string' ? wanted : undefined, load);
  if (start.kind === 'failed') return <MenuLoadError title={tStaff('dashboard.loadFailed')} />;
  const host = (await headers()).get('host') ?? '';
  const root = publicEnv.NEXT_PUBLIC_ROOT_DOMAIN;
  const dashboard = areaBasePath('dashboard', host, root);
  const setup = `${dashboard}/setup`;
  if (start.kind === 'signed_out') return <DashboardSignIn setupHref={setup} />;
  if (start.kind === 'no_restaurant') {
    return <NoRestaurant signedInAs={start.signedInAs} setupHref={setup} />;
  }

  const { restaurant, restaurants, signedInAs, page } = start;
  const orders = areaBasePath('orders', host, root);
  const here = restaurants.length > 1 ? `?restaurant=${restaurant.slug}` : '';
  const shown = render({
    restaurant,
    page,
    orders,
    menus: { list: `${dashboard}/menu`, query: here },
    dashboard,
    setup: `${setup}?restaurant=${restaurant.slug}`,
  });
  if (bare) return shown;
  return (
    <DashboardFrame
      current={current}
      restaurant={restaurant}
      restaurants={restaurants}
      signedInAs={signedInAs}
      hrefs={{
        // A restaurant that is open has no setup left to finish.
        setup: restaurant.status === 'draft' ? `${setup}?restaurant=${restaurant.slug}` : null,
        home: `${dashboard || '/'}${here}`,
        menu: `${dashboard}/menu${here}`,
        codes: `${dashboard}/codes${here}`,
        rewards: `${dashboard}/rewards${here}`,
        staff: `${dashboard}/staff${here}`,
        settings: `${dashboard}/settings${here}`,
        orders: orders || '/',
      }}
    >
      {shown}
    </DashboardFrame>
  );
}
