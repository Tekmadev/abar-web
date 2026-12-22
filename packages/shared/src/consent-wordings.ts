import { en } from './copy';

/**
 * The consent statements a diner agrees to, with the version each consent row records.
 * The database keeps every version that was ever shown in `public.consent_wordings` and
 * computes the SHA-256 there; a client sends only the version. This file holds the current
 * version for each purpose.
 *
 * To change a statement: add its new text to `copy/en.ts` under a new key, give it a new
 * `version` here, set `sha256`, and seed the same text in a new migration. Never edit a
 * published statement in place: consents already given point at its version. Tests fail
 * until the copy, this table and the migrations agree.
 */
export const CONSENT_WORDINGS = {
  /** Push notifications, shown on the app's notification primer and in Profile. */
  push: {
    version: 'push-2026-12',
    channel: 'push',
    locale: 'en',
    sha256: '550dffc47bcfc62cff829a7e1f8e2f8eba0d9b6ac7ccaca6ba1b7ca9c450e9f9',
  },
  /**
   * The optional offers box when claiming a welcome gift, for texts. The same statement covers
   * emails (`promoEmail`): one box, one text, a version for each channel it records.
   */
  promoSms: {
    version: 'promo-sms-2026-12',
    channel: 'sms',
    locale: 'en',
    sha256: '3d38449da41a707d8047a8c108eb2f0b99c6bcd025f3884f51838985f50e1b01',
  },
  /** The offers box, for emails. See `promoSms`. */
  promoEmail: {
    version: 'promo-email-2026-12',
    channel: 'email',
    locale: 'en',
    sha256: '3d38449da41a707d8047a8c108eb2f0b99c6bcd025f3884f51838985f50e1b01',
  },
  /** A restaurant's offers by text only: the account screen's "Text offers" switch. */
  offersSms: {
    version: 'offers-sms-2026-12',
    channel: 'sms',
    locale: 'en',
    sha256: 'd9065c7764aaaa1c36fb9e819c8b25abfe1f8c023afc1fa5eb9aae9ca34b5c4c',
  },
  /** A restaurant's offers by email only: the account screen's "Email offers" switch. */
  offersEmail: {
    version: 'offers-email-2026-12',
    channel: 'email',
    locale: 'en',
    sha256: '759fa4404e27ff9bfc81035a993885aab86ab33b67a8611ae8d401d54a034e52',
  },
} as const;

export type ConsentWordingPurpose = keyof typeof CONSENT_WORDINGS;

/** The version string to send with a consent, such as `push-2026-12`. */
export const CONSENT_WORDING_VERSIONS: {
  readonly [P in ConsentWordingPurpose]: (typeof CONSENT_WORDINGS)[P]['version'];
} = {
  push: CONSENT_WORDINGS.push.version,
  promoSms: CONSENT_WORDINGS.promoSms.version,
  promoEmail: CONSENT_WORDINGS.promoEmail.version,
  offersSms: CONSENT_WORDINGS.offersSms.version,
  offersEmail: CONSENT_WORDINGS.offersEmail.version,
};

const TEXT: Readonly<Record<ConsentWordingPurpose, string>> = {
  push: en.consent.push,
  promoSms: en.consent.promo,
  promoEmail: en.consent.promo,
  offersSms: en.consent.offersSms,
  offersEmail: en.consent.offersEmail,
};

export interface ConsentWording {
  purpose: ConsentWordingPurpose;
  version: string;
  channel: 'sms' | 'push' | 'email';
  locale: string;
  /**
   * The exact text the database holds for this version. A statement with a `{restaurant}`
   * placeholder is shown with the restaurant's name in it (`promoConsentText`).
   */
  text: string;
  /** SHA-256 of `text` (UTF-8, lowercase hex), as the database records it. */
  sha256: string;
}

/** The current statement for a purpose, exactly as it must be shown. */
export function consentWording(purpose: ConsentWordingPurpose): ConsentWording {
  const entry = CONSENT_WORDINGS[purpose];
  return {
    purpose,
    version: entry.version,
    channel: entry.channel,
    locale: entry.locale,
    text: TEXT[purpose],
    sha256: entry.sha256,
  };
}

/**
 * The versions `claim_order_perks()` records when the offers box is ticked: one for each channel the
 * statement covers.
 */
export const PROMO_CONSENT_VERSIONS: readonly string[] = [
  CONSENT_WORDINGS.promoSms.version,
  CONSENT_WORDINGS.promoEmail.version,
];

/** A function, so a name with `$&` or `$1` in it is put in as written. */
const withRestaurant = (text: string, name: string) => text.replaceAll('{restaurant}', () => name);

/** The offers box as a diner sees it, with the restaurant's name in place. */
export function promoConsentText(restaurantName: string): string {
  return withRestaurant(en.consent.promo, restaurantName);
}

/**
 * What a diner agrees to by turning on one restaurant's email or text offers, and the version
 * `update_consent()` records for it.
 */
export function offersConsent(
  channel: 'email' | 'sms',
  restaurantName: string,
): { readonly version: string; readonly text: string } {
  const wording = consentWording(channel === 'email' ? 'offersEmail' : 'offersSms');
  return { version: wording.version, text: withRestaurant(wording.text, restaurantName) };
}
