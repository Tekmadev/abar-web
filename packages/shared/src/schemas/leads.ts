import { z } from 'zod';

import { LEAD_LIMITS, LEAD_LOCALES } from '../constants';
import { isCompleteNanp } from '../phone';

/**
 * The restaurant pre-sign-up form (opening-soon page). The web app's server action validates
 * the form with this before it calls `submit_restaurant_lead`; the database checks the same
 * limits on `restaurant_leads`.
 */

/** No control characters: a name or city is one line of text. */
const SINGLE_LINE = /^[^\p{Cc}]*$/u;

function singleLine(max: number) {
  return z.string().trim().min(1).max(max).regex(SINGLE_LINE);
}

/**
 * A Canadian or US number as typed, with or without +1 and punctuation, to E.164
 * (`(416) 555-0182` -> `+14165550182`). Exactly 10 digits, or 11 starting with 1: a number
 * with a digit too many is refused rather than cut short.
 */
export function normalizeLeadPhone(input: string): string | undefined {
  let digits = input.replace(/\D/g, '');
  if (digits.length === 11 && digits.startsWith('1')) digits = digits.slice(1);
  if (digits.length !== 10 || !isCompleteNanp(digits)) return undefined;
  return `+1${digits}`;
}

const blankToUndefined = (value: unknown) =>
  typeof value === 'string' && value.trim() === '' ? undefined : value;

/** Optional phone: blank is `undefined`, anything else must be a complete NANP number. */
export const LeadPhone = z.preprocess(
  blankToUndefined,
  z
    .string()
    .transform((value, context) => {
      const e164 = normalizeLeadPhone(value);
      if (e164 === undefined) {
        context.addIssue({ code: 'custom', message: 'Not a 10-digit phone number.' });
        return z.NEVER;
      }
      return e164;
    })
    .optional(),
);

export const RestaurantLeadInput = z.strictObject({
  restaurantName: singleLine(LEAD_LIMITS.restaurantName),
  contactName: singleLine(LEAD_LIMITS.contactName),
  /** Trimmed, case kept. The database treats emails that differ only in case as the same. */
  email: z.string().trim().min(1).max(LEAD_LIMITS.email).pipe(z.email()),
  phone: LeadPhone,
  city: z.preprocess(blankToUndefined, singleLine(LEAD_LIMITS.city).optional()),
  /**
   * The required box: the person accepts the terms of use and the privacy notice. The server
   * records which versions (`LEGAL_VERSIONS`), never the browser.
   */
  acceptTerms: z.literal(true),
  /** The optional, separate consent to news and offers. Unticked unless the person ticked it. */
  newsOptIn: z.boolean(),
  locale: z.enum(LEAD_LOCALES),
});
export type RestaurantLeadInput = z.infer<typeof RestaurantLeadInput>;
