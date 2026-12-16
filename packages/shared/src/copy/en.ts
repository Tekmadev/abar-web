/**
 * English copy (the source language). Every user-facing string in the web app and the
 * React Native app comes from here, so wording can be reviewed and translated later
 * (French and Bengali are planned).
 *
 * Voice (design brief section 8): friendly, short and plain. A warm host, not a marketer.
 * No jargon (loyalty, CRM, funnel), no pressure, no humor on allergy topics.
 * Placeholders use `{name}` and are type-checked by `t()`.
 * Counted phrases are objects with `one` and `other` forms; read them with `tPlural()`.
 */
export const en = {
  brand: {
    name: 'Abar',
    domain: 'abar.food',
    meaning: 'Abar means "again" in Bengali.',
    tagline: 'Every first visit becomes a reason to come back.',
    poweredBy: 'Powered by Abar',
  },
  common: {
    back: 'Back',
    close: 'Close',
    cancel: 'Cancel',
    continue: 'Continue',
    done: 'Done',
    next: 'Next',
    save: 'Save',
    saving: 'Saving...',
    loading: 'Loading...',
    retry: 'Try again',
    dismiss: 'Dismiss',
    undo: 'Undo',
    optional: 'Optional',
    maybeLater: 'Maybe later',
    noThanks: 'No thanks',
    seeAll: 'See all',
    more: 'More',
  },
  errors: {
    generic: 'Something went wrong on our side. Please try again.',
    notFound: "We couldn't find that page.",
    notFoundHint: 'Check the link, or scan the QR code on your table again.',
    offline: "You're offline. We'll reconnect when you're back.",
    required: 'Please fill this in.',
  },
  connection: {
    offline: "You're offline",
    reconnecting: 'Reconnecting...',
    backOnline: "You're back online",
  },
  appBanner: {
    text: 'Get the Abar app for rewards and offers',
    cta: 'Get',
    dismiss: 'Dismiss for 7 days',
  },
  fields: {
    firstName: 'First name',
    mobileNumber: 'Mobile number',
    mobileNumberHint: "We'll text a 6-digit code to confirm it's you.",
    countryCodeCanada: '+1',
    code: 'Code',
    codeDigit: 'Digit {index} of {count}',
    codeHint: 'Enter the {count}-digit code we sent you.',
    search: 'Search',
    clearSearch: 'Clear search',
    searchMenu: 'Search the menu',
  },
  /**
   * Phone sign-in with a texted code, then the first-name step. The name field's label is
   * `fields.firstName`.
   */
  signIn: {
    phoneTitle: "What's your mobile number?",
    phoneBody: 'Your rewards are saved to this number.',
    sendCode: 'Send code',
    codeTitle: 'Enter the code we texted you',
    codeSentTo: 'We sent it to {phone}.',
    changeNumber: 'Change number',
    resend: 'Send a new code',
    resendIn: {
      one: 'You can get a new code in {count} second.',
      other: 'You can get a new code in {count} seconds.',
    },
    resendReady: 'You can get a new code now.',
    codeResent: 'We sent you a new code.',
    verify: 'Confirm',
    rewardsFound: {
      one: 'Welcome back. You have {count} reward waiting.',
      other: 'Welcome back. You have {count} rewards waiting.',
    },
    nameTitle: 'What should we call you?',
    nameBody: 'We put your first name on your rewards.',
  },
  /** Why phone sign-in did not work, keyed by the app's sign-in error codes. */
  signInError: {
    invalid_phone: "That number doesn't look right. Check it and try again.",
    invalid_code: "That code didn't work. Check it, or get a new one.",
    too_many_attempts: 'Too many tries. Please wait a few minutes and try again.',
    sms_failed: "We couldn't text that number. Check it and try again.",
    network: "We couldn't reach Abar. Check your connection and try again.",
    session_expired: "You've been signed out. Please sign in again.",
    unavailable: "Sign-in isn't available right now. Please try again later.",
  },
  a11y: {
    loading: 'Loading',
    required: 'required',
    selected: 'selected',
    on: 'On',
    off: 'Off',
    progress: '{value} of {max}',
    stepOf: 'Step {current} of {total}',
    stepDone: 'done',
    stepCurrent: 'current step',
    stepUpcoming: 'not started',
    notifications: 'Notifications',
    skipToContent: 'Skip to main content',
    /** The description of a link that opens in a new tab. */
    newTab: 'Opens in a new tab',
  },
  order: {
    status: {
      received: 'Received',
      preparing: 'Preparing',
      ready: 'Ready',
      served: 'Served',
      cancelled: 'Cancelled',
    },
    /** Under the status, for the diner (A7, B9). */
    statusDetail: {
      received: 'The kitchen has your order.',
      preparing: "It's being made now.",
      ready: "It's ready! Your server is bringing it.",
      served: 'Enjoy your meal.',
      cancelled: 'This order was cancelled. Please talk to your server.',
    },
    placedTitle: 'Order sent!',
    placedBody: "Order #{number}. We'll tell you when it's ready.",
    number: 'Order #{number}',
    /** On the order page, above the number the diner tells staff (`numberShort`). */
    numberLabel: 'Order number',
    numberShort: '#{number}',
    /** The card for an order in progress (app Home). Its button is `cart.viewOrder`. */
    activeTitle: 'Your order at {restaurant}',
    /** Before a dish on a placed order: "2×". */
    quantity: '{count}×',
    /** The list of status steps on the order page, for screen readers. */
    progress: 'Order progress',
    /** Under the status on the web, where the page asks for news every few seconds. */
    liveHint: 'This page updates on its own.',
    backToMenu: 'Back to the menu',
    loadError: "We couldn't load your order. Check your connection and try again.",
    notFoundTitle: "We couldn't find this order",
    notFoundBody: 'It may have been placed on another phone. Your server can help.',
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
  /** Menu tags; the database's `tags.label_key` points here. */
  tags: {
    gluten: 'Gluten',
    wheat: 'Wheat',
    dairy: 'Dairy',
    egg: 'Egg',
    peanut: 'Peanuts',
    tree_nut: 'Tree nuts',
    sesame: 'Sesame',
    soy: 'Soy',
    fish: 'Fish',
    shellfish: 'Shellfish',
    mustard: 'Mustard',
    sulphites: 'Sulphites',
    vegetarian: 'Vegetarian',
    vegan: 'Vegan',
    gluten_free: 'Gluten-free',
    dairy_free: 'Dairy-free',
    halal: 'Halal',
    kosher: 'Kosher',
    spicy: 'Spicy',
  },
  /** How an item relates to a tag, keyed by `item_tags.status`. */
  tagStatus: {
    contains: 'Contains {tag}',
    may_contain: 'May contain {tag}',
    free_of: 'No {tag}',
    ask_staff: 'Ask staff about {tag}',
  },
  /** Menu item badges, keyed by `menu_items.badges`. */
  badges: {
    popular: 'Popular',
    chef_pick: "Chef's pick",
    new: 'New',
    spicy_level_1: 'Mild',
    spicy_level_2: 'Spicy',
    spicy_level_3: 'Very spicy',
  },
  /** Why a cart line cannot be ordered, keyed by the cart pricing rules' issue codes. */
  cartIssue: {
    item_not_found: 'This item is no longer on the menu.',
    item_unavailable: "This item isn't available right now.",
    item_sold_out: 'Sold out for now.',
    not_available_now: "{section} isn't being served right now.",
    variant_required: 'Please choose one of the options.',
    variant_not_found: "That option isn't available anymore.",
    variant_not_allowed: "This item doesn't have options to choose.",
    price_missing: "This item can't be ordered here. Please ask staff.",
    negative_price: "This item can't be ordered here. Please ask staff.",
    option_not_found: "One of your choices isn't available anymore.",
    option_duplicate: 'You picked the same choice twice.',
    option_unavailable: "One of your choices isn't available right now.",
    too_few_options: {
      one: 'Choose at least {count} option.',
      other: 'Choose at least {count} options.',
    },
    too_many_options: {
      one: 'Choose up to {count} option.',
      other: 'Choose up to {count} options.',
    },
    cart_empty: 'Your order is empty.',
    subtotal_too_large: 'This order is too large to place here. Please ask staff.',
    /** The rest come only from the server, when the order is sent (`place_order`). */
    restaurant_unavailable: "This restaurant isn't taking orders through Abar right now.",
    ordering_off:
      "This restaurant doesn't take orders through Abar. Please order with your server.",
    restaurant_closed: "The restaurant is closed right now, so it can't take orders.",
    table_not_found: "We couldn't find that table. Check the number on your table.",
    table_required: 'Add your table number so your order reaches you.',
    too_many_orders:
      "That's a lot of orders in a few minutes. Please wait a little, or ask your server.",
  },
  /** What staff see after trying a reward code, keyed by `redemption_result`. */
  redeemResult: {
    redeemed: 'Redeemed',
    not_found: "We couldn't find that code.",
    expired: 'This reward has expired.',
    already_redeemed: 'This reward was already used.',
    void: "This reward isn't valid anymore.",
    not_valid_now: "This reward can't be used at this time.",
    invalid_pin: "That PIN isn't right.",
    rate_limited: 'Too many tries. Please wait a minute and try again.',
  },
  safety: {
    allergenDisclaimer: 'Menu details can change. Please confirm allergens with your server.',
    askStaff: 'Ask staff',
    confirmWithServer: 'Confirm with your server',
  },
  areas: {
    diner: {
      title: 'Welcome to {restaurant}',
      comingSoon: 'The menu and your welcome gift are coming soon.',
    },
    dashboard: {
      title: 'Abar for restaurants',
      comingSoon: 'Your dashboard is on its way. Sign-up opens soon.',
    },
    orders: {
      title: 'Orders',
      comingSoon: 'The Orders screen is on its way.',
    },
    home: {
      title: 'Turn first visits into regulars',
      body: 'Abar gives your guests a welcome gift, a menu they can ask questions, and a reason to come back.',
    },
  },
  quantity: {
    add: 'Add',
    addItem: 'Add {item}',
    increase: 'Add one',
    decrease: 'Remove one',
    remove: 'Remove {item}',
    count: '{count} in your order',
  },
  /** The diner's order before it is sent (B8), on the web and in the app. */
  cart: {
    viewOrder: 'View order',
    itemCount: { one: '{count} item', other: '{count} items' },
    title: 'Your order',
    table: 'Table {table}',
    noTable: 'Which table are you at?',
    tableLabel: 'Table number',
    change: 'Change',
    notesLabel: 'Notes for the kitchen',
    notesPlaceholder: 'No onions, extra spicy...',
    allergyHint: 'For allergies, also tell your server.',
    subtotal: 'Subtotal',
    priceNote: 'Prices are confirmed by the restaurant.',
    payAtTable: 'Pay at the table',
    payAtTableBody: 'You pay at the restaurant, like always.',
    placeOrder: 'Place order · {price}',
    sending: 'Sending to the kitchen...',
    /** Shown with `common.undo`. */
    lineRemoved: '{item} removed',
    editLine: 'Edit',
    /** Under a dish: its size and choices. */
    lineChoices: 'With {choices}',
    clear: 'Clear order',
    /** After `clear`; shown with `common.undo`. */
    cleared: 'Order cleared',
    emptyBody: 'Add dishes from the menu.',
    emptyAction: 'Back to the menu',
    itemsChanged: 'Some items changed. Check your order.',
    failed: "Your order didn't go through. Check your connection and try again.",
    orderingNotOpen: "Ordering through Abar isn't open here yet. Show this list to your server.",
  },
  /** A restaurant's menu on the web (abar.food/r/<slug>), for diners without the app. */
  menu: {
    sections: 'Menu sections',
    linkCopied: 'Link copied',
  },
  rating: {
    value: '{value} out of 5 stars',
    rate: 'Rate {value} out of 5',
  },
  countdown: {
    daysLeft: { one: '{count} day left', other: '{count} days left' },
    hoursLeft: { one: '{count} hour left', other: '{count} hours left' },
    expires: 'Expires {date}',
    expired: 'Expired',
  },
  /**
   * A time of day on the web: "10 p.m.", "11:30 a.m.". The web writes times from these words, not
   * from the browser's locale data, which differs between engines (Safari writes "10 PM"): a page
   * must read the same in the browser as on the server, or React redraws it after it loads.
   */
  timeOfDay: {
    am: '{time} a.m.',
    pm: '{time} p.m.',
  },
  code: {
    yours: 'Your code',
    tellServer: 'Or tell your server',
    copy: 'Copy code',
    copied: 'Copied',
  },
  qr: {
    label: 'QR code for {label}',
  },
  /**
   * Questions about the menu (B7). Answers about allergens or diets always end with
   * `safety.allergenDisclaimer` and `safety.confirmWithServer`.
   */
  chat: {
    thinking: 'Checking the menu...',
    you: 'You',
    assistant: 'Abar',
    title: 'Ask about the menu',
    open: 'Ask Abar about the menu',
    prompts: {
      popular: "What's popular here?",
      vegetarian: 'Anything vegetarian?',
      notSpicy: "What's not spicy?",
      noNuts: 'Anything without nuts?',
    },
    placeholder: 'Ask about a dish...',
    send: 'Send',
    talkToStaff: 'Talk to staff',
    preferences: 'Your preferences',
    limitReached: "That's all the questions for now. Your server can help with the rest.",
    error: "Abar couldn't answer just now. Try again, or ask your server.",
  },
  reward: {
    ready: 'Ready',
    stamps: '{count} of {total} stamps collected',
    /** The reward page (A3). */
    metaTitle: 'Your gift at {restaurant}',
    readyTitle: 'Your gift is ready',
    alreadyTitle: 'You already have this gift',
    forName: 'For {name}, on your next visit',
    showServer: 'Show this code to your server when you order.',
    seeMenu: 'See the menu',
    saveToApp: 'Save to the app',
    /** The reward's conditions, from its rules. `{days}` is a list of weekday names. */
    rules: {
      minSpend: 'When you spend {amount} or more',
      dineIn: 'Dine-in only',
      days: 'On {days}',
      hours: 'From {start} to {end}',
    },
    redeemed: 'You used this gift on {date}.',
    expired: 'This gift expired on {date}.',
    void: 'This gift is no longer valid.',
    notFoundTitle: "We couldn't find that gift",
    notFoundBody:
      'Sign in with the number you used to claim it, or scan the QR code on your table.',
  },
  /**
   * The welcome gift on the web: the offer (A1), signing up to claim it (A2). A diner confirms a
   * mobile number with a texted code (the `signIn` steps), or signs in with Google and then
   * confirms the number. The last step asks for the first name, an email (required), a birthday
   * (optional), the terms box (required) and the offers box (`consent.promo`, optional, starts
   * unticked).
   */
  welcome: {
    badge: 'Welcome gift',
    offerTitle: 'A gift before you order',
    claim: 'Claim my gift',
    /** Under the offer: how long the reward lasts once claimed. */
    validFor: {
      one: 'Use it within {count} day of claiming it.',
      other: 'Use it within {count} days of claiming it.',
    },
    /** The bar on the menu that opens the offer again. `{offer}` is the offer's title. */
    menuBar: 'Your welcome gift: {offer}',
    signUpTitle: 'Claim your gift',
    signUpBody: 'Sign up with your mobile number. One gift per person.',
    google: 'Continue with Google',
    or: 'or',
    googleFailed: "We couldn't sign you in with Google. Try again, or use your mobile number.",
    /** The required box, as `leads.acceptTerms`: `{terms}` and `{privacy}` are links. */
    acceptTerms: {
      label: 'I agree to the {terms} and {privacy}.',
      terms: 'Terms',
      privacy: 'Privacy Notice',
    },
    termsRequired: 'Please agree to the Terms and Privacy Notice to continue.',
    detailsTitle: 'Almost done',
    detailsBody: 'A few details for your account.',
    email: 'Email',
    emailHint: 'For your account. We never sell it.',
    emailInvalid: 'Please enter an email address, like name@example.com.',
    birthday: 'Birthday',
    birthdayHint: 'For a birthday surprise.',
    birthdayMonth: 'Month',
    birthdayDay: 'Day',
    birthdayInvalid: 'That day is not in that month.',
    getReward: 'Claim my gift',
    gettingReward: 'Claiming your gift...',
    /** After Google, the number the gift is saved to. */
    phoneTitle: 'Add your mobile number',
    phoneBody: 'Your gift is saved to this number.',
    numberHasAccount:
      'This number already has an Abar account. Sign in with the number to get your gift.',
    useNumber: 'Sign in with my number',
    /**
     * After Google, when the number already has an account: its texted code signs in to that
     * account and connects Google to it, so there is no second account.
     */
    linkCodeBody:
      'This number already has an Abar account. Enter the code we texted to {phone} to sign in and connect Google.',
    googleLinked: 'Your Google account is now connected to this account.',
    googleNotLinked: "You're signed in with your number. We couldn't connect Google this time.",
    signedInAs: 'Signed in as {name}',
    notYou: 'Not you?',
    signOut: 'Sign out',
    /** Why a claim gave no gift, keyed by `claim_welcome` results. */
    results: {
      claimed_on_another_account: 'This number already got this gift on another account.',
      no_offer: "This restaurant doesn't have a welcome gift right now.",
      unavailable: "This restaurant isn't giving gifts right now.",
    },
  },
  /** Shown where the app would open, until it is in the stores. */
  appSoon: {
    title: 'The Abar app is coming soon',
    body: "Your rewards are saved to your number. When the app is out, sign in with the same number and they'll be there.",
  },
  /** The page abar.food shows before launch. */
  launch: {
    metaTitle: 'Opening soon',
    badge: 'Opening soon',
    title: "We're setting the table",
    body: "Abar helps restaurants welcome first-time guests and bring them back again. We're adding the finishing touches.",
    /** Not shown since 0.2.1 (the "For restaurants" section below replaced it); goes in 0.3.0. */
    forRestaurants:
      'Run a restaurant? Abar will give your guests a welcome gift, a menu they can ask questions, and a reason to come back.',
    signoff: 'See you again soon.',
    /** Why Abar, for restaurants first (the page's first readers), then for guests. */
    restaurants: {
      eyebrow: 'For restaurants',
      title: 'Turn first visits into regulars',
      points: {
        gift: { title: 'Welcome gifts', body: 'Guests come back to claim them' },
        menu: { title: 'A menu that answers', body: 'Guests ask, then order' },
        comeback: { title: 'Automatic reminders', body: 'Birthday treats, rewards and more' },
        setup: { title: 'Your colours', body: 'Set up from your logo' },
      },
    },
    guests: {
      eyebrow: 'For guests',
      title: 'Rewards from places you love',
      points: {
        gift: { title: 'A welcome gift', body: "Scan your table's QR code" },
        menu: { title: 'Ask the menu', body: "Find dishes you'll love" },
        app: { title: 'One app', body: 'All your rewards together' },
      },
    },
  },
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
    open: 'Open the site',
    signOut: 'Sign out on this device',
  },
  /**
   * The restaurant pre-sign-up form on the opening-soon page. The two consent statements are
   * versioned (see `consent.ts`): change their wording only together with a new version.
   */
  leads: {
    heading: 'Get an early invitation for your restaurant',
    intro:
      "Restaurants that sign up early get a special launch offer. Leave your details, and when Abar opens for restaurants we'll email you an invitation with your offer.",
    /** The button that shows the form. */
    reveal: "I'm interested",
    restaurantName: 'Restaurant name',
    contactName: 'Your name',
    email: 'Email',
    phone: 'Phone',
    phoneHint: "So we can call you if an email doesn't reach you.",
    city: 'City',
    cityHint: 'So we know where restaurants are waiting for Abar.',
    honeypot: 'Leave this field empty',
    /**
     * The required box. `{terms}` and `{privacy}` are links to the terms of use and the privacy
     * notice, with the link texts below.
     */
    acceptTerms: {
      label: 'I agree to the {terms} and {privacy}.',
      terms: 'Terms',
      privacy: 'Privacy Notice',
    },
    submit: 'Request an invitation',
    submitting: 'Sending your details...',
    /**
     * Consent statements (CASL), versioned in consent.ts: change one only with a new version.
     * `invite` sits above the send button and is given by sending the form; `news` is the
     * optional, unticked box.
     */
    consent: {
      invite:
        'By sending this form, you agree to get your invitation and getting-started emails from Abar ({mailingAddress}, {contactEmail}). You can unsubscribe at any time.',
      news: 'Abar may also email me news and offers. I can unsubscribe at any time.',
    },
    success: {
      title: "Thank you, you're on the list",
      body: "When Abar opens for restaurants, we'll email you an invitation with your launch offer. There's nothing else to do for now.",
    },
    invalid: {
      title: 'Some details need another look',
      body: 'Please check the fields marked below, then send the form again.',
    },
    errors: {
      required: 'Please fill this in.',
      tooLong: "That's longer than we can take. Please shorten it.",
      email: 'Please enter an email address, like name@example.com.',
      phone: 'Please enter a 10-digit phone number, or leave this empty.',
      invalid: 'Please check this and try again.',
      acceptTerms: 'Please agree to the Terms and Privacy Notice to send the form.',
    },
    /** Shown for every limit, per visitor or overall, so it never blames the person. */
    rateLimited: {
      title: "We can't take your details right now",
      body: "We've had a lot of requests. Please try again later today, or email us at {contactEmail}.",
    },
    error: {
      title: "We couldn't send your details",
      body: 'Something went wrong on our side. Your details are still here, so please try again, or email us at {contactEmail}.',
    },
    offline: {
      title: "You're offline",
      body: "Your details are still here. Send the form again when you're back online.",
    },
    /**
     * The email each new restaurant gets right after sending the form (apps/web, lead
     * confirmation), from ABAR_EMAIL_FROM with replies to `{contactEmail}`. Sent once per
     * address, never for a repeat of the same address. It never repeats what the person typed,
     * so the form cannot be used to send someone else a message. CASL: it names the sender, the
     * mailing address and the contact email, and says how to unsubscribe.
     */
    confirmation: {
      subject: "You're on the list for Abar",
      preheader:
        "When Abar opens for restaurants, we'll email you an invitation with your launch offer.",
      logoAlt: 'Abar',
      title: "Thanks, you're on the list",
      intro: 'We got your request to bring Abar to your restaurant.',
      nextTitle: 'What happens next',
      next: {
        invitation:
          "When Abar opens for restaurants, we'll email you an invitation with your special launch offer for signing up early.",
        setup: 'Your invitation has everything you need to set up your restaurant on Abar.',
        wait: "Until then, there's nothing you need to do.",
      },
      news: "You also asked for news and offers about Abar, so we'll keep you posted.",
      questions: 'Questions? Just reply to this email.',
      signoff: 'The Abar team',
      why: "You got this email because someone asked for an Abar invitation on {siteHost} with this address. If that wasn't you, reply to let us know and we'll remove it.",
      sender: '{legalName}, {mailingAddress}',
      unsubscribe:
        'To stop getting emails from us, reply with "unsubscribe" or write to {contactEmail}.',
      privacyLink: 'Privacy notice',
      termsLink: 'Terms of use',
      /** The plain-text version names each link's address after its text. */
      linkText: '{label}: {url}',
    },
    /**
     * The plain-text emails the Abar team gets about leads (ABAR_LEAD_NOTIFY_EMAIL). Each holds
     * every detail the person gave and the consent proof: with no database backups on the free
     * plan, the email is the backup copy. The "backup" email is sent when the database could not
     * be reached, so the lead may not be saved.
     */
    notification: {
      subject: 'New restaurant lead: {restaurantName}',
      intro: '{restaurantName} asked for an invitation to Abar.',
      backupSubject: 'New restaurant lead (not saved, database unavailable): {restaurantName}',
      backupIntro:
        '{restaurantName} asked for an invitation to Abar, but the database could not be reached, so this lead may not be saved.',
      restaurant: 'Restaurant: {restaurantName}',
      contact: 'Contact: {contactName}',
      email: 'Email: {email}',
      phone: 'Phone: {phone}',
      noPhone: 'Phone: not given',
      city: 'City: {city}',
      noCity: 'City: not given',
      newsYes: 'News and offers: yes',
      newsNo: 'News and offers: no',
      language: 'Language: {locale}',
      sent: 'Sent: {time}',
      page: 'Page: {path}',
      campaign: 'Campaign tags: {tags}',
      referrer: 'Came from: {host}',
      device: 'Device: {device}',
      browserLanguage: 'Browser language: {language}',
      inviteConsent: 'Invitation consent: {version}, SHA-256 {sha256}',
      newsConsent: 'News consent: {version}, SHA-256 {sha256}',
      terms: 'Terms accepted: {version}',
      privacy: 'Privacy notice accepted: {version}',
      lead: 'Lead: {leadId}',
      where:
        'The lead is also in the restaurant_leads table in Supabase. Keep this email: it is the backup copy of the lead.',
      backupWhat:
        'When the database is back, check restaurant_leads for this email address, and if it is not there, add the lead with the details above (docs/RUNBOOK.md, "Leads that arrived by email only").',
    },
  },
  /** Shared by the legal pages, /privacy and /terms. */
  /** Abar's own accounts elsewhere (`ABAR_INSTAGRAM_URL`), linked at the foot of the site. */
  social: {
    instagram: '@abar.food on Instagram',
  },
  legal: {
    /** Stands in for a missing business detail, in the drafts that only previews show. */
    missing: '[missing: {field}]',
    /** The links to both pages at the foot of the opening-soon page. */
    privacyLink: 'Privacy notice',
    termsLink: 'Terms of use',
    /**
     * At the foot of the opening-soon page, wherever the legal pages are published: the form
     * names Abar, and this line names the company behind it (Shajeed, 2026-12-12).
     */
    copyright: '© {year} {legalName} · All rights reserved.',
  },
  /**
   * The privacy notice at /privacy. A lawyer reviews it before the lead form goes live. Its
   * version is `LEGAL_VERSIONS.privacy` (`legal.ts`): change the text only with a new version
   * and a new `updated` date.
   */
  privacy: {
    metaTitle: 'Privacy',
    title: 'Privacy notice',
    updated: 'Last updated December 12, 2026.',
    intro:
      'This notice explains how {legalName} handles personal information on abar.food before Abar opens, including the restaurant pre-sign-up form: what we collect, why, who handles it, how we protect it, how long we keep it and your rights.',
    audience: 'This site is meant for restaurant owners and managers. It is not aimed at children.',
    termsLink: 'Our terms of use explain what sending the form means.',
    pendingTitle: 'Our privacy notice is being finalised',
    pendingBody: 'Please check back soon.',
    collectTitle: 'What we collect',
    collectBody:
      'When you fill in the restaurant pre-sign-up form, we collect your restaurant name, your name and your email address, and a phone number and city if you give them. We also record the wording you agreed to, the versions of our terms of use and this notice that you accepted, and when you sent the form. With it, we keep how you found us (the website that sent you and any campaign tags in the link you followed), whether you used a phone, tablet or computer, and the language set in your browser. We store these details in our database. We may also email a copy to the Abar team, for example so your request is not lost if the database is unavailable. To stop spam, we use your IP address to limit how often the form can be sent, and keep only a scrambled code made from it, never the address itself.',
    collectEmailsBody:
      'If you email us, we keep your message and our reply so we can answer you and keep track of what you asked.',
    consentTitle: 'Your consent',
    consentBody:
      'We ask only for what we need for the purposes in this notice. By sending the form, you agree that we collect and use your details as this notice describes. Your phone number, your city and the box for news are optional: you can leave them out and still send the form. You can withdraw your consent at any time (see Your rights). We then stop using your details for that purpose, which may mean we can no longer invite you.',
    useTitle: 'How we use it',
    useBody:
      'Right after you send the form, we email you once to confirm we got it. We use your details to email you an invitation to set up Abar for your restaurant and to help you get started. If you ticked the box for news, we also email you news and offers about Abar. We use your phone number only to reach you if an email does not get through, and your city to see where restaurants are waiting for Abar. How you found us tells us which of our efforts reach restaurants.',
    useLimitsBody:
      "We don't sell or rent your information, we don't use it for advertising, and we don't make automated decisions about you. We use it for a new purpose only after telling you and, where the law requires it, asking for your consent again.",
    providersTitle: 'Who else handles it',
    providersBody:
      'Service providers run parts of this site for us, and we share your information with them only so they can provide their service to us. Supabase stores the form in its database in Canada (Montreal), Vercel hosts the website, Resend sends our emails, PostHog counts visits and Sentry receives error reports. Some of them store or process information outside your province and outside Canada, including in the United States, where local law may allow authorities to access it.',
    shareBody:
      "We don't share your information with anyone else, except when the law requires it, such as a court order, or if {legalName} or Abar is sold or merged. In that case the buyer may receive it, and may use it only as this notice describes.",
    visitsTitle: 'When you visit',
    visitsBody:
      "We count page visits, and steps such as opening or sending the form, with PostHog, which keeps a random identifier in your browser's storage instead of a cookie, and we receive error reports through Sentry. Neither receives your name, email address, phone number or anything you type.",
    visitsControlBody:
      "We use no advertising cookies or trackers. If your browser sends a Do Not Track signal, PostHog counts nothing, and you can remove its identifier at any time by clearing this site's data in your browser. Vercel, which hosts the site, keeps short-lived technical logs, including IP addresses, to run and protect it.",
    securityTitle: 'How we protect it',
    securityBody:
      'Your information travels to and from this site over encrypted connections. Only the people at {legalName} who need your details can see them. The website can add a request to our database but cannot read the details back. No system is perfectly secure, but we take reasonable steps to protect your information against loss, theft and access by anyone who should not have it.',
    incidentBody:
      'If a privacy breach involving your information creates a real risk of serious harm to you, we will tell you and report it to the privacy authorities, as the law requires.',
    keepTitle: 'How long we keep it',
    keepBody:
      "If your restaurant doesn't join Abar, we delete your details 24 months after you send the form, or sooner if you ask. We usually delete the scrambled code made from your IP address after two days, and always within a month.",
    keepWithdrawnBody:
      'If you withdraw your consent, we stop contacting you and keep your details only until they are deleted as above, unless you ask us to delete them sooner.',
    rightsTitle: 'Your rights',
    rightsBody:
      'You can ask to see the information we hold about you, to get a copy of it in a common format, to correct it or to delete it, and you can withdraw your consent at any time. Email {contactEmail} or write to {mailingAddress}. We may ask you to confirm who you are. We answer within 30 days, at no cost to you.',
    rightsNewsBody:
      'To stop only the news and offers, reply to any of our emails or write to {contactEmail}.',
    changesTitle: 'Changes to this notice',
    changesBody:
      'If we change this notice, we post the new version here with a new date. If a change affects how we use information you already gave us, we tell you by email before it applies.',
    contactTitle: 'Who to contact',
    contactBody:
      'The person responsible for privacy at {legalName} is {privacyContact}. You can reach them at {contactEmail} or {mailingAddress}.',
    complaintsBody:
      "If you're not satisfied with our answer, you can contact the Office of the Privacy Commissioner of Canada or, in Quebec, the Commission d'accès à l'information.",
  },
  /**
   * The terms of use at /terms, for abar.food before launch and the restaurant pre-sign-up form.
   * A lawyer reviews them before the lead form goes live. Their version is
   * `LEGAL_VERSIONS.terms` (`legal.ts`): change the text only with a new version and a new
   * `updated` date. The legal name ends with a period, so it never ends a sentence here.
   */
  terms: {
    metaTitle: 'Terms',
    title: 'Terms of use',
    updated: 'Last updated December 12, 2026.',
    intro:
      'These terms cover abar.food before Abar opens, including the restaurant pre-sign-up form. By using the site or sending the form, you agree to them.',
    privacyLink: 'Our privacy notice explains how we handle the details you send.',
    pendingTitle: 'Our terms of use are being finalised',
    pendingBody: 'Please check back soon.',
    aboutTitle: 'Who we are',
    aboutBody:
      '{legalName} makes Abar. In these terms, "we", "us" and "our" mean {legalName}, and "you" means the person who uses this site or sends the form.',
    formTitle: 'What sending the form means',
    formBody:
      'Sending the form asks us for an invitation to set up Abar for your restaurant. It does not create an account or buy anything, and it does not commit you or us to working together. There is no fee and no obligation for either of us. Our plans may change: Abar may open later than planned, or not at all.',
    emailsTitle: 'The emails we send',
    emailsBody:
      'Right after you send the form, we email you once to confirm we got it. When Abar opens for restaurants, we email you your invitation, then messages to help you get started. The form asks for your consent to these emails. We may also send you service messages about your request, such as telling you about changes to these terms or our privacy notice. We send you news and offers about Abar only if you tick that box on the form, and you can unsubscribe from them at any time.',
    detailsTitle: 'Your details',
    detailsBody:
      'Please give accurate details, and send the form only for a restaurant you own or have permission to speak for.',
    fairUseTitle: 'Using the site fairly',
    fairUseBody:
      'Please use the site and the form only for what they are for. Do not send the form with a bot, a script or another automated tool, send false or abusive requests, or try to overload, break into or disrupt the site. We may ignore or delete requests that break these terms.',
    contentTitle: 'Our content',
    contentBody:
      "{legalName} or its licensors own this site and its content, including the Abar name and logo and the site's text and design. Please do not copy or reuse them without our permission.",
    liabilityTitle: 'No guarantees',
    liabilityBody:
      'We provide the site as it is, without any promise that it will always be available, free of errors or right for your needs. To the extent the law allows, we are not responsible for any loss or damage that comes from using the site, sending the form, or Abar opening late or not at all. Nothing in these terms limits a right that the law does not allow us to limit.',
    changesTitle: 'Changes to these terms',
    changesBody:
      'We may change these terms. When we do, we post the new terms on this page with a new date. If you sent the form, we may also tell you about the change by email.',
    lawTitle: 'Which law applies',
    lawBody:
      'The laws of Ontario, and the federal laws of Canada that apply there, govern these terms.',
    contactTitle: 'Contact us',
    contactBody:
      'If you have questions about these terms, email us at {contactEmail} or write to us at {mailingAddress}.',
  },
  empty: {
    rewards: 'No rewards yet. Scan a table QR to get your first one.',
  },
  /**
   * Consent statements a diner agrees to. Each is recorded with its version (see
   * `consent-wordings.ts`); never edit one in place: add a new version instead.
   */
  consent: {
    push: "Abar may send notifications to this phone about your rewards at the restaurants you visit, such as when a reward is ready, before one expires, and on your birthday. You can turn them off at any time in your profile or in your phone's settings.",
    /**
     * The optional offers box when claiming a welcome gift (versions promo-sms-2026-12 and
     * promo-email-2026-12). `{restaurant}` is the restaurant's name; the stored text keeps the
     * placeholder, and the consent records the restaurant.
     */
    promo:
      '{restaurant} may send me offers and news by text and email through Abar, no more than one message every 3 days. Message and data rates may apply. I can reply STOP or unsubscribe at any time.',
  },
  /** The React Native diner app. */
  app: {
    tabs: {
      home: 'Home',
      scan: 'Scan',
      rewards: 'Rewards',
      profile: 'Profile',
    },
    placeholder: {
      body: 'This part of the app is coming in a later update.',
    },
    permissions: {
      camera: 'Abar uses the camera to scan the QR code on your table.',
    },
    /** The welcome screens on first launch. */
    onboarding: {
      skip: 'Skip',
      getStarted: 'Get started',
      scan: {
        title: 'Scan at the table',
        body: 'Point your camera at the QR code on your table to open the menu.',
      },
      ask: {
        title: 'Ask the menu anything',
        body: "Wondering what's in a dish? Just ask. For allergies, always confirm with your server.",
      },
      rewards: {
        title: 'Rewards for coming back',
        body: 'Every visit gets you closer to something free at the places you love.',
      },
    },
    /**
     * The screen shown before the phone asks for notification permission. The push consent
     * statement (`consent.push`) is shown on it too.
     */
    pushPrimer: {
      title: 'Know when a reward is ready',
      body: "We'll let you know when you have a new reward, before one expires, and when your birthday treat is ready.",
      turnOn: 'Turn on notifications',
      notNow: 'Not now',
      blocked: 'Notifications are off for Abar. You can turn them on in Settings.',
      openSettings: 'Open Settings',
      exampleReward: 'Your free appetizer expires in 7 days.',
      exampleBirthday: 'Happy early birthday! Dessert is on us.',
    },
    /** Android notification channels, as listed in the phone's settings. */
    notificationChannels: {
      orders: {
        name: 'Orders',
        description: 'Updates on orders you place at the table.',
      },
      rewards: {
        name: 'Rewards',
        description: 'New rewards, and reminders before they expire.',
      },
      offers: {
        name: 'Offers',
        description: 'Occasional offers from restaurants you have visited.',
      },
    },
    profile: {
      signIn: 'Sign in',
      signInBody: 'Sign in with your mobile number to see your rewards on this phone.',
      signedInAs: "You're signed in as {phone}.",
      signOut: 'Sign out',
      signOutTitle: 'Sign out?',
      signOutBody: 'Your rewards stay with your number. Sign in again to see them.',
      deleteAccount: 'Delete account',
      language: 'Language',
      appVersion: 'Version {version}',
      /** Connecting Google to the account (Supabase identity linking), and taking it off. */
      google: {
        title: 'Google',
        connect: 'Connect Google',
        connectedAs: 'Connected as {email}',
        disconnect: 'Disconnect',
        disconnectTitle: 'Disconnect Google?',
        disconnectBody: 'You can still sign in with your mobile number.',
        connected: 'Google connected. Next time, Continue with Google signs you in here.',
        disconnected: 'Google disconnected',
        alreadyUsed: 'This Google account is already connected to another Abar account.',
        failed: "We couldn't connect Google. Try again.",
        linkedAfterSignIn: 'Your Google account is now connected to this account.',
      },
    },
    /**
     * Updates: a new version downloaded over the air (ready after a restart), a new build to
     * install, and a build too old to keep working.
     */
    update: {
      check: 'Check for updates',
      checking: 'Checking for updates...',
      upToDate: 'You have the latest version.',
      downloading: 'Downloading the update...',
      failed: "We couldn't check for updates. Check your connection and try again.",
      readyTitle: 'New version ready',
      readyBody: 'Restart Abar to use it. Your order is kept.',
      restart: 'Restart now',
      later: 'Later',
      installTitle: 'Version {version} is available',
      installBody: 'Get the latest features and fixes.',
      install: 'Download',
      requiredTitle: 'Update Abar to keep going',
      requiredBody: 'This version no longer works. Download the new one to keep using Abar.',
    },
    /** The language picker in Profile. Each language's own name is `LOCALE_NAMES` in constants. */
    language: {
      system: 'Same as my phone',
      comingSoon: 'More languages are coming.',
    },
    /** Shown in place of a screen that needs a signed-in diner, such as Rewards. */
    authGate: {
      title: 'Sign in to see your rewards',
      body: 'Rewards are saved to your mobile number, so they follow you to any phone.',
      cta: 'Sign in',
    },
    /** The Rewards tab: the diner's wallet of rewards, and a reward shown to staff. */
    rewards: {
      tabs: {
        active: 'Active',
        used: 'Used',
        expired: 'Expired',
      },
      emptyUsed: 'Rewards you use show up here.',
      emptyExpired: 'Rewards that run out show up here.',
      showToStaff: 'Show to staff',
      /** While a reward is open full screen for staff to scan. */
      showingToStaff: 'Brightness is up so staff can scan the code.',
      howItWorks: 'How it works',
      /** Under `howItWorks`, in this order. */
      howItWorksSteps: {
        order: 'Order as usual.',
        show: 'Show this code or QR to your server before you pay.',
        takeOff: 'Staff scan it or type the code, and the reward comes off your bill.',
      },
      savedOffline: 'Saved on this phone, so it works without internet.',
      loadFailed: "We couldn't load your rewards. Pull down to try again.",
      updatedAt: 'Updated {time}',
    },
    /** The Scan tab: the camera, and what it says while it opens a menu. */
    scan: {
      hint: 'Point at the QR code on your table.',
      flashlightOn: 'Turn on flashlight',
      flashlightOff: 'Turn off flashlight',
      enterCode: 'Enter restaurant code',
      opening: 'Opening the menu...',
      notAbar: "This isn't an Abar code. Look for the Abar QR code on your table.",
      permissionTitle: 'Scan the QR code on your table',
      allowCamera: 'Allow camera',
      deniedTitle: 'The camera is off for Abar',
      deniedBody: 'Turn it on in Settings, or enter the code printed under the QR code.',
      noCamera:
        "We can't use this phone's camera. Enter the code printed under the QR code instead.",
    },
    /** Typing the code printed under a table's QR code (`fields.code` labels the field). */
    enterCode: {
      title: 'Enter restaurant code',
      hint: "It's printed under the QR code on your table.",
      submit: 'Open the menu',
      invalid: "That code didn't work. Check the letters or ask your server.",
    },
    /** A restaurant's page and menu. */
    restaurant: {
      dineIn: 'Dine-in',
      openUntil: 'Open until {time}',
      closedNow: 'Closed now',
      opensAt: 'Opens at {time}',
      opensOn: 'Opens {day} at {time}',
      table: 'Table {table}',
      share: 'Share',
      shareMessage: "Here's the menu at {restaurant}: {url}",
      servedBetween: 'Served {start} to {end}',
      notServedNow: 'Not served right now',
      soldOut: 'Sold out',
      unavailable: 'Not available',
      priceFrom: 'From {price}',
      noResults: 'Nothing on the menu matches "{query}".',
      noResultsHint: 'Try another word, or ask your server.',
      menuEmpty: "The menu isn't ready yet. Ask your server what's good today.",
      loadError: "We couldn't load the menu. Check your connection and try again.",
      savedMenu: "You're offline. This is the menu from your last visit.",
      notFoundTitle: "We couldn't find this restaurant",
      notFoundBody: 'The link may be old. Scan the QR code on your table again.',
      paused: "{restaurant} isn't taking orders through Abar right now.",
      orderElsewhere: 'Order on their website',
      addedToOrder: 'Added to your order',
      cartOtherRestaurantTitle: 'Start a new order?',
      cartOtherRestaurantBody: 'Your order at {restaurant} will be cleared.',
      cartOtherRestaurantConfirm: 'Start new order',
    },
    /** The item sheet: variants, modifier groups and the add button. */
    item: {
      addToOrder: 'Add to order · {price}',
      /** The same button when changing a dish already in the order. */
      updateOrder: 'Update order · {price}',
      required: 'Required',
      chooseOne: 'Choose 1',
      chooseRange: 'Choose {min} to {max}',
      chooseUpTo: {
        one: 'Choose up to {count}',
        other: 'Choose up to {count}',
      },
      chooseAtLeast: {
        one: 'Choose at least {count}',
        other: 'Choose at least {count}',
      },
      includedFree: {
        one: '{count} free choice',
        other: '{count} free choices',
      },
      calories: '{count} Cal',
      optionPrice: '+{price}',
      optionUnavailable: 'Not available',
      variantsTitle: 'Choose one',
    },
    /** The Home tab: the diner's restaurants. */
    home: {
      greetingMorning: 'Good morning',
      greetingAfternoon: 'Good afternoon',
      greetingEvening: 'Good evening',
      hiName: 'Hi, {name}',
      myRestaurants: 'My restaurants',
      visitAgain: 'Visit again',
      visits: {
        one: '{count} visit',
        other: '{count} visits',
      },
      lastVisit: 'Last visit {date}',
      emptyTitle: 'Scan your table to start',
      emptyBody: "Scan a table's QR code to see the menu and start earning rewards.",
      scanCta: 'Scan a QR code',
      nearbyTitle: 'Nearby',
      nearbyBody: 'Abar restaurants near you will show here soon.',
      loadError: "We couldn't load your restaurants. Pull down to try again.",
    },
  },
} as const;
