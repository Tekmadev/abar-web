import type { CompleteBusinessDetails } from './business';
import { createTranslator, DEFAULT_LOCALE, en, type Locale } from './copy';
import { sha256Hex } from './sha256';

export { sha256Hex, utf8Bytes } from './sha256';

/**
 * Consent statements the lead form shows, with proof of what was shown (CASL). Each statement
 * has a version; the database stores the version and the SHA-256 of the exact text the
 * person saw, filled in with Abar's business details. The page that shows the statement and
 * the server that records it both call `leadConsentWording()`, so the hash always matches.
 *
 * To change a statement's wording: change it in `copy/en.ts`, give it a new `version` here
 * and update `templateSha256` (a test fails until both are done). Old versions stay valid
 * for the leads that already agreed to them.
 */
export const LEAD_CONSENT = {
  /** Express consent to the invitation email; the purpose of the form. */
  invite: {
    version: 'invite-v1',
    templateSha256: '32403e5b369207d41d693d1261341abdffc5cf4840b255c4636287cf630385ed',
  },
  /** Optional, separate consent to product news (an unchecked box). */
  news: {
    version: 'news-v2',
    templateSha256: '0c77ee62211d372492ea9f16b994474021595348934faeea2836bdc247fb06d0',
  },
} as const;

export type LeadConsentKind = keyof typeof LEAD_CONSENT;

export interface ConsentWording {
  kind: LeadConsentKind;
  /** Stored with the lead, for example `invite-v1`. */
  version: string;
  /** The exact text shown, with the business details filled in. */
  text: string;
  /** SHA-256 of `text` (lowercase hex), stored with the lead as proof of the wording. */
  sha256: string;
}

/** The English template of a statement, before the business details are filled in. */
export function leadConsentTemplate(kind: LeadConsentKind): string {
  return en.leads.consent[kind];
}

/** The statement exactly as the form shows it, with its version and hash. */
export function leadConsentWording(
  kind: LeadConsentKind,
  business: CompleteBusinessDetails,
  locale: Locale = DEFAULT_LOCALE,
): ConsentWording {
  const translate = createTranslator(locale);
  const text =
    kind === 'invite'
      ? translate('leads.consent.invite', {
          legalName: business.legalName,
          contactEmail: business.contactEmail,
          mailingAddress: business.mailingAddress,
        })
      : translate('leads.consent.news', { legalName: business.legalName });
  return { kind, version: LEAD_CONSENT[kind].version, text, sha256: sha256Hex(text) };
}
