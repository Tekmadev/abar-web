import { t } from '@tekmadev/abar-shared/copy';
import type { MyReward } from '@tekmadev/abar-shared/schemas';
import { TicketX } from 'lucide-react';
import type { Metadata } from 'next';
import { connection } from 'next/server';
import { Suspense } from 'react';

import { MenuLoadError } from '@/components/diner/menu-load-error';
import { MessagePage } from '@/components/errors/message-page';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton';
import { RewardScreen } from '@/components/welcome/reward-screen';
import { readSession } from '@/lib/auth/server';
import { getMyProfile, getMyRewards, UserApiError } from '@/lib/auth/user-api';
import { reportServerError } from '@/lib/report-server-error';
import { getRestaurantProfile } from '@/lib/restaurants/api';
import { appBannerDismissed } from '@/lib/welcome/server';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A reward is the diner's own: never in search results, never cached. */
export const metadata: Metadata = {
  title: t('reward.readyTitle'),
  robots: { index: false, follow: false },
};

/** A3: one of the signed-in diner's rewards (`/rewards/<id>`), right after claiming it or later. */
export default function RewardPage({ params, searchParams }: PageProps<'/rewards/[id]'>) {
  return (
    <Suspense fallback={<RewardSkeleton />}>
      <Reward params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Reward({
  params,
  searchParams,
}: Pick<PageProps<'/rewards/[id]'>, 'params' | 'searchParams'>) {
  const { id } = await params;
  const session = await readSession();
  if (!UUID.test(id) || session === null) return <RewardNotFound />;

  let rewards: MyReward[];
  try {
    rewards = await getMyRewards(session.accessToken);
  } catch (error) {
    if (error instanceof UserApiError && error.failure === 'signed_out') return <RewardNotFound />;
    await reportServerError(error, 'reward-page');
    return <MenuLoadError />;
  }
  const reward = rewards.find((candidate) => candidate.id === id.toLowerCase());
  if (reward === undefined) return <RewardNotFound />;

  // Dates and time left are read against this moment.
  await connection();
  const now = new Date();
  const profile = await getRestaurantProfile(reward.restaurant_slug).catch(() => null);
  const query = await searchParams;
  const note = query.new === '1' ? 'new' : query.again === '1' ? 'again' : null;
  // A gift just claimed is the moment to ask for an email, if the account has none.
  const account = note === 'new' ? await getMyProfile(session.accessToken).catch(() => null) : null;
  const google = query.google === 'linked' ? true : query.google === 'not_linked' ? false : null;

  return (
    <RewardScreen
      reward={reward}
      now={now}
      timeZone={profile?.timezone ?? DEFAULT_TIME_ZONE}
      currency={profile?.currency ?? DEFAULT_CURRENCY}
      note={note}
      googleLinked={google}
      hasEmail={account === null ? undefined : account.email !== null}
      bannerHidden={await appBannerDismissed()}
    />
  );
}

/** A restaurant that left Abar keeps its rewards readable: in Canadian dollars and Toronto time. */
const DEFAULT_TIME_ZONE = 'America/Toronto';
const DEFAULT_CURRENCY = 'CAD';

/** Signed out, someone else's reward, or no such reward: the page says the same for each. */
function RewardNotFound() {
  return (
    <MessagePage>
      <EmptyState
        headingLevel="h1"
        icon={<TicketX />}
        title={t('reward.notFoundTitle')}
        body={t('reward.notFoundBody')}
      />
    </MessagePage>
  );
}

function RewardSkeleton() {
  return (
    <SkeletonGroup className="mx-auto flex min-h-dvh max-w-phone flex-col gap-6 bg-bg px-screen pt-6">
      <Skeleton className="h-9 w-2/3" />
      <Skeleton className="h-96 w-full rounded-reward-card" />
      <Skeleton className="h-button-lg w-full rounded-pill" />
    </SkeletonGroup>
  );
}
