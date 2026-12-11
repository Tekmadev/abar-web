import { withSentryConfig } from '@sentry/nextjs/config';
import type { NextConfig } from 'next';

import { parseEnv, publicEnvSchema, serverEnvSchema } from './lib/env/schema';

// Stop the build (or dev server) on a bad environment variable, before any page can use it.
parseEnv(publicEnvSchema, process.env, 'public');
parseEnv(serverEnvSchema, process.env, 'server');

const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()',
  },
];

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  reactStrictMode: true,
  poweredByHeader: false,
  experimental: {
    // Keep diner pages small: import only the Radix primitives a page uses.
    optimizePackageImports: ['radix-ui'],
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
    return [{ source: '/:path*', headers: securityHeaders }];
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
});
