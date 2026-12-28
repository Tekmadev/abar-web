import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import { WINBACK_DAYS } from '@tekmadev/abar-shared/opening';
import type {
  RestaurantAutomations,
  WelcomeGift,
  WelcomeGiftInput,
  WinbackGift,
} from '@tekmadev/abar-shared/schemas';

import { checkGift, type GiftField, type TypedGift, typedGift } from './opening-flow';

/**
 * The birthday gift, the win-back gift and the reminders on the Rewards page (C5): what a
 * restaurant does for its guests by itself. A gift's form is the welcome gift's
 * (`opening-flow.ts`), and the win-back gift's asks for the days without a visit as well.
 */

/** A gift the database gives by itself, and the words it has under `rewardsPage`. */
export type GivenGift = 'birthday' | 'winback';

/** Either of the two as its owner reads it; only a win-back gift has its days. */
export type GivenGiftDetails = WelcomeGift & Partial<Pick<WinbackGift, 'days_since_visit'>>;

/** What there is of each now. Undefined: the database cannot give it yet. */
export const givenGift = (
  automations: RestaurantAutomations | undefined,
  kind: GivenGift,
): GivenGiftDetails | null | undefined =>
  kind === 'birthday' ? automations?.birthday_gift : automations?.winback_gift;

/** The answer to every change. The page reads itself again with it. */
export type AutomationsActionResult =
  | { ok: true; automations: RestaurantAutomations }
  | { ok: false; error: 'not_found' | 'invalid' | 'signed_out' | 'unavailable' };

/** The network failing is an answer like any other. */
export async function automationsAnswer(
  action: Promise<AutomationsActionResult>,
): Promise<AutomationsActionResult> {
  try {
    return await action;
  } catch {
    return { ok: false, error: 'unavailable' };
  }
}

/** The gift's name on the guest's side. What it is stands apart from it. */
export const givenGiftTitle = (kind: GivenGift, restaurant: string) =>
  // What an offer's title holds in the database. A restaurant's own name can be as long.
  tStaff(`rewardsPage.${kind}.name`, { restaurant }).slice(0, 80);

/** The form as it is typed. `since`: the days without a visit, which only a win-back gift asks. */
export interface TypedGivenGift extends TypedGift {
  readonly since: string;
}
export type GivenGiftField = GiftField | 'since';

export const typedGivenGift = (gift: GivenGiftDetails | null): TypedGivenGift => ({
  ...typedGift(gift),
  since: String(gift?.days_since_visit ?? WINBACK_DAYS.suggested),
});

/** The form as what is saved, with every field that needs another look, in the form's order. */
export function checkGivenGift(
  kind: GivenGift,
  { since, ...typed }: TypedGivenGift,
): { gift: WelcomeGiftInput & { days_since_visit?: number }; problems: GivenGiftField[] } {
  const { gift, problems } = checkGift(typed);
  if (kind === 'birthday') return { gift, problems };
  const days = /^\d{1,3}$/.test(since) ? Number(since) : 0;
  const fits = days >= WINBACK_DAYS.min && days <= WINBACK_DAYS.max;
  return {
    gift: { ...gift, days_since_visit: days },
    problems: fits
      ? problems
      : [
          ...problems.filter((field) => field === 'what'),
          'since',
          ...problems.filter((field) => field !== 'what'),
        ],
  };
}
