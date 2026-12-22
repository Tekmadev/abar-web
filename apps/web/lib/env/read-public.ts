import type { PublicEnv } from './schema';

/**
 * Reads the public variables without zod, so the validator never ships to diners' phones
 * (the diner JavaScript budget is 170 KB gzipped). next.config.ts checks the same variables
 * with `publicEnvSchema` when the app builds or starts, so a bad value fails there first.
 * For any value that passes the schema, this returns exactly what the schema returns
 * (checked by a property test in read-public.test.ts).
 */
export type PublicEnvSource = Partial<Record<keyof PublicEnv, string | undefined>>;

const VERCEL_ENVS = ['production', 'preview', 'development'] as const;

function present(value: string | undefined): string | undefined {
  return value === undefined || value.trim() === '' ? undefined : value;
}

export function readPublicEnv(source: PublicEnvSource): PublicEnv {
  const vercelEnv = present(source.NEXT_PUBLIC_VERCEL_ENV);
  return {
    NEXT_PUBLIC_ROOT_DOMAIN:
      present(source.NEXT_PUBLIC_ROOT_DOMAIN)?.trim().toLowerCase() ?? 'abar.food',
    NEXT_PUBLIC_VERCEL_ENV: VERCEL_ENVS.find((name) => name === vercelEnv),
    NEXT_PUBLIC_SENTRY_DSN: present(source.NEXT_PUBLIC_SENTRY_DSN),
    NEXT_PUBLIC_POSTHOG_KEY: present(source.NEXT_PUBLIC_POSTHOG_KEY)?.trim(),
    NEXT_PUBLIC_POSTHOG_HOST:
      present(source.NEXT_PUBLIC_POSTHOG_HOST) ?? 'https://us.i.posthog.com',
    NEXT_PUBLIC_SUPABASE_URL: present(source.NEXT_PUBLIC_SUPABASE_URL),
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: present(
      source.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    )?.trim(),
    NEXT_PUBLIC_TURNSTILE_SITE_KEY: present(source.NEXT_PUBLIC_TURNSTILE_SITE_KEY)?.trim(),
  };
}
