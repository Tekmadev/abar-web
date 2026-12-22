import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import type { RestaurantAutomations } from '@tekmadev/abar-shared/schemas';

/**
 * The birthday gift and the reminders on the Rewards page (C5): what a restaurant does for its
 * guests by itself. The gift's form is the welcome gift's (`opening-flow.ts`).
 */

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
export const birthdayGiftTitle = (restaurant: string) =>
  // What an offer's title holds in the database. A restaurant's own name can be as long.
  tStaff('rewardsPage.birthday.name', { restaurant }).slice(0, 80);
