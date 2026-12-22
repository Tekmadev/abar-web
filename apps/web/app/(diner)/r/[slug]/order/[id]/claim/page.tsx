import { t } from '@tekmadev/abar-shared/copy';
import { tOrderPerks } from '@tekmadev/abar-shared/copy/order-perks';
import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { Suspense } from 'react';

import { MenuLoadError } from '@/components/diner/menu-load-error';
import { Skeleton, SkeletonGroup, SkeletonText } from '@/components/ui/skeleton';
import { ClaimScreen } from '@/components/welcome/claim-screen';
import { readSession } from '@/lib/auth/server';
import { sessionClaims } from '@/lib/auth/session';
import { getMyOrderPerks, getMyProfile, UserApiError } from '@/lib/auth/user-api';
import { readAuthEnv } from '@/lib/env/auth';
import { isOrderId, orderClaimPath, orderPath } from '@/lib/orders/paths';
import { asksToSignUp } from '@/lib/orders/perks';
import { reportServerError } from '@/lib/report-server-error';
import { getRestaurantProfile } from '@/lib/restaurants/api';
import { isValidSlug } from '@/lib/slug';
import { welcomeStart } from '@/lib/welcome/flow';

/** Signing up is personal: never in search results. */
export const metadata: Metadata = {
  title: tOrderPerks('signUp.metaTitle'),
  robots: { index: false, follow: false },
};

/**
 * A2: signing up for what an order gives, the welcome gift and its points
 * (`/r/<slug>/order/<id>/claim`), from the card on the order's page (`OrderPerks`). Anyone with
 * nothing to sign up for goes back to that page, which says what there is to say.
 */
export default function ClaimPage(props: PageProps<'/r/[slug]/order/[id]/claim'>) {
  return (
    <Suspense fallback={<ClaimSkeleton />}>
      <Claim {...props} />
    </Suspense>
  );
}

async function Claim({ params, searchParams }: PageProps<'/r/[slug]/order/[id]/claim'>) {
  const { slug, id } = await params;
  if (!isValidSlug(slug) || !isOrderId(id)) notFound();
  const orderId = id.toLowerCase();
  const back = orderPath(slug, orderId);
  const session = await readSession();
  if (session === null) redirect(back);

  let found: Awaited<ReturnType<typeof load>>;
  try {
    found = await load(session.accessToken, slug, orderId);
  } catch (error) {
    if (error instanceof UserApiError && error.failure === 'signed_out') redirect(back);
    await reportServerError(error, 'claim-page');
    return <MenuLoadError title={t('order.loadError')} />;
  }
  const { perks, profile, myProfile } = found;
  if (profile === null) notFound();
  if (!asksToSignUp(perks)) redirect(back);

  const google = readAuthEnv().ABAR_GOOGLE_SIGN_IN;
  return (
    <ClaimScreen
      profile={profile}
      orderId={orderId}
      perks={perks}
      start={welcomeStart(sessionClaims(session), myProfile)}
      googleHref={
        google ? `/auth/google?next=${encodeURIComponent(orderClaimPath(slug, orderId))}` : null
      }
      googleFailed={(await searchParams).google === 'failed'}
    />
  );
}

async function load(accessToken: string, slug: string, orderId: string) {
  const [perks, profile, myProfile] = await Promise.all([
    getMyOrderPerks(accessToken, orderId),
    getRestaurantProfile(slug),
    // The steps then start empty.
    getMyProfile(accessToken).catch(async (error: unknown) => {
      await reportServerError(error, 'claim-page');
      return null;
    }),
  ]);
  return { perks, profile, myProfile };
}

function ClaimSkeleton() {
  return (
    <SkeletonGroup className="mx-auto flex min-h-dvh max-w-phone flex-col gap-5 bg-bg px-screen pt-6">
      <Skeleton className="h-48 w-full rounded-reward-card" />
      <SkeletonText lines={2} />
      <Skeleton className="h-input w-full rounded-input" />
      <Skeleton className="h-button-lg w-full rounded-pill" />
    </SkeletonGroup>
  );
}
