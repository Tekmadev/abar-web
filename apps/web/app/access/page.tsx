import { t } from '@tekmadev/abar-shared/copy';
import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import Link from 'next/link';
import { connection } from 'next/server';
import { Suspense } from 'react';

import { TeamAccessForm } from '@/components/access/team-access-form';
import { AbarLogo } from '@/components/brand/abar-logo';
import { BannerBase } from '@/components/ui/banner-base';
import { buttonVariants } from '@/components/ui/button-variants';
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton';
import { signOutTeamAccessAction } from '@/lib/access/action';
import { teamAccessStatus } from '@/lib/access/config';
import { TEAM_ACCESS_DAYS } from '@/lib/access/state';
import { TEAM_ACCESS_COOKIE } from '@/lib/access/token';

export const metadata: Metadata = {
  title: t('access.metaTitle'),
  robots: { index: false, follow: false },
};

/**
 * Team access before launch (lib/access). The Abar team enters a code here and then sees the
 * whole site on abar.food, while everyone else sees the opening-soon page (proxy.ts). Linked from
 * nowhere and not indexed. Reads the settings and the cookie on each request.
 */
export default function AccessPage() {
  return (
    <main
      id="main"
      className="mx-auto flex min-h-dvh max-w-phone flex-col justify-center gap-6 px-screen py-12"
    >
      <AbarLogo priority />
      <h1 className="font-heading text-h1 text-ink">{t('access.title')}</h1>
      <Suspense
        fallback={
          <SkeletonGroup className="flex flex-col gap-5">
            <Skeleton className="h-input" />
            <Skeleton className="h-button" />
          </SkeletonGroup>
        }
      >
        <AccessPanel />
      </Suspense>
    </main>
  );
}

/** The form, or, with access on this device already, a way into the site and a sign-out. */
async function AccessPanel() {
  // The cookie's expiry is checked against the clock, so this part renders per request only.
  await connection();
  const status = teamAccessStatus((await cookies()).get(TEAM_ACCESS_COOKIE)?.value);
  if (status === 'off') return <BannerBase tone="info" title={t('access.off')} />;
  if (status === 'none') return <TeamAccessForm />;

  return (
    <div className="flex flex-col gap-5">
      <BannerBase tone="success" title={t('access.granted')}>
        {t('access.grantedHint', { days: TEAM_ACCESS_DAYS })}
      </BannerBase>
      <Link href="/" className={buttonVariants({ fullWidth: true })}>
        {t('access.open')}
      </Link>
      <form action={signOutTeamAccessAction}>
        <button type="submit" className={buttonVariants({ variant: 'secondary', fullWidth: true })}>
          {t('access.signOut')}
        </button>
      </form>
    </div>
  );
}
