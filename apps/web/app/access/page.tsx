import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import { ChevronRight } from 'lucide-react';
import type { Metadata } from 'next';
import { cookies, headers } from 'next/headers';
import { connection } from 'next/server';
import { Suspense } from 'react';

import { TeamAccessForm } from '@/components/access/team-access-form';
import { AbarLogo } from '@/components/brand/abar-logo';
import { BannerBase } from '@/components/ui/banner-base';
import { buttonVariants } from '@/components/ui/button-variants';
import { Card } from '@/components/ui/card';
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton';
import { signOutTeamAccessAction } from '@/lib/access/action';
import { teamAccessStatus } from '@/lib/access/config';
import { type TeamStartLink, teamStartLinks } from '@/lib/access/start-links';
import { TEAM_ACCESS_DAYS } from '@/lib/access/state';
import { TEAM_ACCESS_COOKIE } from '@/lib/access/token';
import { publicEnv } from '@/lib/env/public';
import { readTeamAccessEnv } from '@/lib/env/team-access';

export const metadata: Metadata = {
  title: tStaff('access.metaTitle'),
  robots: { index: false, follow: false },
};

/**
 * Team access before launch (lib/access). The Abar team enters a code here and then sees the
 * whole site on abar.food, while everyone else sees the opening-soon page (proxy.ts). Once in, the
 * page lists what there is to test, each with its full address. Linked from nowhere and not
 * indexed. Reads the settings and the cookie on each request.
 */
export default function AccessPage() {
  return (
    <main
      id="main"
      className="mx-auto flex min-h-dvh max-w-phone flex-col justify-center gap-6 px-screen py-12"
    >
      <AbarLogo priority />
      <h1 className="font-heading text-h1 text-ink">{tStaff('access.title')}</h1>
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

/** The form, or, with access on this device already, what to test and a sign-out. */
async function AccessPanel() {
  // The cookie's expiry is checked against the clock, so this part renders per request only.
  await connection();
  const env = readTeamAccessEnv();
  const status = teamAccessStatus((await cookies()).get(TEAM_ACCESS_COOKIE)?.value, env);
  if (status === 'off') return <BannerBase tone="info" title={tStaff('access.off')} />;
  if (status === 'none') return <TeamAccessForm />;

  const rootDomain = publicEnv.NEXT_PUBLIC_ROOT_DOMAIN;
  const links = teamStartLinks({
    host: (await headers()).get('host') ?? rootDomain,
    rootDomain,
    restaurantSlug: env.ABAR_TEAM_RESTAURANT_SLUG,
    tableCode: env.ABAR_TEAM_TABLE_CODE,
  });

  return (
    <div className="flex flex-col gap-8">
      <BannerBase tone="success" title={tStaff('access.granted')}>
        {tStaff('access.grantedHint', { days: TEAM_ACCESS_DAYS })}
      </BannerBase>
      <section aria-labelledby="team-start-title" className="flex flex-col gap-3">
        <h2 id="team-start-title" className="font-heading text-h2 text-balance text-ink">
          {tStaff('access.start.title')}
        </h2>
        <ul className="flex flex-col gap-3">
          {links.map((link) => (
            <li key={link.key}>
              <StartLink link={link} domain={rootDomain} />
            </li>
          ))}
        </ul>
        {env.ABAR_TEAM_RESTAURANT_SLUG === undefined ? (
          <p className="text-small text-pretty text-muted">{tStaff('access.start.noRestaurant')}</p>
        ) : null}
      </section>
      <form action={signOutTeamAccessAction}>
        <button type="submit" className={buttonVariants({ variant: 'secondary', fullWidth: true })}>
          {tStaff('access.signOut')}
        </button>
      </form>
    </div>
  );
}

/** One part of the site: what it is, what to try there, and its address to copy. */
function StartLink({ link, domain }: { link: TeamStartLink; domain: string }) {
  const words = START_WORDS[link.key];
  return (
    <Card asChild interactive className="flex items-center gap-3">
      <a href={link.href}>
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="text-body font-semibold text-ink">{words.title}</span>
          <span className="text-small text-pretty text-muted">{words.body(domain)}</span>
          <span className="text-small break-all text-ink underline underline-offset-2">
            {link.href}
          </span>
        </span>
        <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-muted" />
      </a>
    </Card>
  );
}

const START_WORDS: Record<
  TeamStartLink['key'],
  { title: string; body: (domain: string) => string }
> = {
  restaurant: {
    title: tStaff('access.start.restaurant.title'),
    body: () => tStaff('access.start.restaurant.body'),
  },
  table: {
    title: tStaff('access.start.table.title'),
    body: () => tStaff('access.start.table.body'),
  },
  welcome: {
    title: tStaff('access.start.welcome.title'),
    body: () => tStaff('access.start.welcome.body'),
  },
  setup: {
    title: tStaff('access.start.setup.title'),
    body: () => tStaff('access.start.setup.body'),
  },
  home: {
    title: tStaff('access.start.home.title'),
    body: () => tStaff('access.start.home.body'),
  },
  menu: {
    title: tStaff('access.start.menu.title'),
    body: () => tStaff('access.start.menu.body'),
  },
  codes: {
    title: tStaff('access.start.codes.title'),
    body: () => tStaff('access.start.codes.body'),
  },
  orders: {
    title: tStaff('access.start.orders.title'),
    body: () => tStaff('access.start.orders.body'),
  },
  staff: {
    title: tStaff('access.start.staff.title'),
    body: () => tStaff('access.start.staff.body'),
  },
  rewards: {
    title: tStaff('access.start.rewards.title'),
    body: () => tStaff('access.start.rewards.body'),
  },
  settings: {
    title: tStaff('access.start.settings.title'),
    body: () => tStaff('access.start.settings.body'),
  },
  redeem: {
    title: tStaff('access.start.redeem.title'),
    body: () => tStaff('access.start.redeem.body'),
  },
  openingSoon: {
    title: tStaff('access.start.openingSoon.title'),
    body: (domain) => tStaff('access.start.openingSoon.body', { domain }),
  },
};
