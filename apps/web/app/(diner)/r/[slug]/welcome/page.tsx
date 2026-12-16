import { promoConsentText } from '@tekmadev/abar-shared/consent-wordings';
import { t } from '@tekmadev/abar-shared/copy';
import type { MyReward } from '@tekmadev/abar-shared/schemas';
import { defaultTheme } from '@tekmadev/abar-shared/theme';
import { ChevronLeft, Gift } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { Suspense } from 'react';

import { MenuLoadError } from '@/components/diner/menu-load-error';
import { ThemeScope } from '@/components/theme/theme-scope';
import { Button, iconButtonVariants } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton, SkeletonGroup, SkeletonText } from '@/components/ui/skeleton';
import { AppBanner } from '@/components/welcome/app-banner';
import { GiftTicket } from '@/components/welcome/gift-ticket';
import { WelcomeClaim } from '@/components/welcome/welcome-claim';
import { claimPagePath } from '@/lib/auth/google';
import { readLinked, readSession } from '@/lib/auth/server';
import { sessionClaims } from '@/lib/auth/session';
import { getMyProfile, getMyRewards, type MyProfile } from '@/lib/auth/user-api';
import { readAuthEnv } from '@/lib/env/auth';
import { withLinks } from '@/lib/linked-text';
import { reportServerError } from '@/lib/report-server-error';
import { getRestaurantProfile } from '@/lib/restaurants/api';
import { mediaUrl } from '@/lib/restaurants/labels';
import { PRIVACY_PATH, TERMS_PATH } from '@/lib/routing/prelaunch';
import { isValidSlug } from '@/lib/slug';
import { rewardPath, welcomeStart } from '@/lib/welcome/flow';
import { appBannerDismissed, findWelcomeReward, welcomeOfferView } from '@/lib/welcome/server';
import { appBannerText } from '@/lib/welcome/text';

/** Signing up is personal: never in search results. */
export const metadata: Metadata = {
  title: t('welcome.signUpTitle'),
  robots: { index: false, follow: false },
};

/** A2: signing up for a restaurant's welcome gift (`/r/<slug>/welcome`). */
export default function WelcomePage({ params, searchParams }: PageProps<'/r/[slug]/welcome'>) {
  return (
    <Suspense fallback={<WelcomeSkeleton />}>
      <Welcome params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Welcome({
  params,
  searchParams,
}: Pick<PageProps<'/r/[slug]/welcome'>, 'params' | 'searchParams'>) {
  const { slug } = await params;
  if (!isValidSlug(slug)) notFound();

  let profile: Awaited<ReturnType<typeof getRestaurantProfile>>;
  try {
    profile = await getRestaurantProfile(slug);
  } catch (error) {
    await reportServerError(error, 'welcome');
    return <MenuLoadError />;
  }
  if (profile === null) notFound();

  const session = await readSession();
  const claims = session === null ? null : sessionClaims(session);
  let myProfile: MyProfile | null = null;
  let rewards: MyReward[] = [];
  if (session !== null && claims !== null && !claims.isAnonymous) {
    // Either can fail without stopping the claim: the steps then start empty, and claiming
    // finds a reward the diner already has.
    [myProfile, rewards] = await Promise.all([
      getMyProfile(session.accessToken).catch(async (error: unknown) => {
        await reportServerError(error, 'welcome');
        return null;
      }),
      getMyRewards(session.accessToken).catch(async (error: unknown) => {
        await reportServerError(error, 'welcome');
        return [];
      }),
    ]);
  }
  const existing = findWelcomeReward(rewards, slug);
  // Right after connecting Google, the reward page says whether it worked.
  if (existing !== null) redirect(rewardPath(existing.id, 'again', await readLinked()));

  const offer = welcomeOfferView(profile, null);
  const bannerHidden = await appBannerDismissed();
  const google = readAuthEnv().ABAR_GOOGLE_SIGN_IN;
  const query = await searchParams;
  const menuPath = `/r/${slug}`;

  return (
    <ThemeScope
      theme={profile.theme?.colors ?? defaultTheme}
      page={profile.page_theme}
      className="min-h-dvh bg-bg"
    >
      {bannerHidden ? null : <AppBanner text={appBannerText()} />}
      <header className="bg-header-bg text-on-header">
        <div className="mx-auto flex w-full max-w-phone items-center gap-2 py-2 pr-screen pl-2">
          <Link
            href={menuPath}
            // The menu's scripts are not loaded ahead: they would count against this page's
            // script budget (see lighthouserc.cjs). The diner usually came from the menu.
            prefetch={false}
            aria-label={t('common.back')}
            className={iconButtonVariants({ variant: 'ghost' })}
          >
            <ChevronLeft aria-hidden="true" />
          </Link>
          <p className="min-w-0 flex-1 font-heading text-h3">{profile.name}</p>
        </div>
      </header>
      <main
        id="main"
        className="mx-auto flex w-full max-w-phone flex-col gap-6 px-screen pt-6 pb-12"
      >
        {offer === null ? (
          <EmptyState
            headingLevel="h1"
            icon={<Gift />}
            title={t('welcome.results.no_offer')}
            action={
              <Button asChild>
                <Link href={menuPath} prefetch={false}>
                  {t('reward.seeMenu')}
                </Link>
              </Button>
            }
          />
        ) : (
          <>
            <GiftTicket
              label={t('welcome.badge')}
              restaurantName={profile.name}
              logo={mediaUrl(profile.logo_path, 'logo')}
              title={offer.title}
              titleAs="h1"
              description={offer.description}
              stub={
                <ul className="flex flex-col gap-1 text-small text-muted">
                  {[...offer.rules, offer.validFor].map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              }
            />
            <WelcomeClaim
              restaurant={{ slug, name: profile.name }}
              start={welcomeStart(claims, myProfile)}
              googleHref={
                google ? `/auth/google?next=${encodeURIComponent(claimPagePath(slug))}` : null
              }
              googleFailed={query.google === 'failed'}
              termsParts={withLinks((marks) => t('welcome.acceptTerms.label', marks), {
                terms: { text: t('welcome.acceptTerms.terms'), href: TERMS_PATH },
                privacy: { text: t('welcome.acceptTerms.privacy'), href: PRIVACY_PATH },
              })}
              promoText={promoConsentText(profile.name)}
            />
          </>
        )}
      </main>
    </ThemeScope>
  );
}

function WelcomeSkeleton() {
  return (
    <SkeletonGroup className="mx-auto flex min-h-dvh max-w-phone flex-col gap-5 bg-bg px-screen pt-6">
      <Skeleton className="h-chip w-32 rounded-pill" />
      <Skeleton className="h-9 w-3/4" />
      <SkeletonText lines={2} />
      <Skeleton className="h-input w-full rounded-input" />
      <Skeleton className="h-button-lg w-full rounded-pill" />
    </SkeletonGroup>
  );
}
