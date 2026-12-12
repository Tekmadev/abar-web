import { describe, expect, it } from 'vitest';

import {
  BUSINESS_DETAIL_FIELDS,
  BUSINESS_DETAILS,
  completeBusinessDetails,
  missingBusinessDetails,
} from './business';

const fictional = {
  legalName: 'Example Company Inc.',
  mailingAddress: '100 Example Street, Toronto, ON',
  contactEmail: 'hello@example.com',
  privacyContact: 'Privacy Officer',
};

describe('business details', () => {
  it('hold the real details, every one present, trimmed and plausible', () => {
    // These are the details the business publishes (docs/OPEN_QUESTIONS.md, Q31). Tests and
    // fixtures keep using fictional ones.
    expect(missingBusinessDetails()).toEqual([]);
    const details = completeBusinessDetails();
    expect(details).toBeDefined();
    for (const field of BUSINESS_DETAIL_FIELDS) {
      const value = BUSINESS_DETAILS[field];
      expect(value, field).toBe(details?.[field]);
      expect(value, field).not.toMatch(/\s{2}|example|\[missing|todo|tbd/i);
    }
    expect(BUSINESS_DETAILS.legalName).toMatch(/ (Inc|Ltd|Corp)\.$|(Limited|Corporation)$/);
    expect(BUSINESS_DETAILS.contactEmail).toMatch(
      /^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/,
    );
    // A province or territory and a Canadian postal code (no D, F, I, O, Q or U; no W or Z first).
    expect(BUSINESS_DETAILS.mailingAddress).toMatch(
      /\b(AB|BC|MB|NB|NL|NS|NT|NU|ON|PE|QC|SK|YT) [ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTV-Z] \d[ABCEGHJ-NPRSTV-Z]\d, Canada$/,
    );
  });

  it('lists only what is missing, blank counting as missing', () => {
    expect(missingBusinessDetails(fictional)).toEqual([]);
    expect(
      missingBusinessDetails({ ...fictional, mailingAddress: '  ', privacyContact: null }),
    ).toEqual(['mailingAddress', 'privacyContact']);
  });

  it('returns trimmed details only when all of them are present', () => {
    expect(completeBusinessDetails({ ...fictional, legalName: ' Example Company Inc. ' })).toEqual(
      fictional,
    );
    for (const field of BUSINESS_DETAIL_FIELDS) {
      expect(completeBusinessDetails({ ...fictional, [field]: null }), field).toBeUndefined();
      expect(completeBusinessDetails({ ...fictional, [field]: '' }), field).toBeUndefined();
    }
  });
});
