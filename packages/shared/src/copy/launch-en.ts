/**
 * The words of the page abar.food shows before launch (`/opening-soon`), apart from the sign-up
 * form's (`en.leads`). They are read on the server only, with `tLaunch()`, so they never reach a
 * page's scripts (see `staff-en.ts` for why that matters).
 *
 * The page is told with pictures (Shajeed, 2026-12-20): a title and a line each, no more.
 */
export const launchEn = {
  /** The page's title in search results and shared links, after "Abar". */
  metaTitle: 'Restaurant ordering and rewards in Canada',
  /** The lines under it there: first what Abar is, for people who have never heard of it. */
  metaDescription:
    'Abar is a new way to order and earn rewards at restaurants in Canada. Scan the code on your table, order, and come back for a gift. Opening soon.',
  badge: 'Opening soon',
  title: 'Your next visit comes with a gift',
  body: 'Scan the code on your table, order, and come back for your gift.',
  /** The opening's one button, to the form for restaurants. */
  ownerAction: 'Bring Abar to your restaurant',
  /** What guests get. */
  gift: {
    title: 'Dessert tastes better on the house',
    body: 'Every bill earns points too. All your places, in one app.',
    /** The ticket among the pictures: an example, so it names no restaurant. */
    ticket: {
      place: 'Your favourite spot',
      title: 'Free tiramisu',
      when: 'On your next visit',
      show: 'Show this to your server',
    },
  },
  restaurants: {
    title: 'Turn first visits into regulars',
    body: 'A gift brings guests back. Points and birthday treats keep them coming.',
  },
  /**
   * What Abar is, for people who want to know more, and for the search engines and AI assistants
   * that quote it. Only what Abar does today: a wrong line here is repeated elsewhere.
   */
  about: {
    title: 'What is Abar?',
    body: 'Abar is a new way to order and earn rewards at restaurants in Canada, on the web and in an app.',
    questions: {
      how: {
        question: 'How does it work?',
        answer:
          "Scan the code on your table, pick your food and order from your phone. You don't need the app.",
      },
      back: {
        question: 'What do I get for coming back?',
        answer:
          'Your first order brings a gift for your next visit, and every bill earns points you can spend on rewards.',
      },
      restaurant: {
        question: 'What does a restaurant get?',
        answer:
          'An online menu, a code for every table, a screen for orders, and gifts, points and birthday treats that bring guests back.',
      },
      when: {
        question: 'When does Abar open?',
        answer: 'Soon, starting with restaurants in Canada.',
      },
    },
  },
  /** What each picture shows, for people who do not see it. */
  pictures: {
    table: 'A round red table seen from above, full of food, with yellow stools and one red one.',
    scan: 'Two friends at a restaurant table smile at a phone held over a small red card.',
    dessert: 'A server sets down a tiramisu, and a guest already reaches in with a spoon.',
    owner: 'A restaurant owner laughs with two guests while serving their food.',
  },
  signoff: 'See you again soon.',
} as const;
