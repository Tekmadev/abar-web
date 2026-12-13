/** @vitest-environment node */
import { BUSINESS_DETAIL_FIELDS } from '@tekmadev/abar-shared/business';
import { describe, expect, it } from 'vitest';

import { assertLegalPagesReady, legalPagesProblems } from './legal-pages';

describe('legalPagesProblems', () => {
  it('asks for nothing while the switch is off, even with every detail missing', () => {
    expect(
      legalPagesProblems({
        server: { ABAR_LEGAL_PAGES: false },
        missingDetails: [...BUSINESS_DETAIL_FIELDS],
      }),
    ).toEqual([]);
  });

  it('is happy with the switch on and every detail there', () => {
    expect(legalPagesProblems({ server: { ABAR_LEGAL_PAGES: true }, missingDetails: [] })).toEqual(
      [],
    );
  });

  it('needs every business detail while the switch is on', () => {
    expect(
      legalPagesProblems({
        server: { ABAR_LEGAL_PAGES: true },
        missingDetails: ['mailingAddress', 'privacyContact'],
      }),
    ).toEqual([
      'Business details are missing in packages/shared/src/business.ts: mailingAddress, privacyContact.',
    ]);
  });
});

describe('assertLegalPagesReady', () => {
  it('passes quietly when there is nothing to fix', () => {
    expect(() => {
      assertLegalPagesReady({ server: { ABAR_LEGAL_PAGES: true }, missingDetails: [] });
    }).not.toThrow();
  });

  it('stops the build with the problem and the way out', () => {
    let message = '';
    try {
      assertLegalPagesReady({
        server: { ABAR_LEGAL_PAGES: true },
        missingDetails: ['contactEmail'],
      });
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message.split('\n')).toEqual([
      'The legal pages are switched on (ABAR_LEGAL_PAGES) but cannot be published:',
      expect.stringMatching(/^ {2}- Business details are missing .*: contactEmail\.$/),
      expect.stringMatching(/keep ABAR_LEGAL_PAGES on.*docs\/RUNBOOK\.md/),
    ]);
  });
});
