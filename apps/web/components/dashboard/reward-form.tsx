'use client';

import {
  DEFAULT_POINTS_PRICE,
  DEFAULT_POINTS_REWARD_EXPIRY_DAYS,
  FIRST_REWARD_POINTS,
  MAX_POINTS_PRICE,
  MAX_POINTS_REWARD_DETAILS_LENGTH,
  MAX_POINTS_REWARD_MIN_SPEND_CENTS,
  MAX_POINTS_REWARD_TITLE_LENGTH,
  MAX_POINTS_REWARDS,
  MAX_REWARD_EXPIRY_DAYS,
} from '@tekmadev/abar-shared/constants';
import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import type {
  ManagedPointsReward,
  PointsRewardInput,
  PointsRewardsPage,
} from '@tekmadev/abar-shared/schemas';
import { type SubmitEvent, useId, useRef, useState } from 'react';

import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Chip } from '@/components/ui/chip';
import { FieldError } from '@/components/ui/field-base';
import { Modal } from '@/components/ui/modal';
import { MoneyInput } from '@/components/ui/money-input';
import { TextInput } from '@/components/ui/text-input';
import { savePointsRewardAction } from '@/lib/dashboard/actions';
import type { PointsRewardActionResult } from '@/lib/dashboard/flow';
import { shortWeekday, spendFor } from '@/lib/dashboard/reward-labels';
import { moneyCents } from '@/lib/money';
import { formatMoney } from '@/lib/restaurants/labels';

export type RewardProblem = Extract<PointsRewardActionResult, { ok: false }>['error'];

/** The network failing is an answer like any other. */
export async function rewardAnswer(
  action: Promise<PointsRewardActionResult>,
): Promise<PointsRewardActionResult> {
  try {
    return await action;
  } catch {
    return { ok: false, error: 'unavailable' };
  }
}

export function rewardProblemMessage(problem: RewardProblem, currency: string): string {
  if (problem === 'signed_out' || problem === 'unavailable') {
    return tStaff('rewardsPage.errors.failed');
  }
  return tStaff(`rewardsPage.errors.${problem}`, {
    max: MAX_POINTS_REWARDS,
    amount: formatMoney(MAX_POINTS_REWARD_MIN_SPEND_CENTS, currency, true),
  });
}

const WEEK = [0, 1, 2, 3, 4, 5, 6];
const digits = (typed: string, most: number) =>
  typed.replace(/\D/g, '').slice(0, String(most).length);
const inRange = (value: number, most: number) => value >= 1 && value <= most;

const PLACES = ['cafe', 'sitDown'] as const;

/**
 * Adds a reward for points, or changes one. The price starts at 1,000 points and says what that is
 * in money, because an owner knows what a guest spends, not what a point is. For a restaurant's
 * first reward it asks what kind of place it is, and suggests a price that fits.
 */
export function RewardFormModal({
  open,
  restaurantId,
  reward,
  first = false,
  page,
  onClose,
  onDone,
}: {
  open: boolean;
  restaurantId: string;
  /** The reward to change; null adds one. */
  reward: ManagedPointsReward | null;
  /** The restaurant has none yet. */
  first?: boolean;
  page: Pick<PointsRewardsPage, 'currency' | 'cents_per_point'>;
  onClose: () => void;
  onDone: (reward: ManagedPointsReward) => void;
}) {
  const { currency } = page;
  const [title, setTitle] = useState(reward?.title ?? '');
  const [details, setDetails] = useState(reward?.description ?? '');
  const [price, setPrice] = useState(String(reward?.points_price ?? DEFAULT_POINTS_PRICE));
  const [expiry, setExpiry] = useState(
    String(reward?.expiry_days ?? DEFAULT_POINTS_REWARD_EXPIRY_DAYS),
  );
  const [minSpend, setMinSpend] = useState(
    reward?.min_spend_cents ? (reward.min_spend_cents / 100).toFixed(2).replace(/\.00$/, '') : '',
  );
  const [dineIn, setDineIn] = useState(reward?.dine_in_only ?? false);
  const [someDays, setSomeDays] = useState(Boolean(reward?.valid_days));
  const [days, setDays] = useState<readonly number[]>(reward?.valid_days ?? []);
  const [problems, setProblems] = useState<readonly RewardProblem[]>([]);
  const [busy, setBusy] = useState(false);
  const daysId = useId();
  const placeId = useId();

  const titleRef = useRef<HTMLInputElement>(null);
  const detailsRef = useRef<HTMLInputElement>(null);
  const priceRef = useRef<HTMLInputElement>(null);
  const expiryRef = useRef<HTMLInputElement>(null);
  const minSpendRef = useRef<HTMLInputElement>(null);
  const daysRef = useRef<HTMLButtonElement>(null);
  /** Where each problem is, in the order of the form. */
  const places = [
    ['invalid_title', titleRef],
    ['invalid_details', detailsRef],
    ['invalid_price', priceRef],
    ['invalid_expiry', expiryRef],
    ['invalid_min_spend', minSpendRef],
    ['invalid_days', daysRef],
  ] as const;

  const errorFor = (problem: RewardProblem) =>
    problems.includes(problem) ? rewardProblemMessage(problem, currency) : undefined;
  const otherProblem = problems.find((problem) => !places.some(([placed]) => placed === problem));
  /** A field someone is fixing stops saying it is wrong. */
  const clear = (solved: RewardProblem) => {
    setProblems((last) => last.filter((problem) => problem !== solved));
  };
  /** Says everything that is wrong, each at its field, and goes to the first one. */
  const refuse = (wrong: readonly RewardProblem[]) => {
    setProblems(wrong);
    places.find(([problem]) => wrong.includes(problem))?.[1].current?.focus();
  };

  const submit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const minSpendCents = moneyCents(minSpend);
    const input: PointsRewardInput = {
      title: title.trim(),
      details: details.trim(),
      pointsPrice: Number(price),
      // "0" is as good as empty: any bill will do.
      minSpendCents: minSpendCents === 0 ? null : minSpendCents,
      dineInOnly: dineIn,
      validDays: someDays && days.length < 7 ? WEEK.filter((day) => days.includes(day)) : null,
      expiryDays: Number(expiry),
    };
    const wrong: RewardProblem[] = [];
    if (input.title === '') wrong.push('invalid_title');
    if (!inRange(input.pointsPrice, MAX_POINTS_PRICE)) wrong.push('invalid_price');
    if (!inRange(input.expiryDays, MAX_REWARD_EXPIRY_DAYS)) wrong.push('invalid_expiry');
    if (input.minSpendCents !== null && input.minSpendCents > MAX_POINTS_REWARD_MIN_SPEND_CENTS) {
      wrong.push('invalid_min_spend');
    }
    if (input.validDays?.length === 0) wrong.push('invalid_days');
    refuse(wrong);
    if (wrong.length > 0) return;
    setBusy(true);
    const result = await rewardAnswer(
      savePointsRewardAction(restaurantId, reward?.id ?? null, input),
    );
    setBusy(false);
    if (result.ok) onDone(result.reward);
    else refuse([result.error]);
  };

  const spend = inRange(Number(price), MAX_POINTS_PRICE)
    ? spendFor(Number(price), page.cents_per_point, currency)
    : null;
  const daysProblem = errorFor('invalid_days');

  return (
    <Modal
      open={open}
      onOpenChange={(next) => {
        if (!next && !busy) onClose();
      }}
      title={tStaff(reward === null ? 'rewardsPage.form.addTitle' : 'rewardsPage.form.editTitle')}
      description={reward === null ? undefined : tStaff('rewardsPage.form.editBody')}
      initialFocus={titleRef}
      onSubmit={(event) => void submit(event)}
      actions={
        <>
          <Button variant="secondary" disabled={busy} onClick={onClose}>
            {tStaff('rewardsPage.form.cancel')}
          </Button>
          <Button type="submit" loading={busy} disabled={busy}>
            {tStaff('rewardsPage.form.save')}
          </Button>
        </>
      }
    >
      {otherProblem === undefined ? null : (
        <Banner tone="danger" title={rewardProblemMessage(otherProblem, currency)} />
      )}
      <TextInput
        ref={titleRef}
        label={tStaff('rewardsPage.form.name')}
        hint={tStaff('rewardsPage.form.nameHint')}
        value={title}
        maxLength={MAX_POINTS_REWARD_TITLE_LENGTH}
        autoComplete="off"
        error={errorFor('invalid_title')}
        onChange={(event) => {
          setTitle(event.target.value);
          clear('invalid_title');
        }}
      />
      <TextInput
        ref={detailsRef}
        optional
        label={tStaff('rewardsPage.form.details')}
        value={details}
        maxLength={MAX_POINTS_REWARD_DETAILS_LENGTH}
        autoComplete="off"
        error={errorFor('invalid_details')}
        onChange={(event) => {
          setDetails(event.target.value);
          clear('invalid_details');
        }}
      />
      {first ? (
        <div className="flex flex-col gap-1.5">
          <p id={placeId} className="text-small font-semibold text-ink">
            {tStaff('rewardsPage.form.place')}
          </p>
          <div role="group" aria-labelledby={placeId} className="flex flex-wrap gap-2">
            {PLACES.map((place) => (
              <Chip
                key={place}
                selected={price === String(FIRST_REWARD_POINTS[place])}
                onClick={() => {
                  setPrice(String(FIRST_REWARD_POINTS[place]));
                  clear('invalid_price');
                }}
              >
                {tStaff(`rewardsPage.form.places.${place}`)}
              </Chip>
            ))}
          </div>
        </div>
      ) : null}
      <div className="grid grid-cols-2 items-start gap-4">
        <TextInput
          ref={priceRef}
          label={tStaff('rewardsPage.form.price')}
          hint={
            spend === null ? undefined : tStaff('rewardsPage.form.priceSpend', { amount: spend })
          }
          value={price}
          inputMode="numeric"
          autoComplete="off"
          inputClassName="tabular-nums"
          error={errorFor('invalid_price')}
          onChange={(event) => {
            setPrice(digits(event.target.value, MAX_POINTS_PRICE));
            clear('invalid_price');
          }}
        />
        <TextInput
          ref={expiryRef}
          label={tStaff('rewardsPage.form.expiry')}
          hint={tStaff('rewardsPage.form.expiryHint')}
          value={expiry}
          inputMode="numeric"
          autoComplete="off"
          inputClassName="tabular-nums"
          error={errorFor('invalid_expiry')}
          onChange={(event) => {
            setExpiry(digits(event.target.value, MAX_REWARD_EXPIRY_DAYS));
            clear('invalid_expiry');
          }}
        />
      </div>
      <MoneyInput
        ref={minSpendRef}
        label={tStaff('rewardsPage.form.minSpend')}
        hint={tStaff('rewardsPage.form.minSpendHint')}
        currency={currency}
        value={minSpend}
        error={errorFor('invalid_min_spend')}
        onValueChange={(value) => {
          setMinSpend(value);
          clear('invalid_min_spend');
        }}
      />
      <div className="flex flex-col">
        <Checkbox
          label={tStaff('rewardsPage.form.dineIn')}
          checked={dineIn}
          onCheckedChange={(next) => {
            setDineIn(next === true);
          }}
        />
        <Checkbox
          label={tStaff('rewardsPage.form.someDays')}
          checked={someDays}
          onCheckedChange={(next) => {
            setSomeDays(next === true);
            clear('invalid_days');
          }}
        />
        {someDays ? (
          <div
            role="group"
            aria-label={tStaff('rewardsPage.form.days')}
            aria-describedby={daysProblem === undefined ? undefined : daysId}
            className="flex flex-col gap-1.5 pt-1"
          >
            <div className="grid grid-cols-7 gap-1.5">
              {WEEK.map((day) => (
                <Chip
                  key={day}
                  compact
                  ref={day === 0 ? daysRef : undefined}
                  selected={days.includes(day)}
                  onClick={() => {
                    setDays((last) =>
                      last.includes(day) ? last.filter((each) => each !== day) : [...last, day],
                    );
                    clear('invalid_days');
                  }}
                >
                  {shortWeekday(day)}
                </Chip>
              ))}
            </div>
            {daysProblem === undefined ? null : <FieldError id={daysId}>{daysProblem}</FieldError>}
          </div>
        ) : null}
      </div>
    </Modal>
  );
}
