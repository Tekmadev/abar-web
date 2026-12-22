import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import { restaurantLink } from '@tekmadev/abar-shared/rules';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';

import { MenuLoadError } from '@/components/diner/menu-load-error';
import { teamStartOrigin } from '@/lib/access/start-links';
import { cardRestaurant } from '@/lib/dashboard/codes';
import { type SetupStep, setupStep } from '@/lib/dashboard/setup-flow';
import { startSetup } from '@/lib/dashboard/setup-start';
import { publicEnv } from '@/lib/env/public';
import { mediaUrl } from '@/lib/restaurants/labels';
import { areaBasePath } from '@/lib/routing/areas';

import type { DashboardSearchParams } from './dashboard-area';
import { SetupSignIn } from './dashboard-sign-in';
import { SetupBasics } from './setup-basics';
import { SetupBrand } from './setup-brand';
import { SetupGift } from './setup-gift';
import { SetupLive } from './setup-live';
import { SetupNext } from './setup-next';
import { SetupOpen } from './setup-open';

/** C1: setting up a restaurant, or signing in to do it. `?restaurant=` and `?step=` say where. */
export async function SetupArea({ searchParams }: { searchParams: DashboardSearchParams }) {
  const { restaurant: wanted, step: wantedStep } = await searchParams;
  const start = await startSetup(typeof wanted === 'string' ? wanted : undefined);
  if (start.kind === 'failed') return <MenuLoadError title={tStaff('dashboard.loadFailed')} />;
  if (start.kind === 'signed_out') return <SetupSignIn />;

  const { restaurant, setup, opening } = start;
  const host = (await headers()).get('host') ?? '';
  const dashboard = areaBasePath('dashboard', host, publicEnv.NEXT_PUBLIC_ROOT_DOMAIN);
  const here = restaurant === null ? '' : `?restaurant=${restaurant.slug}`;
  const hrefs = { setup: `${dashboard}/setup`, exit: `${dashboard || '/'}${here}` };
  const step = setupStep(typeof wantedStep === 'string' ? wantedStep : undefined, setup, opening);
  const stepHref = (to: SetupStep) => `${hrefs.setup}${here}&step=${to}`;
  const isOpen = restaurant !== null && restaurant.status !== 'draft';
  const settings = `${dashboard}/settings${here}`;
  // Once it is open, the details and the colors are changed from the settings, one at a time.
  const back = isOpen ? settings : undefined;
  // "Is open" would not be true of a restaurant that is closed for a while.
  if (restaurant?.status === 'paused' && step === 'live') redirect(settings);

  if (restaurant === null || setup === null || step === 'basics') {
    return <SetupBasics key={restaurant?.id ?? 'new'} setup={setup} hrefs={hrefs} back={back} />;
  }
  if (step === 'brand') {
    return (
      <SetupBrand
        key={restaurant.id}
        setup={setup}
        hrefs={hrefs}
        slug={restaurant.slug}
        back={back}
      />
    );
  }
  const menu = `${dashboard}/menu${here}`;
  const codes = `${dashboard}/codes${here}`;
  if (opening === null || step === 'menu') {
    return (
      <SetupNext
        setup={setup}
        opening={opening}
        hrefs={{
          dashboard: hrefs.exit,
          menu,
          change: stepHref('basics'),
          offer: stepHref('offer'),
        }}
      />
    );
  }
  if (step === 'live') {
    const guest = `${teamStartOrigin(host, publicEnv.NEXT_PUBLIC_ROOT_DOMAIN)}/r/${restaurant.slug}`;
    return (
      <SetupLive
        name={setup.name}
        link={restaurantLink(restaurant.slug)}
        hrefs={{
          codes,
          guest,
          rewards: `${dashboard}/rewards${here}`,
          exit: hrefs.exit,
        }}
      />
    );
  }
  const card = cardRestaurant(restaurant, { opening, setup });
  const logo = mediaUrl(setup.logo_path, 'logo');
  if (step === 'offer') {
    // Once it is open, the gift is changed from the Rewards page, and that is where it goes back.
    const rewards = opening.status === 'draft' ? null : `${dashboard}/rewards${here}`;
    return (
      <SetupGift
        key={restaurant.id}
        setup={setup}
        opening={opening}
        slug={restaurant.slug}
        card={card}
        logo={logo}
        hrefs={{
          next: rewards ?? stepHref('open'),
          back: rewards ?? stepHref('menu'),
          exit: hrefs.exit,
        }}
      />
    );
  }
  return (
    <SetupOpen
      key={restaurant.id}
      restaurant={restaurant}
      setup={setup}
      opening={opening}
      card={card}
      logo={logo}
      hrefs={{
        details: stepHref('basics'),
        menu,
        gift: stepHref('offer'),
        codes,
        exit: hrefs.exit,
      }}
    />
  );
}
