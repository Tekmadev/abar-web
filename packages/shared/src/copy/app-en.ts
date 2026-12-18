/**
 * English copy only the React Native app shows: the account screen, the account's QR code and the
 * Scan tab's recently opened restaurants. Diner words the web shows too stay in `en` (`./en`), and staff words in
 * `staffEn` (`./staff-en`).
 *
 * It lives apart because `en` is one object: every web page that calls `t()` in the browser
 * downloads all of it, and diner pages have a script budget. Read it with `tApp()` and
 * `tAppPlural()` from `@tekmadev/abar-shared/copy/app`, which web pages never import.
 * The same rules as `en`: `{name}` placeholders, counted phrases as `{ one, other }`, plain words.
 */
export const appEn = {
  /**
   * "Your account" (get_my_account). Email and number changes go through Supabase Auth: a link for
   * a new email (`email.pendingCurrent` too while `email_pending_current_link` is true), a texted
   * code for a new number. Offers are per restaurant, so the offers section
   * lists the restaurants the diner joined, each with an email and a text switch; turning one on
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
      title: 'Offers by email and text',
      body: 'Restaurants you visit can send you offers through Abar. Turn them off any time. Emails about your account always arrive.',
      email: 'Email offers',
      sms: 'Text offers',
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
} as const;
