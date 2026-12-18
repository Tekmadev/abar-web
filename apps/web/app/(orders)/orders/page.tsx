import { t } from '@tekmadev/abar-shared/copy';
import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import type { OrdersBoard } from '@tekmadev/abar-shared/schemas';
import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { Suspense } from 'react';

import { BrandLoader } from '@/components/brand/brand-loader';
import { MenuLoadError } from '@/components/diner/menu-load-error';
import { OrdersBoardView } from '@/components/orders/orders-board';
import { OrdersSetup } from '@/components/orders/orders-setup';
import { ScreenSignedOut } from '@/components/orders/screen-signed-out';
import { UserApiError } from '@/lib/auth/user-api';
import { publicEnv } from '@/lib/env/public';
import { getOrdersBoard } from '@/lib/orders-screen/api';
import { readDevice } from '@/lib/orders-screen/server';
import { setupStart } from '@/lib/orders-screen/setup-start';
import { reportServerError } from '@/lib/report-server-error';
import { mediaUrl } from '@/lib/restaurants/labels';
import { areaBasePath } from '@/lib/routing/areas';

/** A restaurant's working screen: never in search results. */
export const metadata: Metadata = {
  title: t('areas.orders.title'),
  manifest: '/orders/manifest',
  robots: { index: false, follow: false },
};

/**
 * D1: the Orders screen (orders.abar.food). A browser that is a screen shows the board; one
 * that is not shows the setup, from the restaurant picker when an owner is already signed in.
 */
export default function OrdersPage() {
  return (
    <Suspense
      fallback={
        <main id="main" className="flex min-h-dvh items-center justify-center">
          <BrandLoader />
        </main>
      }
    >
      <OrdersScreen />
    </Suspense>
  );
}

async function OrdersScreen() {
  const device = await readDevice();
  if (device !== null) {
    let board: OrdersBoard | null;
    try {
      board = await getOrdersBoard(device.accessToken);
    } catch (error) {
      if (error instanceof UserApiError && error.failure === 'signed_out')
        return <ScreenSignedOut />;
      if (!(error instanceof UserApiError && error.failure === 'unavailable')) {
        await reportServerError(error, 'orders-screen');
      }
      return <MenuLoadError title={tStaff('ordersScreen.errors.loadFailed')} />;
    }
    if (board === null) return <ScreenSignedOut />;
    const url = publicEnv.NEXT_PUBLIC_SUPABASE_URL;
    const key = publicEnv.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    const host = (await headers()).get('host') ?? '';
    return (
      <OrdersBoardView
        initialBoard={board}
        realtime={url === undefined || key === undefined ? null : { url, key }}
        logo={mediaUrl(board.restaurant.logo_path, 'logo')}
        redeemHref={`${areaBasePath('orders', host, publicEnv.NEXT_PUBLIC_ROOT_DOMAIN)}/redeem`}
      />
    );
  }
  return <OrdersSetup start={await setupStart()} />;
}
