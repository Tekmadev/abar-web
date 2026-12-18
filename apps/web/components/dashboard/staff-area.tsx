import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import { headers } from 'next/headers';

import { MenuLoadError } from '@/components/diner/menu-load-error';
import { getStaff } from '@/lib/dashboard/api';
import { startDashboard } from '@/lib/dashboard/start';
import { publicEnv } from '@/lib/env/public';
import { areaBasePath } from '@/lib/routing/areas';

import { DashboardFrame } from './dashboard-frame';
import { DashboardSignIn, NoRestaurant } from './dashboard-sign-in';
import { StaffPageView } from './staff-page';

/**
 * C6: the Staff page, or signing in to it. It is also what the dashboard's own address shows
 * until the dashboard has a home page (C1).
 */
export async function StaffArea({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const wanted = (await searchParams).restaurant;
  const start = await startDashboard(typeof wanted === 'string' ? wanted : undefined, getStaff);
  if (start.kind === 'failed') return <MenuLoadError title={tStaff('dashboard.loadFailed')} />;
  if (start.kind === 'signed_out') return <DashboardSignIn />;
  if (start.kind === 'no_restaurant') return <NoRestaurant signedInAs={start.signedInAs} />;

  const { restaurant, restaurants, signedInAs, page } = start;
  const host = (await headers()).get('host') ?? '';
  const root = publicEnv.NEXT_PUBLIC_ROOT_DOMAIN;
  const orders = areaBasePath('orders', host, root);
  const here = restaurants.length > 1 ? `?restaurant=${restaurant.slug}` : '';
  return (
    <DashboardFrame
      restaurant={restaurant}
      restaurants={restaurants}
      signedInAs={signedInAs}
      hrefs={{
        staff: `${areaBasePath('dashboard', host, root)}/staff${here}`,
        orders: orders || '/',
      }}
    >
      <StaffPageView
        // Another restaurant starts the page afresh; a change to this one's staff does not.
        key={restaurant.id}
        restaurant={restaurant}
        page={page}
        redeemHref={`${orders}/redeem`}
      />
    </DashboardFrame>
  );
}
