import { getStaff } from '@/lib/dashboard/api';

import { DashboardArea, type DashboardSearchParams } from './dashboard-area';
import { StaffPageView } from './staff-page';

/**
 * C6: the Staff page, or signing in to it. It is also what the dashboard's own address shows
 * until the dashboard has a home page (C3).
 */
export function StaffArea({ searchParams }: { searchParams: DashboardSearchParams }) {
  return (
    <DashboardArea
      current="staff"
      searchParams={searchParams}
      load={getStaff}
      render={({ restaurant, page, orders }) => (
        <StaffPageView
          // Another restaurant starts the page afresh; a change to this one's staff does not.
          key={restaurant.id}
          restaurant={restaurant}
          page={page}
          redeemHref={`${orders}/redeem`}
        />
      )}
    />
  );
}
