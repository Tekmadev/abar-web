import 'server-only';

import type { LeadLocale } from '@tekmadev/abar-shared/constants';

/**
 * Where leads are stored: the production Supabase project, through the two database
 * functions `submit_restaurant_lead` and `mark_restaurant_lead_notified` (PostgREST RPC with
 * `fetch`, no client library). The secret key travels in the `apikey` header only: Supabase
 * rejects a secret key in `Authorization: Bearer`, because it is not a JWT
 * (supabase.com/docs/guides/getting-started/migrating-to-new-api-keys).
 *
 * The service role cannot read leads back (see the migration), so nothing here returns
 * personal data, and error messages carry only an HTTP status and a Postgres error code:
 * a PostgREST error body can quote the row it refused.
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
  /** HMAC of the visitor's IP; absent when the IP is unknown. */
  ipHmac?: string;
}

export type LeadOutcome =
  { outcome: 'created'; leadId: string } | { outcome: 'duplicate' } | { outcome: 'rate_limited' };

export interface LeadStore {
  submit(lead: LeadRecord): Promise<LeadOutcome>;
  markNotified(leadId: string): Promise<void>;
}

export class LeadStoreError extends Error {
  override name = 'LeadStoreError';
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

/** The database function's arguments: optional values are left out, never sent as ''. */
export function rpcArguments(lead: LeadRecord): Record<string, string | boolean> {
  const args: Record<string, string | boolean> = {
    p_restaurant_name: lead.restaurantName,
    p_contact_name: lead.contactName,
    p_email: lead.email,
    p_locale: lead.locale,
    p_source_path: lead.sourcePath,
    p_invite_wording_version: lead.invite.version,
    p_invite_wording_hash: lead.invite.sha256,
    p_news_opt_in: lead.news !== undefined,
  };
  if (lead.news) {
    args.p_news_wording_version = lead.news.version;
    args.p_news_wording_hash = lead.news.sha256;
  }
  if (lead.phone !== undefined) args.p_phone = lead.phone;
  if (lead.city !== undefined) args.p_city = lead.city;
  if (lead.ipHmac !== undefined) args.p_ip_hmac = lead.ipHmac;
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
    const response = await fetchImpl(`${base}/rest/v1/rpc/${name}`, {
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
    if (!response.ok) {
      const code = await errorCode(response);
      throw new LeadStoreError(
        `${name} answered ${String(response.status)}${code ? ` (${code})` : ''}`,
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
  };
}
