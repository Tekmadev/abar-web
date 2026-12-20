import { getRestaurantSettings } from '@/lib/dashboard/settings-api';
import { getRestaurantSetup } from '@/lib/dashboard/setup-api';

import { DashboardArea, type DashboardSearchParams } from './dashboard-area';
import { SettingsPageView } from './settings-page';

/** C10: a restaurant's settings, or signing in to them. */
export function SettingsArea({ searchParams }: { searchParams: DashboardSearchParams }) {
  return (
    <DashboardArea
      current="settings"
      searchParams={searchParams}
      load={async (accessToken, restaurantId) => {
        const [settings, setup] = await Promise.all([
          getRestaurantSettings(accessToken, restaurantId),
          getRestaurantSetup(accessToken, restaurantId),
        ]);
        return { settings, setup };
      }}
      render={({ restaurant, page: { settings, setup }, orders, dashboard, setup: setupHref }) => (
        // Another restaurant starts the page afresh; a change to this one does not.
        <SettingsPageView
          key={restaurant.id}
          restaurant={restaurant}
          settings={settings}
          setup={setup}
          hrefs={{
            details: `${setupHref}&step=basics`,
            look: `${setupHref}&step=brand`,
            orders: orders || '/',
            dashboard: dashboard || '/',
          }}
        />
      )}
    />
  );
}
