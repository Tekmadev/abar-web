import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import type { ManagedRestaurant } from '@tekmadev/abar-shared/schemas';
import {
  ClipboardList,
  Gift,
  House,
  IdCard,
  ListChecks,
  QrCode,
  Settings,
  UtensilsCrossed,
} from 'lucide-react';
import type { ReactNode } from 'react';

import { AbarLogo } from '@/components/brand/abar-logo';
import { PhotoTile } from '@/components/diner/parts';
import { iconButtonVariants } from '@/components/ui/button-variants';
import { cn } from '@/lib/cn';
import { mediaUrl } from '@/lib/restaurants/labels';

import { RestaurantPicker, SignOutButton } from './dashboard-controls';

/** The dashboard's own pages, as its menu names them. */
export type DashboardPageKey = 'home' | 'menu' | 'codes' | 'rewards' | 'staff' | 'settings';

export interface DashboardFrameProps {
  current: DashboardPageKey;
  restaurant: ManagedRestaurant;
  restaurants: ManagedRestaurant[];
  signedInAs: string | null;
  /** Where the dashboard's pages and the Orders screen are on this host. */
  hrefs: Record<DashboardPageKey | 'orders', string> & {
    /** The setup pages, while the restaurant is not live yet. */
    setup: string | null;
  };
  children: ReactNode;
}

/**
 * The owner's dashboard around a page (C1 to C10): whose restaurant it is, the pages, and who is
 * signed in. A column at the side on a computer, two short rows on a phone. The menu lists only
 * pages that exist; each later page adds itself.
 */
export function DashboardFrame({
  current,
  restaurant,
  restaurants,
  signedInAs,
  hrefs,
  children,
}: DashboardFrameProps) {
  const logo = mediaUrl(restaurant.logo_path, 'logo');
  return (
    <div className="flex min-h-dvh flex-col bg-bg lg:flex-row">
      <header className="flex flex-col gap-3 border-b border-line bg-surface px-screen pt-4 pb-3 lg:sticky lg:top-0 lg:h-dvh lg:w-64 lg:shrink-0 lg:gap-5 lg:border-r lg:border-b-0 lg:p-4 lg:pt-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <AbarLogo size="sm" priority />
          <div className="flex items-center gap-2 lg:hidden">
            {/* The row of pages has no room for a seventh on a phone. */}
            <a
              href={hrefs.settings}
              aria-label={tStaff('dashboard.nav.settings')}
              title={tStaff('dashboard.nav.settings')}
              aria-current={current === 'settings' ? 'page' : undefined}
              className={cn(
                iconButtonVariants({ variant: 'quiet' }),
                current === 'settings' && 'bg-primary-soft text-ink',
              )}
            >
              <Settings aria-hidden="true" />
            </a>
            <SignOutButton />
          </div>
        </div>
        <div className="flex items-center gap-3">
          {logo === null ? (
            <span
              aria-hidden="true"
              className="flex size-11 shrink-0 items-center justify-center rounded-logo bg-sunken font-heading text-h3 text-ink"
            >
              {restaurant.name.charAt(0)}
            </span>
          ) : (
            <PhotoTile src={logo} className="size-11 shrink-0 rounded-logo bg-sunken" />
          )}
          <div className="flex min-w-0 flex-1 flex-col">
            {restaurants.length > 1 ? (
              <RestaurantPicker current={restaurant.slug} restaurants={restaurants} />
            ) : (
              <>
                <p className="truncate text-body font-semibold text-ink">{restaurant.name}</p>
                <p className="text-small text-muted">
                  {tStaff(`dashboard.role.${restaurant.role}`)}
                </p>
              </>
            )}
          </div>
        </div>
        <nav aria-label={tStaff('dashboard.nav.label')}>
          <ul className="flex *:flex-1 max-lg:flex-wrap md:gap-1 md:*:flex-none lg:flex-col">
            <li>
              {/* One of the two: before it opens, a restaurant has no numbers to look at. */}
              {hrefs.setup === null ? (
                <NavLink href={hrefs.home} icon={<House />} current={current === 'home'}>
                  {tStaff('dashboard.nav.home')}
                </NavLink>
              ) : (
                <NavLink href={hrefs.setup} icon={<ListChecks />}>
                  {tStaff('dashboard.nav.setup')}
                </NavLink>
              )}
            </li>
            <li>
              <NavLink href={hrefs.menu} icon={<UtensilsCrossed />} current={current === 'menu'}>
                {tStaff('dashboard.nav.menu')}
              </NavLink>
            </li>
            <li>
              <NavLink href={hrefs.codes} icon={<QrCode />} current={current === 'codes'}>
                {tStaff('dashboard.nav.codes')}
              </NavLink>
            </li>
            <li>
              <NavLink href={hrefs.rewards} icon={<Gift />} current={current === 'rewards'}>
                {tStaff('dashboard.nav.rewards')}
              </NavLink>
            </li>
            <li>
              <NavLink href={hrefs.staff} icon={<IdCard />} current={current === 'staff'}>
                {tStaff('dashboard.nav.staff')}
              </NavLink>
            </li>
            <li>
              <NavLink href={hrefs.orders} icon={<ClipboardList />}>
                {tStaff('dashboard.nav.orders')}
              </NavLink>
            </li>
            <li className="max-lg:hidden">
              <NavLink href={hrefs.settings} icon={<Settings />} current={current === 'settings'}>
                {tStaff('dashboard.nav.settings')}
              </NavLink>
            </li>
          </ul>
        </nav>
        <div className="mt-auto hidden flex-col items-start gap-1 lg:flex">
          {signedInAs === null ? null : (
            <p className="text-small text-muted">
              {tStaff('ordersScreen.setup.signedInAs', { who: signedInAs })}
            </p>
          )}
          <SignOutButton />
        </div>
      </header>
      <main id="main" className="min-w-0 flex-1 px-screen py-6 lg:px-9 lg:py-8">
        {children}
      </main>
    </div>
  );
}

function NavLink({
  href,
  icon,
  current = false,
  children,
}: {
  href: string;
  icon: ReactNode;
  current?: boolean;
  children: ReactNode;
}) {
  return (
    // A plain link: the Orders screen may be on another host. On a phone the icon goes over the
    // word, so six pages fit on the narrowest one.
    <a
      href={href}
      aria-current={current ? 'page' : undefined}
      className={cn(
        'flex min-h-touch items-center rounded-input px-3 whitespace-nowrap transition-colors duration-(--abar-duration-fast) ease-move focus-visible:focus-ring max-md:flex-col max-md:gap-1 max-md:px-1 max-md:py-2 max-md:text-center max-md:text-caption md:gap-3 md:text-body [&_svg]:size-5',
        current
          ? 'bg-primary-soft font-semibold text-ink'
          : 'text-muted hover:bg-sunken hover:text-ink',
      )}
    >
      <span aria-hidden="true">{icon}</span>
      {children}
    </a>
  );
}
