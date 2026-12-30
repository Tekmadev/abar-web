/**
 * English copy only the React Native app shows: the account screen, its own consent statements, the
 * account's QR code, points, group orders, the Scan tab's recently opened restaurants and a menu's
 * "Ordered before". Diner words the web shows too stay in `en` (`./en`), and staff words in
 * `staffEn` (`./staff-en`).
 *
 * It lives apart because `en` is one object: every web page that calls `t()` in the browser
 * downloads all of it, and diner pages have a script budget. Read it with `tApp()` and
 * `tAppPlural()` from `@tekmadev/abar-shared/copy/app`, which web pages never import.
 * The same rules as `en`: `{name}` placeholders, counted phrases as `{ one, other }`, plain words.
 */
export const appEn = {
  /**
   * Statements a guest agrees to in the app alone; the others are `en.consent`. Never edit one that
   * was shown: a changed text is a new version in `../consent-wordings.ts` and a new migration.
   */
  appConsent: {
    /**
     * A restaurant's offers by notification (version offers-push-2026-12). Apple asks for this yes,
     * and for a way to take it back, in the app itself (App Review Guidelines, 4.5.4).
     */
    offersPush:
      "{restaurant} may send me offers and news by notification through Abar, no more than one message every 3 days. I can turn them off at any time in my profile or in my phone's settings.",
    /**
     * The app's offers box, which covers notifications as well as `en.consent.promo` does texts and
     * emails (versions promo-app-push-2026-12, promo-app-sms-2026-12, promo-app-email-2026-12).
     */
    promo:
      '{restaurant} may send me offers and news by notification, text and email through Abar, no more than one message every 3 days. Message and data rates may apply. I can turn them off in my profile, reply STOP or unsubscribe at any time.',
  },
  /**
   * "Your account" (get_my_account). Email and number changes go through Supabase Auth: a link for
   * a new email (`email.pendingCurrent` too while `email_pending_current_link` is true), a texted
   * code for a new number. Offers are per restaurant, so the offers section
   * lists the restaurants the diner joined, each with a switch for email, texts and notifications; turning one on
   * shows that restaurant's offers wording for the channel first (`offersConsent()`).
   */
  account: {
    title: 'Your account',
    details: 'Your details',
    name: { label: 'First name' },
    email: {
      label: 'Email',
      confirmed: 'Confirmed',
      notConfirmed: 'Not confirmed',
      fromGoogle: 'From your Google account',
      pending: 'We sent a link to {email}. Open it to use this address.',
      pendingCurrent: 'We also sent a link to your current email. Open both to make the change.',
      change: 'Change email',
      changeBody:
        "We'll send a link to confirm the new address. Your email changes after you open it.",
      send: 'Send link',
      /** Beside an email that was typed at sign-up and never confirmed: sends the link. */
      confirm: 'Confirm email',
      inUse: 'This email is already used by another Abar account.',
    },
    phone: {
      label: 'Mobile number',
      change: 'Change number',
      changeBody: "We'll text a code to the new number. Your rewards stay with your account.",
      changed: 'Number changed',
      inUse: 'This number already has an Abar account.',
    },
    birthday: { add: 'Add your birthday' },
    /**
     * A choice for each of `DIET_CODES`, with the menu's own labels (`tags.<code>` in `en`). They
     * never hide a dish or replace asking: menus can be wrong about what is in one.
     */
    dietary: {
      title: 'Dietary choices',
      body: 'These help the menu chat suggest dishes for you. Always confirm with your server.',
    },
    google: {
      title: 'Google',
      connected: 'Connected as {email}',
      connect: 'Connect Google',
      disconnect: 'Disconnect Google',
      disconnectBody: "You'll sign in with your mobile number. Your email stays on your account.",
    },
    promos: {
      title: 'Offers from restaurants',
      body: 'Restaurants you visit can send you offers through Abar. Turn them off any time. Emails about your account always arrive.',
      email: 'Email offers',
      sms: 'Text offers',
      push: 'Notification offers',
      restaurantsEmpty: 'Offers from restaurants you join show here.',
    },
    notifications: {
      title: 'Notifications',
      openSettings: 'Open phone settings',
    },
    orders: {
      title: 'Your orders',
      empty: 'Orders you place with Abar show here.',
    },
    help: 'Help',
    saved: 'Saved',
    saveFailed: "We couldn't save that. Try again.",
  },
  /**
   * The account's QR code (get_my_account_code, accountQrPayload), which staff scan when the guest
   * pays, to give points for a bill that was not ordered with Abar. `label` names the characters
   * under the QR code (formatAccountCode), which staff can type instead. `earned` shows when the
   * points arrive (pointsTopic).
   */
  accountCode: {
    title: 'Your code',
    open: 'Show my code',
    body: 'Show this when you pay. Staff scan it to add your points.',
    label: 'Account code',
    earned: { one: '{count} point from {restaurant}', other: '{count} points from {restaurant}' },
    balance: {
      one: 'You have {count} point there now.',
      other: 'You have {count} points there now.',
    },
    loadFailed: "We couldn't load your code. Check the connection and try again.",
  },
  /**
   * Points at a restaurant, and the rewards a guest can get for them (get_my_points,
   * claim_points_reward). Nothing is given by itself: the guest picks. `toGo` is the progress to
   * the next reward (nextPointsReward).
   */
  points: {
    title: 'Your points',
    balance: { one: '{count} point', other: '{count} points' },
    /** How points are earned, from `cents_per_point`. */
    earn: {
      one: 'Earn {count} point for every {amount} you spend.',
      other: 'Earn {count} points for every {amount} you spend.',
    },
    choose: 'Pick a reward',
    toGo: { one: '{count} point to go', other: '{count} points to go' },
    toGoFor: {
      one: '{count} point to go for {reward}',
      other: '{count} points to go for {reward}',
    },
    get: 'Get it',
    /** For screen readers, on each reward's button. */
    getNamed: 'Get {reward}',
    empty: '{restaurant} has no rewards for points yet. Your points stay here until it does.',
    confirm: {
      title: 'Get {reward}?',
      body: {
        one: 'It costs {count} of your points at {restaurant}.',
        other: 'It costs {count} of your points at {restaurant}.',
      },
      useWithin: { one: 'Use it within {count} day.', other: 'Use it within {count} days.' },
      cancel: 'Not now',
    },
    done: '{reward} is yours',
    /** On a reward that was bought with points. */
    paidWith: { one: 'Paid with {count} point', other: 'Paid with {count} points' },
    errors: {
      sign_up_needed: 'Finish signing up to get rewards.',
      unavailable: "This reward isn't on offer any more. Your points are still here.",
      price_changed: {
        one: 'The price changed. It costs {count} point now.',
        other: 'The price changed. It costs {count} points now.',
      },
      not_enough_points: "You don't have enough points for this one yet.",
      failed: "We couldn't get that reward. Check the connection and try again.",
    },
  },
  /**
   * The phone as a restaurant pager: the app's full screen when an order is ready, which rings and
   * flashes until `stop` is tapped. `channel` is the Android channel `order-ready` (`../push`), as
   * the phone's settings list it. What the notification itself says is `pushEn`.
   */
  orderReady: {
    title: 'Your order is ready',
    body: '{restaurant}, order #{number}',
    stop: 'Got it',
    channel: {
      name: 'Order ready',
      description: 'Rings when the restaurant says your order is ready.',
    },
  },
  /**
   * Group orders (docs/GROUP_ORDERING.md): friends at one table order together, each on their own
   * phone. `{name}` is a member's first name. A guest reads that a dish has a note, never what it
   * says, unless it is their own or they are the host checking the order.
   */
  groups: {
    title: 'Order together',
    table: 'Table {table}',
    start: {
      action: 'Order together',
      body: 'Everyone picks on their own phone. You send it to the kitchen together.',
      /** When the table has an open group already (find_table_groups). */
      found: 'A group is already ordering at this table.',
      foundJoin: 'Ask to join',
      foundNew: 'Start a new group',
      alone: 'Order on my own',
      /** When the guest has dishes in their own cart. */
      cartComes: 'The dishes in your cart come with you.',
      /** To start one, the guest scans their table. */
      scan: 'Scan the QR code on your table to order together.',
    },
    invite: {
      action: 'Invite',
      title: 'Invite your table',
      body: 'Friends scan this code to join.',
      share: 'Share link',
      /** What the share sheet sends, above the link. */
      message: 'Order with me at {restaurant}',
      qrLabel: 'Code to join your group',
    },
    /** For someone who has not finished signing up (`sign_up_first`). */
    signUp: {
      title: 'Join your table',
      body: 'Sign up first, so your friends see your name and you earn your points.',
    },
    /** For someone who asked to join, until the host answers. */
    waiting: {
      title: 'Waiting for the host',
      body: 'You can start choosing as soon as they let you in.',
      cancel: 'Stop asking',
      declined: "The host didn't let you in.",
      askAgain: 'Ask again',
    },
    /** The host's question about someone at the table. */
    request: {
      title: '{name} wants to join',
      letIn: 'Let in',
      decline: 'Not now',
    },
    members: {
      title: "Who's here",
      you: 'You',
      host: 'Host',
      ready: 'Ready',
      choosing: 'Choosing',
      left: 'Left',
      /** Someone whose account is deleted. */
      unnamed: 'Guest',
      count: { one: '{count} person', other: '{count} people' },
      readyCount: { one: '{count} ready', other: '{count} ready' },
      /** On the phone of whoever becomes the host. */
      youHost: "You're the host now.",
      makeHost: 'Make host',
      makeHostTitle: 'Make {name} the host?',
      makeHostBody: 'They send the orders and split the bill from now on.',
      remove: 'Remove from group',
      removeTitle: 'Remove {name}?',
      removeBody: "Their dishes that aren't sent yet go too.",
    },
    cart: {
      title: 'This round',
      empty: 'No dishes yet. Add the first one.',
      addMore: 'Add dishes',
      forEveryone: 'For everyone',
      forEveryoneHint: 'Everyone in the group shares the cost.',
      hasNote: 'Has a note for the kitchen',
      removeNamed: 'Remove {dish}',
      ready: "I'm ready",
      notReady: 'Still choosing',
      nudge: 'Nudge the others',
      nudged: 'We let them know.',
      /** On the phone of whoever is nudged. */
      nudgedYou: 'The table is waiting for you',
    },
    /** The host checks the round, and the others see `locked`. */
    review: {
      action: 'Check the order',
      title: 'Check the order',
      locked: '{name} is checking the order.',
      timeLeft: 'Dishes are on hold for {time}.',
      back: 'Back to choosing',
      notes: 'Note for the kitchen',
      /** Who is not ready yet. The host can send the round anyway. */
      stillChoosing: 'Still choosing: {names}',
      fix: 'Change these before you send it.',
      changed: 'The order changed. Check it once more.',
      send: 'Send to the kitchen',
      sent: 'Sent to the kitchen',
    },
    rounds: {
      title: 'Sent',
      round: 'Round {round}',
      yours: 'Yours: {amount}',
      nothing: 'Nothing of yours',
    },
    split: {
      title: 'Split the bill',
      host: 'I pay for everyone',
      /** How the others read `host`. */
      hostPays: '{name} pays for everyone',
      even: 'Evenly',
      own: 'Everyone their own',
      yourPart: 'Your part',
      /** Below the guest's own dishes. */
      sharedPart: 'Your share of the dishes for everyone',
      /** What the whole table had, by Abar's prices. */
      tableTotal: 'Table total',
      paid: 'Paid',
      stillToPay: 'Still to pay: {amount}',
      beforeTax: 'Before tax and tip',
      /** The paper bill's total, so the parts cover tax and tip. */
      total: 'Total on the bill',
      totalHint: "Type the bill's total to share the tax and tip too.",
      payHint: 'Pay at the restaurant, as usual.',
    },
    leave: {
      action: 'Leave group',
      title: 'Leave the group?',
      body: "Your dishes that aren't sent yet go too.",
      /** When the host leaves: the next member becomes host. */
      hostBody: 'Someone else becomes the host.',
    },
    end: {
      action: 'End group',
      title: 'End the group?',
      body: "Dishes that aren't sent yet are dropped.",
      /** For everyone, once it ended. */
      ended: 'This group has ended.',
    },
    stay: 'Stay',
    errors: {
      not_found: "You're not in this group anymore.",
      closed: 'This group has ended.',
      not_host: 'Only the host can do that.',
      in_another_group: "You're already in a group. Leave it first.",
      full: 'This group is full.',
      removed: "You can't join with this link. Scan the table's code to ask the host.",
      too_soon: 'Wait a moment, then try again.',
      restaurant_unavailable: "This restaurant isn't taking orders through Abar right now.",
      ordering_off:
        "This restaurant doesn't take orders through Abar. Please order with your server.",
      restaurant_closed: "The restaurant is closed right now, so it can't take orders.",
      too_many_orders:
        "That's a lot of orders in a few minutes. Please wait a little, or ask your server.",
      table_not_found: "We couldn't find that table. Scan its QR code again.",
      locked: 'The host is checking the order. Try again in a moment.',
      not_yours: 'You can only change your own dishes.',
      too_many_lines: 'This round is full. Send it, then start the next one.',
      nothing_to_send: 'Add a dish first.',
      invalid_amount: 'Type an amount from $0.01 to $5,000.',
      someone_paid: "Someone has paid already, so the split can't change.",
      member_not_found: "They're not in the group anymore.",
      failed: "That didn't go through. Check the connection and try again.",
    },
  },
  /**
   * The Scan tab, below the camera (the camera's own words are `en.app.scan`). `recent` lists the
   * restaurants this account opened lately (get_my_recent_restaurants, three by default);
   * `recent.open` is each row's label for screen readers. Nothing shows when the list is empty.
   */
  scan: {
    recent: {
      title: 'Recently opened',
      open: 'Open {restaurant}',
    },
  },
  /**
   * The first section of a restaurant's menu in the app, above Popular: the dishes this account
   * ordered on two visits or more (get_my_ordered_before), three at most (`ORDERED_BEFORE_LIMIT`).
   */
  orderedBefore: {
    title: 'Ordered before',
  },
} as const;
