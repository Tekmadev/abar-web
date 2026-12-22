import { QrCode, Slug } from '@tekmadev/abar-shared/schemas';
import { z } from 'zod';

/** Empty strings (common in CI and dashboards) count as "not set", so defaults still apply. */
function blankToUndefined(value: unknown): unknown {
  return typeof value === 'string' && value.trim() === '' ? undefined : value;
}

const httpUrl = z.url({ protocol: /^https?$/ });
const optionalString = z.preprocess(blankToUndefined, z.string().trim().optional());
const optionalUrl = z.preprocess(blankToUndefined, httpUrl.optional());

/** An on/off switch: `1` or `true` is on; unset, blank, `0` or `false` is off. */
const flag = z.preprocess(
  blankToUndefined,
  z
    .enum(['0', '1', 'true', 'false'])
    .optional()
    .transform((value) => value === '1' || value === 'true'),
);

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
  /**
   * Site key of the Cloudflare Turnstile widget that checks for robots before a code is texted.
   * Goes with TURNSTILE_SECRET_KEY; both unset turns the check off (docs/RUNBOOK.md, "Check
   * against robots").
   */
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: optionalString,
});

export type PublicEnv = z.infer<typeof publicEnvSchema>;

/** Server-only variables. Never import the module that reads these from client code. */
export const serverEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  VERCEL_ENV: z.preprocess(
    blankToUndefined,
    z.enum(['production', 'preview', 'development']).optional(),
  ),
  ABAR_ENABLE_DEV_PAGES: flag,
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
  /**
   * Team access before launch (lib/access): the code the Abar team enters at /access to see the
   * whole site while the opening-soon page is up. Goes with ABAR_TEAM_ACCESS_SECRET; both unset
   * turns team access off. Compared exactly, after trimming spaces at either end. Any length: a
   * short password is the team's choice (Q52); the rate limit slows guessing, and the long secret
   * keeps the cookie from being forged.
   */
  ABAR_TEAM_ACCESS_CODE: z.preprocess(
    blankToUndefined,
    z.string().trim().max(200, 'Must be at most 200 characters').optional(),
  ),
  /**
   * At least 16 random characters (from a password generator: about 95 bits), never typed by
   * anyone. Signs the team access cookie, so a short code cannot be used to forge one, and keys
   * the HMAC of IP addresses for its rate limit. Changing it (or the code) signs every device out.
   */
  ABAR_TEAM_ACCESS_SECRET: z.preprocess(
    blankToUndefined,
    z.string().min(16, 'Must be at least 16 characters').optional(),
  ),
  /**
   * The restaurant the team tests with, by its slug (`bella-casa` in `abar.food/r/bella-casa`):
   * the /access page links to its page and welcome gift while team access is on. Optional. A
   * setting rather than code, so no real restaurant's name sits in this public repo.
   */
  ABAR_TEAM_RESTAURANT_SLUG: z.preprocess(
    blankToUndefined,
    z.string().trim().pipe(Slug).optional(),
  ),
  /**
   * One of that restaurant's table QR codes (`K7M3QP2A` in `abar.food/q/K7M3QP2A`, as printed
   * under the code; case, spaces and dashes do not matter): the /access page links to it, which
   * opens the menu with the table set, the way a diner's scan does. Optional, a setting for the
   * same reason as the slug.
   */
  ABAR_TEAM_TABLE_CODE: z.preprocess(
    blankToUndefined,
    z
      .string()
      .transform((code) => code.toUpperCase().replace(/[\s-]/g, ''))
      .pipe(QrCode)
      .optional(),
  ),
  SENTRY_DSN: optionalUrl,
  /** Vercel sets `VERCEL=1` on its builds and functions. Only then is `x-real-ip` trusted. */
  VERCEL: z.preprocess(
    blankToUndefined,
    z
      .string()
      .optional()
      .transform((value) => value !== undefined),
  ),
  /**
   * The restaurant pre-sign-up form on the opening-soon page. Off unless `1` or `true`.
   * Turning it on needs the variables below and the business details (lib/env/lead-form.ts).
   */
  ABAR_LEAD_FORM: flag,
  /**
   * Publishes /privacy and /terms on the public site whether or not the lead form is on. Off
   * unless `1` or `true`. Set at go-live and never removed: once leads exist, the privacy notice
   * and the terms they accepted stay published, even while the form is off (lib/legal/page-view.ts).
   */
  ABAR_LEGAL_PAGES: flag,
  /**
   * "Continue with Google" when claiming a welcome gift. Off unless `1` or `true`. Turn it on only
   * once Google is set up in Supabase Auth and the site's `/auth/callback` is in its redirect URLs
   * (docs/RUNBOOK.md, "Diner sign-up on the web").
   */
  ABAR_GOOGLE_SIGN_IN: flag,
  /**
   * Passes the diner's IP address to Supabase Auth when the web asks for or checks a texted
   * code, so Supabase's limits count each diner, not the web server. Off unless `1` or `true`.
   * Needs SUPABASE_SECRET_KEY (Supabase only takes the address with a secret key) and IP
   * forwarding turned on in the Supabase dashboard (docs/RUNBOOK.md, "Diner sign-up on the web").
   */
  ABAR_AUTH_FORWARD_IP: flag,
  /**
   * Secret key of the Cloudflare Turnstile widget (lib/auth/robot-check.ts). Server only. Needs
   * NEXT_PUBLIC_TURNSTILE_SITE_KEY, and SUPABASE_SECRET_KEY: once Supabase checks for robots too,
   * it lets the site's own server through by that key, since the site has checked already.
   */
  TURNSTILE_SECRET_KEY: optionalString,
  /** The browser tests' stand-in for Cloudflare. Only an address on this computer is accepted. */
  ABAR_TURNSTILE_VERIFY_URL: z.preprocess(
    blankToUndefined,
    z
      .string()
      .regex(/^http:\/\/127\.0\.0\.1:\d+\//, 'Must be an address on this computer (127.0.0.1)')
      .optional(),
  ),
  /**
   * "Ask about the menu" on a restaurant's page (lib/chat). Off unless `1` or `true`. Turn it on
   * only once the `menu-chat` Edge Function is deployed and has its Claude API key
   * (docs/RUNBOOK.md, "Menu chat"). On Vercel it needs SUPABASE_SECRET_KEY and CRON_SECRET
   * (lib/env/menu-chat.ts).
   */
  ABAR_MENU_CHAT: flag,
  /**
   * Reading an owner's menu from a PDF, photos or a spreadsheet (lib/menu-import). Off unless `1`
   * or `true`. On Vercel it needs ANTHROPIC_API_KEY, SUPABASE_SECRET_KEY and CRON_SECRET
   * (lib/env/menu-import.ts).
   */
  ABAR_MENU_IMPORT: flag,
  /**
   * Claude API key for reading menus, with a spending limit of its own (docs/RUNBOOK.md, "Menu
   * import"). Server only. The menu chat has another key, in its Edge Function.
   */
  ANTHROPIC_API_KEY: z.preprocess(
    blankToUndefined,
    z
      .string()
      .trim()
      .startsWith('sk-ant-', 'Must be a Claude API key (it starts with sk-ant-)')
      .optional(),
  ),
  /** Supabase secret key (`sb_secret_...`) of the project that stores leads. Server only. */
  SUPABASE_SECRET_KEY: z.preprocess(
    blankToUndefined,
    z
      .string()
      .trim()
      .startsWith('sb_secret_', 'Must be a Supabase secret key (it starts with sb_secret_)')
      .optional(),
  ),
  /** Key for the HMAC of visitors' IP addresses (the lead form's rate limit). */
  ABAR_LEAD_IP_SECRET: z.preprocess(
    blankToUndefined,
    z.string().min(32, 'Must be at least 32 characters').optional(),
  ),
  /**
   * Vercel sends it as `Authorization: Bearer <CRON_SECRET>` when it calls the daily keep-alive
   * cron job (app/api/cron/keep-alive). Not trimmed: Vercel sends the value exactly as stored, so
   * a pasted space or line break is refused here instead of failing every call with a 401.
   */
  CRON_SECRET: z.preprocess(
    blankToUndefined,
    z
      .string()
      .min(32, 'Must be at least 32 characters')
      .regex(
        /^[A-Za-z0-9._~+/-]+=*$/,
        'Use only letters, digits and - . _ ~ + / (no spaces or line breaks)',
      )
      .optional(),
  ),
  /**
   * Resend API key (sending access, abar.food only) for the lead form's emails: the confirmation
   * each new restaurant gets, and the optional email to the Abar team. Optional: without it the
   * form sends no email.
   */
  RESEND_API_KEY: z.preprocess(
    blankToUndefined,
    z.string().trim().startsWith('re_', 'Must be a Resend API key (it starts with re_)').optional(),
  ),
  /** Optional: where the Abar team gets an email about each new lead (needs Resend set up). */
  ABAR_LEAD_NOTIFY_EMAIL: z.preprocess(blankToUndefined, z.email().optional()),
  /** Sender of Abar's emails, `Name <address>` or an address, on a domain verified in Resend. */
  ABAR_EMAIL_FROM: z.preprocess(
    blankToUndefined,
    z
      .string()
      .trim()
      .regex(
        /^(?:[^<>@\n]+ <[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+>|[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+)$/,
        'Must be an email address or Name <address>',
      )
      .optional(),
  ),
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
