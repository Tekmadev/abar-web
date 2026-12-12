import { describe, expect, it } from 'vitest';

import { privacyNotice } from './notice';

const empty = { legalName: null, mailingAddress: null, contactEmail: null, privacyContact: null };
const complete = {
  legalName: 'Example Company Inc.',
  mailingAddress: '100 Example Street, Toronto, ON',
  contactEmail: 'hello@example.com',
  privacyContact: 'Privacy Officer',
};

describe('privacyNotice', () => {
  it('shows the notice once every business detail is there', () => {
    for (const showDraft of [true, false]) {
      expect(privacyNotice(complete, { showDraft })).toEqual({
        kind: 'notice',
        draft: false,
        details: complete,
      });
    }
  });

  it('says the notice is being finalised on the public site while details are missing', () => {
    expect(privacyNotice(empty, { showDraft: false })).toEqual({ kind: 'pending' });
    expect(privacyNotice({ ...complete, privacyContact: ' ' }, { showDraft: false })).toEqual({
      kind: 'pending',
    });
  });

  it('shows the draft with a marker for each missing detail in development and previews', () => {
    expect(
      privacyNotice({ ...complete, mailingAddress: null, contactEmail: '' }, { showDraft: true }),
    ).toEqual({
      kind: 'notice',
      draft: true,
      details: {
        ...complete,
        mailingAddress: '[missing: mailingAddress]',
        contactEmail: '[missing: contactEmail]',
      },
    });
  });
});
