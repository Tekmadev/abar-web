import { z } from 'zod';

/** Empty strings (common in CI and dashboards) count as "not set", so defaults still apply. */
function blankToUndefined(value: unknown): unknown {
  return typeof value === 'string' && value.trim() === '' ? undefined : value;
}

const httpUrl = z.url({ protocol: /^https?$/ });
const optionalString = z.preprocess(blankToUndefined, z.string().trim().optional());
const optionalUrl = z.preprocess(blankToUndefined, httpUrl.optional());

/** Hostname only: no scheme, no port, no path. */
const hostname = z
  .string()
  .trim()
  .toLowerCase()
  .regex(
    /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/,
    'Must be a bare domain name',
  );

/**
 * Variables that are safe to ship to the browser. Only publishable values belong here:
 * this repo is public and these end up in client bundles.
 */
export const publicEnvSchema = z.object({
  NEXT_PUBLIC_ROOT_DOMAIN: z.preprocess(blankToUndefined, hostname.default('abar.food')),
  NEXT_PUBLIC_VERCEL_ENV: z.preprocess(
    blankToUndefined,
    z.enum(['production', 'preview', 'development']).optional(),
  ),
  NEXT_PUBLIC_SENTRY_DSN: optionalUrl,
  NEXT_PUBLIC_POSTHOG_KEY: optionalString,
  NEXT_PUBLIC_POSTHOG_HOST: z.preprocess(
    blankToUndefined,
    httpUrl.default('https://us.i.posthog.com'),
  ),
  NEXT_PUBLIC_SUPABASE_URL: optionalUrl,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: optionalString,
});

export type PublicEnv = z.infer<typeof publicEnvSchema>;

/** Server-only variables. Never import the module that reads these from client code. */
export const serverEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  VERCEL_ENV: z.preprocess(
    blankToUndefined,
    z.enum(['production', 'preview', 'development']).optional(),
  ),
  ABAR_ENABLE_DEV_PAGES: z.preprocess(
    blankToUndefined,
    z
      .enum(['0', '1', 'true', 'false'])
      .optional()
      .transform((value) => value === '1' || value === 'true'),
  ),
  /**
   * The opening-soon page on the public site. Unset: on in Vercel production only.
   * `0` turns it off at launch; `1` turns it on anywhere (useful to preview it locally).
   */
  ABAR_PRELAUNCH: z.preprocess(
    blankToUndefined,
    z
      .enum(['0', '1', 'true', 'false'])
      .optional()
      .transform((value) => (value === undefined ? undefined : value === '1' || value === 'true')),
  ),
  SENTRY_DSN: optionalUrl,
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

/** Parses `source` and throws one readable error listing every bad variable. */
export function parseEnv<T extends z.ZodType>(
  schema: T,
  source: Record<string, unknown>,
  label: string,
): z.infer<T> {
  const result = schema.safeParse(source);
  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => `  ${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid ${label} environment variables:\n${problems}`);
  }
  return result.data;
}
