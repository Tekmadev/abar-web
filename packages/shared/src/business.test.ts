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
  it('stay empty in the repository until the real values are provided', () => {
    // A real value here is a decision, not a test fixture: see docs/RUNBOOK.md.
    expect(BUSINESS_DETAILS).toEqual({
      legalName: null,
      mailingAddress: null,
      contactEmail: null,
      privacyContact: null,
    });
    expect(missingBusinessDetails()).toEqual([...BUSINESS_DETAIL_FIELDS]);
    expect(completeBusinessDetails()).toBeUndefined();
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
