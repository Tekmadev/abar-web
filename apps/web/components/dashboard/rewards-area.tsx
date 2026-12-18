import { getPointsRewards } from '@/lib/dashboard/api';

import { DashboardArea, type DashboardSearchParams } from './dashboard-area';
import { RewardsPageView } from './rewards-page';

/** C5, its first part: the rewards guests can get with points, or signing in to the page. */
export function RewardsArea({ searchParams }: { searchParams: DashboardSearchParams }) {
  return (
    <DashboardArea
      current="rewards"
      searchParams={searchParams}
      load={getPointsRewards}
      render={({ restaurant, page }) => (
        // Another restaurant starts the page afresh; a change to this one's rewards does not.
        <RewardsPageView key={restaurant.id} restaurant={restaurant} page={page} />
      )}
    />
  );
}
