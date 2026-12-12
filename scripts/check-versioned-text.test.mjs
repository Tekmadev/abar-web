import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

import {
  checkVersionedText,
  CONSENT_FILE,
  consentHashes,
  LEGAL_FILE,
  legalHashes,
} from './check-versioned-text.mjs';

const A = 'a'.repeat(64);
const B = 'b'.repeat(64);
const C = 'c'.repeat(64);

function consent(entries) {
  return `export const LEAD_CONSENT = {\n${entries
    .map(
      ([kind, version, hash]) =>
        `  ${kind}: {\n    version: '${version}',\n    templateSha256: '${hash}',\n  },`,
    )
    .join('\n')}\n} as const;\n`;
}

function legal(inUse, entries) {
  return [
    "export const LEGAL_VERSIONS = { terms: 'terms-2027-01', privacy: 'privacy-2026-12' } as const;",
    'export const LEGAL_TEXT_SHA256: Readonly<Record<LegalDocument, Readonly<Record<string, string>>>> =',
    '  {',
    '    terms: {',
    ...entries.map(([version, hash]) => `      '${version}': '${hash}',`),
    '    },',
    '  };',
    `export const LEGAL_VERSIONS_IN_USE = ${String(inUse)};`,
  ].join('\n');
}

const consentBase = consent([
  ['invite', 'invite-v2', A],
  ['news', 'news-v4', B],
]);
const legalBase = (inUse) => legal(inUse, [['terms-2026-12', A]]);

describe('reading the files', () => {
  it('reads the real consent.ts and legal.ts', () => {
    const real = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
    const consentMap = consentHashes(real(CONSENT_FILE));
    assert.ok(consentMap);
    assert.deepEqual([...consentMap.keys()].sort(), ['invite-v2', 'news-v4']);
    const legalRead = legalHashes(real(LEGAL_FILE));
    assert.ok(legalRead);
    assert.deepEqual([...legalRead.hashes.keys()].sort(), ['privacy-2026-12', 'terms-2026-12']);
    assert.equal(typeof legalRead.inUse, 'boolean');
  });

  it('treats a missing file as no versions yet', () => {
    assert.deepEqual(consentHashes(undefined), new Map());
    assert.deepEqual(legalHashes(undefined), { inUse: false, hashes: new Map() });
  });

  it('says so when a file is there but cannot be read', () => {
    assert.equal(consentHashes('export const LEAD_CONSENT = {};'), undefined);
    assert.equal(legalHashes('export const LEGAL_VERSIONS = {};'), undefined);
  });
});

describe('checkVersionedText', () => {
  it('accepts a pull request that leaves every version alone', () => {
    assert.deepEqual(
      checkVersionedText({
        base: { consent: consentBase, legal: legalBase(true) },
        head: { consent: consentBase, legal: legalBase(true) },
      }),
      [],
    );
  });

  it('accepts new consent wording with a new version', () => {
    assert.deepEqual(
      checkVersionedText({
        base: { consent: consentBase, legal: legalBase(false) },
        head: {
          consent: consent([
            ['invite', 'invite-v3', C],
            ['news', 'news-v4', B],
          ]),
          legal: legalBase(false),
        },
      }),
      [],
    );
  });

  it('refuses new consent wording under a version on the base branch', () => {
    const problems = checkVersionedText({
      base: { consent: consentBase, legal: legalBase(false) },
      head: {
        consent: consent([
          ['invite', 'invite-v2', C],
          ['news', 'news-v4', B],
        ]),
        legal: legalBase(false),
      },
    });
    assert.equal(problems.length, 1);
    assert.match(problems[0], /consent\.ts: the wording of invite-v2 changed.*new version/);
  });

  it('accepts anything when the base branch has no consent or legal file yet', () => {
    assert.deepEqual(
      checkVersionedText({
        base: { consent: undefined, legal: undefined },
        head: { consent: consentBase, legal: legalBase(false) },
      }),
      [],
    );
  });

  it('lets a legal text change in place until the versions are in use', () => {
    assert.deepEqual(
      checkVersionedText({
        base: { consent: consentBase, legal: legalBase(false) },
        head: { consent: consentBase, legal: legal(false, [['terms-2026-12', C]]) },
      }),
      [],
    );
    // The pull request that turns the flag on may still settle the text.
    assert.deepEqual(
      checkVersionedText({
        base: { consent: consentBase, legal: legalBase(false) },
        head: { consent: consentBase, legal: legal(true, [['terms-2026-12', C]]) },
      }),
      [],
    );
  });

  it('once in use, accepts a new version and refuses a changed or dropped one', () => {
    assert.deepEqual(
      checkVersionedText({
        base: { consent: consentBase, legal: legalBase(true) },
        head: {
          consent: consentBase,
          legal: legal(true, [
            ['terms-2026-12', A],
            ['terms-2027-01', C],
          ]),
        },
      }),
      [],
    );
    const changed = checkVersionedText({
      base: { consent: consentBase, legal: legalBase(true) },
      head: { consent: consentBase, legal: legal(true, [['terms-2026-12', C]]) },
    });
    assert.equal(changed.length, 1);
    assert.match(changed[0], /legal\.ts: the text of terms-2026-12 changed.*new version/);
    const dropped = checkVersionedText({
      base: { consent: consentBase, legal: legalBase(true) },
      head: { consent: consentBase, legal: legal(true, [['terms-2027-01', C]]) },
    });
    assert.equal(dropped.length, 1);
    assert.match(dropped[0], /terms-2026-12 left LEGAL_TEXT_SHA256/);
  });

  it('keeps the in-use flag on once it is on', () => {
    const problems = checkVersionedText({
      base: { consent: consentBase, legal: legalBase(true) },
      head: { consent: consentBase, legal: legalBase(false) },
    });
    assert.equal(problems.length, 1);
    assert.match(problems[0], /LEGAL_VERSIONS_IN_USE went back to false/);
  });

  it('fails when it cannot read a file, instead of passing quietly', () => {
    const problems = checkVersionedText({
      base: { consent: consentBase, legal: legalBase(true) },
      head: { consent: 'export const LEAD_CONSENT = {};', legal: 'export {};' },
    });
    assert.equal(problems.length, 2);
    assert.match(problems[0], /consent\.ts: could not read/);
    assert.match(problems[1], /legal\.ts: could not read/);
  });
});
