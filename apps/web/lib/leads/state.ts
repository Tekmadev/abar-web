import type { CopyKey } from '@tekmadev/abar-shared/copy';

/**
 * The lead form's fields and result states, shared by the form (client) and the server
 * action. Types and plain constants only: no zod and no server code, so it costs the
 * opening-soon page almost nothing.
 */

/** Lead fields, in the order the form shows them. */
export const LEAD_FIELDS = ['restaurantName', 'contactName', 'email', 'phone', 'city'] as const;
export type LeadField = (typeof LEAD_FIELDS)[number];

/** Form field names that are not lead data. */
export const LEAD_FORM_NAMES = {
  newsOptIn: 'newsOptIn',
  /** The honeypot: hidden from people, tempting to bots. */
  honeypot: 'website',
  /** When the form appeared (browser clock, set on mount). Absent without JavaScript. */
  startedAt: 'startedAt',
  /** When the form was sent (same browser clock). Absent without JavaScript. */
  submittedAt: 'submittedAt',
} as const;

/**
 * Id of the page section that holds the form. Without JavaScript the form posts to this
 * anchor, so the page comes back scrolled to the result (`LeadForm`).
 */
export const LEAD_FORM_ANCHOR = 'restaurants';

export type LeadFieldErrorKey = Extract<CopyKey, `leads.errors.${string}`>;

/** What the person typed, sent back so nothing is lost (also without JavaScript). */
export interface LeadFormValues {
  restaurantName: string;
  contactName: string;
  email: string;
  phone: string;
  city: string;
  newsOptIn: boolean;
}

/**
 * The result of a submission, for `useActionState`. A stored lead, an email that is already
 * on the list and a suspected bot all get the same `success`, so the form never reveals
 * which emails are known or what looked like a bot.
 */
export type LeadFormState =
  | { status: 'idle' }
  | { status: 'success' }
  | {
      status: 'invalid';
      values: LeadFormValues;
      fieldErrors: Partial<Record<LeadField, LeadFieldErrorKey>>;
    }
  | { status: 'rate_limited'; values: LeadFormValues }
  | { status: 'error'; values: LeadFormValues };

export const initialLeadFormState: LeadFormState = { status: 'idle' };

/** The typed values a state carries, if any. */
export function stateValues(state: { status: string } | LeadFormState): LeadFormValues | undefined {
  return 'values' in state ? state.values : undefined;
}
