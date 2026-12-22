'use client';

import { MAX_REWARD_EXPIRY_DAYS } from '@tekmadev/abar-shared/constants';
import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import { MAX_GIFT_LENGTH, MAX_GIFT_MIN_SPEND_CENTS } from '@tekmadev/abar-shared/opening';
import type { RestaurantOpening, RestaurantSetup } from '@tekmadev/abar-shared/schemas';
import { useRouter } from 'next/navigation';
import { startTransition, type SubmitEvent, useEffect, useId, useRef, useState } from 'react';

import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Chip } from '@/components/ui/chip';
import { MoneyInput } from '@/components/ui/money-input';
import { usePageLive, useTypedBeforeHydration } from '@/components/ui/typed-before-hydration';
import { track } from '@/lib/analytics/client';
import { saveGiftAction } from '@/lib/dashboard/opening-actions';
import {
  cardContent,
  type CardRestaurant,
  checkGift,
  type GiftField,
  openingAnswer,
  type OpeningProblem,
  openingProblem,
  printedCodes,
  type TypedGift,
  typedGift,
} from '@/lib/dashboard/opening-flow';
import { stepsLeft } from '@/lib/dashboard/setup-flow';
import { cleanMoney } from '@/lib/money';
import { formatMoney } from '@/lib/restaurants/labels';

import { SetupFrame } from './setup-frame';
import { ExitLink, SetupSection, SetupTextField } from './setup-parts';
import { TableCard } from './table-card';

const IDEAS = ['dessert', 'drink', 'starter', 'percent'] as const;
type Leaving = 'next' | 'skip' | 'exit' | 'back';

/**
 * Step 4 (C1): what a first-time guest gets for signing up, with the card that says so on the
 * table. Once the restaurant is open, the same form changes the gift (from the Rewards page).
 */
export function SetupGift({
  setup,
  opening,
  slug,
  card,
  logo,
  hrefs,
}: {
  setup: RestaurantSetup;
  opening: RestaurantOpening;
  slug: string;
  /** What every card has on it; the gift on it is the one typed here. */
  card: CardRestaurant;
  logo: string | null;
  hrefs: Record<Exclude<Leaving, 'skip'>, string>;
}) {
  const router = useRouter();
  const live = usePageLive();
  /** Not a step any more: the restaurant is open. */
  const changing = opening.status !== 'draft';
  const [typed, setTyped] = useState(() => typedGift(opening.gift));
  const [problems, setProblems] = useState<readonly GiftField[]>([]);
  const [failed, setFailed] = useState<OpeningProblem | null>(null);
  const [busy, setBusy] = useState<Leaving | null>(null);

  const titleRef = useRef<HTMLHeadingElement>(null);
  const failedRef = useRef<HTMLDivElement>(null);
  const whatRef = useRef<HTMLInputElement>(null);
  const minSpendRef = useRef<HTMLInputElement>(null);
  const expiryRef = useRef<HTMLInputElement>(null);
  const places = { what: whatRef, minSpend: minSpendRef, expiry: expiryRef };
  const minSpendId = useId();

  useEffect(() => {
    titleRef.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    if (failed !== null) failedRef.current?.focus();
  }, [failed]);

  /** A field someone is fixing stops saying it is wrong. */
  const change = (field: GiftField, value: string) => {
    setTyped((last) => ({ ...last, [field]: value }));
    setProblems((last) => last.filter((each) => each !== field));
  };
  useTypedBeforeHydration(minSpendId, (value) => {
    change('minSpend', cleanMoney(value));
  });

  const { currency } = opening;
  const { gift, problems: wrong } = checkGift(typed);
  const message: Record<GiftField, string> = {
    what: tStaff('setup.errors.gift', { max: MAX_GIFT_LENGTH }),
    minSpend: tStaff('setup.errors.minSpend', {
      amount: formatMoney(MAX_GIFT_MIN_SPEND_CENTS, currency, true),
    }),
    expiry: tStaff('setup.errors.expiry', { max: MAX_REWARD_EXPIRY_DAYS }),
  };
  const errorFor = (field: GiftField) => (problems.includes(field) ? message[field] : undefined);

  /** Busy until the next page is there, and not when the Back button brings this one again. */
  const leave = (to: Leaving) => {
    startTransition(() => {
      router.push(hrefs[to === 'skip' ? 'next' : to]);
      setBusy(null);
    });
  };

  const save = async (then: 'next' | 'exit') => {
    if (busy !== null) return;
    setFailed(null);
    // Leaving with nothing typed is leaving.
    if (then === 'exit' && (typed.what.trim() === '' || sameGift(typed, typedGift(opening.gift)))) {
      setBusy(then);
      leave(then);
      return;
    }
    setProblems(wrong);
    const [first] = wrong;
    if (first !== undefined) {
      places[first].current?.focus();
      return;
    }
    setBusy(then);
    const result = await openingAnswer(saveGiftAction(setup.id, gift));
    if (!result.ok) {
      setBusy(null);
      setFailed(result.error);
      return;
    }
    track('setup_step_saved', { step: 'offer' });
    leave(then);
  };

  const preview = cardContent(
    { ...card, gift: { what: gift.description, minSpendCents: gift.min_spend_cents } },
    printedCodes(opening)[0] ?? null,
  );
  return (
    <SetupFrame
      wide
      step={changing ? null : 'offer'}
      later={stepsLeft(setup, opening)}
      title={tStaff('setup.gift.title')}
      titleRef={titleRef}
      exit={
        changing ? (
          <ExitLink href={hrefs.back} />
        ) : (
          <Button
            variant="secondary"
            size="sm"
            loading={busy === 'exit'}
            disabled={!live || busy !== null}
            onClick={() => void save('exit')}
          >
            {tStaff('setup.saveAndExit')}
          </Button>
        )
      }
    >
      <form
        noValidate
        onSubmit={(event: SubmitEvent<HTMLFormElement>) => {
          event.preventDefault();
          void save('next');
        }}
        className="flex flex-col gap-5"
      >
        {failed === null ? null : (
          <div ref={failedRef} tabIndex={-1} className="focus-visible:outline-none">
            <Banner tone="danger" title={openingProblem(failed)} />
          </div>
        )}
        {/* On a phone the card comes right after what is printed on it. */}
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_auto] lg:grid-rows-[auto_1fr] lg:gap-x-10">
          <SetupSection
            title={tStaff('setup.gift.what')}
            body={tStaff(opening.takes_orders ? 'setup.gift.body' : 'setup.gift.bodyNoOrders')}
          >
            <div className="flex flex-col gap-3">
              <div
                role="group"
                aria-label={tStaff('setup.gift.ideas.label')}
                className="flex flex-wrap gap-2"
              >
                {IDEAS.map((idea) => {
                  const words = tStaff(`setup.gift.ideas.${idea}`);
                  return (
                    <Chip
                      key={idea}
                      selected={typed.what.trim() === words}
                      disabled={!live}
                      onClick={() => {
                        change('what', words);
                      }}
                    >
                      {words}
                    </Chip>
                  );
                })}
              </div>
              <SetupTextField
                ref={whatRef}
                label={tStaff('setup.gift.own')}
                hint={tStaff('setup.gift.whatHint')}
                value={typed.what}
                maxLength={MAX_GIFT_LENGTH}
                autoComplete="off"
                error={errorFor('what')}
                onValueChange={(value) => {
                  change('what', value);
                }}
              />
            </div>
            <div className="grid items-start gap-5 sm:grid-cols-2 sm:gap-4">
              <MoneyInput
                ref={minSpendRef}
                id={minSpendId}
                label={tStaff('setup.gift.minSpend')}
                hint={tStaff('setup.gift.minSpendHint')}
                currency={currency}
                value={typed.minSpend}
                error={errorFor('minSpend')}
                onValueChange={(value) => {
                  change('minSpend', value);
                }}
              />
              <SetupTextField
                ref={expiryRef}
                label={tStaff('setup.gift.expiry')}
                hint={tStaff(
                  opening.takes_orders ? 'setup.gift.expiryHint' : 'setup.gift.expiryHintNoOrders',
                )}
                value={typed.expiry}
                inputMode="numeric"
                maxLength={3}
                autoComplete="off"
                inputClassName="tabular-nums"
                error={errorFor('expiry')}
                onValueChange={(value) => {
                  change('expiry', value.replace(/\D/g, ''));
                }}
              />
            </div>
            <Checkbox
              label={tStaff('setup.gift.dineIn')}
              className="-mb-3"
              checked={typed.dineIn}
              onCheckedChange={(next) => {
                setTyped((last) => ({ ...last, dineIn: next === true }));
              }}
            />
          </SetupSection>

          <div className="flex flex-col items-center gap-3 lg:sticky lg:top-8 lg:col-start-2 lg:row-span-2 lg:row-start-1">
            <p className="text-small font-semibold text-ink">{tStaff('setup.gift.preview')}</p>
            <TableCard content={preview} logo={logo} className="w-56 lg:w-72" />
          </div>

          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center">
            {changing ? null : (
              <Button
                variant="secondary"
                loading={busy === 'back'}
                disabled={!live || busy !== null}
                onClick={() => {
                  setBusy('back');
                  leave('back');
                }}
              >
                {tStaff('setup.back')}
              </Button>
            )}
            {changing || opening.gift !== null ? null : (
              <Button
                variant="tertiary"
                loading={busy === 'skip'}
                disabled={!live || busy !== null}
                onClick={() => {
                  track('setup_gift_skipped', { restaurant: slug });
                  setBusy('skip');
                  leave('skip');
                }}
              >
                {tStaff('setup.gift.skip')}
              </Button>
            )}
            <Button
              type="submit"
              className="sm:ml-auto"
              loading={busy === 'next'}
              disabled={!live || busy !== null}
            >
              {tStaff(changing ? 'setup.gift.saveChange' : 'setup.gift.save')}
            </Button>
          </div>
        </div>
      </form>
    </SetupFrame>
  );
}

const sameGift = (a: TypedGift, b: TypedGift) =>
  a.what === b.what && a.minSpend === b.minSpend && a.expiry === b.expiry && a.dineIn === b.dineIn;
