import { defineConfig, devices } from '@playwright/test';

import { E2E_TEAM_ACCESS, PRELAUNCH_PORT } from './e2e/prelaunch-server';

// End-to-end tests run against a production build (`pnpm build` first). Build with
// ABAR_ENABLE_DEV_PAGES=1 so the dev pages (/dev/components, /dev/opening-soon) exist; CI does
// this in the e2e job. The server below gets the flag too: pages rendered on request, such as
// /dev/opening-soon after its form is sent without JavaScript, check it again. A second server
// runs the same build as abar.food before launch, with team access (e2e/prelaunch-server.ts).
const port = Number(process.env.PLAYWRIGHT_PORT ?? '3100');
const externalBaseUrl = process.env.PLAYWRIGHT_BASE_URL;
const baseURL = externalBaseUrl ?? `http://localhost:${String(port)}`;
const isCI = Boolean(process.env.CI);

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
          command: `pnpm exec next start --port ${String(port)}`,
          env: { ABAR_ENABLE_DEV_PAGES: '1' },
          url: `${baseURL}/api/health`,
          reuseExistingServer: !isCI,
          timeout: 60_000,
        },
        {
          command: `pnpm exec next start --port ${String(PRELAUNCH_PORT)}`,
          env: {
            ABAR_ENABLE_DEV_PAGES: '1',
            ABAR_PRELAUNCH: '1',
            ABAR_TEAM_ACCESS_CODE: E2E_TEAM_ACCESS.code,
            ABAR_TEAM_ACCESS_SECRET: E2E_TEAM_ACCESS.secret,
          },
          url: `http://localhost:${String(PRELAUNCH_PORT)}/api/health`,
          reuseExistingServer: !isCI,
          timeout: 60_000,
        },
      ],
});
