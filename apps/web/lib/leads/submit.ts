import 'server-only';

import type { LeadConsentWording } from '@tekmadev/abar-shared/consent';
import { LEAD_LIMITS, type LeadLocale } from '@tekmadev/abar-shared/constants';
import { RestaurantLeadInput } from '@tekmadev/abar-shared/schemas';

import { type AttributionSources, leadAttribution } from './attribution';
import type { BackupEmailLimiter } from './backup-limit';
import { hashIpKey, ipRateKey } from './ip';
import type { LeadDetails, LeadNotice } from './notify';
import {
  LEAD_FIELDS,
  LEAD_FORM_NAMES,
  type LeadField,
  type LeadFieldErrorKey,
  type LeadFormState,
  type LeadFormValues,
} from './state';
import { isDatabaseUnavailable, type LeadRecord, type LeadStore } from './store';

/**
 * What the lead form's server action does, with every outside dependency passed in so it
 * can be tested without a network. A server action is a public POST endpoint: every check
 * happens here, whatever the form in the browser did.
 *
 * 1. Bots: a filled honeypot, or a form sent faster than a person can fill it, gets the
 *    normal thank-you and nothing is stored.
 * 2. Validation with `RestaurantLeadInput` (the database checks the same limits), including
 *    the required box that accepts the terms of use and the privacy notice. The versions the
 *    lead accepted come from the server (`legal`), never from the form.
 * 3. The visitor's IP, as an HMAC of its rate-limit key, for the per-IP limit, and where the
 *    lead came from (campaign tags, the referring site, the device, the browser's language),
 *    read from the request (attribution.ts).
 * 4. `submit_restaurant_lead`; created and duplicate both answer with the same thank-you.
 * 5. When the database cannot be reached (no answer, a timeout, an HTTP 5xx such as the 540
 *    of a paused free project), the lead goes to the Abar team by email right away instead
 *    (`sendBackup`). Sent: the person gets the thank-you. Not sent, or no email set up: the
 *    error message, with what they typed. A refusal (validation, rate limit, any 4xx) never
 *    takes this path. The database's limits cannot run then, so this email has its own
 *    (`backupLimiter`, backup-limit.ts); past them the person gets the rate-limit message and
 *    nothing is sent.
 */

/** Faster than this from the form appearing to sending it is not a person. */
export const MIN_FILL_MS = 2500;

export interface SubmitLeadDeps {
  store: Pick<LeadStore, 'submit'>;
  /** The two consent statements the form showed (from `leadFormSetup()`). */
  consent: { invite: LeadConsentWording; news: LeadConsentWording };
  /**
   * The versions of the terms of use and the privacy notice in force (`LEGAL_VERSIONS`), which
   * a lead accepts with the required box. Never taken from the form.
   */
  legal: { terms: string; privacy: string };
  locale: LeadLocale;
  sourcePath: string;
  /** The visitor's IP address when the platform provides a trustworthy one. */
  ip: string | undefined;
  /**
   * What the request says about where the lead came from: its headers and Abar's domain. The
   * referring site the form's script read is added from the form.
   */
  request: Omit<AttributionSources, 'referrer'>;
  ipSecret: string;
  /** Called once for each newly stored lead (the server action schedules the email). */
  onCreated: (lead: LeadNotice) => void;
  /**
   * Emails a lead the database could not take, before the form answers. Throws when the email
   * was not sent. `undefined` when the notification email is not set up.
   */
  sendBackup: ((lead: LeadDetails) => Promise<void>) | undefined;
  /** Limits `sendBackup`, which goes exactly when the database's limits cannot run. */
  backupLimiter: BackupEmailLimiter;
  /** The server's clock, for the time in the emails and the backup email's limits. */
  now: () => Date;
  /** Reports an unexpected failure; never given personal data. */
  reportError: (error: unknown) => void;
}

function text(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === 'string' ? value : '';
}

/** A ticked native checkbox sends "on"; the form's own code may send "true". */
function ticked(formData: FormData, name: string): boolean {
  return ['on', 'true'].includes(text(formData, name));
}

const ECHO_LIMITS: Record<Exclude<keyof LeadFormValues, 'acceptTerms' | 'newsOptIn'>, number> = {
  ...LEAD_LIMITS,
  // Room for "+1 (416) 555-0182" and similar.
  phone: 32,
};

/** What the person typed, cut to the field sizes, to send back with the form. */
export function readLeadValues(formData: FormData): LeadFormValues {
  const echo = (field: keyof typeof ECHO_LIMITS) =>
    text(formData, field).slice(0, ECHO_LIMITS[field]);
  return {
    restaurantName: echo('restaurantName'),
    contactName: echo('contactName'),
    email: echo('email'),
    phone: echo('phone'),
    city: echo('city'),
    acceptTerms: ticked(formData, 'acceptTerms'),
    newsOptIn: ticked(formData, LEAD_FORM_NAMES.newsOptIn),
  };
}

/**
 * True when the browser's timestamps say the form was sent too fast, or were tampered
 * with. Both come from the same browser clock, so a wrong clock does not matter. Without
 * JavaScript neither exists and the check is skipped.
 */
export function sentTooFast(formData: FormData): boolean {
  const started = text(formData, LEAD_FORM_NAMES.startedAt);
  const submitted = text(formData, LEAD_FORM_NAMES.submittedAt);
  if (started === '' || submitted === '') return false;
  if (!/^\d{1,15}$/.test(started) || !/^\d{1,15}$/.test(submitted)) return true;
  return Number(submitted) - Number(started) < MIN_FILL_MS;
}

function isBot(formData: FormData): boolean {
  return text(formData, LEAD_FORM_NAMES.honeypot) !== '' || sentTooFast(formData);
}

function errorKey(field: LeadField, code: string): LeadFieldErrorKey {
  if (field === 'acceptTerms') return 'leads.errors.acceptTerms';
  if (code === 'too_small') return 'leads.errors.required';
  if (code === 'too_big') return 'leads.errors.tooLong';
  if (field === 'email') return 'leads.errors.email';
  if (field === 'phone') return 'leads.errors.phone';
  return 'leads.errors.invalid';
}

const FIELD_NAMES: ReadonlySet<string> = new Set<string>(LEAD_FIELDS);

export type LeadFormCheck =
  | Extract<LeadFormState, { status: 'invalid' }>
  | { status: 'valid'; values: LeadFormValues; lead: RestaurantLeadInput };

/**
 * Validates the form with `RestaurantLeadInput`: either the lead, or an error for each field
 * that needs one (the required box included). What the person typed comes back either way.
 */
export function checkLeadForm(formData: FormData, locale: LeadLocale = 'en'): LeadFormCheck {
  const values = readLeadValues(formData);
  const parsed = RestaurantLeadInput.safeParse({
    restaurantName: text(formData, 'restaurantName'),
    contactName: text(formData, 'contactName'),
    email: text(formData, 'email'),
    phone: text(formData, 'phone'),
    city: text(formData, 'city'),
    acceptTerms: values.acceptTerms,
    newsOptIn: values.newsOptIn,
    locale,
  });
  if (parsed.success) return { status: 'valid', values, lead: parsed.data };

  const fieldErrors: Partial<Record<LeadField, LeadFieldErrorKey>> = {};
  for (const issue of parsed.error.issues) {
    const [field] = issue.path;
    if (typeof field === 'string' && FIELD_NAMES.has(field)) {
      const name = field as LeadField;
      fieldErrors[name] ??= errorKey(name, issue.code);
    }
  }
  return { status: 'invalid', values, fieldErrors };
}

export async function submitLead(formData: FormData, deps: SubmitLeadDeps): Promise<LeadFormState> {
  if (isBot(formData)) return { status: 'success' };

  const checked = checkLeadForm(formData, deps.locale);
  if (checked.status === 'invalid') return checked;

  const { values, lead } = checked;
  const now = deps.now();
  const ipKey = ipRateKey(deps.ip);
  const details: LeadDetails = {
    restaurantName: lead.restaurantName,
    contactName: lead.contactName,
    email: lead.email,
    phone: lead.phone,
    city: lead.city,
    locale: lead.locale,
    sourcePath: deps.sourcePath,
    invite: { version: deps.consent.invite.version, sha256: deps.consent.invite.sha256 },
    news: lead.newsOptIn
      ? { version: deps.consent.news.version, sha256: deps.consent.news.sha256 }
      : undefined,
    accepted: { terms: deps.legal.terms, privacy: deps.legal.privacy },
    attribution: leadAttribution({
      ...deps.request,
      referrer: formData.get(LEAD_FORM_NAMES.referrer),
    }),
    submittedAt: now.toISOString(),
  };
  const { submittedAt: _submittedAt, ...fields } = details;
  const record: LeadRecord = {
    ...fields,
    ipHmac: ipKey === undefined ? undefined : hashIpKey(ipKey, deps.ipSecret),
  };

  let result;
  try {
    result = await deps.store.submit(record);
  } catch (error) {
    deps.reportError(error);
    if (isDatabaseUnavailable(error) && deps.sendBackup !== undefined) {
      if (!deps.backupLimiter.take(record.ipHmac, now.getTime())) {
        return { status: 'rate_limited', values };
      }
      try {
        await deps.sendBackup(details);
        return { status: 'success' };
      } catch (backupError) {
        deps.reportError(backupError);
      }
    }
    return { status: 'error', values };
  }

  switch (result.outcome) {
    case 'rate_limited':
      return { status: 'rate_limited', values };
    case 'created':
      deps.onCreated({ ...details, leadId: result.leadId });
      return { status: 'success' };
    case 'duplicate':
      return { status: 'success' };
  }
}
