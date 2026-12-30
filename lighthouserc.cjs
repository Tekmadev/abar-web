// Lighthouse CI on diner pages and the opening-soon page abar.food shows before launch
// (build plan section 13, Performance row):
// LCP under 2.5 s on a simulated mid-range phone, and under 170 KB of gzipped JavaScript.
// A restaurant's pages (/r/<slug>: menu, ordering, welcome gift sign-up) may load up to 200 KB:
// Next.js, React and the code every page carries already take about 160 KB, and these pages need
// more (Q57 and Q58, decided by Shajeed on 2026-12-15). Slimming them back toward 170 KB is part
// of the W10 performance pass.
// Runs against a local production build (`next build && next start`), not a Vercel preview,
// so results do not depend on preview protection or network noise.
// Build with ABAR_ENABLE_DEV_PAGES=1 (CI does): /dev/opening-soon is the opening-soon page with
// the restaurant lead form on, closed behind its "I'm interested" button, whose code loads
// while the page starts, so the budget also holds for the page as it will be once the form is
// switched on.
// /r/bella-casa reads a stand-in for Supabase with the seed's fictional restaurants
// (apps/web/e2e/supabase-mock.ts), started here with the site: build with
// NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:3199 and
// NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_e2e_mock, as CI does.
// A reward (/rewards/<id>) needs a signed-in diner, and signing up for a welcome gift
// (/r/<slug>/order/<id>/claim) the guest who placed the order; /dev/reward and /dev/claim are the
// same pages for a fictional reward and order, so their budgets are checked without either.

const port = process.env.LHCI_PORT ?? '3200';
const base = `http://localhost:${port}`;

/**
 * The checks every page must pass, with its script budget in KB.
 * @param {number} scriptBudgetKb
 */
function assertions(scriptBudgetKb) {
  return {
    'categories:performance': ['error', { minScore: 0.9 }],
    'categories:accessibility': ['error', { minScore: 1 }],
    'categories:best-practices': ['error', { minScore: 0.9 }],
    'largest-contentful-paint': ['error', { maxNumericValue: 2500 }],
    'cumulative-layout-shift': ['error', { maxNumericValue: 0.1 }],
    'total-blocking-time': ['warn', { maxNumericValue: 200 }],
    // Transfer size of all scripts, which next start serves gzipped.
    'resource-summary:script:size': ['error', { maxNumericValue: scriptBudgetKb * 1024 }],
  };
}

/** @type {import('@lhci/utils/src/lighthouserc').LighthouseRc} */
module.exports = {
  ci: {
    collect: {
      startServerCommand: `node apps/web/e2e/supabase-mock.ts & pnpm --filter @abar/web exec next start --port ${port}`,
      startServerReadyPattern: 'Ready',
      startServerReadyTimeout: 60000,
      url: [
        `${base}/r/bella-casa`,
        `${base}/dev/claim`,
        `${base}/dev/reward`,
        `${base}/`,
        `${base}/opening-soon`,
        `${base}/dev/opening-soon`,
        `${base}/delete-account`,
      ],
      numberOfRuns: 3,
      settings: {
        // Lighthouse's default mobile profile: Moto G Power class phone on slow 4G.
        formFactor: 'mobile',
        throttlingMethod: 'simulate',
        chromeFlags: '--no-sandbox --headless=new',
      },
    },
    assert: {
      assertMatrix: [
        // A restaurant's pages: its menu and ordering (Q57) and its welcome gift's sign-up
        // (Q58): 200 KB of scripts.
        { matchingUrlPattern: '/(r/[^/?#]+|dev/claim)', assertions: assertions(200) },
        // Every other page, a diner's reward included: 170 KB.
        { matchingUrlPattern: '^(?!.*/(r/[^/?#]+|dev/claim))', assertions: assertions(170) },
      ],
    },
    upload: {
      // Reports stay on the runner and are uploaded as a workflow artifact, never to public storage.
      target: 'filesystem',
      outputDir: './.lighthouseci/reports',
    },
  },
};
