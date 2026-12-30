/**
 * The words of the notifications the server sends to phones with the app. Only server code reads
 * them, through `../push`, so they live apart from `en`, which every diner page downloads.
 * Short: a locked phone shows about 40 characters of a title. No personal details, since anyone
 * near the phone can read them.
 */
export const pushEn = {
  /** One per step a guest is told about (`ORDER_ALERT_STATUSES`). */
  order: {
    accepted: {
      title: 'Your order is being made',
      body: '{restaurant}, order #{number}',
    },
    ready: {
      title: 'Your order is ready',
      body: '{restaurant}, order #{number}',
    },
    /** The reason is typed by staff, so it is shown in the app, not on a locked phone. */
    cancelled: {
      title: 'Your order was cancelled',
      body: '{restaurant}, order #{number}. Open Abar to see why.',
    },
  },
  /** Reminders about a reward the guest has. `{reward}` is what they get ("A free tiramisu"). */
  reward: {
    /** A gift for the next visit, on the first day it can be used. */
    ready: {
      title: 'Your gift is ready',
      body: '{reward} at {restaurant}. Use it by {date}.',
    },
    /** A week before the guest's birthday, which they agreed to hear about. */
    birthday: {
      title: 'A treat for your birthday',
      body: '{reward} at {restaurant}. Use it by {date}.',
    },
    /**
     * For a guest who has not been at the restaurant for a while and said yes to its offers by
     * notification. The restaurant comes first: this one is from them.
     */
    winback: {
      title: 'We miss you at {restaurant}',
      body: '{reward}, for your next visit. Use it by {date}.',
    },
    expiring: {
      today: 'Your reward ends today',
      tomorrow: 'Your reward ends tomorrow',
      later: 'Your reward ends in {days} days',
      body: '{reward} at {restaurant}',
    },
  },
} as const;
