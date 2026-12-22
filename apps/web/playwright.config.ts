import { defineConfig, devices } from '@playwright/test';

import { CLAUDE_MOCK_KEY } from './e2e/menu-import-mock';
import { E2E_TEAM_ACCESS, PRELAUNCH_PORT } from './e2e/prelaunch-server';
import {
  MOCK,
  SUPABASE_MOCK_KEY,
  SUPABASE_MOCK_SECRET_KEY,
  SUPABASE_MOCK_URL,
} from './e2e/supabase-mock';
import { TURNSTILE_MOCK } from './e2e/turnstile-mock';

// End-to-end tests run against a production build (`pnpm build` first). Build with
// ABAR_ENABLE_DEV_PAGES=1 so the dev pages (/dev/components, /dev/opening-soon) exist; CI does
// this in the e2e job. The server below gets the flag too: pages rendered on request, such as
// /dev/opening-soon after its form is sent without JavaScript, check it again. A second server
// runs the same build as abar.food before launch, with team access (e2e/prelaunch-server.ts).
// Restaurant pages read a stand-in for Supabase (e2e/supabase-mock.ts) with the seed's fictional
// restaurants: build with NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY set to
// its address and key, as CI does, and the check against robots on (e2e/turnstile-mock.ts).
const port = Number(process.env.PLAYWRIGHT_PORT ?? '3100');
const externalBaseUrl = process.env.PLAYWRIGHT_BASE_URL;
const baseURL = externalBaseUrl ?? `http://localhost:${String(port)}`;
const isCI = Boolean(process.env.CI);
const supabaseMockEnv = {
  NEXT_PUBLIC_SUPABASE_URL: SUPABASE_MOCK_URL,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: SUPABASE_MOCK_KEY,
};

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  reporter: isCI ? [['github'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  // Phones first: most diners are on a phone (design brief section 5.5).
  projects: [
    { name: 'phone-390-webkit', use: { ...devices['iPhone 13'] } },
    { name: 'phone-360-chromium', use: { ...devices['Galaxy S8'] } },
    {
      name: 'tablet-1024-webkit',
      use: { ...devices['Desktop Safari'], viewport: { width: 1024, height: 768 } },
    },
    {
      name: 'desktop-1280-chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } },
    },
  ],
  webServer: externalBaseUrl
    ? undefined
    : [
        {
          command: 'node e2e/supabase-mock.ts',
          url: `${SUPABASE_MOCK_URL}/health`,
          reuseExistingServer: !isCI,
          timeout: 10_000,
        },
        {
          command: `pnpm exec next start --port ${String(port)}`,
          // Google sign-in on: the stand-in plays Google too (MOCK.googleCookie).
          env: {
            ABAR_ENABLE_DEV_PAGES: '1',
            ABAR_GOOGLE_SIGN_IN: '1',
            ABAR_MENU_CHAT: '1',
            // Claude, who reads the menus of e2e/menu-import.spec.ts, is the stand-in too.
            ABAR_MENU_IMPORT: '1',
            ANTHROPIC_API_KEY: CLAUDE_MOCK_KEY,
            ANTHROPIC_BASE_URL: SUPABASE_MOCK_URL,
            ...supabaseMockEnv,
            // Logos are stored with it (e2e/setup.spec.ts), and codes and sessions asked for.
            SUPABASE_SECRET_KEY: SUPABASE_MOCK_SECRET_KEY,
            NEXT_PUBLIC_TURNSTILE_SITE_KEY: TURNSTILE_MOCK.siteKey,
            TURNSTILE_SECRET_KEY: TURNSTILE_MOCK.secretKey,
            ABAR_TURNSTILE_VERIFY_URL: `${SUPABASE_MOCK_URL}${TURNSTILE_MOCK.verifyPath}`,
          },
          url: `${baseURL}/api/health`,
          reuseExistingServer: !isCI,
          timeout: 60_000,
        },
        {
          command: `pnpm exec next start --port ${String(PRELAUNCH_PORT)}`,
          env: {
            ABAR_ENABLE_DEV_PAGES: '1',
            ...supabaseMockEnv,
            ABAR_PRELAUNCH: '1',
            ABAR_TEAM_ACCESS_CODE: E2E_TEAM_ACCESS.code,
            ABAR_TEAM_ACCESS_SECRET: E2E_TEAM_ACCESS.secret,
            ABAR_TEAM_RESTAURANT_SLUG: 'bella-casa',
            ABAR_TEAM_TABLE_CODE: MOCK.tableCode,
          },
          url: `http://localhost:${String(PRELAUNCH_PORT)}/api/health`,
          reuseExistingServer: !isCI,
          timeout: 60_000,
        },
      ],
});
