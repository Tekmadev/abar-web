import 'server-only';

import { tPlural } from '@tekmadev/abar-shared/copy';
import type { MyReward, RestaurantProfile } from '@tekmadev/abar-shared/schemas';
import { cookies } from 'next/headers';

import type { WelcomeOfferView } from '@/components/welcome/welcome-offer';
import { claimPagePath } from '@/lib/auth/google';
import { readSession } from '@/lib/auth/server';
import { getMyRewards } from '@/lib/auth/user-api';
import { reportServerError } from '@/lib/report-server-error';

import { APP_BANNER_COOKIE } from './cookies';
import { rewardPath } from './flow';
import { offerRulesLines, rewardNames } from './labels';

/** True when the diner closed the "Get the app" bar in the last 7 days. */
export async function appBannerDismissed(): Promise<boolean> {
  return (await cookies()).get(APP_BANNER_COOKIE)?.value === '1';
}

/** The diner's welcome reward at this restaurant, whatever its state, from their rewards. */
export function findWelcomeReward(rewards: readonly MyReward[], slug: string): MyReward | null {
  return (
    rewards.find(
      (reward) => reward.restaurant_slug === slug && reward.rules_snapshot.kind === 'welcome',
    ) ?? null
  );
}

/**
 * The signed-in diner's rewards, or none when signed out. A failure is reported and read as
 * none: the pages then offer the claim, and claiming finds the reward the diner has.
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

/** A1 on the menu: the restaurant's welcome offer, or null when it has none to give now. */
export function welcomeOfferView(
  profile: RestaurantProfile,
  reward: MyReward | null,
): WelcomeOfferView | null {
  const offer = profile.welcome_offer;
  if (offer === null || profile.status !== 'live') return null;
  return {
    gift: rewardNames({ ...offer, points_spent: null }).what,
    rules: offerRulesLines(offer, profile.currency),
    validFor: tPlural('welcome.validFor', offer.expiry_days),
    claimHref: claimPagePath(profile.slug),
    rewardHref: reward === null ? null : rewardPath(reward.id, null),
  };
}
