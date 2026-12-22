import {
  orderPerksEn,
  tOrderPerks,
  tOrderPerksPlural,
} from '@tekmadev/abar-shared/copy/order-perks';
import type { OrderPerks, OrderPoints, WelcomeOffer } from '@tekmadev/abar-shared/schemas';

import { countText } from '@/lib/count';
import type { SignUpWords, WelcomeStart } from '@/lib/welcome/flow';
import { offerRulesLines } from '@/lib/welcome/labels';

/**
 * What an order gives its guest, in words: the welcome gift and the points (`get_my_order_perks` in
 * docs/DATA_MODEL.md). Read on the server only, so the catalogue stays out of the pages' scripts.
 */

/** "245 points for this order", for the state the points are in. */
export function pointsTitle({ state, points }: OrderPoints): string {
  return state === 'billed'
    ? tOrderPerks('points.billed.title')
    : tOrderPerksPlural(`points.${state}.title`, points, { points: countText(points) });
}

/** How far the guest is toward the restaurant's cheapest reward, with this order's points. */
export function towardReward({
  state,
  points,
  points_balance: balance,
  reward,
}: OrderPoints): { title: string; value: number; price: number } | null {
  if (reward === null) return null;
  const notYet = state === 'offered' || state === 'coming';
  return {
    title: reward.title,
    value: balance + (notYet ? points : 0),
    price: reward.points_price,
  };
}

/** What a gift asks before the guest has it, in the order they check it: next visit first. */
export function giftConditions(offer: WelcomeOffer, currency: string): string[] {
  return [
    tOrderPerks('gift.nextVisit'),
    ...offerRulesLines(offer, currency),
    tOrderPerksPlural('gift.validFor', offer.expiry_days),
  ];
}

/** Whether there is something for the guest to sign up for, or to leave an email for. */
export function asksToSignUp(perks: OrderPerks | null): perks is OrderPerks {
  return perks?.needs === 'sign_up' || perks?.needs === 'email';
}

/** The button that gets it: the gift when there is one, else the points. */
export function claimLabel(perks: OrderPerks): string {
  if (perks.gift?.state === 'offered') return tOrderPerks('getGift');
  return perks.needs === 'claim' ? tOrderPerks('addPoints') : tOrderPerks('getPoints');
}

/** The words of the sign-up's steps, for what this order gives and this guest. */
export function signUpWords(perks: OrderPerks, { step, defaults }: WelcomeStart): SignUpWords {
  const { title, body, phoneBody, numberHasAccount, emailTitle, emailBody } = orderPerksEn.signUp;
  const fromGoogle = [defaults.firstName, defaults.email].filter((detail) => detail !== '');
  return {
    title,
    body,
    phoneBody,
    numberHasAccount,
    emailTitle,
    emailBody,
    finish: claimLabel(perks),
    fromGoogle:
      step === 'add_phone' && fromGoogle.length > 0
        ? tOrderPerks('signUp.fromGoogle', { details: fromGoogle.join(', ') })
        : null,
  };
}
