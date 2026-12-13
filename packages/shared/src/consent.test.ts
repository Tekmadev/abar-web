import { describe, expect, it } from 'vitest';

import { LEAD_CONSENT, leadConsentTemplate, leadConsentWording } from './consent';
import { sha256Hex } from './sha256';

const business = {
  legalName: 'Example Company Inc.',
  mailingAddress: '100 Example Street, Toronto, ON',
  contactEmail: 'hello@example.com',
  privacyContact: 'Privacy Officer',
};

describe('lead consent wording', () => {
  it.each(Object.keys(LEAD_CONSENT) as (keyof typeof LEAD_CONSENT)[])(
    'the %s wording only changes with a new version',
    (kind) => {
      // If this fails, the wording in copy/en.ts changed: give it a new version in
      // consent.ts and set templateSha256 to the new value.
      expect(sha256Hex(leadConsentTemplate(kind))).toBe(LEAD_CONSENT[kind].templateSha256);
    },
  );

  it('versions are short and unique, as the database stores them', () => {
    const versions = Object.values(LEAD_CONSENT).map((entry) => entry.version);
    expect(new Set(versions).size).toBe(versions.length);
    for (const version of versions) expect(version).toMatch(/^[a-z0-9-]{1,40}$/);
  });

  it('the invitation statement says what it is for, who sends it, how to reach them, and how to withdraw', () => {
    // CASL: the purpose, the name the sender goes by, its mailing address and an email, and
    // that consent can be withdrawn, all where the consent is asked. The form names Abar; the
    // page's footer names the company behind it (Shajeed, 2026-12-12; Q31).
    const wording = leadConsentWording('invite', business);
    expect(wording).toMatchObject({ kind: 'invite', version: 'invite-v3' });
    expect(wording.text).toBe(
      'By sending this form, you agree to get your invitation and getting-started emails from Abar (100 Example Street, Toronto, ON, hello@example.com). You can unsubscribe at any time.',
    );
    expect(wording.text).not.toMatch(/\{\w+\}/);
    expect(wording.sha256).toBe(sha256Hex(wording.text));
  });

  it('the invitation statement stays apart from the terms (CRTC 2012-548)', () => {
    // Consent to emails cannot be bundled into accepting the terms of use or the privacy
    // notice: those have their own box.
    expect(leadConsentWording('invite', business).text).not.toMatch(/terms|privacy|policy/i);
  });

  it('the news statement is its own purpose, with its own version', () => {
    const wording = leadConsentWording('news', business, 'en');
    expect(wording).toMatchObject({ kind: 'news', version: 'news-v5' });
    // CASL: the purpose is stated clearly, and the sender is named as on the rest of the form.
    expect(wording.text).toBe(
      'Abar may also email me news and offers. I can unsubscribe at any time.',
    );
    expect(wording.text).not.toMatch(/\{\w+\}/);
    expect(wording.sha256).toBe(sha256Hex(wording.text));
  });

  it.each(Object.keys(LEAD_CONSENT) as (keyof typeof LEAD_CONSENT)[])(
    'the %s statement reads cleanly when the legal name ends with a period',
    (kind) => {
      // Registered names such as "Example Company Inc." end with a period.
      const text = leadConsentWording(kind, business).text;
      expect(text).not.toMatch(/\.\./);
      expect(text).not.toMatch(/\. ?[.,;:]/);
    },
  );

  it('the hash follows the exact text, so other business details give another hash', () => {
    const other = leadConsentWording('invite', { ...business, contactEmail: 'team@example.com' });
    expect(other.sha256).not.toBe(leadConsentWording('invite', business).sha256);
    expect(leadConsentWording('invite', business)).toEqual(leadConsentWording('invite', business));
  });
});
