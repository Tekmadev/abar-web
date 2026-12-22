import { UserApiError } from '@/lib/auth/user-api';
import { getPointsRewards } from '@/lib/dashboard/api';
import { getAutomations } from '@/lib/dashboard/automations-api';
import { getOpening } from '@/lib/dashboard/opening-api';
import { giftOnCard } from '@/lib/dashboard/opening-flow';

import { DashboardArea, type DashboardSearchParams } from './dashboard-area';
import { RewardsPageView } from './rewards-page';

/**
 * C5: the rewards guests can get with points, and the gifts and reminders that go out by
 * themselves; or signing in to the page.
 */
export function RewardsArea({ searchParams }: { searchParams: DashboardSearchParams }) {
  return (
    <DashboardArea
      current="rewards"
      searchParams={searchParams}
      load={async (accessToken, restaurantId) => {
        const [rewards, opening, automations] = await Promise.all([
          getPointsRewards(accessToken, restaurantId),
          // The rewards are what the page is for: they show without the rest too.
          getOpening(accessToken, restaurantId).catch(nothingWhenOut),
          getAutomations(accessToken, restaurantId).catch(nothingWhenOut),
        ]);
        return { rewards, opening, automations };
      }}
      render={({ restaurant, page: { rewards, opening, automations }, setup }) => (
        // Another restaurant starts the page afresh; a change to this one's rewards does not.
        <RewardsPageView
          key={restaurant.id}
          restaurant={restaurant}
          page={rewards}
          automations={automations ?? undefined}
          welcome={
            opening === null
              ? undefined
              : {
                  gift: giftOnCard(opening.gift),
                  takesOrders: opening.takes_orders,
                  href: `${setup}&step=offer`,
                }
          }
        />
      )}
    />
  );
}

/** Null for a part the database did not answer about. A sign-in that ended is no such thing. */
function nothingWhenOut(error: unknown): null {
  if (error instanceof UserApiError && error.failure === 'unavailable') return null;
  throw error;
}
