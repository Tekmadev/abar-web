import 'server-only';

import { PUSH_CHANNELS, rewardReminderText } from '@tekmadev/abar-shared/push';
import type { RewardPushData } from '@tekmadev/abar-shared/schemas';

import { reportServerError } from '@/lib/report-server-error';
import { rewardDate, rewardNames } from '@/lib/welcome/labels';

import {
  beginRewardReminders,
  finishRewardReminders,
  giveBirthdayGifts,
  PushNotReadyError,
  type RewardReminder,
} from './database';
import { deliver, type Delivery } from './deliver';
import { MAX_PUSHES } from './expo';

/**
 * The day's gifts and reminders (app/api/cron/reminders). First the birthday gifts of guests whose
 * birthday is within a week, then what guests hear on phones with the app: that a birthday gift is
 * there, that a gift can be used from today, and that a reward is about to end. Who gets a gift,
 * whom to tell, and that nobody hears it twice or at night, is the database's work
 * (docs/DATA_MODEL.md, "Birthday gifts" and "Reminders").
 */

const AREA = 'reward-reminders';

/** How many guests to ask the database for at a time. */
const BATCH = 50;
/** Gifts are quicker: nothing leaves the database. */
const GIFTS = 200;

/** A function runs for five minutes at most. Whoever is not reached by then is told tomorrow. */
const TIME_MS = 4 * 60 * 1000;

/** A phone that comes on later than this could show it at night. */
const TTL_SECONDS = 5 * 60 * 60;

export class ReminderTimeError extends Error {
  override name = 'ReminderTimeError';
}

/** One notification per phone of the guest. */
export function rewardDeliveries(reminder: RewardReminder): Delivery[] {
  const { kind, reward_id } = reminder;
  // To the app a birthday gift is one that can be used from now on.
  const data: RewardPushData = {
    type: 'reward',
    reward_id,
    reminder: kind === 'birthday' ? 'ready' : kind,
  };
  const text = rewardReminderText(kind, {
    reward: rewardNames(reminder).what,
    restaurant: reminder.restaurant_name,
    days: reminder.days_left,
    date: rewardDate(reminder.expires_at, reminder.timezone),
  });
  // The one before it ends takes the place of the one that said it was there.
  const replaces = `reward-${reward_id}`;
  return reminder.phones.map(({ id, token }) => ({
    phoneId: id,
    push: {
      to: token,
      ...text,
      data,
      priority: 'default',
      ttl: TTL_SECONDS,
      channelId: PUSH_CHANNELS.rewards,
      sound: 'default',
      interruptionLevel: 'active',
      collapseId: replaces,
      tag: replaces,
    },
  }));
}

/** Sends these reminders and tells the database which went out. Throws when Expo does not answer. */
async function sendBatch(reminders: readonly RewardReminder[]): Promise<void> {
  const all = reminders.flatMap((reminder) =>
    rewardDeliveries(reminder).map((delivery) => ({ reminderId: reminder.id, delivery })),
  );
  const sent = new Set<string>();
  let noAnswer: Error | undefined;
  for (let start = 0; start < all.length && noAnswer === undefined; start += MAX_PUSHES) {
    const part = all.slice(start, start + MAX_PUSHES);
    try {
      const { taken, problem } = await deliver(part.map(({ delivery }) => delivery));
      part.forEach(({ reminderId }, index) => {
        if (taken[index] === true) sent.add(reminderId);
      });
      if (problem !== null) await reportServerError(problem, AREA);
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      noAnswer = error;
    }
  }
  const ids = reminders.map(({ id }) => id);
  await finishRewardReminders(
    ids.filter((id) => sent.has(id)),
    ids.filter((id) => !sent.has(id)),
  );
  if (noAnswer !== undefined) throw noAnswer;
}

/**
 * Gives every birthday gift that is due. False when that failed, which is reported: the reminders
 * go out all the same.
 */
async function giveGifts(until: number): Promise<boolean> {
  try {
    while (Date.now() < until) {
      if ((await giveBirthdayGifts(GIFTS)) < GIFTS) break;
    }
    return true;
  } catch (error) {
    // Its migration comes after the reminders': until it is approved there is nothing to give.
    if (error instanceof PushNotReadyError) return true;
    await reportServerError(error, AREA);
    return false;
  }
}

/**
 * Sends everything that is due. `not_ready` while the migration waits for approval, which is no
 * error. Never throws: what goes wrong is reported.
 */
export async function sendRewardReminders(): Promise<'done' | 'not_ready' | 'failed'> {
  const until = Date.now() + TIME_MS;
  const gave = await giveGifts(until);
  try {
    while (Date.now() < until) {
      const reminders = await beginRewardReminders(BATCH);
      if (reminders.length === 0) return gave ? 'done' : 'failed';
      await sendBatch(reminders);
    }
    throw new ReminderTimeError(
      'Not every reminder was sent in time; the rest wait until tomorrow',
    );
  } catch (error) {
    if (error instanceof PushNotReadyError) return 'not_ready';
    await reportServerError(error, AREA);
    return 'failed';
  }
}
