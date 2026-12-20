import { tStaff, tStaffPlural } from '@tekmadev/abar-shared/copy/staff';
import {
  type ManagedRestaurant,
  NUMBERS_DAYS,
  type NumbersDays,
  type RestaurantNumbers,
} from '@tekmadev/abar-shared/schemas';
import { ArrowDown, ArrowUp } from 'lucide-react';

import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { SegmentedLinks } from '@/components/ui/segmented-links';
import { cn } from '@/lib/cn';
import {
  daysText,
  type Figure,
  type FigureGroup,
  figureGroups,
  isQuiet,
  nextStep,
} from '@/lib/dashboard/home-flow';

import { HomeNextLink } from './home-next-link';

/** Where the next thing to do is done. */
export interface HomeHrefs {
  setup: string;
  codes: string;
  gift: string;
  rewards: string;
  staff: string;
  settings: string;
  /** This page, for other days. */
  days: Record<NumbersDays, string>;
}

export interface HomePageViewProps {
  restaurant: ManagedRestaurant;
  days: NumbersDays;
  /** Null while the numbers cannot be read. */
  numbers: RestaurantNumbers | null;
  hrefs: HomeHrefs;
}

/** C3: how a restaurant is doing, with the one thing worth doing next above it. */
export function HomePageView({ restaurant, days, numbers, hrefs }: HomePageViewProps) {
  if (restaurant.status === 'draft') {
    return (
      <div className="flex max-w-xl flex-col items-start gap-5">
        <div className="flex flex-col gap-1">
          <h1 className="font-heading text-h1 text-balance wrap-anywhere text-ink">
            {tStaff('homePage.draft.title', { restaurant: restaurant.name })}
          </h1>
          <p className="text-body text-pretty text-muted">{tStaff('homePage.draft.body')}</p>
        </div>
        <Button asChild>
          <a href={hrefs.setup}>{tStaff('dashboard.finishSetup')}</a>
        </Button>
      </div>
    );
  }
  return (
    <div className="flex max-w-5xl flex-col gap-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="font-heading text-h1 text-ink">{tStaff('homePage.title')}</h1>
          {numbers === null ? null : (
            <p className="text-body text-pretty text-muted">{daysText(numbers)}</p>
          )}
        </div>
        {numbers === null || isQuiet(numbers) ? null : (
          <SegmentedLinks
            label={tStaff('homePage.range.label')}
            links={NUMBERS_DAYS.map((each) => ({
              href: hrefs.days[each],
              label: tStaff('homePage.range.days', { count: each }),
              current: each === days,
            }))}
            className="shrink-0"
          />
        )}
      </div>
      {numbers === null ? (
        <Banner tone="warning" title={tStaff('homePage.unavailable')} />
      ) : (
        <>
          <NextThing restaurant={restaurant} numbers={numbers} hrefs={hrefs} />
          {isQuiet(numbers) ? (
            <div className="flex flex-col gap-1 border-t border-line pt-6">
              <h2 className="font-heading text-h3 text-ink">{tStaff('homePage.empty.title')}</h2>
              <p className="text-body text-pretty text-muted">{tStaff('homePage.empty.body')}</p>
            </div>
          ) : (
            <div className="flex flex-col divide-y divide-line rounded-card bg-surface ring-line">
              {figureGroups(numbers).map((group) => (
                <Figures key={group.key} group={group} />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function NextThing({
  restaurant,
  numbers,
  hrefs,
}: {
  restaurant: ManagedRestaurant;
  numbers: RestaurantNumbers;
  hrefs: HomeHrefs;
}) {
  const step = nextStep(numbers);
  if (step === null) return null;
  const href = { ...hrefs, scanned: hrefs.codes, paused: hrefs.settings };
  return (
    <section
      aria-labelledby="home-next"
      className="flex flex-col items-start gap-4 rounded-card bg-reward-soft p-5 sm:flex-row sm:items-center sm:justify-between sm:gap-6"
    >
      <div className="flex min-w-0 flex-col gap-1">
        <h2 id="home-next" className="font-heading text-h3 text-balance text-ink">
          {step === 'waiting'
            ? tStaffPlural('homePage.next.waiting.title', numbers.next.waiting)
            : tStaff(`homePage.next.${step}.title`)}
        </h2>
        <p className="text-body text-pretty text-ink">{tStaff(`homePage.next.${step}.body`)}</p>
      </div>
      {step === 'waiting' ? null : (
        <div className="shrink-0">
          <HomeNextLink step={step} restaurant={restaurant.slug} href={href[step]}>
            {tStaff(`homePage.next.${step}.action`)}
          </HomeNextLink>
        </div>
      )}
    </section>
  );
}

/** A group of numbers: rows on a phone, side by side on a computer, where the groups line up. */
function Figures({ group }: { group: FigureGroup }) {
  const id = `home-${group.key}`;
  return (
    <section
      aria-labelledby={id}
      className="flex flex-col gap-1 p-5 md:grid md:grid-cols-[7rem_minmax(0,1fr)] md:gap-6 md:py-6"
    >
      <h2 id={id} className="font-heading text-h3 text-ink">
        {group.title}
      </h2>
      <dl className="flex flex-col max-md:divide-y max-md:divide-line md:grid md:grid-cols-3 md:gap-6">
        {group.figures.map((figure) => (
          <FigureRow key={figure.key} figure={figure} />
        ))}
      </dl>
    </section>
  );
}

/**
 * On a phone the number is across from its name, with what it is made of under the name; on a
 * computer all of it is one column.
 */
function FigureRow({ figure: { label, value, note, change } }: { figure: Figure }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] content-start items-baseline gap-x-4 gap-y-0.5 max-md:py-3 md:grid-cols-1">
      <dt className="text-body text-ink md:text-small md:text-muted">{label}</dt>
      <dd className="text-right font-heading text-h2 text-ink tabular-nums md:text-left">
        {value}
      </dd>
      {note === undefined ? null : <dd className="text-small text-muted">{note}</dd>}
      {change === undefined ? null : (
        <dd
          className={cn(
            'col-start-2 flex items-center justify-end gap-1 text-small tabular-nums md:col-start-1 md:justify-start',
            change.way === 'up' ? 'text-success' : 'text-muted',
          )}
        >
          {change.way === 'same' ? null : change.way === 'up' ? (
            <ArrowUp aria-hidden="true" className="size-4 shrink-0" />
          ) : (
            <ArrowDown aria-hidden="true" className="size-4 shrink-0" />
          )}
          {change.text}
        </dd>
      )}
    </div>
  );
}
