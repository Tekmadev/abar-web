'use client';

import { tStaff, tStaffPlural } from '@tekmadev/abar-shared/copy/staff';
import type {
  ManagedPointsReward,
  ManagedRestaurant,
  PointsRewardsPage,
  RestaurantAutomations,
} from '@tekmadev/abar-shared/schemas';
import { Gift, Plus } from 'lucide-react';
import { startTransition, useEffect, useOptimistic, useRef, useState } from 'react';

import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { TextButton } from '@/components/ui/text-button';
import { track } from '@/lib/analytics/client';
import { setPointsRewardActiveAction } from '@/lib/dashboard/actions';
import {
  saveBirthdayGiftAction,
  saveWinbackGiftAction,
  setRemindersAction,
} from '@/lib/dashboard/automations-actions';
import {
  automationsAnswer,
  type GivenGift,
  givenGift,
  type GivenGiftDetails,
} from '@/lib/dashboard/automations-flow';
import { pointsRewardRules, rateLine, spendFor } from '@/lib/dashboard/reward-labels';

import { GivenGiftFormModal } from './given-gift-form';
import {
  rewardAnswer,
  RewardFormModal,
  type RewardProblem,
  rewardProblemMessage,
} from './reward-form';
import { RewardsGiven, type WelcomeOnPage } from './rewards-given';

/** What just happened: a change, by the reward's name, or why there was none. */
type Notice =
  | { kind: 'added' | 'saved' | 'stopped' | 'offeredAgain'; reward: string }
  | { kind: 'giftSaved'; given: GivenGift; gift: string }
  | { kind: 'giftStopped'; given: GivenGift }
  | { kind: 'failed'; problem: RewardProblem };

export interface RewardsPageViewProps {
  restaurant: ManagedRestaurant;
  page: PointsRewardsPage;
  /** The gift new guests get (null: none). Left out when it could not be read. */
  welcome?: WelcomeOnPage;
  /** The birthday and win-back gifts and the reminders. Left out when they could not be read. */
  automations?: RestaurantAutomations;
}

/**
 * C5: what guests can get for their points, and the gifts and reminders that go out by themselves.
 * `page` is what the server read; every
 * change reads it again (`lib/dashboard/actions.ts`). Stopping a reward asks nothing first, since
 * "Offer again" undoes it and guests keep what they have.
 */
export function RewardsPageView({ restaurant, page, welcome, automations }: RewardsPageViewProps) {
  // `turn` makes each opening a fresh form; a closing one keeps its words while it fades.
  const [form, setForm] = useState<{
    reward: ManagedPointsReward | null;
    open: boolean;
    turn: number;
  } | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  /** The reward being stopped or offered again. */
  const [moving, setMoving] = useState<string | null>(null);
  /** The form of a gift given by itself, with the gift it starts from. */
  const [giving, setGiving] = useState<{
    kind: GivenGift;
    gift: GivenGiftDetails | null;
    open: boolean;
    turn: number;
  } | null>(null);
  /** What was stopped a moment ago, for the form to start from when it is added again. */
  const [stopped, setStopped] = useState<Partial<Record<GivenGift, GivenGiftDetails>>>({});
  /** One of those gifts is being stopped, or the reminders switched. */
  const [changing, setChanging] = useState(false);
  /** The switch moves at once, and back when the change failed. */
  const [reminders, showReminders] = useOptimistic(automations?.reminders ?? true);
  const noticeRef = useRef<HTMLDivElement>(null);

  const open = (reward: ManagedPointsReward | null) => {
    setNotice(null);
    setForm((last) => ({ reward, open: true, turn: (last?.turn ?? 0) + 1 }));
  };
  const close = () => {
    setForm((last) => (last === null ? null : { ...last, open: false }));
  };
  useEffect(() => {
    // What had the focus moved to the other list, or is gone.
    if (
      notice?.kind === 'stopped' ||
      notice?.kind === 'offeredAgain' ||
      notice?.kind === 'giftStopped'
    ) {
      noticeRef.current?.focus();
    }
  }, [notice]);

  const move = async (reward: ManagedPointsReward, active: boolean) => {
    if (moving !== null) return;
    setMoving(reward.id);
    setNotice(null);
    const result = await rewardAnswer(setPointsRewardActiveAction(reward.id, active));
    setMoving(null);
    if (!result.ok) {
      setNotice({ kind: 'failed', problem: result.error });
      return;
    }
    track(active ? 'points_reward_offered' : 'points_reward_stopped', {
      restaurant: restaurant.slug,
      points_price: result.reward.points_price,
    });
    setNotice({ kind: active ? 'offeredAgain' : 'stopped', reward: result.reward.title });
  };

  const stopGift = async (kind: GivenGift) => {
    const gift = givenGift(automations, kind) ?? null;
    if (changing || gift === null) return;
    setChanging(true);
    setNotice(null);
    const save = kind === 'birthday' ? saveBirthdayGiftAction : saveWinbackGiftAction;
    const result = await automationsAnswer(save(restaurant.id, null));
    setChanging(false);
    if (!result.ok) {
      setNotice({ kind: 'failed', problem: 'unavailable' });
      return;
    }
    setStopped((last) => ({ ...last, [kind]: gift }));
    track(`${kind}_gift_stopped`, { restaurant: restaurant.slug });
    setNotice({ kind: 'giftStopped', given: kind });
  };
  const switchReminders = (on: boolean) => {
    if (changing) return;
    setChanging(true);
    setNotice(null);
    startTransition(async () => {
      showReminders(on);
      const result = await automationsAnswer(setRemindersAction(restaurant.id, on));
      setChanging(false);
      if (result.ok) track('reminders_switched', { restaurant: restaurant.slug, on });
      else setNotice({ kind: 'failed', problem: 'unavailable' });
    });
  };

  const { currency, cents_per_point: centsPerPoint } = page;
  const offered = page.rewards.filter((reward) => reward.active);
  const former = page.rewards.filter((reward) => !reward.active);
  const add = (
    <Button
      size="sm"
      leadingIcon={<Plus className="size-5" />}
      onClick={() => {
        open(null);
      }}
    >
      {tStaff('rewardsPage.add')}
    </Button>
  );

  return (
    <div className="flex max-w-5xl flex-col gap-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="flex max-w-xl flex-col gap-1">
          <h1 className="font-heading text-h1 text-ink">{tStaff('rewardsPage.title')}</h1>
          <p className="text-body text-pretty text-muted">
            {tStaff('rewardsPage.body')} {rateLine(centsPerPoint, currency)}
          </p>
        </div>
        {offered.length === 0 ? null : <div className="shrink-0">{add}</div>}
      </div>

      {notice === null ? null : (
        <div ref={noticeRef} tabIndex={-1} className="focus-visible:outline-none">
          <Banner
            tone={notice.kind === 'failed' ? 'danger' : 'success'}
            title={noticeTitle(notice, currency)}
            onDismiss={() => {
              setNotice(null);
            }}
          />
        </div>
      )}

      {offered.length === 0 ? (
        <EmptyState
          icon={<Gift />}
          title={tStaff('rewardsPage.empty.title')}
          body={tStaff('rewardsPage.empty.body')}
          action={add}
          className="rounded-card bg-surface ring-line"
        />
      ) : (
        <RewardsTable
          rewards={offered}
          currency={currency}
          centsPerPoint={centsPerPoint}
          moving={moving}
          onEdit={open}
          onStop={(reward) => void move(reward, false)}
        />
      )}

      <RewardsGiven
        welcome={welcome}
        automations={automations === undefined ? undefined : { ...automations, reminders }}
        currency={currency}
        busy={changing}
        onGift={(kind) => {
          setNotice(null);
          setGiving((last) => ({
            kind,
            gift: givenGift(automations, kind) ?? stopped[kind] ?? null,
            open: true,
            turn: (last?.turn ?? 0) + 1,
          }));
        }}
        onStopGift={(kind) => void stopGift(kind)}
        onReminders={switchReminders}
      />

      {former.length === 0 ? null : (
        <section aria-labelledby="rewards-former" className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <h2 id="rewards-former" className="font-heading text-h3 text-ink">
              {tStaff('rewardsPage.former.title')}
            </h2>
            <p className="text-small text-muted">{tStaff('rewardsPage.former.body')}</p>
          </div>
          <ul className="flex flex-col divide-y divide-line rounded-card bg-surface px-4 ring-line">
            {former.map((reward) => (
              <li key={reward.id} className="flex items-center justify-between gap-3 py-1">
                <span className="flex min-w-0 flex-col py-2">
                  <span className="text-body wrap-anywhere text-ink">{reward.title}</span>
                  <span className="text-small text-muted">
                    {tStaffPlural('rewardsPage.points', reward.points_price)}
                  </span>
                </span>
                <TextButton
                  size="touch"
                  className="shrink-0"
                  disabled={moving !== null}
                  aria-label={tStaff('rewardsPage.former.offerAgainNamed', {
                    reward: reward.title,
                  })}
                  onClick={() => void move(reward, true)}
                >
                  {tStaff('rewardsPage.former.offerAgain')}
                </TextButton>
              </li>
            ))}
          </ul>
        </section>
      )}

      {giving === null ? null : (
        <GivenGiftFormModal
          key={giving.turn}
          kind={giving.kind}
          open={giving.open}
          restaurant={restaurant}
          gift={giving.gift}
          currency={currency}
          onClose={() => {
            setGiving((last) => (last === null ? null : { ...last, open: false }));
          }}
          onDone={(gift) => {
            track(`${giving.kind}_gift_saved`, { restaurant: restaurant.slug });
            setNotice({ kind: 'giftSaved', given: giving.kind, gift: gift.description });
            setGiving((last) => (last === null ? null : { ...last, open: false }));
          }}
        />
      )}
      {form === null ? null : (
        <RewardFormModal
          key={form.turn}
          open={form.open}
          restaurantId={restaurant.id}
          reward={form.reward}
          first={form.reward === null && page.rewards.length === 0}
          page={page}
          onClose={close}
          onDone={(reward) => {
            const added = form.reward === null;
            track(added ? 'points_reward_added' : 'points_reward_changed', {
              restaurant: restaurant.slug,
              points_price: reward.points_price,
            });
            setNotice({ kind: added ? 'added' : 'saved', reward: reward.title });
            close();
          }}
        />
      )}
    </div>
  );
}

function noticeTitle(notice: Notice, currency: string): string {
  switch (notice.kind) {
    case 'failed':
      return rewardProblemMessage(notice.problem, currency);
    case 'giftSaved':
      return tStaff(`rewardsPage.${notice.given}.saved`, { gift: notice.gift });
    case 'giftStopped':
      return tStaff(`rewardsPage.${notice.given}.stopped`);
    default:
      return tStaff(`rewardsPage.${notice.kind}`, { reward: notice.reward });
  }
}

function RewardsTable({
  rewards,
  currency,
  centsPerPoint,
  moving,
  onEdit,
  onStop,
}: {
  rewards: ManagedPointsReward[];
  currency: string;
  centsPerPoint: number | null;
  moving: string | null;
  onEdit: (reward: ManagedPointsReward) => void;
  onStop: (reward: ManagedPointsReward) => void;
}) {
  return (
    <div className="rounded-card bg-surface ring-line">
      <table className="w-full text-left text-body">
        <caption className="sr-only">{tStaff('rewardsPage.list.label')}</caption>
        {/* On a phone each row says it all under the reward's name. */}
        <thead className="hidden border-b border-line align-bottom text-small text-muted md:table-header-group">
          <tr>
            <th scope="col" className="w-full px-4 py-3 font-medium">
              {tStaff('rewardsPage.list.reward')}
            </th>
            <th scope="col" className="px-4 py-3 text-right font-medium">
              {tStaff('rewardsPage.list.price')}
            </th>
            <th scope="col" className="px-4 py-3 text-right font-medium">
              {tStaff('rewardsPage.list.picked')}
            </th>
            <th scope="col" className="px-4 py-3 text-right font-medium">
              {tStaff('rewardsPage.list.used')}
            </th>
            <th scope="col" className="px-4 py-3">
              <span className="sr-only">{tStaff('rewardsPage.list.actions')}</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rewards.map((reward) => {
            const price = tStaffPlural('rewardsPage.points', reward.points_price);
            const spend = spendFor(reward.points_price, centsPerPoint, currency);
            const spending =
              spend === null ? null : tStaff('rewardsPage.list.spend', { amount: spend });
            return (
              <tr key={reward.id} className="align-top">
                <th scope="row" className="px-4 py-3 font-normal">
                  <span className="flex flex-col gap-0.5">
                    <span className="font-semibold wrap-anywhere text-ink">{reward.title}</span>
                    <span className="text-small text-ink md:hidden">
                      {spending === null ? price : `${price} · ${spending}`}
                    </span>
                    {reward.description === '' ? null : (
                      <span className="text-small wrap-anywhere text-ink">
                        {reward.description}
                      </span>
                    )}
                    <span className="text-small text-pretty text-muted">
                      {pointsRewardRules(reward, currency).join(' · ')}
                    </span>
                    <span className="text-small text-muted md:hidden">
                      {tStaff('rewardsPage.list.counts', {
                        picked: reward.claimed_count,
                        used: reward.redeemed_count,
                      })}
                    </span>
                  </span>
                </th>
                <td className="hidden px-4 py-3 text-right whitespace-nowrap md:table-cell">
                  <span className="flex flex-col gap-0.5">
                    <span className="text-ink tabular-nums">{price}</span>
                    {spending === null ? null : (
                      <span className="text-small text-muted tabular-nums">{spending}</span>
                    )}
                  </span>
                </td>
                <td className="hidden px-4 py-3 text-right text-ink tabular-nums md:table-cell">
                  {reward.claimed_count}
                </td>
                <td className="hidden px-4 py-3 text-right text-ink tabular-nums md:table-cell">
                  {reward.redeemed_count}
                </td>
                <td className="pr-4 md:pl-4">
                  <div className="flex items-center justify-end gap-4 whitespace-nowrap">
                    <TextButton
                      size="touch"
                      aria-label={tStaff('rewardsPage.list.editNamed', { reward: reward.title })}
                      onClick={() => {
                        onEdit(reward);
                      }}
                    >
                      {tStaff('rewardsPage.list.edit')}
                    </TextButton>
                    <TextButton
                      size="touch"
                      disabled={moving !== null}
                      aria-label={tStaff('rewardsPage.list.stopNamed', { reward: reward.title })}
                      onClick={() => {
                        onStop(reward);
                      }}
                    >
                      {tStaff('rewardsPage.list.stop')}
                    </TextButton>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
