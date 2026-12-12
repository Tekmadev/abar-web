/**
 * The business details Canadian law asks Abar to show wherever it collects personal
 * information or asks for consent to email (CASL identification, PIPEDA and Quebec Law 25
 * privacy notice). Abar is a product of Tekmadev Innovations Inc., and these are the details
 * it publishes (Shajeed chose them on 2026-12-12; the contact email is the Abar alias abar@tekmadev.com). The lead form, the privacy notice and the
 * terms of use show them; the web build still fails if the form is switched on while any is
 * missing. This repo is public: use only details the business publishes anyway, and never a
 * placeholder that could pass for a real value.
 */
export interface BusinessDetails {
  /** The company's legal name, exactly as registered. */
  legalName: string | null;
  /** A postal address where Abar receives mail (CASL needs one in every consent request). */
  mailingAddress: string | null;
  /** An email address for questions, withdrawing consent and privacy requests. */
  contactEmail: string | null;
  /** The person responsible for privacy, by title or name (PIPEDA, Law 25). */
  privacyContact: string | null;
}

export const BUSINESS_DETAIL_FIELDS = [
  'legalName',
  'mailingAddress',
  'contactEmail',
  'privacyContact',
] as const satisfies readonly (keyof BusinessDetails)[];
export type BusinessDetailField = (typeof BUSINESS_DETAIL_FIELDS)[number];

/** Every detail present. */
export type CompleteBusinessDetails = { readonly [K in keyof BusinessDetails]: string };

/**
 * Abar's details. A change here changes the consent statements the form shows, so new leads
 * carry a new hash of the wording (consent.ts). It also changes the text of the privacy notice
 * and the terms of use, which then need new versions in `legal.ts` (legal.test.ts fails until
 * they have them). A lawyer reviews the wording before go-live.
 */
export const BUSINESS_DETAILS: Readonly<BusinessDetails> = {
  legalName: 'Tekmadev Innovations Inc.',
  mailingAddress: '17 Steven St, Hamilton, ON L8L 5N2, Canada',
  contactEmail: 'abar@tekmadev.com',
  privacyContact: 'Kasi Shajeedul Islam',
};

function isPresent(value: string | null): value is string {
  return value !== null && value.trim() !== '';
}

/** The details that are still missing (null or blank), in a fixed order. */
export function missingBusinessDetails(
  details: Readonly<BusinessDetails> = BUSINESS_DETAILS,
): BusinessDetailField[] {
  return BUSINESS_DETAIL_FIELDS.filter((field) => !isPresent(details[field]));
}

/** The details, trimmed, when all of them are present; otherwise `undefined`. */
export function completeBusinessDetails(
  details: Readonly<BusinessDetails> = BUSINESS_DETAILS,
): CompleteBusinessDetails | undefined {
  const { legalName, mailingAddress, contactEmail, privacyContact } = details;
  if (
    !isPresent(legalName) ||
    !isPresent(mailingAddress) ||
    !isPresent(contactEmail) ||
    !isPresent(privacyContact)
  ) {
    return undefined;
  }
  return {
    legalName: legalName.trim(),
    mailingAddress: mailingAddress.trim(),
    contactEmail: contactEmail.trim(),
    privacyContact: privacyContact.trim(),
  };
}
