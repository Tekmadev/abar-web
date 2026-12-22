'use client';

import {
  CANADIAN_REGIONS,
  CANADIAN_TIME_ZONES,
  type CanadianRegion,
  type CanadianTimeZone,
  MAX_ADDRESS_LENGTH,
  MAX_CITY_LENGTH,
  MAX_CUISINE_LENGTH,
  MAX_DRAFT_RESTAURANTS,
  MAX_RESTAURANT_NAME_LENGTH,
  REGION_TIME_ZONES,
  REGIONS_WITHOUT_ORDERS,
} from '@tekmadev/abar-shared/constants';
import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import { weekdayName } from '@tekmadev/abar-shared/rules';
import type { RestaurantSetup } from '@tekmadev/abar-shared/schemas';
import { useRouter } from 'next/navigation';
import { startTransition, type SubmitEvent, useEffect, useRef, useState } from 'react';

import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { FieldError } from '@/components/ui/field-base';
import { PhoneInput } from '@/components/ui/phone-input';
import { SelectInput } from '@/components/ui/select-input';
import { usePageLive } from '@/components/ui/typed-before-hydration';
import { track } from '@/lib/analytics/client';
import { saveBasicsAction } from '@/lib/dashboard/setup-actions';
import {
  type BasicsProblem,
  checkBasics,
  type SaveBasicsResult,
  tidyPostalCode,
  type TypedBasics,
  typedBasics,
} from '@/lib/dashboard/setup-flow';

import { HoursField } from './hours-field';
import { SetupFrame } from './setup-frame';
import { ExitLink, SetupSection, SetupTextField } from './setup-parts';

type SaveProblem = Extract<SaveBasicsResult, { ok: false }>['error'];

/** The words for a time zone, by its city: `America/St_Johns` is `st_johns`. */
const ZONE_KEYS = {
  'America/St_Johns': 'st_johns',
  'America/Halifax': 'halifax',
  'America/Toronto': 'toronto',
  'America/Winnipeg': 'winnipeg',
  'America/Regina': 'regina',
  'America/Edmonton': 'edmonton',
  'America/Whitehorse': 'whitehorse',
  'America/Vancouver': 'vancouver',
} as const satisfies Record<CanadianTimeZone, string>;

const REGIONS_BY_NAME = [...CANADIAN_REGIONS].sort((a, b) =>
  tStaff(`canada.regions.${a}`).localeCompare(tStaff(`canada.regions.${b}`), 'en'),
);

function saveProblemMessage(problem: SaveProblem): string {
  switch (problem) {
    case 'too_many_drafts':
      return tStaff('setup.errors.tooManyDrafts', { max: MAX_DRAFT_RESTAURANTS });
    case 'not_found':
      return tStaff('setup.errors.notFound');
    case 'signed_out':
      return tStaff('setup.errors.signedOut');
    case 'invalid':
      return tStaff('setup.errors.check');
    case 'unavailable':
      return tStaff('setup.errors.failed');
  }
}

export interface SetupBasicsProps {
  /** Null sets up a new restaurant: saving makes it. */
  setup: RestaurantSetup | null;
  /** The setup pages' own address on this host, and where "Save and exit" goes. */
  hrefs: { setup: string; exit: string };
  /** Where this came from, once the restaurant is open: then it is no step, and goes back there. */
  back?: string;
}

/** Step 1 (C1): the restaurant's details, where it is and when it opens. */
export function SetupBasics({ setup, hrefs, back }: SetupBasicsProps) {
  const router = useRouter();
  const live = usePageLive();
  const [typed, setTyped] = useState<TypedBasics>(() => typedBasics(setup));
  const [problems, setProblems] = useState<readonly BasicsProblem[]>([]);
  const [failed, setFailed] = useState<SaveProblem | null>(null);
  const [busy, setBusy] = useState<'continue' | 'exit' | null>(null);
  /** One restaurant for this form, however often it is sent. */
  const requestId = useRef<string | null>(null);

  const nameRef = useRef<HTMLInputElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);
  const cityRef = useRef<HTMLInputElement>(null);
  const regionRef = useRef<HTMLSelectElement>(null);
  const postalCodeRef = useRef<HTMLInputElement>(null);
  const hoursRef = useRef<HTMLDivElement>(null);
  const wrongDayRef = useRef<HTMLDivElement>(null);
  const googleLinkRef = useRef<HTMLInputElement>(null);
  const failedRef = useRef<HTMLDivElement>(null);
  const places = {
    name: nameRef,
    phone: phoneRef,
    city: cityRef,
    region: regionRef,
    postalCode: postalCodeRef,
    hoursNone: hoursRef,
    hoursTimes: wrongDayRef,
    hoursOverlap: wrongDayRef,
    googleLink: googleLinkRef,
  };
  // After the messages are drawn: the first day with a problem has its place only then.
  const [goTo, setGoTo] = useState<{ place: BasicsProblem['field'] | 'failed' } | null>(null);
  useEffect(() => {
    if (goTo === null) return;
    (goTo.place === 'failed' ? failedRef : places[goTo.place]).current?.focus();
    // `places` holds refs only, which never change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [goTo]);

  /** A field someone is fixing stops saying it is wrong. */
  const change = (next: Partial<TypedBasics>, ...solved: BasicsProblem['field'][]) => {
    setTyped((last) => ({ ...last, ...next }));
    if (solved.length > 0) {
      setProblems((last) => last.filter(({ field }) => !solved.includes(field)));
    }
  };
  const has = (field: BasicsProblem['field']) => problems.some((each) => each.field === field);
  const takesOrders = !REGIONS_WITHOUT_ORDERS.some((region) => region === typed.region);

  /**
   * Busy until the next page is there, and not when the Back button brings this one again. A form
   * that made a restaurant is not kept for that: sent again, it would make a second one.
   */
  const leave = (href: string) => {
    startTransition(() => {
      if (setup === null) router.replace(href);
      else router.push(href);
      setBusy(null);
    });
  };

  const save = async (then: 'continue' | 'exit') => {
    if (busy !== null) return;
    setFailed(null);
    // Nothing typed yet, nothing to keep.
    if (then === 'exit' && setup === null && typed.name.trim() === '') {
      router.push(hrefs.exit);
      return;
    }
    const { basics, problems: wrong } = checkBasics(typed, { whole: then === 'continue' });
    setProblems(wrong);
    const first = wrong[0];
    if (first !== undefined) {
      setGoTo({ place: first.field });
      return;
    }
    setBusy(then);
    requestId.current ??= crypto.randomUUID();
    const result = await saveBasicsAction(setup?.id ?? null, requestId.current, basics).catch(
      (): SaveBasicsResult => ({ ok: false, error: 'unavailable' }),
    );
    if (!result.ok) {
      setBusy(null);
      setFailed(result.error);
      setGoTo({ place: 'failed' });
      return;
    }
    if (setup === null) track('restaurant_created', {});
    if (back !== undefined) {
      leave(back);
      return;
    }
    if (then === 'continue') track('setup_step_saved', { step: 'basics' });
    leave(then === 'exit' ? hrefs.exit : `${hrefs.setup}?restaurant=${result.slug}&step=brand`);
  };

  const dayError = (day: number) => {
    const problem = problems.find((each) => 'day' in each && each.day === day);
    if (problem === undefined) return undefined;
    const name = weekdayName(day, 'en');
    return problem.field === 'hoursTimes'
      ? tStaff('setup.errors.hoursTimes', { day: name })
      : tStaff('setup.errors.hoursOverlap', { day: name });
  };
  const wrongDay = problems.find((each) => 'day' in each);
  const zones: readonly string[] = CANADIAN_TIME_ZONES;

  return (
    <SetupFrame
      step={back === undefined ? 'basics' : null}
      title={
        back !== undefined
          ? tStaff('settingsPage.about.details')
          : setup === null
            ? tStaff('setup.titleNew')
            : tStaff('setup.title', { restaurant: setup.name })
      }
      exit={
        back === undefined ? (
          <Button
            variant="secondary"
            size="sm"
            loading={busy === 'exit'}
            disabled={!live || busy !== null}
            onClick={() => void save('exit')}
          >
            {tStaff('setup.saveAndExit')}
          </Button>
        ) : (
          <ExitLink href={back} />
        )
      }
    >
      <form
        noValidate
        onSubmit={(event: SubmitEvent<HTMLFormElement>) => {
          event.preventDefault();
          void save('continue');
        }}
        className="flex flex-col gap-5"
      >
        {failed === null ? null : (
          <div ref={failedRef} tabIndex={-1} className="focus-visible:outline-none">
            <Banner tone="danger" title={saveProblemMessage(failed)} />
          </div>
        )}

        <SetupSection title={tStaff('setup.basics.about')}>
          <SetupTextField
            ref={nameRef}
            label={tStaff('setup.basics.name')}
            hint={tStaff('setup.basics.nameHint')}
            value={typed.name}
            maxLength={MAX_RESTAURANT_NAME_LENGTH}
            autoComplete="organization"
            error={
              has('name')
                ? tStaff('setup.errors.name', { max: MAX_RESTAURANT_NAME_LENGTH })
                : undefined
            }
            onValueChange={(name) => {
              change({ name }, 'name');
            }}
          />
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <SetupTextField
              optional
              label={tStaff('setup.basics.cuisine')}
              hint={tStaff('setup.basics.cuisineHint')}
              value={typed.cuisine}
              maxLength={MAX_CUISINE_LENGTH}
              autoComplete="off"
              onValueChange={(cuisine) => {
                change({ cuisine });
              }}
            />
            <PhoneInput
              ref={phoneRef}
              optional
              label={tStaff('setup.basics.phone')}
              value={typed.phone}
              error={has('phone') ? tStaff('setup.errors.phone') : undefined}
              onValueChange={(phone) => {
                change({ phone }, 'phone');
              }}
            />
          </div>
        </SetupSection>

        <SetupSection title={tStaff('setup.basics.place')}>
          <SetupTextField
            optional
            label={tStaff('setup.basics.address')}
            value={typed.address}
            maxLength={MAX_ADDRESS_LENGTH}
            autoComplete="street-address"
            onValueChange={(address) => {
              change({ address });
            }}
          />
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <SetupTextField
              ref={cityRef}
              label={tStaff('setup.basics.city')}
              value={typed.city}
              maxLength={MAX_CITY_LENGTH}
              autoComplete="address-level2"
              error={has('city') ? tStaff('setup.errors.city') : undefined}
              onValueChange={(city) => {
                change({ city }, 'city');
              }}
            />
            <SelectInput
              ref={regionRef}
              label={tStaff('setup.basics.region')}
              value={typed.region}
              autoComplete="address-level1"
              hint={takesOrders ? undefined : tStaff('canada.noOrdersYet')}
              error={has('region') ? tStaff('setup.errors.region') : undefined}
              onChange={(event) => {
                const region = event.target.value as CanadianRegion;
                change({ region, timezone: REGION_TIME_ZONES[region] }, 'region');
              }}
            >
              <option value="" disabled>
                {tStaff('setup.basics.pickRegion')}
              </option>
              {REGIONS_BY_NAME.map((region) => (
                <option key={region} value={region}>
                  {tStaff(`canada.regions.${region}`)}
                </option>
              ))}
            </SelectInput>
            <SetupTextField
              ref={postalCodeRef}
              optional
              label={tStaff('setup.basics.postalCode')}
              value={typed.postalCode}
              maxLength={10}
              autoComplete="postal-code"
              autoCapitalize="characters"
              error={has('postalCode') ? tStaff('setup.errors.postalCode') : undefined}
              onValueChange={(postalCode) => {
                change({ postalCode }, 'postalCode');
              }}
              onBlur={() => {
                change({ postalCode: tidyPostalCode(typed.postalCode) });
              }}
            />
            <SelectInput
              label={tStaff('setup.basics.timezone')}
              value={typed.timezone}
              onChange={(event) => {
                change({ timezone: event.target.value });
              }}
            >
              {/* One that is not on the list was set by Abar: keep it. */}
              {zones.includes(typed.timezone) ? null : (
                <option value={typed.timezone}>{typed.timezone}</option>
              )}
              {CANADIAN_TIME_ZONES.map((zone) => (
                <option key={zone} value={zone}>
                  {tStaff(`canada.timeZones.${ZONE_KEYS[zone]}`)}
                </option>
              ))}
            </SelectInput>
          </div>
        </SetupSection>

        <SetupSection
          title={tStaff('setup.basics.hours')}
          body={tStaff(takesOrders ? 'setup.basics.hoursHint' : 'setup.basics.hoursHintNoOrders')}
        >
          <div
            ref={hoursRef}
            tabIndex={-1}
            className="flex flex-col gap-3 focus-visible:outline-none"
          >
            {has('hoursNone') ? (
              <FieldError id="setup-hours-error">{tStaff('setup.errors.hoursNone')}</FieldError>
            ) : null}
            <HoursField
              week={typed.week}
              errorFor={dayError}
              wrongDay={wrongDay === undefined || !('day' in wrongDay) ? null : wrongDay.day}
              wrongRef={wrongDayRef}
              onChange={(week) => {
                change({ week }, 'hoursNone', 'hoursTimes', 'hoursOverlap');
              }}
            />
          </div>
        </SetupSection>

        <SetupSection title={tStaff('setup.basics.google')}>
          <SetupTextField
            ref={googleLinkRef}
            optional
            label={tStaff('setup.basics.googleLink')}
            hint={tStaff('setup.basics.googleHint')}
            value={typed.googleLink}
            type="url"
            inputMode="url"
            autoComplete="off"
            error={has('googleLink') ? tStaff('setup.errors.googleLink') : undefined}
            onValueChange={(googleLink) => {
              change({ googleLink }, 'googleLink');
            }}
          />
        </SetupSection>

        <Button
          type="submit"
          loading={busy === 'continue'}
          disabled={!live || busy !== null}
          className="sm:self-end"
        >
          {tStaff(back === undefined ? 'setup.continue' : 'settingsPage.about.save')}
        </Button>
      </form>
    </SetupFrame>
  );
}
