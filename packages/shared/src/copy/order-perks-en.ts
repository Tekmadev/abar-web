/**
 * The words about what an order gives its guest: the restaurant's welcome gift, which comes with a
 * first order, and points (`get_my_order_perks`, `claim_order_perks`). On the restaurant's menu, on
 * the order's page, and on the sign-up behind it. The website reads them on the server only, with
 * `tOrderPerks()` and `tOrderPerksPlural()`, so they never reach a page's scripts (see
 * `staff-en.ts` for why that matters). `{points}` is the count as people write it ("1,245").
 */
export const orderPerksEn = {
  gift: {
    /** What it is, over its name. */
    badge: 'Welcome gift',
    /** On the menu, before the guest orders. `nextVisit` is the line under the gift's name. */
    menu: 'Your first order comes with a gift',
    nextVisit: 'Yours on your next visit',
    /** On the menu of a restaurant that takes no orders through Abar: a first bill brings the gift. */
    menuNoOrders: 'Your first visit comes with a gift',
    noOrdersBody:
      'Show your code in the Abar app when you pay. The gift is yours on your next visit.',
    /** How long the reward lasts once the guest has it, among its conditions. */
    validFor: {
      one: 'Good for {count} day',
      other: 'Good for {count} days',
    },
    /** The bar on the menu that opens a gift the guest has. */
    menuBar: 'Your welcome gift: {gift}',
    /** On the order's page. `offered`: not the guest's yet, they have to sign up. */
    offered: 'Your first order comes with a gift',
    offeredBody: 'Sign up, and use it on your next visit.',
    /** For a guest who has an account by now: one tap. */
    signedUpBody: 'Add it to your account, and use it on your next visit.',
    /** For a guest whose account has no email yet. */
    emailBody: 'Add your email to get it, and use it on your next visit.',
    /** The guest has all it takes; the kitchen has not accepted the order yet. */
    coming: 'Your gift is on its way',
    comingBody: "It's yours once the kitchen accepts your order.",
    given: 'Your gift is ready',
    givenBody: 'Use it on your next visit.',
    open: 'See my gift',
    /** After signing in to an account whose number had this restaurant's gift before. */
    before: 'You already got the welcome gift here',
  },
  points: {
    /** Nobody's yet: the guest ordered without an account. */
    offered: {
      title: { one: '{points} point for this order', other: '{points} points for this order' },
      body: 'Sign up to get them.',
      signedUpBody: "They're yours. Add them to your account.",
    },
    coming: {
      title: { one: '{points} point is on the way', other: '{points} points are on the way' },
      body: 'You get them when your order is served.',
    },
    given: {
      title: { one: 'You got {points} point', other: 'You got {points} points' },
      body: "They're on your Abar account.",
    },
    /** Staff typed the bill for this visit first, and it gave the points for the order too. */
    billed: {
      title: 'You already got these points',
      body: 'They came with your bill.',
    },
  },
  /** The buttons, on the order's page and at the end of sign-up. */
  getGift: 'Get my gift',
  getPoints: 'Get my points',
  addPoints: 'Add my points',
  failed: "We couldn't add this to your account. Try again.",
  /** The sign-up behind the order's page. */
  signUp: {
    metaTitle: 'Sign up',
    title: 'Sign up to get it',
    body: 'We keep it on your Abar account.',
    /** After Google, which gives a name and an email but no number. The field says why we text. */
    phoneBody: 'It goes on your Abar account.',
    /** Under it, the name and email the account gets: "From Google: Sam, sam@example.com". */
    fromGoogle: 'From Google: {details}',
    /** For a guest whose account only lacks an email. */
    emailTitle: 'Add your email',
    emailBody: 'It goes on your Abar account.',
    numberHasAccount:
      'This number already has an Abar account. Go back to your order and sign in with the number.',
  },
} as const;
