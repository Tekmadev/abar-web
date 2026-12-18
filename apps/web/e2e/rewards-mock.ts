/**
 * The owner's Rewards page in the Supabase stand-in (supabase-mock.ts): the rewards guests can get
 * with points, with the database's checks (docs/DATA_MODEL.md, "Rewards for points") from the
 * shared package. Guests get them in the app, so nothing here is ever picked.
 */
import { randomUUID } from 'node:crypto';

import { DEFAULT_CENTS_PER_POINT, MAX_POINTS_REWARDS } from '@tekmadev/abar-shared/constants';
import {
  type ManagedPointsReward,
  type PointsRewardError,
  PointsRewardInput,
} from '@tekmadev/abar-shared/schemas';

export interface MockPointsReward extends ManagedPointsReward {
  slug: string;
}

export function newPointsRewards(): MockPointsReward[] {
  const reward = (title: string, points: number, active = true): MockPointsReward => ({
    slug: 'bella-casa',
    id: randomUUID(),
    title,
    description: '',
    photo_path: null,
    points_price: points,
    min_spend_cents: null,
    dine_in_only: false,
    valid_days: null,
    valid_time: null,
    expiry_days: 30,
    active,
    claimed_count: 0,
    redeemed_count: 0,
  });
  return [
    reward('Free espresso', 400),
    {
      ...reward('Free tiramisu', 1000),
      description: 'Made here every morning.',
      claimed_count: 12,
      redeemed_count: 9,
    },
    {
      ...reward('Any pizza, on us', 2500),
      min_spend_cents: 3000,
      dine_in_only: true,
      valid_days: [1, 2, 3, 4],
      expiry_days: 14,
      claimed_count: 3,
      redeemed_count: 1,
    },
    reward('Free garlic bread', 600, false),
  ];
}

type Answer = readonly [number, unknown];
const refused = (error: PointsRewardError): Answer => [200, { ok: false, error }];

const FIELDS: Record<string, PointsRewardError> = {
  title: 'invalid_title',
  details: 'invalid_details',
  pointsPrice: 'invalid_price',
  minSpendCents: 'invalid_min_spend',
  validDays: 'invalid_days',
  expiryDays: 'invalid_expiry',
};

/** The Rewards page's functions. `managed`: the restaurants the caller runs, by id. */
export function answerPointsRewards(
  rewards: MockPointsReward[],
  name: string,
  args: Record<string, unknown>,
  managed: ReadonlyMap<string, { slug: string; timezone: string; currency: string }>,
): Answer {
  const notAllowed = [403, { code: '42501', message: 'permission denied' }] as const;
  const restaurant = managed.get(
    typeof args.p_restaurant_id === 'string' ? args.p_restaurant_id : '',
  );
  const shown = ({ slug: _slug, ...reward }: MockPointsReward): ManagedPointsReward => reward;
  const found = rewards.find(
    (reward) =>
      reward.id === args.p_reward_id &&
      [...managed.values()].some((run) => run.slug === reward.slug),
  );
  const full = (slug: string) =>
    rewards.filter((reward) => reward.slug === slug && reward.active).length >= MAX_POINTS_REWARDS;

  if (name === 'rpc/set_points_reward_active') {
    if (found === undefined) return refused('not_found');
    const active = args.p_active === true;
    if (active && !found.active && full(found.slug)) return refused('too_many');
    found.active = active;
    return [200, { ok: true, reward: shown(found) }];
  }

  if (restaurant === undefined) return notAllowed;
  if (name === 'rpc/get_points_rewards') {
    return [
      200,
      {
        currency: restaurant.currency,
        timezone: restaurant.timezone,
        cents_per_point: DEFAULT_CENTS_PER_POINT,
        rewards: rewards
          .filter((reward) => reward.slug === restaurant.slug)
          .sort((a, b) => Number(b.active) - Number(a.active) || a.points_price - b.points_price)
          .map(shown),
      },
    ];
  }

  // rpc/save_points_reward
  const input = PointsRewardInput.safeParse({
    title: args.p_title,
    details: args.p_details,
    pointsPrice: args.p_points_price,
    minSpendCents: args.p_min_spend_cents,
    dineInOnly: args.p_dine_in_only,
    validDays: args.p_valid_days,
    expiryDays: args.p_expiry_days,
  });
  if (!input.success) {
    return refused(FIELDS[String(input.error.issues[0]?.path[0])] ?? 'invalid_title');
  }
  const { data } = input;
  const words = {
    title: data.title,
    description: data.details,
    points_price: data.pointsPrice,
    min_spend_cents: data.minSpendCents,
    dine_in_only: data.dineInOnly,
    valid_days: data.validDays?.length === 7 ? null : data.validDays,
    expiry_days: data.expiryDays,
  };
  if (args.p_reward_id === null) {
    if (full(restaurant.slug)) return refused('too_many');
    const added: MockPointsReward = {
      slug: restaurant.slug,
      id: randomUUID(),
      photo_path: null,
      valid_time: null,
      active: true,
      claimed_count: 0,
      redeemed_count: 0,
      ...words,
    };
    rewards.push(added);
    return [200, { ok: true, reward: shown(added) }];
  }
  if (found?.slug !== restaurant.slug) return refused('not_found');
  Object.assign(found, words);
  return [200, { ok: true, reward: shown(found) }];
}
