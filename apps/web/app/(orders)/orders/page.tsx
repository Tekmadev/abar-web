import { t } from '@tekmadev/abar-shared/copy';
import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import type { OrdersBoard } from '@tekmadev/abar-shared/schemas';
import type { Metadata } from 'next';
import { Suspense } from 'react';

import { BrandLoader } from '@/components/brand/brand-loader';
import { MenuLoadError } from '@/components/diner/menu-load-error';
import { OrdersBoardView } from '@/components/orders/orders-board';
import { OrdersSetup } from '@/components/orders/orders-setup';
import { ScreenSignedOut } from '@/components/orders/screen-signed-out';
import { readSession } from '@/lib/auth/server';
import { sessionClaims } from '@/lib/auth/session';
import { UserApiError } from '@/lib/auth/user-api';
import { publicEnv } from '@/lib/env/public';
import { getManagedRestaurants, getOrdersBoard } from '@/lib/orders-screen/api';
import { type SetupStart, signedInLabel } from '@/lib/orders-screen/flow';
import { readDevice } from '@/lib/orders-screen/server';
import { reportServerError } from '@/lib/report-server-error';
import { mediaUrl } from '@/lib/restaurants/labels';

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
    return (
      <OrdersBoardView
        initialBoard={board}
        realtime={url === undefined || key === undefined ? null : { url, key }}
        logo={mediaUrl(board.restaurant.logo_path, 'logo')}
      />
    );
  }
  return <OrdersSetup start={await setupStart()} />;
}

/** The restaurant picker when an owner or manager is signed in here, else the phone step. */
async function setupStart(): Promise<SetupStart> {
  const session = await readSession();
  const claims = session === null ? null : sessionClaims(session);
  if (session === null || claims === null || claims.isAnonymous) return { step: 'phone' };
  try {
    const restaurants = await getManagedRestaurants(session.accessToken);
    return { step: 'choose', signedInAs: signedInLabel(claims), restaurants };
  } catch (error) {
    if (!(error instanceof UserApiError)) await reportServerError(error, 'orders-screen');
    return { step: 'phone' };
  }
}
