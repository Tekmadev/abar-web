import 'server-only';

import type { LeadLocale } from '@tekmadev/abar-shared/constants';
import type { Database } from '@tekmadev/abar-shared/db';

import type { LeadAttribution } from './attribution';

/**
 * Where leads are stored: the production Supabase project, through the database functions
 * `submit_restaurant_lead`, `mark_restaurant_lead_notified` and `lead_keep_alive` (PostgREST
 * RPC with `fetch`, no client library). The secret key travels in the `apikey` header only: Supabase
 * rejects a secret key in `Authorization: Bearer`, because it is not a JWT
 * (supabase.com/docs/guides/getting-started/migrating-to-new-api-keys).
 *
 * The service role cannot read leads back (see the migration), so nothing here returns
 * personal data, and error messages carry only an HTTP status and a Postgres error code:
 * a PostgREST error body can quote the row it refused.
 *
 * A failure that means the database could not be reached (no answer, a timeout, or an HTTP 5xx
 * such as the 540 of a paused free project) is marked `unavailable`, so the form can still keep
 * the lead by email (submit.ts).
 */

/** A validated lead, ready to store. */
export interface LeadRecord {
  restaurantName: string;
  contactName: string;
  email: string;
  phone?: string;
  city?: string;
  locale: LeadLocale;
  /** A fixed path chosen by the server, never the request URL. */
  sourcePath: string;
  invite: { version: string; sha256: string };
  /** Present exactly when the person ticked the news box. */
  news?: { version: string; sha256: string };
  /**
   * The versions of the terms of use and the privacy notice the person accepted with the
   * required box: the server's `LEGAL_VERSIONS`, never anything the browser sent.
   */
  accepted: { terms: string; privacy: string };
  /** HMAC of the visitor's IP; absent when the IP is unknown. */
  ipHmac?: string;
  /** Where the lead came from and on what, read by the server from the request (attribution.ts). */
  attribution: LeadAttribution;
}

export type LeadOutcome =
  { outcome: 'created'; leadId: string } | { outcome: 'duplicate' } | { outcome: 'rate_limited' };

export interface LeadStore {
  submit(lead: LeadRecord): Promise<LeadOutcome>;
  markNotified(leadId: string): Promise<void>;
  /** One real query a day, so a free project sees activity. The number of leads of the last 24 hours. */
  keepAlive(): Promise<number>;
}

export class LeadStoreError extends Error {
  override name = 'LeadStoreError';
  /** True when the database could not be reached, as opposed to refusing the call. */
  readonly unavailable: boolean;

  constructor(message: string, options: { unavailable?: boolean; cause?: unknown } = {}) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.unavailable = options.unavailable ?? false;
  }
}

/** True for a store failure that means the database could not be reached at all. */
export function isDatabaseUnavailable(error: unknown): boolean {
  return error instanceof LeadStoreError && error.unavailable;
}

export interface SupabaseLeadStoreOptions {
  /** NEXT_PUBLIC_SUPABASE_URL */
  url: string;
  /** SUPABASE_SECRET_KEY (`sb_secret_...`) */
  secretKey: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ERROR_CODE = /^(?:[0-9A-Z]{5}|PGRST\d{3})$/;

/**
 * The arguments of `submit_restaurant_lead`, as the types generated from the database say
 * (`pnpm db:types`). A renamed or new required argument then fails the typecheck instead of
 * every real submission.
 */
export type SubmitLeadArgs = Database['public']['Functions']['submit_restaurant_lead']['Args'];

/** The database function's arguments: optional values are left out, never sent as ''. */
export function rpcArguments(lead: LeadRecord): SubmitLeadArgs {
  const args: SubmitLeadArgs = {
    p_restaurant_name: lead.restaurantName,
    p_contact_name: lead.contactName,
    p_email: lead.email,
    p_locale: lead.locale,
    p_source_path: lead.sourcePath,
    p_invite_wording_version: lead.invite.version,
    p_invite_wording_hash: lead.invite.sha256,
    p_terms_version: lead.accepted.terms,
    p_privacy_version: lead.accepted.privacy,
    p_news_opt_in: lead.news !== undefined,
  };
  if (lead.news) {
    args.p_news_wording_version = lead.news.version;
    args.p_news_wording_hash = lead.news.sha256;
  }
  if (lead.phone !== undefined) args.p_phone = lead.phone;
  if (lead.city !== undefined) args.p_city = lead.city;
  if (lead.ipHmac !== undefined) args.p_ip_hmac = lead.ipHmac;
  const { attribution: from } = lead;
  if (from.utmSource !== undefined) args.p_utm_source = from.utmSource;
  if (from.utmMedium !== undefined) args.p_utm_medium = from.utmMedium;
  if (from.utmCampaign !== undefined) args.p_utm_campaign = from.utmCampaign;
  if (from.utmTerm !== undefined) args.p_utm_term = from.utmTerm;
  if (from.utmContent !== undefined) args.p_utm_content = from.utmContent;
  if (from.referrerHost !== undefined) args.p_referrer_host = from.referrerHost;
  if (from.deviceClass !== undefined) args.p_device_class = from.deviceClass;
  if (from.browserLanguage !== undefined) args.p_browser_language = from.browserLanguage;
  return args;
}

/** A Postgres or PostgREST error code from an error body, if it has one. Nothing else. */
async function errorCode(response: Response): Promise<string | undefined> {
  try {
    const body: unknown = await response.json();
    if (typeof body === 'object' && body !== null && 'code' in body) {
      const { code } = body;
      if (typeof code === 'string' && ERROR_CODE.test(code)) return code;
    }
  } catch {
    // Not JSON: the status alone says enough.
  }
  return undefined;
}

export function createSupabaseLeadStore({
  url,
  secretKey,
  fetch: fetchImpl = fetch,
  timeoutMs = 10_000,
}: SupabaseLeadStoreOptions): LeadStore {
  const base = url.replace(/\/+$/, '');

  async function rpc(name: string, args: Record<string, unknown>, accept: string) {
    let response: Response;
    try {
      response = await fetchImpl(`${base}/rest/v1/rpc/${name}`, {
        method: 'POST',
        headers: {
          apikey: secretKey,
          'Content-Type': 'application/json',
          Accept: accept,
        },
        body: JSON.stringify(args),
        cache: 'no-store',
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      // No answer at all: a network failure or the timeout. Neither message holds request data.
      const reason = error instanceof Error ? `${error.name}: ${error.message}` : 'no answer';
      throw new LeadStoreError(`${name} could not be reached (${reason})`, {
        unavailable: true,
        cause: error,
      });
    }
    if (!response.ok) {
      const code = await errorCode(response);
      throw new LeadStoreError(
        `${name} answered ${String(response.status)}${code ? ` (${code})` : ''}`,
        { unavailable: response.status >= 500 },
      );
    }
    return response;
  }

  return {
    async submit(lead) {
      // One object instead of a one-row array.
      const response = await rpc(
        'submit_restaurant_lead',
        rpcArguments(lead),
        'application/vnd.pgrst.object+json',
      );
      const body: unknown = await response.json();
      const row = (typeof body === 'object' && body !== null ? body : {}) as {
        outcome?: unknown;
        lead_id?: unknown;
      };
      if (row.outcome === 'created' && typeof row.lead_id === 'string' && UUID.test(row.lead_id)) {
        return { outcome: 'created', leadId: row.lead_id };
      }
      if (row.outcome === 'duplicate' || row.outcome === 'rate_limited') {
        return { outcome: row.outcome };
      }
      throw new LeadStoreError('submit_restaurant_lead answered with an unexpected result');
    },

    async markNotified(leadId) {
      await rpc('mark_restaurant_lead_notified', { p_lead_id: leadId }, 'application/json');
    },

    async keepAlive() {
      const response = await rpc('lead_keep_alive', {}, 'application/json');
      const body: unknown = await response.json();
      if (typeof body === 'number' && Number.isInteger(body) && body >= 0) return body;
      throw new LeadStoreError('lead_keep_alive answered with an unexpected result');
    },
  };
}
