import { type BusinessDetailField } from '@tekmadev/abar-shared/business';

import type { PublicEnv, ServerEnv } from './schema';

/**
 * A hosted project's own host, `<project ref>.supabase.co`. The form sends the secret key there,
 * so the build refuses any other host. A custom domain for the project would need this changed.
 */
const SUPABASE_PROJECT_HOST = /^[a-z0-9]+\.supabase\.co$/;

export interface LeadFormCheckInput {
  server: Pick<
    ServerEnv,
    | 'ABAR_LEAD_FORM'
    | 'SUPABASE_SECRET_KEY'
    | 'ABAR_LEAD_IP_SECRET'
    | 'CRON_SECRET'
    | 'RESEND_API_KEY'
    | 'ABAR_LEAD_NOTIFY_EMAIL'
    | 'ABAR_EMAIL_FROM'
  >;
  public: Pick<PublicEnv, 'NEXT_PUBLIC_SUPABASE_URL'>;
  /** From `missingBusinessDetails()` in the shared package. */
  missingDetails: readonly BusinessDetailField[];
}

/**
 * True for a project URL exactly as the Supabase dashboard shows it: https, the project's own
 * host, and nothing after it (no port, path, query or sign-in details). The lead store adds the
 * API path itself, so a pasted API or dashboard address would send leads to the wrong place.
 */
function isSupabaseProjectUrl(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  return (
    url.protocol === 'https:' &&
    SUPABASE_PROJECT_HOST.test(url.hostname) &&
    url.port === '' &&
    url.username === '' &&
    url.password === '' &&
    url.pathname === '/' &&
    url.search === '' &&
    url.hash === ''
  );
}

/**
 * What stops the lead form from running, when it is switched on. Empty when it is off, so a
 * build without the form never needs any of these values.
 */
export function leadFormProblems({
  server,
  public: publicVars,
  missingDetails,
}: LeadFormCheckInput): string[] {
  if (!server.ABAR_LEAD_FORM) return [];
  const problems: string[] = [];

  const url = publicVars.NEXT_PUBLIC_SUPABASE_URL;
  if (url === undefined) {
    problems.push(
      'NEXT_PUBLIC_SUPABASE_URL is not set. Use the URL of the Supabase project that stores leads, https://<project ref>.supabase.co.',
    );
  } else if (!isSupabaseProjectUrl(url)) {
    problems.push(
      'NEXT_PUBLIC_SUPABASE_URL is not a Supabase project URL. Use https://<project ref>.supabase.co with nothing after it: the form sends the secret key there.',
    );
  }
  if (server.SUPABASE_SECRET_KEY === undefined) {
    problems.push(
      'SUPABASE_SECRET_KEY is not set. Use a secret key (sb_secret_...) of that project, made for the form.',
    );
  }
  if (server.ABAR_LEAD_IP_SECRET === undefined) {
    problems.push('ABAR_LEAD_IP_SECRET is not set. Use at least 32 random characters.');
  }
  if (server.CRON_SECRET === undefined) {
    problems.push(
      'CRON_SECRET is not set. Use at least 32 random letters and digits (openssl rand -hex 32): Vercel sends it to the daily keep-alive job that stops a free Supabase project from pausing.',
    );
  }

  // Email is optional: with no Resend settings the form stores leads and sends nothing.
  const hasKey = server.RESEND_API_KEY !== undefined;
  const hasFrom = server.ABAR_EMAIL_FROM !== undefined;
  if (hasKey !== hasFrom) {
    problems.push(
      'RESEND_API_KEY and ABAR_EMAIL_FROM go together. Set both to email each new restaurant a confirmation, or neither.',
    );
  }
  if (server.ABAR_LEAD_NOTIFY_EMAIL !== undefined && !(hasKey && hasFrom)) {
    problems.push(
      'ABAR_LEAD_NOTIFY_EMAIL needs RESEND_API_KEY and ABAR_EMAIL_FROM: the email to the Abar team about each lead is sent through Resend.',
    );
  }

  if (missingDetails.length > 0) {
    problems.push(
      `Business details are missing in packages/shared/src/business.ts: ${missingDetails.join(', ')}.`,
    );
  }
  return problems;
}

/** Stops the build (next.config.ts) with one readable message listing every problem. */
export function assertLeadFormReady(input: LeadFormCheckInput): void {
  const problems = leadFormProblems(input);
  if (problems.length === 0) return;
  throw new Error(
    [
      'The restaurant lead form is switched on (ABAR_LEAD_FORM) but is not ready:',
      ...problems.map((problem) => `  - ${problem}`),
      'Fix these, or switch the form off with ABAR_LEAD_FORM=0. See docs/RUNBOOK.md, "Restaurant lead form".',
    ].join('\n'),
  );
}
