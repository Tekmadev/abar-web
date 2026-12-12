import { createHash } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import {
  CONSENT_WORDING_VERSIONS,
  CONSENT_WORDINGS,
  consentWording,
  type ConsentWordingPurpose,
} from './consent-wordings';

const purposes = Object.keys(CONSENT_WORDINGS) as ConsentWordingPurpose[];

function sha256(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

describe('consent wordings', () => {
  it.each(purposes)('the %s statement only changes with a new version', (purpose) => {
    // If this fails, the text in copy/en.ts changed. Add a new version instead (see the
    // comment at the top of consent-wordings.ts).
    const wording = consentWording(purpose);
    expect(sha256(wording.text)).toBe(wording.sha256);
  });

  it('versions are unique and fit the database column', () => {
    const versions = Object.values(CONSENT_WORDINGS).map((entry) => entry.version);
    expect(new Set(versions).size).toBe(versions.length);
    for (const version of versions) expect(version).toMatch(/^[a-z0-9-]{1,40}$/);
  });

  it('exposes each version by purpose', () => {
    for (const purpose of purposes) {
      expect(CONSENT_WORDING_VERSIONS[purpose]).toBe(CONSENT_WORDINGS[purpose].version);
    }
  });

  it('the push statement says what is sent, by whom, and how to turn it off', () => {
    const { text, channel } = consentWording('push');
    expect(channel).toBe('push');
    expect(text).toMatch(/^Abar may send notifications/);
    expect(text).toMatch(/turn them off at any time/);
    expect(text).not.toMatch(/\{\w+\}/);
  });
});
