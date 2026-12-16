/**
 * English copy for staff screens: the restaurant's Orders screen now, staff redeem (W7) and the
 * dashboard next, and the Abar team's own access page. Diner and app copy is `en` (`./en`).
 *
 * It lives apart because `en` is one object: every web page that calls `t()` in the browser
 * downloads all of it, and diner pages have a script budget. Read it with `tStaff()` and
 * `tStaffPlural()` from `@tekmadev/abar-shared/copy/staff`, which diner pages never import.
 * The same rules as `en`: `{name}` placeholders, counted phrases as `{ one, other }`, plain words.
 */
export const staffEn = {
  /**
   * Team access at abar.food/access (web only): before launch, the Abar team enters a code there
   * to see the whole site while everyone else sees the opening-soon page. The team sees this,
   * never diners or restaurants.
   */
  access: {
    metaTitle: 'Team access',
    title: 'Team access',
    body: 'Enter the team code to see the whole site before it opens. It works on this device for {days} days.',
    codeLabel: 'Team code',
    submit: 'Open the site',
    wrong: "That code didn't work. Check it and try again.",
    rateLimitedTitle: 'Too many tries',
    rateLimitedBody: 'Wait a little while, then try again.',
    off: 'Team access is off on this site.',
    granted: 'You can see the whole site on this device.',
    grantedHint: 'It lasts {days} days from when you entered the code. Then enter it again.',
    signOut: 'Sign out on this device',
    /**
     * Once access is on, the page lists each part of the site there is to test, with its full
     * address (lib/access/start-links.ts).
     */
    start: {
      title: 'What to test',
      restaurant: {
        title: 'Restaurant page',
        body: 'The menu and ordering, as diners see them.',
      },
      /** A table's QR code link (`/q/<code>`), shown while ABAR_TEAM_TABLE_CODE is set. */
      table: {
        title: 'Table QR code',
        body: 'What a diner sees after scanning the code on a table, with the table number filled in.',
      },
      welcome: {
        title: 'Welcome gift',
        body: 'Claim the gift with a mobile number, then see the reward.',
      },
      orders: {
        title: 'Orders screen',
        body: "The restaurant's tablet. An owner or manager signs in with their mobile number.",
      },
      openingSoon: {
        title: 'Opening-soon page',
        body: 'What everyone without the code sees at {domain}.',
      },
      /** Shown while ABAR_TEAM_RESTAURANT_SLUG is not set in Vercel. */
      noRestaurant:
        'The restaurant page and welcome gift show up here once ABAR_TEAM_RESTAURANT_SLUG is set in Vercel.',
    },
  },
  /**
   * The restaurant's Orders screen (orders.abar.food): a tablet or any browser in the kitchen or at
   * the pass, set up once by the owner or a manager.
   */
  ordersScreen: {
    /** The browser tab and the header: "Bella Casa · Orders". */
    title: '{restaurant} · Orders',
    /** The installed screen's name on a tablet's home screen: "Abar Orders". */
    appName: '{brand} Orders',
    /** The header's clock, in the restaurant's time zone: "Friday 8:16 p.m.". */
    clock: '{day} {time}',
    soundOn: 'Sound on',
    soundOff: 'Sound off',
    turnSoundOn: 'Turn sound on',
    turnSoundOff: 'Turn sound off',
    /** Browsers play sounds only after a tap on the page. */
    soundPrompt: 'Tap to hear a sound when an order comes in.',
    tabs: {
      label: 'Orders',
      active: 'Active · {count}',
      done: 'Done today · {count}',
    },
    /** The status on an order card. Accepted orders are being prepared. */
    stage: {
      new: 'New',
      preparing: 'Preparing',
      ready: 'Ready',
      served: 'Served',
      cancelled: 'Cancelled',
    },
    /** The one button on an order card. */
    action: {
      accept: 'Accept',
      markReady: 'Mark ready',
      served: 'Served',
    },
    table: 'Table {table}',
    /** An order with no table (counter service). */
    noTable: 'No table',
    /** Under the table: "#12 · 3 min". */
    numberAndAge: '#{number} · {age}',
    age: {
      justNow: 'just now',
      minutes: { one: '{count} min', other: '{count} min' },
      hours: { one: '{count} hr', other: '{count} hr' },
    },
    /** For screen readers, when the screen hears of a new order. */
    newOrderAnnounced: 'New order: {table}, #{number}.',
    emptyActive: {
      title: 'No orders right now',
      body: 'New orders show up here with a sound.',
    },
    emptyDone: {
      title: 'Nothing done yet today',
      body: 'Served and cancelled orders show up here.',
    },
    footer: 'Orders are paid at the table.',
    cancel: {
      open: 'Cancel order',
      title: 'Cancel order #{number}?',
      body: 'The guest sees why on their phone.',
      reasonsLabel: 'Reason',
      reasons: {
        soldOut: 'Something is sold out',
        closing: 'The kitchen is closing',
        guestLeft: 'The guest left',
        duplicate: 'It was ordered twice',
      },
      otherReason: 'Another reason',
      otherReasonLabel: 'Tell the guest why',
      confirm: 'Cancel order',
      keep: 'Keep the order',
    },
    errors: {
      changed: 'Another screen updated this order first.',
      failed: "That didn't go through. Check the connection and try again.",
      notFound: "This order isn't on the board any more.",
      loadFailed: "We couldn't load the orders. Check the connection and try again.",
    },
    leave: {
      open: 'Sign out this screen',
      title: 'Sign out this screen?',
      body: 'It stops showing orders until an owner or manager sets it up again.',
      confirm: 'Sign out',
      keep: 'Keep it on',
    },
    signedOut: {
      title: 'This screen is signed out',
      body: 'An owner or manager can set it up again in a minute.',
      action: 'Set it up',
    },
    setup: {
      title: 'Set up the Orders screen',
      body: 'New orders show up here with a sound. An owner or manager signs in once, and this device keeps showing your orders.',
      phoneTitle: 'Sign in with your mobile number',
      chooseTitle: 'Which restaurant is this screen for?',
      nameLabel: 'Name this screen',
      nameHint: 'Like Kitchen or Bar, so you can tell your screens apart.',
      defaultName: 'Kitchen',
      use: 'Use this device as the Orders screen',
      signedInAs: 'Signed in as {who}',
      useAnother: 'Use another account',
      notOwnerTitle: "This account doesn't run a restaurant on Abar",
      notOwnerBody: 'Sign in with the account your restaurant uses on Abar.',
      failed: "We couldn't set up this screen. Please try again.",
    },
  },
} as const;
