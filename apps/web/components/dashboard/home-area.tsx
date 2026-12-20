import { NUMBERS_DAYS, type NumbersDays } from '@tekmadev/abar-shared/schemas';

import { UserApiError } from '@/lib/auth/user-api';
import { daysFrom } from '@/lib/dashboard/home-flow';
import { getRestaurantNumbers } from '@/lib/dashboard/numbers-api';

import { DashboardArea, type DashboardSearchParams } from './dashboard-area';
import { HomePageView } from './home-page';

/** C3: the dashboard's own address, or signing in to it. */
export async function HomeArea({ searchParams }: { searchParams: DashboardSearchParams }) {
  const days = daysFrom((await searchParams).days);
  return (
    <DashboardArea
      current="home"
      searchParams={searchParams}
      load={(accessToken, restaurantId) =>
        // The way to the other pages stays when the numbers cannot be read.
        getRestaurantNumbers(accessToken, restaurantId, days).catch((error: unknown) => {
          if (error instanceof UserApiError && error.failure === 'unavailable') return null;
          throw error;
        })
      }
      render={({ restaurant, page, dashboard, setup, menus }) => {
        const home = `${dashboard || '/'}${menus.query}`;
        const of = (each: NumbersDays) =>
          each === NUMBERS_DAYS[0]
            ? home
            : `${home}${menus.query === '' ? '?' : '&'}days=${String(each)}`;
        return (
          <HomePageView
            restaurant={restaurant}
            days={days}
            numbers={page}
            hrefs={{
              setup,
              codes: `${dashboard}/codes${menus.query}`,
              gift: `${setup}&step=offer`,
              rewards: `${dashboard}/rewards${menus.query}`,
              staff: `${dashboard}/staff${menus.query}`,
              settings: `${dashboard}/settings${menus.query}`,
              days: { 7: of(7), 30: of(30), 90: of(90) },
            }}
          />
        );
      }}
    />
  );
}
