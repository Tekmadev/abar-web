import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import { headers } from 'next/headers';

import { MenuLoadError } from '@/components/diner/menu-load-error';
import { setupStep } from '@/lib/dashboard/setup-flow';
import { startSetup } from '@/lib/dashboard/setup-start';
import { publicEnv } from '@/lib/env/public';
import { areaBasePath } from '@/lib/routing/areas';

import type { DashboardSearchParams } from './dashboard-area';
import { SetupSignIn } from './dashboard-sign-in';
import { SetupBasics } from './setup-basics';
import { SetupBrand } from './setup-brand';
import { SetupNext } from './setup-next';

/** C1: setting up a restaurant, or signing in to do it. `?restaurant=` and `?step=` say where. */
export async function SetupArea({ searchParams }: { searchParams: DashboardSearchParams }) {
  const { restaurant: wanted, step: wantedStep } = await searchParams;
  const start = await startSetup(typeof wanted === 'string' ? wanted : undefined);
  if (start.kind === 'failed') return <MenuLoadError title={tStaff('dashboard.loadFailed')} />;
  if (start.kind === 'signed_out') return <SetupSignIn />;

  const { restaurant, setup } = start;
  const host = (await headers()).get('host') ?? '';
  const dashboard = areaBasePath('dashboard', host, publicEnv.NEXT_PUBLIC_ROOT_DOMAIN);
  const here = restaurant === null ? '' : `?restaurant=${restaurant.slug}`;
  const hrefs = { setup: `${dashboard}/setup`, exit: `${dashboard || '/'}${here}` };
  const step = setupStep(typeof wantedStep === 'string' ? wantedStep : undefined, setup);

  if (restaurant === null || setup === null || step === 'basics') {
    return <SetupBasics key={restaurant?.id ?? 'new'} setup={setup} hrefs={hrefs} />;
  }
  if (step === 'brand') {
    return <SetupBrand key={restaurant.id} setup={setup} hrefs={hrefs} slug={restaurant.slug} />;
  }
  return (
    <SetupNext
      setup={setup}
      hrefs={{
        dashboard: hrefs.exit,
        menu: `${dashboard}/menu${here}`,
        change: `${hrefs.setup}${here}&step=basics`,
      }}
    />
  );
}
