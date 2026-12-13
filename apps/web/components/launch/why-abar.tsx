import { type en, t } from '@tekmadev/abar-shared/copy';
import {
  BellRing,
  Gift,
  type LucideIcon,
  MessageCircleQuestionMark,
  Palette,
  QrCode,
  Wallet,
} from 'lucide-react';

/**
 * Why Abar, on the opening-soon page: for restaurants first, because they are the page's first
 * readers, then for guests. Server components with static icons, so they add no JavaScript to
 * the page. Every point matches something the build plan delivers; change both together.
 */

interface Point {
  id: string;
  icon: LucideIcon;
  title: string;
  body: string;
}

/** One icon for each point in the copy; `satisfies` fails the build if a point has none. */
const RESTAURANT_ICONS = {
  gift: Gift,
  menu: MessageCircleQuestionMark,
  comeback: BellRing,
  setup: Palette,
} as const satisfies Record<keyof typeof en.launch.restaurants.points, LucideIcon>;

const GUEST_ICONS = {
  gift: QrCode,
  menu: MessageCircleQuestionMark,
  app: Wallet,
} as const satisfies Record<keyof typeof en.launch.guests.points, LucideIcon>;

function restaurantPoints(): Point[] {
  return (Object.keys(RESTAURANT_ICONS) as (keyof typeof RESTAURANT_ICONS)[]).map((id) => ({
    id,
    icon: RESTAURANT_ICONS[id],
    title: t(`launch.restaurants.points.${id}.title`),
    body: t(`launch.restaurants.points.${id}.body`),
  }));
}

function guestPoints(): Point[] {
  return (Object.keys(GUEST_ICONS) as (keyof typeof GUEST_ICONS)[]).map((id) => ({
    id,
    icon: GUEST_ICONS[id],
    title: t(`launch.guests.points.${id}.title`),
    body: t(`launch.guests.points.${id}.body`),
  }));
}

export const WHY_RESTAURANTS_HEADING = 'why-restaurants-heading';
export const WHY_GUESTS_HEADING = 'why-guests-heading';

function Eyebrow({ children }: { children: string }) {
  return (
    <p className="w-fit rounded-pill bg-surface px-3 py-1 text-small font-semibold text-brand ring-line">
      {children}
    </p>
  );
}

/** Restaurants: big icon tiles, two across on a phone and four on a wide screen. */
function PointTiles({ points }: { points: readonly Point[] }) {
  return (
    <ul className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
      {points.map(({ id, icon: Icon, title, body }) => (
        <li
          key={id}
          className="flex flex-col items-center gap-3 rounded-card bg-surface px-3 py-5 text-center ring-line"
        >
          <span className="flex size-16 items-center justify-center rounded-full bg-brand-soft text-brand">
            <Icon aria-hidden="true" className="size-8" strokeWidth={1.75} />
          </span>
          <h3 className="font-heading text-body font-semibold text-ink">{title}</h3>
          <p className="text-small text-muted">{body}</p>
        </li>
      ))}
    </ul>
  );
}

/** Guests: one compact row each, icon first; three across on a wide screen. */
function PointRows({ points }: { points: readonly Point[] }) {
  return (
    <ul className="grid gap-3 md:grid-cols-3 md:gap-4">
      {points.map(({ id, icon: Icon, title, body }) => (
        <li key={id} className="flex items-center gap-4 rounded-card bg-surface p-4 ring-line">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand">
            <Icon aria-hidden="true" className="size-6" strokeWidth={1.75} />
          </span>
          <div className="flex flex-col gap-1">
            <h3 className="font-heading text-body font-semibold text-ink">{title}</h3>
            <p className="text-small text-muted">{body}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function WhyAbarForRestaurants({ className }: { className?: string }) {
  return (
    <section aria-labelledby={WHY_RESTAURANTS_HEADING} className={className}>
      <div className="flex flex-col gap-5">
        <div className="flex max-w-2xl flex-col gap-3">
          <Eyebrow>{t('launch.restaurants.eyebrow')}</Eyebrow>
          <h2 id={WHY_RESTAURANTS_HEADING} className="font-heading text-h2 text-ink">
            {t('launch.restaurants.title')}
          </h2>
        </div>
        <PointTiles points={restaurantPoints()} />
      </div>
    </section>
  );
}

export function WhyAbarForGuests({ className }: { className?: string }) {
  return (
    <section aria-labelledby={WHY_GUESTS_HEADING} className={className}>
      <div className="flex flex-col gap-5">
        <div className="flex max-w-2xl flex-col gap-3">
          <Eyebrow>{t('launch.guests.eyebrow')}</Eyebrow>
          <h2 id={WHY_GUESTS_HEADING} className="font-heading text-h2 text-ink">
            {t('launch.guests.title')}
          </h2>
        </div>
        <PointRows points={guestPoints()} />
      </div>
    </section>
  );
}
