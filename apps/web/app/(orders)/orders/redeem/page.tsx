import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import type { RedeemScreen } from '@tekmadev/abar-shared/schemas';
import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { Suspense } from 'react';

import { BrandLoader } from '@/components/brand/brand-loader';
import { MenuLoadError } from '@/components/diner/menu-load-error';
import { OrdersSetup } from '@/components/orders/orders-setup';
import { ScreenSignedOut } from '@/components/orders/screen-signed-out';
import { RedeemScreenView } from '@/components/redeem/redeem-screen';
import { UserApiError } from '@/lib/auth/user-api';
import { publicEnv } from '@/lib/env/public';
import { readDevice } from '@/lib/orders-screen/server';
import { setupStart } from '@/lib/orders-screen/setup-start';
import { getRedeemScreen } from '@/lib/redeem/api';
import { reportServerError } from '@/lib/report-server-error';
import { mediaUrl } from '@/lib/restaurants/labels';
import { areaBasePath } from '@/lib/routing/areas';

export const metadata: Metadata = {
  title: tStaff('redeem.open'),
  manifest: '/orders/manifest',
  robots: { index: false, follow: false },
};

/**
 * D1 to D3: staff redeem (orders.abar.food/redeem), on a browser that is the restaurant's Orders
 * screen. One that is not shows the same setup as the Orders screen first.
 */
export default function RedeemPage() {
  return (
    <Suspense
      fallback={
        <main id="main" className="flex min-h-dvh items-center justify-center">
          <BrandLoader />
        </main>
      }
    >
      <Redeem />
    </Suspense>
  );
}

async function Redeem() {
  const device = await readDevice();
  if (device === null) return <OrdersSetup start={await setupStart()} />;
  let screen: RedeemScreen | null;
  try {
    screen = await getRedeemScreen(device.accessToken);
  } catch (error) {
    if (error instanceof UserApiError && error.failure === 'signed_out') return <ScreenSignedOut />;
    if (!(error instanceof UserApiError && error.failure === 'unavailable')) {
      await reportServerError(error, 'redeem');
    }
    return <MenuLoadError title={tStaff('redeem.loadFailed')} />;
  }
  if (screen === null) return <ScreenSignedOut />;
  const url = publicEnv.NEXT_PUBLIC_SUPABASE_URL;
  const key = publicEnv.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const host = (await headers()).get('host') ?? '';
  const root = publicEnv.NEXT_PUBLIC_ROOT_DOMAIN;
  return (
    <RedeemScreenView
      // Another restaurant, or someone's PIN set meanwhile, starts the screen afresh.
      key={`${screen.restaurant.id} ${String(screen.staff_ready)}`}
      initial={screen}
      realtime={url === undefined || key === undefined ? null : { url, key }}
      logo={mediaUrl(screen.restaurant.logo_path, 'logo')}
      ordersHref={areaBasePath('orders', host, root) || '/'}
      staffHref={`${areaBasePath('dashboard', host, root)}/staff`}
    />
  );
}
