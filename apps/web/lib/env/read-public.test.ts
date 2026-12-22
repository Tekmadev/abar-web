/** @vitest-environment node */
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { readPublicEnv } from './read-public';
import { parseEnv, publicEnvSchema } from './schema';

const blank = fc.constantFrom(undefined, '', '   ');
const padded = (arb: fc.Arbitrary<string>) =>
  fc
    .tuple(fc.constantFrom('', ' ', '  '), arb, fc.constantFrom('', ' '))
    .map(([a, value, b]) => `${a}${value}${b}`);
const token = fc.stringMatching(/^[A-Za-z0-9_]{1,40}$/);
const url = fc.constantFrom(
  'https://us.i.posthog.com',
  'https://eu.i.posthog.com',
  'http://localhost:54321',
  'https://abc.supabase.co',
);
const domain = fc.constantFrom('abar.food', 'ABAR.food', 'staging.abar.food', 'example.test');

/** Any set of variables that passes the schema. */
const validSource = fc.record({
  NEXT_PUBLIC_ROOT_DOMAIN: fc.oneof(blank, padded(domain)),
  NEXT_PUBLIC_VERCEL_ENV: fc.oneof(blank, fc.constantFrom('production', 'preview', 'development')),
  NEXT_PUBLIC_SENTRY_DSN: fc.oneof(blank, fc.constant('https://key@o1.ingest.sentry.io/2')),
  NEXT_PUBLIC_POSTHOG_KEY: fc.oneof(blank, padded(token)),
  NEXT_PUBLIC_POSTHOG_HOST: fc.oneof(blank, url),
  NEXT_PUBLIC_SUPABASE_URL: fc.oneof(blank, url),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: fc.oneof(blank, padded(token)),
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: fc.oneof(blank, padded(token)),
});

describe('readPublicEnv', () => {
  it('returns what the schema returns for every valid input', () => {
    fc.assert(
      fc.property(validSource, (source) => {
        expect(readPublicEnv(source)).toEqual(parseEnv(publicEnvSchema, source, 'public'));
      }),
    );
  });

  it('applies defaults when nothing is set', () => {
    expect(readPublicEnv({})).toEqual({
      NEXT_PUBLIC_ROOT_DOMAIN: 'abar.food',
      NEXT_PUBLIC_VERCEL_ENV: undefined,
      NEXT_PUBLIC_SENTRY_DSN: undefined,
      NEXT_PUBLIC_POSTHOG_KEY: undefined,
      NEXT_PUBLIC_POSTHOG_HOST: 'https://us.i.posthog.com',
      NEXT_PUBLIC_SUPABASE_URL: undefined,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: undefined,
      NEXT_PUBLIC_TURNSTILE_SITE_KEY: undefined,
    });
  });

  it('ignores an unknown Vercel environment instead of passing it on', () => {
    expect(
      readPublicEnv({ NEXT_PUBLIC_VERCEL_ENV: 'staging' }).NEXT_PUBLIC_VERCEL_ENV,
    ).toBeUndefined();
  });
});
