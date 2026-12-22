import { t } from '@tekmadev/abar-shared/copy';
import { defaultTheme } from '@tekmadev/abar-shared/theme';
import { ReceiptText } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';

import { MenuLoadError } from '@/components/diner/menu-load-error';
import { OrderView } from '@/components/diner/order-view';
import { MessagePage } from '@/components/errors/message-page';
import { ThemeScope } from '@/components/theme/theme-scope';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton';
import { AppBanner } from '@/components/welcome/app-banner';
import { readSession } from '@/lib/auth/server';
import { getMyOrder, getMyOrderPerks, UserApiError } from '@/lib/auth/user-api';
import { isOrderId, readOrderNotes } from '@/lib/orders/paths';
import { reportServerError } from '@/lib/report-server-error';
import { getRestaurantProfile } from '@/lib/restaurants/api';
import { isValidSlug } from '@/lib/slug';
import { appBannerDismissed, openWelcomeOffer } from '@/lib/welcome/server';
import { appBannerText } from '@/lib/welcome/text';

/** An order is the diner's own: never in search results, never cached. */
export const metadata: Metadata = {
  title: t('cart.title'),
  robots: { index: false, follow: false },
};

/** A7: one of the diner's orders (`/r/<slug>/order/<id>`), right after placing it or later. */
export default function OrderPage({ params, searchParams }: PageProps<'/r/[slug]/order/[id]'>) {
  return (
    <Suspense fallback={<OrderSkeleton />}>
      <Order params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Order({
  params,
  searchParams,
}: Pick<PageProps<'/r/[slug]/order/[id]'>, 'params' | 'searchParams'>) {
  const { slug, id } = await params;
  if (!isValidSlug(slug)) return <OrderNotFound slug={null} />;
  const session = await readSession();
  if (!isOrderId(id) || session === null) return <OrderNotFound slug={slug} />;

  let found: Awaited<ReturnType<typeof load>>;
  try {
    found = await load(session.accessToken, slug, id.toLowerCase());
  } catch (error) {
    if (error instanceof UserApiError && error.failure === 'signed_out') {
      return <OrderNotFound slug={slug} />;
    }
    await reportServerError(error, 'order-page');
    return <MenuLoadError title={t('order.loadError')} />;
  }
  const { order, profile, perks } = found;
  // Someone else's order, or this restaurant's address with another restaurant's order.
  if (order === null || order.restaurant_id !== profile?.id) {
    return <OrderNotFound slug={profile === null ? null : slug} />;
  }

  return (
    <ThemeScope
      theme={profile.theme?.colors ?? defaultTheme}
      page={profile.page_theme}
      className="min-h-dvh bg-bg"
    >
      {(await appBannerDismissed()) ? null : <AppBanner text={appBannerText()} />}
      <OrderView
        order={order}
        profile={profile}
        perks={perks}
        giftOnOffer={openWelcomeOffer(profile) !== null}
        notes={readOrderNotes(await searchParams)}
      />
    </ThemeScope>
  );
}

async function load(accessToken: string, slug: string, id: string) {
  const [order, profile, perks] = await Promise.all([
    getMyOrder(accessToken, id),
    getRestaurantProfile(slug),
    // The order matters more: without what it gives the page still shows it.
    getMyOrderPerks(accessToken, id).catch(async (error: unknown) => {
      if (!(error instanceof UserApiError && error.failure === 'signed_out')) {
        await reportServerError(error, 'order-page');
      }
      return null;
    }),
  ]);
  return { order, profile, perks };
}

/** Signed out, someone else's order, or no such order: the page says the same for each. */
function OrderNotFound({ slug }: { slug: string | null }) {
  return (
    <MessagePage>
      <EmptyState
        headingLevel="h1"
        icon={<ReceiptText />}
        title={t('order.notFoundTitle')}
        body={t('order.notFoundBody')}
        action={
          slug === null ? undefined : (
            <Button asChild variant="secondary">
              <Link href={`/r/${slug}`} prefetch={false}>
                {t('order.backToMenu')}
              </Link>
            </Button>
          )
        }
      />
    </MessagePage>
  );
}

function OrderSkeleton() {
  return (
    <SkeletonGroup className="mx-auto flex min-h-dvh max-w-phone flex-col gap-6 bg-bg px-screen pt-6">
      <Skeleton className="h-9 w-2/3" />
      <Skeleton className="h-48 w-full rounded-card" />
      <Skeleton className="h-40 w-full rounded-card" />
      <Skeleton className="h-button-lg w-full rounded-pill" />
    </SkeletonGroup>
  );
}
