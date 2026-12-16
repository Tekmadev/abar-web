import { t } from '@tekmadev/abar-shared/copy';
import { defaultTheme } from '@tekmadev/abar-shared/theme';
import { ReceiptText } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';

import { MenuLoadError } from '@/components/diner/menu-load-error';
import { OrderView } from '@/components/diner/order-view';
import { ThemeScope } from '@/components/theme/theme-scope';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton';
import { AppBanner } from '@/components/welcome/app-banner';
import { readSession } from '@/lib/auth/server';
import { getMyOrder, UserApiError } from '@/lib/auth/user-api';
import { reportServerError } from '@/lib/report-server-error';
import { getRestaurantProfile } from '@/lib/restaurants/api';
import { isValidSlug } from '@/lib/slug';
import { appBannerDismissed } from '@/lib/welcome/server';
import { appBannerText } from '@/lib/welcome/text';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
  if (!UUID.test(id) || session === null) return <OrderNotFound slug={slug} />;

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
  const { order, profile } = found;
  // Someone else's order, or this restaurant's address with another restaurant's order.
  if (order === null || order.restaurant_id !== profile?.id) {
    return <OrderNotFound slug={profile === null ? null : slug} />;
  }
  const fresh = (await searchParams).new === '1';

  return (
    <ThemeScope
      theme={profile.theme?.colors ?? defaultTheme}
      page={profile.page_theme}
      className="min-h-dvh bg-bg"
    >
      {(await appBannerDismissed()) ? null : <AppBanner text={appBannerText()} />}
      <OrderView order={order} profile={profile} fresh={fresh} />
    </ThemeScope>
  );
}

async function load(accessToken: string, slug: string, id: string) {
  const [order, profile] = await Promise.all([
    getMyOrder(accessToken, id),
    getRestaurantProfile(slug),
  ]);
  return { order, profile };
}

/** Signed out, someone else's order, or no such order: the page says the same for each. */
function OrderNotFound({ slug }: { slug: string | null }) {
  return (
    <main
      id="main"
      className="mx-auto flex min-h-dvh max-w-phone flex-col justify-center px-screen"
    >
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
    </main>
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
