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
  },
  order: {
    status: {
      received: 'Received',
      preparing: 'Preparing',
      ready: 'Ready',
      served: 'Served',
      cancelled: 'Cancelled',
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
  cart: {
    viewOrder: 'View order',
    itemCount: { one: '{count} item', other: '{count} items' },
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
  code: {
    yours: 'Your code',
    tellServer: 'Or tell your server',
    copy: 'Copy code',
    copied: 'Copied',
  },
  qr: {
    label: 'QR code for {label}',
  },
  chat: {
    thinking: 'Checking the menu...',
    you: 'You',
    assistant: 'Abar',
  },
  reward: {
    ready: 'Ready',
    stamps: '{count} of {total} stamps collected',
  },
  /** The page abar.food shows before launch. */
  launch: {
    metaTitle: 'Opening soon',
    badge: 'Opening soon',
    title: "We're setting the table",
    body: "Abar helps restaurants welcome first-time guests and bring them back again. We're adding the finishing touches.",
    forRestaurants:
      'Run a restaurant? Abar will give your guests a welcome gift, a menu they can ask questions, and a reason to come back.',
    signoff: 'See you again soon.',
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
  },
} as const;
