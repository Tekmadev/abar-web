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
import { Skeleton, SkeletonGroup, SkeletonText } from '@/components/ui/skeleton';
import { cn } from '@/lib/cn';
import { mediaUrl } from '@/lib/restaurants/labels';

import { RestaurantPicker, SignOutButton } from './dashboard-controls';

/** The dashboard's own pages, as its menu names them. */
export type DashboardPageKey = 'home' | 'menu' | 'codes' | 'rewards' | 'staff' | 'settings';

/** Where the dashboard's pages and the Orders screen are on this host. */
type DashboardHrefs = Record<DashboardPageKey | 'orders', string> & {
  /** The setup pages, while the restaurant is not live yet. */
  setup: string | null;
};

export interface DashboardFrameProps {
  current: DashboardPageKey;
  restaurant: ManagedRestaurant;
  restaurants: ManagedRestaurant[];
  signedInAs: string | null;
  hrefs: DashboardHrefs;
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
    <FrameShell
      current={current}
      hrefs={hrefs}
      logo={
        logo === null ? (
          <span
            aria-hidden="true"
            className="flex size-11 shrink-0 items-center justify-center rounded-logo bg-sunken font-heading text-h3 text-ink"
          >
            {restaurant.name.charAt(0)}
          </span>
        ) : (
          <PhotoTile src={logo} className="size-11 shrink-0 rounded-logo bg-sunken" />
        )
      }
      name={
        restaurants.length > 1 ? (
          <RestaurantPicker current={restaurant.slug} restaurants={restaurants} />
        ) : (
          <>
            <p className="text-body font-semibold wrap-anywhere text-ink">{restaurant.name}</p>
            <p className="text-small text-muted">{tStaff(`dashboard.role.${restaurant.role}`)}</p>
          </>
        )
      }
      signOut={<SignOutButton />}
      account={
        signedInAs === null ? null : (
          <p className="text-small text-muted">
            {tStaff('ordersScreen.setup.signedInAs', { who: signedInAs })}
          </p>
        )
      }
    >
      {children}
    </FrameShell>
  );
}

/**
 * The dashboard while a page is on its way: the same frame with the page already marked in the
 * menu, so going from one page to the next never empties the screen. `title` is the page's own
 * heading, where it is always the same.
 */
export function DashboardLoading({
  current,
  title,
}: {
  current: DashboardPageKey;
  title?: string;
}) {
  return (
    <FrameShell
      current={current}
      hrefs={null}
      logo={<Skeleton className="size-11 shrink-0 rounded-logo" />}
      name={<SkeletonText lines={2} className="max-w-32 py-0.5" />}
      signOut={<Skeleton className="h-4 w-16" />}
      account={null}
    >
      <SkeletonGroup className="flex max-w-5xl flex-col gap-6">
        <div className="flex flex-col gap-3">
          {title === undefined ? (
            <Skeleton className="h-8 w-48 max-w-full" />
          ) : (
            <h1 className="font-heading text-h1 text-ink">{title}</h1>
          )}
          <Skeleton className="h-4 w-80 max-w-full" />
        </div>
        <Skeleton className="h-64 w-full rounded-card" />
      </SkeletonGroup>
    </FrameShell>
  );
}

function FrameShell({
  current,
  hrefs,
  logo,
  name,
  signOut,
  account,
  children,
}: {
  current: DashboardPageKey;
  /** Null while they are not known yet: the menu shows, and leads nowhere. */
  hrefs: DashboardHrefs | null;
  logo: ReactNode;
  name: ReactNode;
  signOut: ReactNode;
  account: ReactNode;
  children: ReactNode;
}) {
  const setup = hrefs?.setup ?? null;
  return (
    <div className="flex min-h-dvh flex-col bg-bg lg:flex-row">
      <header className="flex flex-col gap-3 border-b border-line bg-surface px-screen py-3 lg:sticky lg:top-0 lg:h-dvh lg:w-64 lg:shrink-0 lg:gap-5 lg:border-r lg:border-b-0 lg:p-4 lg:pt-6">
        {/* On a phone the restaurant takes the only row over the pages: whose dashboard this is
            matters more there than Abar's name. */}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-3 md:gap-x-6 lg:flex-col lg:items-stretch lg:gap-5">
          <AbarLogo size="sm" priority className="max-md:hidden" />
          <div className="flex min-w-40 flex-1 items-center gap-3">
            {logo}
            <div className="flex max-w-80 min-w-0 flex-1 flex-col">{name}</div>
          </div>
          <div className="flex min-h-touch items-center gap-2 lg:hidden">
            {/* The row of pages has no room for a seventh on a phone. */}
            <a
              href={hrefs?.settings}
              title={tStaff('dashboard.nav.settings')}
              aria-current={current === 'settings' ? 'page' : undefined}
              className={cn(
                iconButtonVariants({ variant: 'quiet' }),
                current === 'settings' && 'bg-primary-soft text-ink',
              )}
            >
              <Settings aria-hidden="true" />
              <span className="sr-only">{tStaff('dashboard.nav.settings')}</span>
            </a>
            {signOut}
          </div>
        </div>
        <nav aria-label={tStaff('dashboard.nav.label')}>
          <ul className="flex *:flex-1 max-lg:flex-wrap md:gap-1 md:*:flex-none lg:flex-col">
            <li>
              {/* One of the two: before it opens, a restaurant has no numbers to look at. */}
              {setup === null ? (
                <NavLink href={hrefs?.home} icon={<House />} current={current === 'home'}>
                  {tStaff('dashboard.nav.home')}
                </NavLink>
              ) : (
                <NavLink href={setup} icon={<ListChecks />}>
                  {tStaff('dashboard.nav.setup')}
                </NavLink>
              )}
            </li>
            <li>
              <NavLink href={hrefs?.menu} icon={<UtensilsCrossed />} current={current === 'menu'}>
                {tStaff('dashboard.nav.menu')}
              </NavLink>
            </li>
            <li>
              <NavLink href={hrefs?.codes} icon={<QrCode />} current={current === 'codes'}>
                {tStaff('dashboard.nav.codes')}
              </NavLink>
            </li>
            <li>
              <NavLink href={hrefs?.rewards} icon={<Gift />} current={current === 'rewards'}>
                {tStaff('dashboard.nav.rewards')}
              </NavLink>
            </li>
            <li>
              <NavLink href={hrefs?.staff} icon={<IdCard />} current={current === 'staff'}>
                {tStaff('dashboard.nav.staff')}
              </NavLink>
            </li>
            <li>
              <NavLink href={hrefs?.orders} icon={<ClipboardList />}>
                {tStaff('dashboard.nav.orders')}
              </NavLink>
            </li>
            <li className="max-lg:hidden">
              <NavLink href={hrefs?.settings} icon={<Settings />} current={current === 'settings'}>
                {tStaff('dashboard.nav.settings')}
              </NavLink>
            </li>
          </ul>
        </nav>
        <div className="mt-auto hidden flex-col items-start gap-1 lg:flex">
          {account}
          {signOut}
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
  href: string | undefined;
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
