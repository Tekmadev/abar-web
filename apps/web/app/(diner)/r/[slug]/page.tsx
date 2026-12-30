import { t } from '@tekmadev/abar-shared/copy';
import { defaultTheme } from '@tekmadev/abar-shared/theme';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { Suspense } from 'react';

import { LoadingScreen } from '@/components/brand/loading-screen';
import { MenuLoadError } from '@/components/diner/menu-load-error';
import { RestaurantView } from '@/components/diner/restaurant-view';
import { ThemeScope } from '@/components/theme/theme-scope';
import { AppBanner } from '@/components/welcome/app-banner';
import { readMenuChatEnv } from '@/lib/env/menu-chat';
import { reportServerError } from '@/lib/report-server-error';
import { getPublishedMenu, getRestaurantProfile } from '@/lib/restaurants/api';
import { recordOpenAfterResponse } from '@/lib/restaurants/record-open';
import { isValidSlug } from '@/lib/slug';
import {
  appBannerDismissed,
  findWelcomeReward,
  signedInRewards,
  welcomeOfferView,
} from '@/lib/welcome/server';
import { appBannerText } from '@/lib/welcome/text';

/** Longest table label (`dining_tables.label`), as in the shared link rules. */
const MAX_TABLE_LABEL_LENGTH = 30;

export async function generateMetadata({ params }: PageProps<'/r/[slug]'>): Promise<Metadata> {
  const { slug } = await params;
  if (!isValidSlug(slug)) return { title: t('app.restaurant.notFoundTitle') };
  try {
    const profile = await getRestaurantProfile(slug);
    if (profile === null) return { title: t('app.restaurant.notFoundTitle') };
    // One address for search engines, whichever table's code led here.
    return { title: profile.name, alternates: { canonical: `/r/${slug}` } };
  } catch {
    return { title: t('app.restaurant.loadError') };
  }
}

/** A4: a restaurant's menu for diners on the web, opened from a table's QR code or a link. */
export default function RestaurantPage({ params, searchParams }: PageProps<'/r/[slug]'>) {
  return (
    <Suspense fallback={<LoadingScreen scene="table" />}>
      <Restaurant params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Restaurant({
  params,
  searchParams,
}: Pick<PageProps<'/r/[slug]'>, 'params' | 'searchParams'>) {
  const { slug } = await params;
  if (!isValidSlug(slug)) notFound();

  let data: Awaited<ReturnType<typeof load>>;
  const rewards = signedInRewards();
  try {
    data = await load(slug);
  } catch (error) {
    await reportServerError(error, 'restaurant-page');
    return <MenuLoadError />;
  }
  if (data.profile === null) notFound();
  // The app's Scan tab lists it among the diner's recently opened restaurants.
  await recordOpenAfterResponse(data.profile.slug);
  const bannerHidden = await appBannerDismissed();

  // Opening hours and sold-out times are read against this moment, here and in the browser.
  await connection();
  const now = new Date();
  const renderedAt = now.toISOString();
  const welcome = welcomeOfferView(data.profile, findWelcomeReward(await rewards, slug), now);
  const table = tableLabel((await searchParams).t);

  return (
    <ThemeScope
      theme={data.profile.theme?.colors ?? defaultTheme}
      page={data.profile.page_theme}
      className="min-h-dvh bg-bg"
    >
      {bannerHidden ? null : <AppBanner text={appBannerText()} />}
      <RestaurantView
        profile={data.profile}
        menu={data.menu}
        renderedAt={renderedAt}
        table={table}
        welcome={welcome}
        canAsk={readMenuChatEnv().ABAR_MENU_CHAT && data.profile.menu_chat}
      />
    </ThemeScope>
  );
}

async function load(slug: string) {
  const [profile, menu] = await Promise.all([getRestaurantProfile(slug), getPublishedMenu(slug)]);
  return { profile, menu };
}

/** The table from `?t=12`: shown as "Table 12". Anything empty or too long is ignored. */
function tableLabel(value: string | string[] | undefined): string | null {
  const label = (Array.isArray(value) ? value[0] : value)?.trim() ?? '';
  return label === '' || label.length > MAX_TABLE_LABEL_LENGTH ? null : label;
}
