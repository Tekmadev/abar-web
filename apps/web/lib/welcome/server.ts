import 'server-only';

import { tOrderPerks } from '@tekmadev/abar-shared/copy/order-perks';
import { effectiveRewardStatus } from '@tekmadev/abar-shared/rules';
import type {
  MyReward,
  RestaurantProfile,
  WelcomeOffer as OfferedGift,
} from '@tekmadev/abar-shared/schemas';
import { cookies } from 'next/headers';

import type { WelcomeOfferView } from '@/components/welcome/welcome-offer';
import { readSession } from '@/lib/auth/server';
import { getMyRewards } from '@/lib/auth/user-api';
import { giftConditions } from '@/lib/orders/perks';
import { reportServerError } from '@/lib/report-server-error';

import { APP_BANNER_COOKIE } from './cookies';
import { rewardPath } from './flow';
import { rewardNames } from './labels';

/** True when the diner closed the "Get the app" bar in the last 7 days. */
export async function appBannerDismissed(): Promise<boolean> {
  return (await cookies()).get(APP_BANNER_COOKIE)?.value === '1';
}

/** The diner's welcome gift at this restaurant, whatever became of it, from their rewards. */
export function findWelcomeReward(rewards: readonly MyReward[], slug: string): MyReward | null {
  return (
    rewards.find(
      (reward) =>
        reward.restaurant_slug === slug &&
        reward.rules_snapshot.kind === 'welcome' &&
        // Taken back with the order it came from: the next order brings another.
        reward.status !== 'void',
    ) ?? null
  );
}

/**
 * The signed-in diner's rewards, or none when signed out. A failure is reported and read as
 * none: the menu then shows the gift as to a new diner, and an order finds the one they have.
 */
export async function signedInRewards(): Promise<MyReward[]> {
  const session = await readSession();
  if (session === null) return [];
  try {
    return await getMyRewards(session.accessToken);
  } catch (error) {
    await reportServerError(error, 'welcome');
    return [];
  }
}

/** The gift a first order here comes with, while the restaurant gives one. */
export function openWelcomeOffer(profile: RestaurantProfile): OfferedGift | null {
  return profile.status === 'live' ? profile.welcome_offer : null;
}

/** No line starts with a dot, and the last fact, a short one, never leaves half of it alone. */
const inOneLine = (facts: string[]) =>
  [...facts.slice(0, -1), ...facts.slice(-1).map((last) => last.replaceAll(' ', '\u00a0'))].join(
    '\u00a0· ',
  );

/**
 * A1 on the menu: the restaurant's welcome gift, or the way to it for a diner who has it. Null when
 * the restaurant gives none now, or the diner has used theirs or let it expire.
 */
export function welcomeOfferView(
  profile: RestaurantProfile,
  reward: MyReward | null,
  now: Date,
): WelcomeOfferView | null {
  if (reward !== null) {
    if (effectiveRewardStatus(reward, now) !== 'active') return null;
    const gift = rewardNames(reward).what;
    return {
      kind: 'held',
      text: tOrderPerks('gift.menuBar', { gift }),
      href: rewardPath(reward.id),
    };
  }
  const offer = openWelcomeOffer(profile);
  if (offer === null) return null;
  const takesOrders = profile.ordering_mode !== 'loyalty_only';
  const conditions = giftConditions(offer, profile.currency);
  return {
    kind: 'offer',
    title: takesOrders ? tOrderPerks('gift.menu') : tOrderPerks('gift.menuNoOrders'),
    gift: rewardNames({ ...offer, points_spent: null }).what,
    about: takesOrders
      ? [inOneLine(conditions)]
      : [tOrderPerks('gift.noOrdersBody'), inOneLine(conditions.slice(1))],
  };
}
