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

  it('the invitation statement names who asks, how to reach them, and how to withdraw', () => {
    const wording = leadConsentWording('invite', business);
    expect(wording).toMatchObject({ kind: 'invite', version: 'invite-v1' });
    expect(wording.text).toContain('Example Company Inc.');
    expect(wording.text).toContain('100 Example Street, Toronto, ON');
    expect(wording.text).toContain('hello@example.com');
    expect(wording.text).toMatch(/withdraw your consent at any time/);
    expect(wording.text).not.toMatch(/\{\w+\}/);
    expect(wording.sha256).toBe(sha256Hex(wording.text));
  });

  it('the news statement is its own purpose, with its own version', () => {
    const wording = leadConsentWording('news', business, 'en');
    expect(wording).toMatchObject({ kind: 'news', version: 'news-v2' });
    expect(wording.text).toContain('Example Company Inc.');
    expect(wording.text).toMatch(/unsubscribe at any time/);
    expect(wording.text).not.toMatch(/\{\w+\}/);
    expect(wording.sha256).toMatch(/^[0-9a-f]{64}$/);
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
