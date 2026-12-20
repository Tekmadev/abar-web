import { cardRestaurant, loadCodes } from '@/lib/dashboard/codes';
import { mediaUrl } from '@/lib/restaurants/labels';

import { CodesPageView } from './codes-page';
import { DashboardArea, type DashboardSearchParams } from './dashboard-area';

/** C4: the restaurant's tables with their QR codes, or signing in to the page. */
export function CodesArea({ searchParams }: { searchParams: DashboardSearchParams }) {
  return (
    <DashboardArea
      current="codes"
      searchParams={searchParams}
      load={loadCodes}
      render={({ restaurant, page, dashboard, setup }) => (
        // Another restaurant starts the page afresh; a change to this one's tables does not.
        <CodesPageView
          key={restaurant.id}
          restaurant={restaurant}
          opening={page.opening}
          card={cardRestaurant(restaurant, page)}
          logo={mediaUrl(page.setup.logo_path, 'logo')}
          hrefs={{ codes: `${dashboard}/codes`, setup }}
        />
      )}
    />
  );
}
