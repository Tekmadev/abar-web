import 'server-only';

import {
  BUSINESS_DETAILS,
  type BusinessDetails,
  type CompleteBusinessDetails,
  completeBusinessDetails,
} from '@tekmadev/abar-shared/business';
import { type LeadConsentWording, leadConsentWording } from '@tekmadev/abar-shared/consent';

import { publicEnv } from '@/lib/env/public';
import type { PublicEnv, ServerEnv } from '@/lib/env/schema';
import { serverEnv } from '@/lib/env/server';

/** What the page needs to show the lead form, and the action to record what it showed. */
export interface LeadFormSetup {
  consent: { invite: LeadConsentWording; news: LeadConsentWording };
  /** Where people can write instead when the form cannot take their details. */
  contactEmail: string;
  /** The business details the statements name, which the confirmation email shows too. */
  business: CompleteBusinessDetails;
}

/** The form's consent statements and contact address for these business details. */
export function leadFormSetupFor(business: CompleteBusinessDetails): LeadFormSetup {
  return {
    consent: {
      invite: leadConsentWording('invite', business),
      news: leadConsentWording('news', business),
    },
    contactEmail: business.contactEmail,
    business,
  };
}

/**
 * The lead form's consent statements when the form is switched on, otherwise `undefined`.
 * The opening-soon page and the server action both call this, so the hash the action
 * records is the hash of the exact text the page showed.
 */
export function leadFormSetup(
  env: Pick<ServerEnv, 'ABAR_LEAD_FORM'> = serverEnv,
  details: Readonly<BusinessDetails> = BUSINESS_DETAILS,
): LeadFormSetup | undefined {
  if (!env.ABAR_LEAD_FORM) return undefined;
  // The build refuses this combination (lib/env/lead-form.ts); stay off if it happens anyway.
  const business = completeBusinessDetails(details);
  if (business === undefined) return undefined;
  return leadFormSetupFor(business);
}

/** Server settings the action needs. Secrets: never send any of this to the browser. */
export interface LeadServerConfig {
  supabaseUrl: string;
  secretKey: string;
  ipSecret: string;
  /** Trust `x-real-ip` (only on Vercel, which sets it). */
  trustRealIp: boolean;
  /** Resend, when its key and the sender are both set; otherwise the form sends no email. */
  email?: LeadEmailConfig;
}

/** How the lead form sends email. Holds the Resend key: server only. */
export interface LeadEmailConfig {
  apiKey: string;
  /** ABAR_EMAIL_FROM, on the domain verified in Resend. */
  from: string;
  /** ABAR_LEAD_NOTIFY_EMAIL: the Abar team's copy of each lead, when it is set. */
  teamTo?: string;
}

export function leadServerConfig(
  server: Pick<
    ServerEnv,
    | 'SUPABASE_SECRET_KEY'
    | 'ABAR_LEAD_IP_SECRET'
    | 'VERCEL'
    | 'RESEND_API_KEY'
    | 'ABAR_EMAIL_FROM'
    | 'ABAR_LEAD_NOTIFY_EMAIL'
  > = serverEnv,
  publicVars: Pick<PublicEnv, 'NEXT_PUBLIC_SUPABASE_URL'> = publicEnv,
): LeadServerConfig | undefined {
  const supabaseUrl = publicVars.NEXT_PUBLIC_SUPABASE_URL;
  const secretKey = server.SUPABASE_SECRET_KEY;
  const ipSecret = server.ABAR_LEAD_IP_SECRET;
  if (supabaseUrl === undefined || secretKey === undefined || ipSecret === undefined) {
    return undefined;
  }
  const { RESEND_API_KEY: apiKey, ABAR_EMAIL_FROM: from, ABAR_LEAD_NOTIFY_EMAIL: teamTo } = server;
  return {
    supabaseUrl,
    secretKey,
    ipSecret,
    trustRealIp: server.VERCEL,
    email:
      apiKey !== undefined && from !== undefined
        ? { apiKey, from, ...(teamTo === undefined ? {} : { teamTo }) }
        : undefined,
  };
}

/** What the daily keep-alive job needs (app/api/cron/keep-alive). Secrets: server only. */
export interface KeepAliveConfig {
  /** ABAR_LEAD_FORM, ABAR_MENU_CHAT or ABAR_MENU_IMPORT: while all are off, the job does nothing. */
  enabled: boolean;
  /** ABAR_MENU_CHAT */
  chatOn: boolean;
  /** ABAR_MENU_IMPORT */
  importOn: boolean;
  /** CRON_SECRET, which Vercel sends as `Authorization: Bearer <CRON_SECRET>`. */
  cronSecret: string | undefined;
  /** The project that stores leads, when its URL and secret key are both set. */
  store: { supabaseUrl: string; secretKey: string } | undefined;
}

export function keepAliveConfig(
  server: Pick<
    ServerEnv,
    'ABAR_LEAD_FORM' | 'ABAR_MENU_CHAT' | 'ABAR_MENU_IMPORT' | 'CRON_SECRET' | 'SUPABASE_SECRET_KEY'
  > = serverEnv,
  publicVars: Pick<PublicEnv, 'NEXT_PUBLIC_SUPABASE_URL'> = publicEnv,
): KeepAliveConfig {
  const supabaseUrl = publicVars.NEXT_PUBLIC_SUPABASE_URL;
  const secretKey = server.SUPABASE_SECRET_KEY;
  return {
    enabled: server.ABAR_LEAD_FORM || server.ABAR_MENU_CHAT || server.ABAR_MENU_IMPORT,
    chatOn: server.ABAR_MENU_CHAT,
    importOn: server.ABAR_MENU_IMPORT,
    cronSecret: server.CRON_SECRET,
    store:
      supabaseUrl === undefined || secretKey === undefined ? undefined : { supabaseUrl, secretKey },
  };
}
