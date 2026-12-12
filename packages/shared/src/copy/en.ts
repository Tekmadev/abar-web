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
    /** The name in Bengali script. Mark it lang="bn" wherever it is shown. */
    nativeName: 'আবার',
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
  },
} as const;
