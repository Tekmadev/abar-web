import { withSentryConfig } from '@sentry/nextjs/config';
import { missingBusinessDetails } from '@tekmadev/abar-shared/business';
import type { NextConfig } from 'next';

import { assertAuthReady } from './lib/env/auth';
import { assertLeadFormReady } from './lib/env/lead-form';
import { assertLegalPagesReady } from './lib/env/legal-pages';
import { assertMenuChatReady } from './lib/env/menu-chat';
import { assertMenuImportReady } from './lib/env/menu-import';
import { parseEnv, publicEnvSchema, serverEnvSchema } from './lib/env/schema';
import { assertTeamAccessReady } from './lib/env/team-access';
import { contentSecurityPolicy } from './lib/security/content-security-policy';

// Stop the build (or dev server) on a bad environment variable, before any page can use it,
// on a lead form or legal pages switched on without everything they need, and on team access
// half set up.
const buildServerEnv = parseEnv(serverEnvSchema, process.env, 'server');
const buildPublicEnv = parseEnv(publicEnvSchema, process.env, 'public');
assertLeadFormReady({
  public: buildPublicEnv,
  server: buildServerEnv,
  missingDetails: missingBusinessDetails(),
});
assertLegalPagesReady({ server: buildServerEnv, missingDetails: missingBusinessDetails() });
assertTeamAccessReady({ server: buildServerEnv });
assertAuthReady(buildServerEnv, buildPublicEnv.NEXT_PUBLIC_TURNSTILE_SITE_KEY);
assertMenuChatReady(buildServerEnv);
assertMenuImportReady(buildServerEnv);

const policyHeader = {
  key: 'Content-Security-Policy',
  value: contentSecurityPolicy({
    supabaseUrl: buildPublicEnv.NEXT_PUBLIC_SUPABASE_URL,
    posthogKey: buildPublicEnv.NEXT_PUBLIC_POSTHOG_KEY,
    posthogHost: buildPublicEnv.NEXT_PUBLIC_POSTHOG_HOST,
    sentryDsn: buildPublicEnv.NEXT_PUBLIC_SENTRY_DSN,
    robotCheck: buildPublicEnv.NEXT_PUBLIC_TURNSTILE_SITE_KEY !== undefined,
    development: buildServerEnv.NODE_ENV === 'development',
    preview: buildServerEnv.VERCEL_ENV === 'preview',
  }),
};

const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
];

/** No page may ask for these, except the camera on the Orders screen, which scans rewards. */
const permissionsPolicy = (camera: '()' | '(self)') => ({
  key: 'Permissions-Policy',
  value: `camera=${camera}, microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()`,
});

const nextConfig: NextConfig = {
  // The year in the copyright line (lib/legal/copyright.ts). Prerendered pages may not read
  // the clock, so the build fixes it, and the next deploy moves it on.
  env: { ABAR_BUILD_YEAR: String(new Date().getFullYear()) },
  cacheComponents: true,
  partialPrefetching: true,
  reactStrictMode: true,
  poweredByHeader: false,
  // The typeface of the printed table cards is read from disk (lib/print/table-pdf.ts).
  outputFileTracingIncludes: { '/dashboard/codes/print': ['./assets/fonts/*.ttf'] },
  experimental: {
    // Keep diner pages small: import only the Radix primitives a page uses.
    optimizePackageImports: ['radix-ui'],
    // Never copy the words of the site (`en`, 25 KB) into two files of one page to save a request:
    // diner pages have a script budget (Lighthouse CI). The default, 80 KB, did.
    turbopackChunking: { maxMergeChunkSize: 15_000 },
  },
  turbopack: {
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
  async headers() {
    const camera = [permissionsPolicy('(self)')];
    return [
      { source: '/:path*', headers: [...securityHeaders, permissionsPolicy('()')] },
      // Not on the build's own files: a policy is read from the page, and on every script it would
      // cost a guest's page 5 KB of its budget.
      { source: '/((?!_next/static/).*)', headers: [policyHeader] },
      // The whole area, not only /redeem: moving from the orders to it loads no new document,
      // and a document keeps the policy it came with. The last match wins.
      { source: '/orders/:path*', headers: camera },
      { source: '/:path*', has: [{ type: 'host', value: 'orders\\..+' }], headers: camera },
    ];
  },
};

// Sentry only uploads source maps when SENTRY_AUTH_TOKEN, SENTRY_ORG and SENTRY_PROJECT are set
// (Vercel and CI). Without them the build runs normally and nothing is sent anywhere.
export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  silent: !process.env.CI,
  telemetry: false,
  // Upload only when a token is set, and never leave client source maps on the public site.
  sourcemaps: { upload: Boolean(process.env.SENTRY_AUTH_TOKEN), delete: true },
  bundleSizeOptimizations: {
    excludeDebugStatements: true,
    excludeReplayIframe: true,
    excludeReplayShadowDom: true,
    excludeReplayWorker: true,
  },
  // Sentry puts a list of the site's pages on every page, to name `/r/bella-casa` as `/r/:slug`.
  // One without an id in its address has the same name without the list, unless it looks like one.
  routeManifestInjection: {
    exclude: (route) => !route.includes(':') && route !== '/dashboard/menu/import',
  },
});
