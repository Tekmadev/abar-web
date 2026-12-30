/**
 * English copy for staff screens: the restaurant's Orders screen, staff redeem, the owner
 * dashboard, and the Abar team's own access page. Diner and app copy is `en` (`./en`).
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
        body: 'The menu and ordering, as diners see them. The page of an order offers the welcome gift.',
      },
      /** A table's QR code link (`/q/<code>`), shown while ABAR_TEAM_TABLE_CODE is set. */
      table: {
        title: 'Table QR code',
        body: 'What a diner sees after scanning the code on a table, with the table number filled in.',
      },
      setup: {
        title: 'Set up a restaurant',
        body: 'What a new owner does first: details, colors, menu and gift, then opening. Guests see it only once it is open.',
      },
      home: {
        title: 'Dashboard home',
        body: 'An owner or manager sees here how the restaurant is doing and what to do next.',
      },
      menu: {
        title: 'Menu page',
        body: 'An owner or manager adds dishes, sizes, choices and allergens here, then publishes the menu.',
      },
      codes: {
        title: 'QR codes page',
        body: 'An owner or manager adds tables here and prints a card with a code for each.',
      },
      orders: {
        title: 'Orders screen',
        body: "The restaurant's tablet. An owner or manager signs in with their mobile number.",
      },
      staff: {
        title: 'Staff page',
        body: 'An owner or manager adds people and their PINs here, and sees what was redeemed.',
      },
      rewards: {
        title: 'Rewards page',
        body: 'An owner or manager sets what guests can get for their points.',
      },
      settings: {
        title: 'Settings page',
        body: 'An owner or manager changes the details, signs a tablet out or closes for a while here.',
      },
      redeem: {
        title: 'Redeem screen',
        body: "Staff type or scan a guest's code to redeem a reward or give points. Open it on a device set up as the Orders screen.",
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
      groups: 'Groups · {count}',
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
    /**
     * A round of friends who order together at one table. Each dish names who it is for, by first
     * name.
     */
    round: {
      /** Under the table, after the number and age: "Round 2 · 4 people". */
      number: 'Round {round}',
      people: { one: '{count} person', other: '{count} people' },
      /** In place of a name, on a dish the table shares. */
      everyone: 'Everyone',
      /** Someone whose account is deleted. */
      unnamed: 'Guest',
      /** The second guest with the same first name: "Sam 2". */
      sameName: '{name} {number}',
    },
    /** The bills of tables that order together: who owes what, and who has paid. */
    groups: {
      rounds: { one: '{count} round', other: '{count} rounds' },
      /** Under the table: "2 rounds · 42 min". */
      roundsAndAge: '{rounds} · {age}',
      /** The guests ended the group: no more rounds, and the bill is what is left. */
      finished: 'Finished',
      /** How the host split the bill in the app. */
      split: {
        host: '{name} pays for everyone',
        even: 'Split evenly',
        own: 'Everyone pays their own',
      },
      partsLabel: 'Tick who has paid',
      /** Ticked for less than their part is now, such as before another round. */
      paidSome: 'Paid {paid}, {left} to go',
      nothing: 'Nothing to pay: {names}',
      total: 'Total',
      /** Abar's prices, until the host types the paper bill's total. */
      beforeTax: 'Before tax and tip',
      asTyped: 'The total the guests typed',
      left: 'Still to pay',
      allPaid: 'All paid',
      close: 'Close group',
      closeTitle: 'Close the group at {table}?',
      closeBody:
        "{amount} isn't ticked as paid. The guests can't order together any more, and their bill leaves this screen.",
      closeConfirm: 'Close group',
      closeKeep: 'Keep it open',
      errors: {
        changed: 'The bill changed. Check the amount, then tick it again.',
        notFound: "This group isn't on the screen any more.",
      },
    },
    /** For screen readers, when the screen hears of a new order. */
    newOrderAnnounced: 'New order: {table}, #{number}.',
    emptyActive: {
      title: 'No orders right now',
      body: 'New orders show up here with a sound.',
    },
    emptyGroups: {
      title: 'No groups right now',
      body: 'When a table orders together in the app, its bill shows up here.',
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
  /**
   * Staff redeem (orders.abar.food/redeem), on the restaurant's Orders screen: a staff member
   * unlocks it with their PIN, types or scans a guest's code, checks the reward and redeems it,
   * or gives a guest the points for their bill.
   */
  redeem: {
    /** The button on the Orders screen, and the page's name. */
    open: 'Rewards and points',
    /** The header: "Bella Casa · Rewards". */
    title: '{restaurant} · Rewards',
    signedInAs: 'Signed in as {name}',
    locked: 'Locked',
    lock: 'Lock',
    backToOrders: 'Orders',
    /** The way back while orders wait to be accepted on the Orders screen. */
    newOrders: { one: '{count} new order', other: '{count} new orders' },
    pin: {
      title: 'Enter your PIN',
      body: 'So the restaurant knows who did what.',
      label: 'PIN',
      hint: '4 to 6 digits',
      /** For screen readers: how much of the PIN is typed. */
      typed: { one: '{count} digit typed', other: '{count} digits typed' },
      delete: 'Delete the last digit',
      unlock: 'Unlock',
      wrong: {
        one: "That PIN isn't right. {count} try left.",
        other: "That PIN isn't right. {count} tries left.",
      },
    },
    noStaff: {
      title: 'Nobody has a PIN yet',
      body: 'An owner or manager adds the team on the Staff page, then each person unlocks this with their own PIN.',
      action: 'Open the Staff page',
    },
    wait: {
      pinTitle: 'Too many wrong PINs',
      codeTitle: 'Too many unknown codes',
      /** `{time}` is a clock time, such as "8:31 p.m.", whose dot ends the sentence. */
      body: 'You can try again at {time}',
    },
    code: {
      title: 'Redeem a reward',
      body: "Type the 6 characters on the guest's reward, or scan their QR code.",
      label: 'Reward code',
      /** Reward codes never use these, so a misread letter is easy to spot. */
      badCharacter: 'Codes never use 0, O, 1, I, L or U. Check it with the guest.',
      check: 'Check code',
      scan: 'Scan QR code',
    },
    scan: {
      title: "Scan the guest's QR code",
      body: 'Hold their phone in front of the camera.',
      starting: 'Starting the camera',
      ready: 'Looking for a QR code',
      type: 'Type the code instead',
      switchCamera: 'Switch camera',
      wrongCode:
        "That isn't an Abar reward or account. Ask the guest to open their reward, or their account for points.",
      deniedTitle: "The camera isn't allowed here",
      deniedBody: "Allow the camera for this site in the browser's settings, or type the code.",
      noneTitle: 'No camera to use',
      noneBody: 'Type the code instead.',
    },
    /** The two things staff do with a guest's code. */
    modes: { label: 'What do you want to do?', reward: 'Redeem a reward', points: 'Give points' },
    /**
     * Points for a bill: staff scan the guest's account code, type the bill and give the points.
     */
    points: {
      title: 'Give points',
      body: "Scan the QR code in the guest's Abar account, or type its 8 characters.",
      label: 'Account code',
      check: 'Find guest',
      notFound: 'No guest with that code. Check each letter, or scan it.',
      /** An account was scanned where the restaurant gives no points. */
      off: "That's a guest's account. This restaurant doesn't give points yet.",
      /** `{count}` is the guest's points at this restaurant. */
      balance: { one: '{count} point here', other: '{count} points here' },
      /** Asked when the guest ordered in a group: whose dishes come off the bill. */
      covers: { label: 'Who is this bill for?', own: 'Just {name}', table: 'The whole table' },
      bill: 'Bill before tax and tip',
      /** What the guest ordered through Abar on this visit, which earns by itself. */
      ordered: '{amount} ordered through Abar comes off. It earns its own points.',
      give: { one: 'Give {count} point', other: 'Give {count} points' },
      /** The button before there is an amount. */
      giveNone: 'Give points',
      cancel: 'Cancel',
      recent: {
        title: 'This visit already has a bill of {amount}',
        body: '{name} gave the points at {time}',
        bodyNoName: 'The points were given at {time}',
        again: 'This is another bill',
      },
      errors: {
        invalid_amount: 'Enter a bill of up to {max}.',
        no_points: 'Nothing is left to give points for on this bill.',
        too_late: 'It has been more than {minutes} minutes, so these points stay.',
        spent: 'The guest has used these points already.',
        not_found: "We couldn't find this bill any more.",
      },
      done: {
        title: { one: '{count} point given', other: '{count} points given' },
        forGuest: 'For {name}',
        /** The bill as it was typed: "Bill of $64.95". */
        bill: 'Bill of {amount}',
        balance: {
          one: 'They have {count} point here now.',
          other: 'They have {count} points here now.',
        },
        undo: 'Undo',
        undone: 'The points were taken back.',
      },
    },
    today: {
      title: 'Today',
      empty: 'Rewards you redeem and points you give today show up here.',
    },
    /** One or two words for what happened, keyed by `redemption_result`, and for bills. */
    outcome: {
      redeemed: 'Redeemed',
      not_found: 'Unknown code',
      expired: 'Expired',
      already_redeemed: 'Already used',
      void: 'Cancelled',
      not_valid_now: 'Not valid right now',
      invalid_pin: 'Wrong PIN',
      rate_limited: 'Too many tries',
      points: 'Points given',
      points_undone: 'Points taken back',
    },
    verify: {
      valid: 'Valid',
      guest: {
        firstVisit: 'First visit',
        visit: 'Visit {number}',
        joined: 'joined {date}',
      },
      minSpend: 'Check that the bill is {amount} or more',
      dineIn: 'Only when they eat here',
      /** In place of the offer's name, for a reward the guest got with points. */
      paidWith: { one: 'Paid with {count} point', other: 'Paid with {count} points' },
      expires: 'Expires {date}',
      redeem: 'Redeem',
      cancel: "Don't redeem",
    },
    done: {
      title: 'Redeemed',
      forGuest: 'For {name}',
      byAt: '{time} by {name}',
      next: 'Next guest',
    },
    /** A code that cannot be redeemed. Nothing is used up. */
    refused: {
      not_found: {
        title: 'No reward with that code',
        body: 'Check each letter with the guest, or scan their QR code.',
      },
      expired: { title: 'This reward has expired', body: 'It was good until {date}.' },
      already_redeemed: {
        title: 'Already used',
        /** `{when}` is one of the two below. Their time's own dot ("12:33 p.m.") ends the sentence. */
        body: 'Redeemed {when}',
        bodyBy: '{name} redeemed it {when}',
        today: 'today at {time}',
        onDate: 'on {date} at {time}',
      },
      void: { title: 'This reward was cancelled', body: "It can't be used any more." },
      not_valid_now: {
        title: 'Not valid right now',
        body: 'This reward has set times:',
        /** A gift for the visit after the order that gave it. */
        nextVisit: "It's for their next visit. They can use it from {date}.",
      },
      another: 'Try another code',
    },
    loadFailed: "We couldn't open this page. Check the connection and try again.",
    failed: "That didn't go through. Check the connection and try again.",
    lockedAgain: 'The screen locked itself. Enter your PIN to go on.',
  },
  /** Setting up a restaurant (C1, dashboard.abar.food/setup), for its owner. */
  setup: {
    title: 'Set up {restaurant}',
    titleNew: 'Set up your restaurant',
    saveAndExit: 'Save and exit',
    exit: 'Exit',
    back: 'Back',
    continue: 'Continue',
    steps: {
      label: 'Setup steps',
      basics: 'Details',
      brand: 'Logo and colors',
      menu: 'Menu',
      offer: 'Gift',
      open: 'Open',
    },
    signIn: {
      body: 'Start with your mobile number. There is no password to remember.',
    },
    /** Step 1. */
    basics: {
      about: 'Your restaurant',
      name: 'Restaurant name',
      nameHint: 'As it is on your sign. Guests see this.',
      cuisine: 'Type of food',
      cuisineHint: 'A word or two, such as Italian.',
      phone: 'Phone number guests can call',
      place: 'Where it is',
      address: 'Street address',
      city: 'City',
      region: 'Province or territory',
      pickRegion: 'Choose one',
      postalCode: 'Postal code',
      timezone: 'Time zone',
      hours: 'Opening hours',
      hoursHint: 'Guests can order while you are open.',
      /** The same where Abar takes no orders. */
      hoursHintNoOrders: 'Guests see them on your page.',
      google: 'Google reviews',
      googleLink: 'Your Google review link',
      googleHint:
        'In your Google Business Profile, choose "Ask for reviews" and copy the link. Guests can open it from Abar after a visit.',
    },
    hours: {
      /** The switch for a day, for screen readers: "Open on Monday". */
      openOn: 'Open on {day}',
      closed: 'Closed',
      opens: '{day} opens at',
      closes: '{day} closes at',
      /** A second or third period in one day. */
      opensAgain: '{day} opens again at',
      closesAgain: '{day} closes again at',
      to: 'to',
      nextDay: 'Closes the next day',
      addPeriodFor: 'Add more hours on {day}',
      removePeriodFor: 'Remove these hours on {day}',
      copy: "Use {day}'s hours every day",
    },
    /** Step 2. */
    brand: {
      logo: 'Your logo',
      logoBody: 'A PNG, JPG or SVG. A square one works best.',
      upload: 'Upload your logo',
      uploading: 'Uploading your logo',
      replace: 'Replace logo',
      saved: 'Logo saved',
      colors: 'Your colors',
      /** Before there is a logo or a color. */
      colorsStart: 'Upload your logo and we take the colors from it, or pick a color here.',
      colorsFromLogo: 'We took the first color from your logo.',
      /** The logo is white, grey or black. */
      colorsNeutral: 'Your logo has no color we can use. Pick one that fits your restaurant.',
      swatches: {
        label: 'Colors',
        logo: 'From logo',
        own: 'Your color',
        deeper: 'Deeper',
        warmer: 'Warmer',
        classic: 'Black',
      },
      pick: 'Pick a color',
      hex: 'Color code',
      /** The button color is not quite the brand color. */
      adjusted: 'We made your buttons a little darker, so they are easy to see and read.',
      readability: 'Easy to read',
      readabilityBody:
        'We check the text on every color. Your colors change the header, the buttons and the rewards. Everything else stays the same.',
      checks: { button: 'Button text', header: 'Header text', soft: 'Reward card' },
      ratio: 'Contrast {ratio} to 1',
      preview: 'What guests see',
      /** For screen readers: the picture of a phone, which is not for using. */
      previewAlt:
        "A preview of {restaurant} on a guest's phone, in the colors chosen: the header, a reward, three dishes and the order button.",
      confirm: 'Looks good, continue',
      /** Made up, in the preview only. */
      sample: {
        rewardTitle: 'Free dessert',
        rewardBody: 'On your next visit',
        search: 'Search the menu',
        dishes: {
          first: 'House special',
          second: 'Soup of the day',
          third: 'Fresh salad',
        },
        viewOrder: 'View order',
      },
    },
    /** Step 4: the gift a guest's first order comes with, for their next visit. */
    gift: {
      title: 'Pick a gift for first-time guests',
      body: 'They see it when they scan the code on your table. Their first order gives it to them, for their next visit, once they sign up.',
      /** The same for a restaurant that takes no orders through Abar. */
      bodyNoOrders:
        'They see it when they scan the code on your table. Their first bill gives it to them, for their next visit, once they sign up.',
      /** Buttons that fill in the field under them. */
      ideas: {
        label: 'Ideas',
        dessert: 'A free dessert',
        drink: 'A free coffee or tea',
        starter: 'A free appetizer',
        percent: '10% off your bill',
      },
      what: 'What guests get',
      own: 'In your words',
      /** Only the gift: the ticket says by itself that it is for the next visit. */
      whatHint: 'Only the gift, like "A free dessert". It goes on the cards with your QR codes.',
      minSpend: 'Minimum bill',
      minSpendHint: 'Leave it empty for any bill.',
      expiry: 'Days to use it',
      expiryHint: 'From the day after their first order.',
      expiryHintNoOrders: 'From the day after their first bill.',
      dineIn: 'Only when they eat here',
      /** The gift's name in the guest's rewards, made once. */
      name: 'Welcome to {restaurant}',
      save: 'Save and continue',
      /** Once the restaurant is open, and the gift is only being changed. */
      saveChange: 'Save',
      skip: 'Skip for now',
      preview: 'On the table',
    },
    /** The last look before guests can come in. */
    open: {
      title: 'Open {restaurant}',
      body: 'Guests can then scan your codes, see your menu and order.',
      bodyNoOrders: 'Guests can then scan your codes, see your menu and join.',
      ready: 'Everything guests need is here.',
      parts: {
        details: 'Details and hours',
        menu: 'Menu',
        gift: 'Welcome gift',
        codes: 'QR codes',
      },
      done: 'Done',
      missing: 'Needed',
      optional: 'Can wait',
      change: 'Change',
      add: 'Add',
      publish: 'Publish',
      changeNamed: 'Change: {part}',
      addNamed: 'Add: {part}',
      publishNamed: 'Publish: {part}',
      tables: { one: '{count} table', other: '{count} tables' },
      wholeRestaurant: 'One code for the whole restaurant',
      noGift: 'Guests get nothing for signing up.',
      noCodes: 'Guests need a code or your link to find you.',
      noDetails: 'Add your city and opening hours.',
      noMenu: 'Add at least one dish.',
      draftMenu: 'Your menu is a draft. Publish it first.',
      menuReady: 'Published',
      open: 'Open now',
      /** Beside the button while it cannot be pressed. */
      first: 'Finish what is needed first.',
      /** A manager sees this in place of the button. */
      ownerOnly: 'Only the owner can open the restaurant.',
    },
    live: {
      title: '{restaurant} is open',
      body: 'Put the codes on your tables, and guests can start.',
      print: 'Print your QR codes',
      see: 'See it as a guest',
      dashboard: 'Go to your dashboard',
      link: 'Your link',
      copy: 'Copy',
      copied: 'Copied',
      rewards: 'Guests earn points when they spend. Give them something to save up for.',
      addReward: 'Add your first reward',
    },
    /** After step 2: on to the menu editor. */
    next: {
      title: '{restaurant} is ready for its menu',
      body: 'Your details and colors are saved. Now add what you serve, section by section. Guests see nothing until you publish it.',
      menu: 'Add your menu',
      change: 'Change details or colors',
      later: 'Do this later',
      /** The menu is begun, but not published. */
      draftTitle: 'Your menu is a draft',
      draftBody: 'Publish it when it looks right. Guests see it once you open.',
      draftMenu: 'Finish your menu',
      /** It is published. */
      doneTitle: 'Your menu is ready',
      doneBody: 'Guests see it once you open. Next, a gift for the first ones.',
      changeMenu: 'Change the menu',
    },
    errors: {
      check: 'Check the marked fields.',
      name: 'Enter the name of your restaurant, up to {max} characters.',
      city: 'Enter the city.',
      region: 'Choose a province or territory.',
      postalCode: 'Enter a postal code such as M5V 0A1.',
      phone: 'Enter all 10 digits, or leave it empty.',
      hoursNone: 'Turn on the days you are open.',
      hoursTimes: 'Enter when you open and when you close on {day}. The two times must differ.',
      hoursOverlap: 'The hours on {day} run into each other.',
      googleLink: 'Paste the link from Google. It starts with https://',
      color: 'Pick a color first.',
      hex: 'A color code is # and six letters or digits, such as #A3162B.',
      logoType: 'We could not read that file. Try a PNG or JPG.',
      logoSmall: 'That picture is too small. Use one at least {min} pixels wide.',
      logoFailed: 'We could not save your logo. Try again.',
      tooManyDrafts: 'You have {max} restaurants that are not finished. Finish one of them first.',
      gift: 'Say what guests get, in up to {max} letters.',
      minSpend: 'Enter up to {amount}, or leave it empty.',
      expiry: 'Enter a number of days from 1 to {max}.',
      ownerOnly: 'Only the owner can open the restaurant.',
      notReady: 'Something is still missing. Look at the list again.',
      notFound: 'This restaurant is not yours to change.',
      signedOut: 'You were signed out. Sign in again to go on.',
      failed: 'We could not save this. Check the connection and try again.',
    },
  },
  /** Canada's provinces and territories, and its time zones, as an owner picks them. */
  canada: {
    /** Where Abar takes no orders: under the province in setup, and in the settings. */
    noOrdersYet: 'Abar takes no orders in your province yet. Guests get your menu and rewards.',
    regions: {
      AB: 'Alberta',
      BC: 'British Columbia',
      MB: 'Manitoba',
      NB: 'New Brunswick',
      NL: 'Newfoundland and Labrador',
      NS: 'Nova Scotia',
      NT: 'Northwest Territories',
      NU: 'Nunavut',
      ON: 'Ontario',
      PE: 'Prince Edward Island',
      QC: 'Quebec',
      SK: 'Saskatchewan',
      YT: 'Yukon',
    },
    timeZones: {
      st_johns: "Newfoundland (St. John's)",
      halifax: 'Atlantic (Halifax)',
      toronto: 'Eastern (Toronto)',
      winnipeg: 'Central (Winnipeg)',
      regina: 'Saskatchewan (Regina)',
      edmonton: 'Mountain (Edmonton)',
      whitehorse: 'Yukon (Whitehorse)',
      vancouver: 'Pacific (Vancouver)',
    },
  },
  /** The owner dashboard (dashboard.abar.food), for owners and managers. */
  dashboard: {
    /** The browser tab and, for screen readers, the menu's name. */
    title: 'Restaurant dashboard',
    nav: {
      label: 'Dashboard',
      /** Once the restaurant is open. Before that, "Set up" has its place. */
      home: 'Home',
      /** Only while the restaurant is not live yet. */
      setup: 'Set up',
      menu: 'Menu',
      rewards: 'Rewards',
      codes: 'QR codes',
      staff: 'Staff',
      orders: 'Orders',
      settings: 'Settings',
    },
    role: { owner: 'Owner', manager: 'Manager' },
    /** Leads back to the setup pages, on others of a restaurant that is not open yet. */
    finishSetup: 'Finish setting up',
    switchRestaurant: 'Restaurant',
    signOut: 'Sign out',
    signIn: {
      title: 'Sign in to your restaurant',
      body: 'Use the mobile number your restaurant has on Abar. We text you a code.',
      /** Under the form, for an owner who has no restaurant on Abar yet. */
      newHere: 'New to Abar?',
      setUp: 'Set up your restaurant',
    },
    /** Signed in with an account that runs no restaurant. */
    noRestaurant: 'Set one up, or sign in with the account your restaurant uses on Abar.',
    loadFailed: "We couldn't load this page. Check the connection and try again.",
  },
  /** C3: how the restaurant is doing, and what to do next. */
  homePage: {
    title: 'How it is going',
    range: { label: 'Days to look at', days: '{count} days' },
    /** Under the title. The days are the restaurant's own. */
    compared: '{from} to {to}, compared with the {days} days before.',
    /** When the days before are partly from before the restaurant opened. */
    opened: '{from} to {to}. You opened on {opened}.',
    /** When it opened within the days. */
    since: 'Since you opened on {opened}.',
    guests: {
      title: 'Guests',
      scans: 'Codes scanned',
      joined: 'New guests',
      returned: 'Came back',
      returnedOf: { one: '{returned} of {count} guest', other: '{returned} of {count} guests' },
      /** Instead of a share of nobody. */
      noVisits: 'No visits counted',
    },
    rewards: {
      title: 'Rewards',
      claimed: 'Claimed',
      used: 'Used',
      waiting: 'Not used yet',
      /** These are the ones guests have today, whatever the days. */
      today: 'Right now',
    },
    orders: {
      title: 'Orders',
      count: 'Placed',
      total: 'Total',
      beforeTax: 'Before tax and tip',
      rating: 'Rating',
      ratings: { one: '{count} rating', other: '{count} ratings' },
    },
    /** How a number did against the days before. */
    change: { up: 'Up from {before}', down: 'Down from {before}', same: 'Same as before' },
    /** The one thing worth doing next, the first of these that fits. */
    next: {
      paused: {
        title: 'You are closed for now',
        body: 'Guests see your menu and cannot order through Abar.',
        action: 'Go to settings',
      },
      codes: {
        title: 'Put a code on every table',
        body: 'Guests scan it to open your menu and join.',
        action: 'Make your QR codes',
      },
      staff: {
        title: 'Give your staff a PIN',
        body: 'They need one to give points and to take a reward at the counter.',
        action: 'Add your staff',
      },
      scanned: {
        title: 'Put your cards on the tables',
        body: 'Nobody has scanned a code yet. Try one with your own phone first.',
        action: 'Print the cards',
      },
      gift: {
        title: 'Offer a welcome gift',
        body: 'It gives first-time guests a reason to come back.',
        action: 'Pick a gift',
      },
      rewards: {
        title: 'Add something to spend points on',
        body: 'Guests collect points with every bill, and there is nothing to spend them on yet.',
        action: 'Add a reward',
      },
      /** With `waiting` rewards. Nothing to press: it is for the staff at the table. */
      waiting: {
        title: {
          one: '{count} reward is waiting to be used',
          other: '{count} rewards are waiting to be used',
        },
        body: 'Ask your staff to bring it up with the bill.',
      },
    },
    /** Open, and no guest yet. */
    empty: {
      title: 'Your numbers start with your first guest',
      body: 'Scans, new guests, rewards and orders show up here.',
    },
    draft: {
      title: '{restaurant} is not open yet',
      body: 'Finish setting up and guests can find you. Your numbers start then.',
    },
    unavailable: 'We cannot show your numbers right now. Try again in a few minutes.',
  },
  settingsPage: {
    title: 'Settings',
    about: {
      title: 'Your restaurant',
      details: 'Details and opening hours',
      look: 'Logo and colors',
      change: 'Change',
      /** For a screen reader, which hears the links without the row around them. */
      changeNamed: 'Change: {what}',
      /** In the form, once something is changed. */
      save: 'Save',
      /** Where the colors are not chosen yet. */
      noColors: 'No colors yet',
    },
    ordering: {
      title: 'Ordering',
      abar: 'Guests order on their phone',
      abarBody: 'Orders come in on your Orders screen.',
      elsewhere: 'Menu and rewards only',
      elsewhereBody: 'A link takes guests to where you take orders.',
      link: 'Your ordering page',
      linkHint: 'On your website, or the app you take orders with.',
      save: 'Save',
      saved: 'Saved. Guests see it now.',
    },
    halal: {
      title: 'Halal',
      whole: 'Our whole menu is halal',
      wholeBody: 'Guests see "100% Halal" at the top of your page.',
      certifier: 'Who certified your food',
      certifierHint:
        "Their full name, as on your certificate. Canada's food rules ask for it wherever food is called halal, so add it when you have it.",
      /** Dishes that name pork or alcohol: "turkey bacon" may be fine, so it only asks. */
      check: 'Make sure these are halal too: {dishes}.',
      save: 'Show it to guests',
      /** Once guests see it: only who certified it has changed. */
      saveName: 'Save',
      saved: 'Saved. Guests see it now.',
      removed: 'Guests no longer see it.',
    },
    /** Only on a restaurant the Abar team marked as one for trying things out. */
    testing: {
      title: 'Testing',
      anyTime: 'Take orders at any time',
      anyTimeBody:
        'Guests can order while you are closed, and do not see your hours. Only a test restaurant has this switch.',
    },
    screens: {
      title: 'Orders screens',
      none: 'No screen is signed in.',
      setUp: 'Set one up',
      lastUsed: 'Last used: {when}',
      signOut: 'Sign out',
      signOutNamed: 'Sign out: {screen}',
      question: {
        title: 'Sign out {screen}?',
        body: 'It stops showing orders. To use it again, an owner or manager signs in on it.',
      },
      signedOut: '{screen} is signed out.',
    },
    closing: {
      title: 'Close for a while',
      body: 'For a holiday, or a kitchen that is down. Guests still see your menu, and cannot order through Abar.',
      action: 'Close for now',
      question: {
        title: 'Close {restaurant} for now?',
        body: 'Guests cannot order through Abar or get a gift until you open again. Orders you already have stay on your screen.',
        stay: 'Stay open',
      },
      /** While it is closed, in place of the title and body above. */
      closedTitle: 'You are closed for now',
      closedBody: 'Guests see your menu and cannot order through Abar.',
      openAgain: 'Open again',
      opened: 'You are open again.',
    },
    agree: {
      title: 'What guests agree to',
      body: 'Guests who want your offers tick a box with these words. In the Abar app the box also covers notifications. Every yes is kept on record.',
    },
    remove: {
      title: 'Delete this restaurant',
      body: 'Guests no longer find it, and its QR codes and Orders screens stop working. Past orders stay on record.',
      action: 'Delete',
      question: {
        title: 'Delete {restaurant}?',
        /** Before what its guests lose, where it has any. */
        body: 'You cannot undo this yourself.',
        guests: {
          one: '{count} guest loses their points',
          other: '{count} guests lose their points',
        },
        rewards: { one: '{count} unused reward', other: '{count} unused rewards' },
        guestsAndRewards: '{guests} and {rewards}.',
        field: "Type the restaurant's name",
        confirm: 'Delete the restaurant',
      },
    },
    errors: {
      link: 'Check the address. It starts with https://',
      wrongName: 'Type the name as it is: {restaurant}',
      ordersOpen: 'Guests are waiting for their orders. Finish those first.',
      ownerOnly: 'Only the owner can delete the restaurant.',
      notFound: 'This is not there any more. The page shows what is.',
      signedOut: 'You are signed out. Sign in again.',
      failed: 'That did not work. Check the connection and try again.',
    },
  },
  /** C2: the restaurant's menus, editing a draft of one, and publishing it. */
  menuPage: {
    title: 'Menu',
    body: 'Guests see a menu once you publish it. Change it as often as you like.',
    add: 'Add a menu',
    dishes: { one: '{count} dish', other: '{count} dishes' },
    empty: {
      title: 'Add what you serve',
      body: 'Start with one section, like Starters, and a few dishes. Nothing shows to guests until you publish.',
      action: 'Start your menu',
      /** The name a first menu gets. The owner can change it. */
      name: 'Main menu',
      /** When menus can be read from files, that comes first and typing it in second. */
      importBody:
        'Send us the menu you have, and we write it up for you to check. Nothing shows to guests until you publish.',
      byHand: 'Type it in myself',
    },
    /** A menu read from files, on the page with all menus. */
    imports: {
      action: 'Bring in your menu',
      add: 'Bring in a menu',
      reading: 'We are reading your menu.',
      see: 'See how far it is',
      failed: 'We could not read the last menu you sent.',
      why: 'See why',
    },
    list: {
      label: 'Your menus',
      live: 'Live',
      notLive: 'Not live',
      published: 'Published {date}',
      neverPublished: 'Guests do not see it yet',
      changes: 'Changes not published yet',
      toCheck: { one: '{count} dish to check', other: '{count} dishes to check' },
      edit: 'Edit menu',
      editNamed: 'Edit menu: {menu}',
      view: 'See it as guests do',
      viewNamed: 'See it as guests do: {menu}',
      discard: 'Throw away changes',
      discardNamed: 'Throw away changes to {menu}',
      remove: 'Delete',
      removeNamed: 'Delete {menu}',
      takeDown: 'Take down',
      takeDownNamed: 'Take down {menu}',
    },
    nameForm: {
      addTitle: 'Add a menu',
      renameTitle: 'Rename this menu',
      name: 'Name',
      hint: 'Like Dinner, Brunch or Drinks. Guests see it when you have more than one.',
      add: 'Add',
    },
    confirm: {
      discardTitle: 'Throw away the changes to {menu}?',
      discardBody:
        'Everything you changed since you last published it goes. Guests keep seeing the menu as it is.',
      discard: 'Throw away',
      removeTitle: 'Delete {menu}?',
      removeBody:
        'It was never published. Its sections and dishes go with it, and this cannot be undone.',
      takeDownTitle: 'Take {menu} down?',
      takeDownBody:
        'Guests stop seeing it right away. It stays here, so you can publish it again later.',
      takeDown: 'Take down',
      sectionTitle: 'Delete {section}?',
      sectionBody: {
        one: 'Its {count} dish goes with it.',
        other: 'Its {count} dishes go with it.',
      },
      sectionEmpty: 'It has no dishes.',
      dishTitle: 'Delete {dish}?',
      dishBody: 'It comes off the menu the next time you publish.',
      dishNewBody: 'Guests never saw it, so nothing changes for them.',
      choiceTitle: 'Delete "{choice}"?',
      choiceBody: {
        one: 'It comes off {count} dish.',
        other: 'It comes off {count} dishes.',
      },
      choiceUnused: 'No dish uses it.',
      leaveTitle: 'Leave without saving?',
      leaveBody: 'What you typed for this dish goes.',
      leave: 'Leave',
      stay: 'Keep editing',
      delete: 'Delete',
    },
    /** What just happened, above the list of menus. */
    done: {
      published: '{menu} is live. Guests see it now.',
      /** While the restaurant itself is still being set up. */
      publishedDraft: '{menu} is published. Guests see it once your restaurant opens.',
      takenDown: '{menu} is down. Guests no longer see it.',
      discarded: 'The changes to {menu} are gone.',
      removed: '{menu} is deleted.',
    },
    editor: {
      back: 'All menus',
      rename: 'Rename',
      neverPublished: 'Guests do not see this menu yet.',
      stillLive: 'Guests see the menu from {date} until you publish.',
      preview: 'Preview',
      publish: 'Publish',
      search: 'Find a dish',
      noResults: 'No dish matches "{query}".',
      filter: {
        label: 'Which dishes to show',
        all: 'All dishes',
        toCheck: 'To check ({count})',
      },
      nothingToCheck: 'Every dish is checked.',
      /** Dishes read from a file that their owner still has to look at. */
      review: {
        /** Why. A dish can have several. */
        reasons: {
          name: 'Is the name right?',
          description: 'Is the description right?',
          price: 'Is the price right?',
          noPrice: 'We found no price.',
          sizes: 'Are the sizes and their prices right?',
          choices: 'Are the choices right?',
          tags: 'Its allergens do not go with its diet.',
          twice: 'It is on your menu twice, with two prices.',
          anything: 'Is everything right?',
        },
        price: 'Price of {dish}',
        right: 'Looks right',
        savePrice: 'Save price',
        savePriceNamed: 'Save price: {dish}',
        rightNamed: 'Looks right: {dish}',
        edit: 'Edit',
        editNamed: 'Edit {dish}',
        fix: 'Fix it',
        fixNamed: 'Fix it: {dish}',
        all: { one: '{count} dish looks right', other: 'All {count} look right' },
        /** The same, while the list also holds dishes to put right first. */
        others: { one: 'The other {count} looks right', other: 'The other {count} look right' },
        done: { one: '{count} dish is checked.', other: '{count} dishes are checked.' },
        /** Over what the reader says about the files. */
        notes: 'About the menu you sent',
      },
      addSection: 'Add a section',
      editSection: 'Edit',
      editSectionNamed: 'Edit the section {section}',
      addDish: 'Add a dish',
      addDishTo: 'Add a dish to {section}',
      noDishes: 'No dishes here yet.',
      /** When a section is served: "Lunch, 11 a.m. to 3 p.m." */
      served: '{name}, {start} to {end}',
      empty: {
        title: 'Start with a section',
        body: 'Sections are the headings on your menu, like Starters, Mains or Drinks.',
      },
      order: {
        change: 'Change the order',
        title: 'Change the order',
        body: 'Move a section or a dish with the arrows. A dish at the end of a section moves on to the next one.',
        save: 'Save the order',
        up: 'Move {name} up',
        down: 'Move {name} down',
        /** Said to screen readers after a move. */
        moved: '{name} is now number {place} of {count}.',
        movedTo: '{name} is now in {section}, number {place} of {count}.',
      },
      status: {
        review: 'Check this',
        noPrice: 'No price',
        soldOut: 'Sold out today',
        off: 'Off the menu',
        unsaved: 'Not saved yet',
      },
      noAllergens: 'No allergens added',
      newDish: 'New dish',
      saved: '{name} is saved.',
      deleted: '{name} is deleted.',
      ordered: 'The new order is saved.',
      renamed: 'The menu is called {name} now.',
      gone: {
        title: 'This draft is not here any more',
        body: 'It was published or deleted on another screen.',
        action: 'See your menus',
      },
    },
    section: {
      addTitle: 'Add a section',
      editTitle: 'Edit section',
      name: 'Name',
      nameHint: 'Like Starters, Mains or Drinks.',
      description: 'Description',
      served: 'When it is served',
      always: 'All day',
      newTime: 'A new time...',
      changeTime: 'Change this time',
      timeName: 'Name of the time',
      timeNameHint: 'Like Lunch or Happy hour.',
      days: 'Days',
      from: 'From',
      to: 'To',
      nextDay: 'Ends the next day.',
      timeNow: 'Guests see a change to this time right away, on every section that uses it.',
      delete: 'Delete this section',
    },
    dish: {
      newTitle: 'New dish',
      /** On a dish the AI read from a file, until the owner saves it once. */
      check: 'Read from your menu file. Look it over, then save it.',
      back: 'Back to {menu}',
      about: 'The dish',
      name: 'Name',
      description: 'Description',
      descriptionHint: 'What is in it, in a sentence or two.',
      section: 'Section',
      price: 'Price',
      priceHint: 'It needs one before you publish.',
      hasSizes: 'It comes in sizes',
      sizes: {
        label: 'Sizes',
        name: 'Size {number}',
        namePlaceholder: 'Small',
        price: 'Price of size {number}',
        usual: 'Usual size',
        usualHint: 'The one picked when a guest opens the dish.',
        add: 'Add a size',
        remove: 'Remove size {number}',
      },
      photo: {
        title: 'Photo',
        body: 'A JPG or PNG. You choose the part guests see.',
        add: 'Add a photo',
        change: 'Change photo',
        remove: 'Remove photo',
        added: 'The photo is added. Save the dish to keep it.',
        removed: 'The photo is off. Save the dish to keep it that way.',
        place: {
          title: 'Place your photo',
          body: 'Drag the dish into the middle. Your menu shows it as a square.',
          /** The frame, for screen readers and the keyboard. */
          move: 'Move the photo with the arrow keys',
          zoomIn: 'Zoom in',
          zoomOut: 'Zoom out',
          use: 'Use this photo',
        },
        errors: {
          type: 'We could not read that file. Try a JPG or PNG.',
          small: 'That photo is too small. Use one at least {min} pixels wide.',
          failed: 'We could not save the photo. Try again.',
        },
      },
      choices: {
        title: 'Choices',
        body: 'What a guest picks with this dish, like a sauce or extra toppings.',
        none: 'None on this dish.',
        edit: 'Edit',
        editNamed: 'Edit {choice}',
        remove: 'Take off',
        removeNamed: 'Take {choice} off this dish',
        up: 'Move {choice} up',
        add: 'Make a new choice',
        use: 'Use one you have',
        usePick: 'Pick one',
      },
      allergens: {
        title: 'Allergens and diets',
        body: 'Guests with allergies rely on this. Mark only what you know. They are always told to ask your staff.',
        contains: 'Contains',
        mayContain: 'May contain',
        freeOf: 'Made without',
        askStaff: 'Guests should ask staff about',
        more: 'Made without, or ask staff',
        diets: 'Good for',
        /** Read from the owner's own menu by the AI, and not agreed to yet. */
        unconfirmed:
          'Some of these were read from your menu file. Guests see "Ask staff" until you agree.',
        agree: 'I checked these and they are right',
      },
      highlights: {
        title: 'Highlights',
        badges: 'Point it out as',
        spice: 'How spicy',
        notSpicy: 'Not spicy',
      },
      more: {
        title: 'More details',
        portion: 'Portion',
        portionHint: 'Like "Serves two" or "8 pieces".',
        calories: 'Calories',
        pairing: 'Goes well with',
        notes: 'Notes',
        notesHint: 'One on each line, up to 5.',
      },
      now: {
        title: 'On the menu today',
        body: 'This changes for guests right away, without publishing.',
        available: 'Available',
        sold_out_today: 'Sold out today',
        unavailable: 'Off the menu until I say',
      },
      guests: {
        title: 'How guests see it',
        noName: 'Name of the dish',
      },
      save: 'Save dish',
      saveAndNew: 'Save and add another',
      cancel: 'Cancel',
      delete: 'Delete this dish',
    },
    choice: {
      addTitle: 'A new choice',
      editTitle: 'Edit choice',
      shared: {
        one: 'It is on {count} dish.',
        other: 'It is on {count} dishes. A change shows on all of them.',
      },
      name: 'What do guests pick?',
      nameHint: 'Like "Choose a sauce" or "Extra toppings".',
      rule: 'How many',
      rules: {
        one: 'One, and they have to pick',
        optionalOne: 'One, if they like',
        many: 'As many as they like',
        custom: 'Set it yourself',
      },
      min: 'At least',
      max: 'At most',
      maxHint: 'Leave it empty for no limit.',
      free: 'How many are free',
      freeHint: 'The first ones a guest picks cost nothing extra.',
      options: 'Options',
      option: 'Option {number}',
      extraPrice: 'Extra price',
      extra: 'Extra price of option {number}',
      extraHint: 'Leave a price empty when it costs nothing extra.',
      addOption: 'Add an option',
      removeOption: 'Remove option {number}',
      details: 'Picked already, or sold out?',
      isDefault: 'Picked already',
      soldOut: 'Sold out',
      delete: 'Delete this choice',
    },
    publish: {
      title: 'Publish {menu}?',
      body: 'Guests see it right away.',
      bodyDraft: 'Guests see it once your restaurant opens.',
      check: 'I checked the allergen and diet tags, and they are right.',
      confirm: 'Publish',
      blockedTitle: 'Not ready to publish yet',
      backToMenu: 'Back to the menu',
      empty: 'Add at least one dish first.',
      noPrice: { one: '{count} dish needs a price', other: '{count} dishes need a price' },
      needsReview: { one: '{count} dish needs a look', other: '{count} dishes need a look' },
      noAllergens: {
        one: '{count} dish has no allergens marked. Is that right?',
        other: '{count} dishes have no allergens marked. Is that right?',
      },
      more: 'and {count} more',
    },
    preview: {
      title: 'Preview of {menu}',
      body: 'This is what guests will see. They do not see it yet.',
      bodyLive: 'This is what guests see now.',
      back: 'Back',
    },
    save: 'Save',
    cancel: 'Cancel',
    errors: {
      failed: "That didn't go through. Check the connection and try again.",
      signed_out: 'You were signed out. Open this page again in another tab, sign in, then save.',
      not_found: 'That is not on this menu any more.',
      no_draft: 'This draft was published or deleted on another screen.',
      /** Publishing found something this page did not know of. */
      changed: 'This menu was changed on another screen. Look at it again, then publish.',
      too_many: 'This menu is full. Delete something first.',
      tooManyMenus: 'A restaurant can have {max} menus. Delete one first.',
      invalid: 'Check the marked fields.',
      name: 'Give it a name.',
      nameTaken: 'You already have a menu with that name.',
      price: 'Enter a price up to {amount}.',
      extra: 'Enter up to {amount}.',
      sizes: 'Give each size a name and a price.',
      sizesCount: 'Add at least one size.',
      calories: 'Enter a number up to 10,000.',
      notes: 'Use up to 5 notes of 200 letters.',
      diet: "{diet} doesn't go with {allergens}. Check both.",
      options: 'Give each option a name.',
      optionsCount: 'Add at least one option.',
      range: '"At most" has to be as much as "at least", and there have to be enough options.',
      days: 'Pick at least one day.',
      times: 'Enter two different times.',
    },
  },
  /** C5, its first part: the rewards guests can get with their points, set by the restaurant. */
  /** The codes guests scan, one for each table, and the sheets to print (C4). */
  codesPage: {
    title: 'QR codes',
    body: 'A guest scans the code on their table to see your menu and order to that table.',
    /** For a restaurant that takes no orders through Abar. */
    bodyNoOrders: 'A guest scans the code on their table to see your menu and rewards.',
    /** While the restaurant is a draft. */
    notOpen: 'They start working when you open.',
    start: {
      title: 'How many tables do you have?',
      body: 'Each one gets its own code. You can rename them after.',
      count: 'Number of tables',
      make: 'Make the codes',
      /** A place without table service. */
      counter: 'No tables? Use one code for the whole restaurant',
    },
    list: {
      label: 'Tables',
      table: 'Table',
      code: 'Code',
      scans: 'Scans',
      scanned: { one: 'Scanned {count} time', other: 'Scanned {count} times' },
      /** A label that is already a name, like "Patio 3", is shown as it is. */
      numbered: 'Table {label}',
      whole: 'Whole restaurant',
      wholeHint: 'For the counter, the door or a flyer.',
      addWhole: 'Add a code for the whole restaurant',
      actions: 'Actions',
      print: 'Print',
      printNamed: 'Print: {table}',
      /** The code alone, for a sign or a menu made elsewhere. */
      picture: 'Save the code as a picture',
      pictureNamed: 'Save the code as a picture: {table}',
      edit: 'Edit',
      editNamed: 'Edit: {table}',
    },
    print: {
      title: 'Ready to print',
      body: 'Use letter paper. Cut each page in half, then fold the halves so they stand.',
      all: { one: 'Print {count} code', other: 'Print all {count} codes' },
      preview: 'What you print',
      previewAlt: 'A table card for {restaurant} with its QR code, in its colors.',
    },
    /** The words on the paper. Guests read these. */
    card: {
      scan: 'Scan to see the menu and order',
      scanGift: 'Scan, order, get a gift',
      /** The same for a restaurant that takes no orders through Abar. */
      scanNoOrders: 'Scan to see the menu',
      scanGiftNoOrders: 'Scan, join, get a gift',
      /** Under the gift, which is for the visit after the guest's first order. */
      nextVisit: 'On your next visit',
      /** The same for one that takes a minimum bill. */
      nextVisitOnBills: 'On your next visit, on bills of {amount} or more',
      /** Under the code, for a phone that cannot scan. */
      link: 'or go to {link}',
    },
    add: {
      button: 'Add tables',
      title: 'Add tables',
      names: 'Names',
      namesHint: 'Separate them with commas, like 13, 14, Patio 3. A range works too: 13-20.',
      save: 'Add',
      cancel: 'Cancel',
    },
    editForm: {
      title: 'Edit {table}',
      name: 'Name',
      hint: 'The code stays the same, so a printed one still works.',
      save: 'Save',
      cancel: 'Cancel',
      remove: 'Remove this table',
    },
    removeForm: {
      title: 'Remove {table}?',
      body: 'Its printed code stops working. If you add a table with the same name later, the code works again.',
      confirm: 'Remove',
      cancel: 'Keep it',
    },
    added: { one: '{count} table added.', other: '{count} tables added.' },
    nothingNew: 'Those tables are already here.',
    renamed: 'Saved as {table}.',
    removed: '{table} is removed.',
    errors: {
      count: 'Enter a number from 1 to {max}.',
      names: 'Enter at least one name.',
      name: 'Enter a name.',
      nameLong: 'A name has up to {max} letters.',
      not_found: "That table isn't on the list any more.",
      name_taken: 'You already have a table with that name.',
      too_many: 'A restaurant can have up to {max} tables.',
      failed: "That didn't go through. Check the connection and try again.",
      download: "We couldn't make that file. Try again.",
    },
  },
  rewardsPage: {
    title: 'Rewards',
    /** Then how points are earned, or that they are not. */
    body: 'Guests pick one of these when they have the points.',
    rate: {
      one: 'They earn {count} point for every {amount} they spend.',
      other: 'They earn {count} points for every {amount} they spend.',
    },
    noRate: "This restaurant gives no points right now, so guests can't save up for them.",
    add: 'Add a reward',
    empty: {
      title: 'Give guests something to save up for',
      body: 'Add a few rewards, like a free coffee or a free dessert. Each has its own price in points, and guests pick the one they want in the Abar app.',
    },
    points: { one: '{count} point', other: '{count} points' },
    list: {
      label: 'Rewards on offer',
      reward: 'Reward',
      price: 'Price',
      /** How often guests got it, and how often they used it. */
      picked: 'Picked',
      used: 'Used',
      /** On a phone, under the reward instead of in columns. */
      counts: 'Picked {picked} · used {used}',
      /** Under the price: what a guest spends to have that many points. */
      spend: '{amount} spent',
      useWithin: { one: 'Use within {count} day', other: 'Use within {count} days' },
      minSpend: 'On a bill of {amount} or more',
      actions: 'Actions',
      edit: 'Edit',
      editNamed: 'Edit {reward}',
      stop: 'Stop',
      stopNamed: 'Stop offering {reward}',
    },
    /** What guests get without points, and what they hear: the list under the rewards for points. */
    given: { title: 'Gifts and reminders' },
    welcome: {
      title: 'Welcome gift',
      body: 'New guests get it with their first order, for their next visit.',
      bodyFrom:
        'New guests get it with their first order, for their next visit, on a bill of {amount} or more.',
      none: 'New guests get nothing with their first order.',
      /** The same for a restaurant that takes no orders through Abar: a bill brings the gift. */
      noOrders: {
        body: 'New guests get it with their first bill, for their next visit.',
        bodyFrom:
          'New guests get it with their first bill, for their next visit, on a bill of {amount} or more.',
        none: 'New guests get nothing with their first bill.',
      },
      change: 'Change the gift',
      add: 'Add a gift',
    },
    birthday: {
      title: 'Birthday gift',
      body: 'Guests get it a week before their birthday.',
      bodyFrom: 'Guests get it a week before their birthday, to use on a bill of {amount} or more.',
      none: 'Guests get nothing for their birthday.',
      add: 'Add a gift',
      addNamed: 'Add a gift for birthdays',
      change: 'Change',
      changeNamed: 'Change the birthday gift',
      stop: 'Stop',
      stopNamed: 'Stop the birthday gift',
      /** What the gift is called on the guest's side. */
      name: 'Happy birthday from {restaurant}',
      nameHint: 'Like "A free dessert".',
      /** Over the form: who gets it. */
      form: 'For guests who have been here before and told Abar their birthday. They get it once a year, a week ahead, and the Abar app tells them.',
      expiryHint: 'After their birthday.',
      saved: 'Guests get "{gift}" for their birthday now.',
      stopped: 'The birthday gift has stopped. Guests who already have one can still use it.',
    },
    /** For guests who stopped coming. Its news is an offer, so a guest has to have said yes to them. */
    winback: {
      title: 'Win-back gift',
      body: {
        one: "Guests get it when they haven't been here for {count} day.",
        other: "Guests get it when they haven't been here for {count} days.",
      },
      bodyFrom: {
        one: "Guests get it when they haven't been here for {count} day, to use on a bill of {amount} or more.",
        other:
          "Guests get it when they haven't been here for {count} days, to use on a bill of {amount} or more.",
      },
      none: 'Guests who stop coming get nothing.',
      add: 'Add a gift',
      addNamed: 'Add a gift for guests who stop coming',
      change: 'Change',
      changeNamed: 'Change the win-back gift',
      stop: 'Stop',
      stopNamed: 'Stop the win-back gift',
      /** What the gift is called on the guest's side. */
      name: 'We miss you at {restaurant}',
      nameHint: 'Like "A free mango lassi".',
      /** Over the form: who gets it, and how they hear of it. */
      form: 'Guests who stop coming hear "We miss you at {restaurant}" from the Abar app. Only those who said yes to your offers by notification get it, at most once in half a year.',
      since: 'Days without a visit',
      sinceHint: 'Counted from their last order or bill.',
      sinceError: 'Enter a number of days from {min} to {max}.',
      expiryHint: 'From the day they get it.',
      saved: 'From now on, guests who stop coming get "{gift}".',
      stopped: 'The win-back gift has stopped. Guests who already have one can still use it.',
    },
    reminders: {
      title: 'Reminders',
      body: 'Guests with the Abar app hear when a gift is ready, and a week before a reward ends.',
    },
    former: {
      title: 'Not on offer',
      body: 'Guests who already picked one can still use it.',
      offerAgain: 'Offer again',
      offerAgainNamed: 'Offer again: {reward}',
    },
    form: {
      addTitle: 'Add a reward',
      editTitle: 'Edit reward',
      editBody: 'Guests who already picked it keep it as it was.',
      name: 'What the guest gets',
      nameHint: 'Like "Free tiramisu".',
      details: 'Details',
      /** Over the price of the first reward: a choice that fills it in. */
      place: 'Your kind of place',
      places: { cafe: 'Café', sitDown: 'Sit-down restaurant' },
      price: 'Price in points',
      /** Under the price, as it is typed. */
      priceSpend: 'Reached after spending {amount}.',
      expiry: 'Days to use it',
      expiryHint: 'From the day they pick it.',
      minSpend: 'Minimum bill',
      minSpendHint: 'Leave it empty for any bill.',
      dineIn: 'Only when they eat here',
      someDays: 'Only on some days',
      days: 'Days it can be used',
      save: 'Save',
      cancel: 'Cancel',
    },
    added: 'Guests can pick "{reward}" now.',
    saved: '"{reward}" is saved.',
    stopped: '"{reward}" is off the list.',
    offeredAgain: '"{reward}" is on offer again.',
    errors: {
      not_found: "That reward isn't on the list any more.",
      invalid_title: 'Say what the guest gets, in up to 80 letters.',
      invalid_details: 'Use up to 300 letters.',
      invalid_price: 'Enter a price from 1 to 100,000 points.',
      invalid_min_spend: 'Enter up to {amount}, or leave it empty.',
      invalid_days: 'Pick at least one day.',
      invalid_expiry: 'Enter a number of days from 1 to 365.',
      too_many: 'A restaurant can offer {max} rewards. Stop offering one first.',
      failed: "That didn't go through. Check the connection and try again.",
    },
  },
  /** C6: who may redeem rewards and give points, and what they did. */
  staffPage: {
    title: 'Staff',
    body: 'Everyone who redeems rewards or gives points has their own PIN, so you can see who did what.',
    add: 'Add a person',
    openRedeem: 'Open redeem screen',
    empty: {
      title: 'Add the people who work the counter',
      body: 'Give each person a PIN. They type it on the Orders screen before they redeem a reward or give points.',
    },
    list: {
      label: 'People with a PIN',
      name: 'Name',
      redeemed: 'Redeemed in 30 days',
      lastActive: 'Last active',
      never: 'Not yet',
      today: 'Today, {time}',
      /** On a phone, under the name instead of in a column. */
      count: { one: '{count} reward', other: '{count} rewards' },
      noPin: 'No PIN',
      actions: 'Actions',
      newPin: 'New PIN',
      newPinFor: 'New PIN for {name}',
      remove: 'Remove',
      removeNamed: 'Remove {name}',
    },
    former: {
      title: 'No longer here',
      body: 'Their PIN is off. What they did stays in the list.',
      bringBack: 'Bring back',
      bringBackNamed: 'Bring back {name}',
    },
    form: {
      addTitle: 'Add a person',
      pinTitle: 'New PIN for {name}',
      pinBody: 'Their old PIN stops working right away.',
      bringBackTitle: 'Bring back {name}',
      bringBackBody: 'Give them a new PIN.',
      name: 'Name',
      nameHint: 'What the team calls them. It shows next to what they do.',
      pin: 'PIN',
      pinHint: '4 to 6 digits, different for each person.',
      suggest: 'Pick one for me',
      save: 'Save',
      cancel: 'Cancel',
    },
    added: '{name} can start now. Their PIN is {pin}.',
    pinSaved: "{name}'s new PIN is {pin}.",
    tellThem: "Tell them in person. You won't see it here again.",
    removed: "{name}'s PIN is off.",
    remove: {
      title: 'Remove {name}?',
      body: 'Their PIN stops working right away. What they did stays in the list, and you can bring them back.',
      confirm: 'Remove',
      keep: 'Keep',
    },
    errors: {
      not_found: "That person isn't on the list any more.",
      invalid_name: 'Enter a name of up to 60 letters.',
      invalid_pin: 'A PIN is 4 to 6 digits.',
      easy_pin: 'That PIN is too easy to guess. Pick another.',
      pin_taken: 'Someone here has that PIN already. Pick another.',
      too_many: 'A restaurant can have {max} people with a PIN. Remove someone first.',
      failed: "That didn't go through. Check the connection and try again.",
    },
    activity: {
      title: 'Activity',
      body: 'The last 30 days',
      empty: 'Nothing yet. Redeemed rewards, points and refused codes show up here.',
      /** Who did it, for a redeemed reward: "Redeemed by Ana". */
      redeemedBy: 'Redeemed by {name}',
      /** Who tried a code that was refused: "Tried by Ana". */
      triedBy: 'Tried by {name}',
      forGuest: 'For {name}',
      code: 'Code {code}',
      /** Where a wrong PIN was typed: "On Kitchen". */
      onScreen: 'On {screen}',
      /** Who gave points for a bill: "Given by Ana". */
      givenBy: 'Given by {name}',
      /** A bill's line: "640 points · $64.00 bill". */
      points: { one: '{count} point', other: '{count} points' },
      pointsUndone: { one: '{count} point taken back', other: '{count} points taken back' },
      bill: '{amount} bill',
      showAll: 'Show all {count}',
    },
  },
  /** Reading a menu from an owner's files. */
  menuImport: {
    /** C2: the page where an owner sends the menu they have. */
    title: 'Bring in your menu',
    body: 'Send the menu you have. We read it and write it up, and you check it before guests see anything.',
    /** While menus cannot be read from files. */
    off: {
      title: 'We cannot read menus right now',
      body: 'You can type yours in instead.',
    },
    choose: {
      action: 'Choose files',
      more: 'Add more files',
      drop: 'or drop them here',
      kinds: 'A PDF, photos of every page, or a spreadsheet. Up to {max} files.',
      tip: 'For photos: one page each, laid flat, in good light.',
      files: 'Your files',
      remove: 'Remove {name}',
      pdf: 'PDF',
      photo: 'Photo',
      sheet: 'Spreadsheet',
      /** "PDF, 1.4 MB" */
      facts: '{kind}, {size} MB',
      start: 'Read my menu',
    },
    /** What is wrong with a file, as it is added. */
    files: {
      type: 'We cannot read {name}. Use a PDF, a photo or a spreadsheet (XLSX or CSV).',
      convert: 'We cannot read {name} as it is. Save it as a PDF and add that.',
      large: '{name} is over {max} MB. Save it smaller, or send photos of the pages.',
      empty: '{name} is empty.',
      tooMany: 'You can send {max} files at once. We left out the rest.',
    },
    sending: {
      title: 'Sending your files',
      body: 'Keep this page open until then.',
      percent: '{percent}%',
      cancel: 'Stop',
      failed: 'We could not send {name}. Check your connection and try again.',
    },
    start: {
      daily_limit: 'You have sent {max} menus today. You can send more tomorrow.',
      busy: 'A lot of menus came in today. Try again tomorrow, or type yours in.',
      too_many: 'You have {max} menus, as many as a restaurant can have. Delete one first.',
      failed: 'That did not work. Try again.',
      signed_out: 'You are signed out. Load the page again to sign in.',
    },
    reading: {
      title: 'Reading your menu',
      body: 'This takes a few minutes. You can leave this page and come back.',
      /** Until the sections are known. */
      looking: 'Looking for the sections of your menu',
      progress: 'Sections read',
      sections: 'Sections on your menu',
      read: 'Read',
      waiting: 'Not read yet',
      offline: 'We lost the connection. We keep trying.',
    },
    done: {
      title: 'Your menu is ready to check',
      dishes: { one: 'We read {count} dish.', other: 'We read {count} dishes.' },
      toCheck: {
        one: 'We are not sure about {count} of them.',
        other: 'We are not sure about {count} of them.',
      },
      sure: 'Look it over, then publish it.',
      notes: 'Good to know',
      menus: 'What we read',
      check: { one: 'Check {count} dish', other: 'Check {count} dishes' },
      open: 'Open menu',
      openNamed: 'Open menu: {menu}',
      another: 'Bring in another menu',
      goneTitle: 'This menu is done',
      goneBody: 'It was published or deleted since you sent it.',
      menusLink: 'See your menus',
    },
    failed: {
      title: 'We could not read your menu',
      retry: 'Try again',
      chooseOther: 'Choose other files',
      byHand: 'Type it in myself',
      not_a_menu: 'We found no dishes in what you sent. Check that it is your menu.',
      too_long: 'It is too long to read at once. Send it in parts, {max} pages at a time.',
      file_locked: 'A file is locked with a password. Save it without one and send it again.',
      file_broken: 'A file does not open. Save it again, or send photos of the pages.',
      file_missing: 'A file did not arrive. Send your menu again.',
      busy: 'We have more menus to read than we can right now. Try again in a few minutes.',
      unreadable: 'Something went wrong while we read it. Try again, or send other files.',
    },
    /** What a draft says where the files say nothing, and what the owner is told about them. */
    read: {
      menuName: 'Menu',
      sectionName: 'More dishes',
      dishName: 'Dish without a name',
      choiceName: 'Choose',
      sizeName: 'Size {number}',
      unread: "We couldn't read {sections}. Add those dishes yourself, or import them again.",
      short: 'We may have missed dishes in {sections}. Compare them with your menu.',
      leftOut: 'A menu holds {max} dishes, so {number} were left out.',
    },
  },
} as const;
