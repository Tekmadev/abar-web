/**
 * What an order gives its guest in the Supabase stand-in (supabase-mock.ts): the welcome gift that
 * comes with a first order, for the next visit, and the order's points, with the database's rules
 * (docs/DATA_MODEL.md, "What a first order gives") from the shared package. It leaves out what no
 * test needs: bills typed by staff, group rounds, and the hours after which an order can no longer
 * be claimed.
 */
import { randomUUID } from 'node:crypto';

import { pointsForSpend, rewardRulesFromOffer } from '@tekmadev/abar-shared/rules';
import type {
  ClaimOrderPerksResult,
  OrderGift,
  OrderPerks,
  OrderPoints,
  PlacedOrder,
  WelcomeOffer,
} from '@tekmadev/abar-shared/schemas';

import type { MockReward } from './redeem-mock.ts';
import type { MockPointsReward } from './rewards-mock.ts';

export interface StoredReward extends MockReward {
  dinerId: string;
  issuedAt: Date;
}

export interface StoredOrder {
  /** Whose session placed it. */
  dinerId: string;
  /** Whose points and gift it counts for: nobody's until it is claimed, without an account. */
  guestId: string | null;
  slug: string;
  order: PlacedOrder;
}

/** What the rules ask of a guest. */
export interface PerksDiner {
  id: string;
  phone: string | null;
  firstName: string | null;
  email: string | null;
  signedUp: boolean;
}

export interface PerksState {
  /** Keyed by phone and restaurant: one welcome gift each. */
  rewards: Map<string, StoredReward>;
  orders: Map<string, StoredOrder>;
  pointsRewards: MockPointsReward[];
}

type Profiles = Record<string, Record<string, unknown>>;

const HOUR_MS = 60 * 60 * 1000;
const EARNS = ['accepted', 'preparing', 'ready', 'served'];

/** `private.next_visit_at`: from the next day there, and at least four hours later. */
function nextVisitAt(visit: Date, timeZone: string): Date {
  const day = new Intl.DateTimeFormat('en-CA', { dateStyle: 'short', timeZone });
  let at = visit.getTime() + 4 * HOUR_MS;
  while (day.format(at) === day.format(visit)) at = (Math.floor(at / HOUR_MS) + 1) * HOUR_MS;
  return new Date(at);
}

function openOffer(profiles: Profiles, slug: string): WelcomeOffer | null {
  const profile = profiles[slug];
  return profile?.status === 'live' ? (profile.welcome_offer as WelcomeOffer | null) : null;
}

const giftKey = (diner: PerksDiner, slug: string) => `${diner.phone ?? ''} ${slug}`;
const canGetGift = (diner: PerksDiner) => diner.signedUp && diner.email !== null;

/** Gives the gifts the guest's orders earned and they do not have yet (`give_welcome_gift`). */
export function giveGifts(
  state: PerksState,
  profiles: Profiles,
  diner: PerksDiner,
  newCode: () => string,
): void {
  if (!canGetGift(diner)) return;
  const earned = [...state.orders.values()].filter(
    ({ guestId, order }) => guestId === diner.id && EARNS.includes(order.status),
  );
  for (const { slug, order } of earned.reverse()) {
    const offer = openOffer(profiles, slug);
    if (offer === null || state.rewards.has(giftKey(diner, slug))) continue;
    const issuedAt = new Date();
    const startsAt = nextVisitAt(new Date(order.created_at), String(profiles[slug]?.timezone));
    state.rewards.set(giftKey(diner, slug), {
      id: randomUUID(),
      code: newCode(),
      dinerId: diner.id,
      orderId: order.id,
      slug,
      title: offer.title,
      description: offer.reward_description,
      rules: rewardRulesFromOffer({ kind: 'welcome', ...offer }),
      issuedAt,
      startsAt,
      expiresAt: new Date(startsAt.getTime() + offer.expiry_days * 24 * HOUR_MS),
      redeemedAt: null,
      redeemedBy: null,
      guest: { firstName: diner.firstName ?? '', joinedAt: issuedAt, visits: 0 },
    });
  }
}

function orderGift(
  state: PerksState,
  profiles: Profiles,
  diner: PerksDiner,
  { slug, order, guestId }: StoredOrder,
): OrderGift | null {
  if (order.status === 'cancelled') return null;
  const reward = diner.phone === null ? undefined : state.rewards.get(giftKey(diner, slug));
  if (reward !== undefined) {
    return reward.dinerId === diner.id && reward.orderId === order.id
      ? {
          state: 'given',
          title: reward.title,
          reward_description: reward.description,
          reward_id: reward.id,
        }
      : null;
  }
  const offer = openOffer(profiles, slug);
  return offer === null
    ? null
    : {
        state:
          guestId !== null && order.status === 'new' && canGetGift(diner) ? 'coming' : 'offered',
        title: offer.title,
        reward_description: offer.reward_description,
        reward_id: null,
      };
}

function orderPoints(
  state: PerksState,
  diner: PerksDiner,
  { slug, order, guestId }: StoredOrder,
): OrderPoints | null {
  const points = pointsForSpend(order.subtotal_cents);
  if (order.status === 'cancelled' || points === 0) return null;
  const cheapest = state.pointsRewards
    .filter((each) => each.slug === slug && each.active)
    .sort((a, b) => a.points_price - b.points_price)[0];
  const balance = [...state.orders.values()]
    .filter((each) => each.slug === slug && each.guestId === diner.id)
    .filter((each) => each.order.status === 'served')
    .reduce((sum, each) => sum + pointsForSpend(each.order.subtotal_cents), 0);
  return {
    state: guestId === null ? 'offered' : order.status === 'served' ? 'given' : 'coming',
    points,
    points_balance: balance,
    reward:
      cheapest === undefined
        ? null
        : { title: cheapest.title, points_price: cheapest.points_price },
  };
}

/** `get_my_order_perks`, for the order of the caller's own. */
export function orderPerks(
  state: PerksState,
  profiles: Profiles,
  diner: PerksDiner,
  stored: StoredOrder | undefined,
): OrderPerks | null {
  if (stored?.dinerId !== diner.id) return null;
  const gift = orderGift(state, profiles, diner, stored);
  const points = orderPoints(state, diner, stored);
  if (gift === null && points === null) return null;
  const offered = gift?.state === 'offered' || points?.state === 'offered';
  const needs = !offered
    ? null
    : !diner.signedUp
      ? 'sign_up'
      : gift?.state === 'offered' && !canGetGift(diner)
        ? 'email'
        : 'claim';
  return { needs, gift, points };
}

/** `claim_order_perks`: the order is the caller's from now on, and gives what it earned. */
export function claimOrderPerks(
  state: PerksState,
  profiles: Profiles,
  diner: PerksDiner,
  stored: StoredOrder | undefined,
  newCode: () => string,
): ClaimOrderPerksResult {
  if (!diner.signedUp) return { ok: false, error: 'sign_up_needed' };
  if (stored === undefined || orderPerks(state, profiles, diner, stored) === null) {
    return { ok: false, error: 'unavailable' };
  }
  stored.guestId ??= diner.id;
  giveGifts(state, profiles, diner, newCode);
  return { ok: true, perks: orderPerks(state, profiles, diner, stored) };
}
