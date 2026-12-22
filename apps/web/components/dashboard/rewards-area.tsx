import { UserApiError } from '@/lib/auth/user-api';
import { getPointsRewards } from '@/lib/dashboard/api';
import { getOpening } from '@/lib/dashboard/opening-api';
import { giftOnCard } from '@/lib/dashboard/opening-flow';

import { DashboardArea, type DashboardSearchParams } from './dashboard-area';
import { RewardsPageView } from './rewards-page';

/** C5, its first part: the rewards guests can get with points, or signing in to the page. */
export function RewardsArea({ searchParams }: { searchParams: DashboardSearchParams }) {
  return (
    <DashboardArea
      current="rewards"
      searchParams={searchParams}
      load={async (accessToken, restaurantId) => {
        const [rewards, opening] = await Promise.all([
          getPointsRewards(accessToken, restaurantId),
          // The rewards are what the page is for: they show without the gift too.
          getOpening(accessToken, restaurantId).catch((error: unknown) => {
            if (error instanceof UserApiError && error.failure === 'unavailable') return null;
            throw error;
          }),
        ]);
        return { rewards, opening };
      }}
      render={({ restaurant, page: { rewards, opening }, setup }) => (
        // Another restaurant starts the page afresh; a change to this one's rewards does not.
        <RewardsPageView
          key={restaurant.id}
          restaurant={restaurant}
          page={rewards}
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
