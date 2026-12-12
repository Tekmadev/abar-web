/**
 * The business details Canadian law asks Abar to show wherever it collects personal
 * information or asks for consent to email (CASL identification, PIPEDA and Quebec Law 25
 * privacy notice). They are null until Shajeed provides the real values; the lead form and
 * the privacy notice stay off while any is missing, and the web build fails if the form is
 * switched on without them. Never put a placeholder here that could pass for a real value.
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

/** Abar's details. Fill in all four together, then have a lawyer review the wording. */
export const BUSINESS_DETAILS: Readonly<BusinessDetails> = {
  legalName: null,
  mailingAddress: null,
  contactEmail: null,
  privacyContact: null,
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
