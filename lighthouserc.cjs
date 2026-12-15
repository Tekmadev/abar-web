// Lighthouse CI on diner pages and the opening-soon page abar.food shows before launch
// (build plan section 13, Performance row):
// LCP under 2.5 s on a simulated mid-range phone, and under 170 KB of gzipped JavaScript.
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

const port = process.env.LHCI_PORT ?? '3200';
const base = `http://localhost:${port}`;

/** @type {import('@lhci/utils/src/lighthouserc').LighthouseRc} */
module.exports = {
  ci: {
    collect: {
      startServerCommand: `node apps/web/e2e/supabase-mock.ts & pnpm --filter @abar/web exec next start --port ${port}`,
      startServerReadyPattern: 'Ready',
      startServerReadyTimeout: 60000,
      url: [`${base}/r/bella-casa`, `${base}/`, `${base}/opening-soon`, `${base}/dev/opening-soon`],
      numberOfRuns: 3,
      settings: {
        // Lighthouse's default mobile profile: Moto G Power class phone on slow 4G.
        formFactor: 'mobile',
        throttlingMethod: 'simulate',
        chromeFlags: '--no-sandbox --headless=new',
      },
    },
    assert: {
      assertions: {
        'categories:performance': ['error', { minScore: 0.9 }],
        'categories:accessibility': ['error', { minScore: 1 }],
        'categories:best-practices': ['error', { minScore: 0.9 }],
        'largest-contentful-paint': ['error', { maxNumericValue: 2500 }],
        'cumulative-layout-shift': ['error', { maxNumericValue: 0.1 }],
        'total-blocking-time': ['warn', { maxNumericValue: 200 }],
        // Transfer size of all scripts, which next start serves gzipped: 170 KB.
        'resource-summary:script:size': ['error', { maxNumericValue: 170 * 1024 }],
      },
    },
    upload: {
      // Reports stay on the runner and are uploaded as a workflow artifact, never to public storage.
      target: 'filesystem',
      outputDir: './.lighthouseci/reports',
    },
  },
};
