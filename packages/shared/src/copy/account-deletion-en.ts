/**
 * The words about deleting an account, for the website's page (`DELETE_ACCOUNT_PATH`) and the app's
 * account screen, so that both say the same about what goes and what stays. They say what
 * `delete_my_account` does (docs/DATA_MODEL.md, "Deleting an account"): change the two together.
 * Read them with `tAccountDeletion()` and `tAccountDeletionPlural()`. They live apart from `en` for
 * the reason `staff-en.ts` gives. The steps with the number and the code use `en.signIn`.
 */
export const accountDeletionEn = {
  metaTitle: 'Delete your account',
  title: 'Delete your Abar account',
  /** On the website, for somebody who may not have the app any more. */
  body: "Confirm your number, then choose delete. You don't need the app.",
  goes: {
    title: 'What we delete',
    you: 'Your name, number, email, birthday and Google sign-in',
    rewards: 'All your rewards and points, at every restaurant',
    words: 'Your menu chats, and the notes on your orders and ratings',
    choices: 'Your choices about offers and notifications',
  },
  stays: {
    title: 'What restaurants keep',
    orders: 'What was ordered and what it cost, without your name or number',
    stars: 'The stars you gave, without your name',
  },
  confirm: {
    title: 'Delete your account?',
    body: "This deletes the account with {phone}. It can't be undone.",
    /** Before what the account still has. */
    lose: 'You would lose:',
    rewards: {
      one: "{count} reward you haven't used",
      other: "{count} rewards you haven't used",
    },
    points: {
      one: 'Your points at {count} restaurant',
      other: 'Your points at {count} restaurants',
    },
    delete: 'Delete my account',
    keep: 'Keep my account',
  },
  done: {
    title: 'Your account is deleted',
    body: 'You can still order without one, and sign up again any time.',
  },
  /** The number signed in, and there is no account behind it. */
  none: {
    title: 'There is no account with this number',
    body: 'So there is nothing to delete. Did you sign up with another number?',
    again: 'Try another number',
  },
  /** Why it has to wait, by the `error` of `delete_my_account`. */
  blocked: {
    order_open: {
      title: 'You have an order on its way',
      body: "You can delete your account once it's served.",
    },
    group_open: {
      title: "You're in a group order",
      body: "You can delete your account once you've left the group and the table's bill is settled.",
    },
    restaurant: {
      title: 'This account runs a restaurant',
      body: 'Delete the restaurant in its settings first. If somebody else will run it, write to us at {email}.',
    },
    team: {
      title: 'This account is on the Abar team',
      body: 'Ask an owner of the team to take it off first.',
    },
    again: 'Check again',
    /** After "Check again", when it is still in the way. */
    still: 'Nothing has changed yet.',
  },
  /** Ten minutes went by since the code. */
  signInAgain: 'To keep your account safe, please confirm your number once more.',
  failed: "We couldn't delete your account just now. Please try again.",
  /** Without the number there is no code: a person has to help. */
  help: "Can't get a code on that number any more? Write to us at {email}.",
} as const;
