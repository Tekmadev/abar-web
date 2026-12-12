#!/usr/bin/env node
// Keeps versioned consent and legal text honest. CI runs it on every pull request:
//
//   node scripts/check-versioned-text.mjs <base-sha> <head-sha>
//
// Each lead records the version of every statement it agreed to: the consent statements
// (LEAD_CONSENT in packages/shared/src/consent.ts, with the hash of each version's wording) and
// the terms of use and privacy notice (LEGAL_VERSIONS in packages/shared/src/legal.ts, with the
// hash of each version's text in LEGAL_TEXT_SHA256). The unit tests tie each hash to the text,
// but only this check can tell that a version already on the base branch got a new text:
//
// 1. Consent statements: always. A version on the base branch keeps its hash. New wording
//    takes a new version.
// 2. Legal pages: once LEGAL_VERSIONS_IN_USE is true on the base branch (set just before the
//    form goes live). Before that no lead has accepted anything, so a hash may change in place.
//    After it, every version on the base branch keeps its line and its hash, and the flag stays
//    on.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const CONSENT_FILE = 'packages/shared/src/consent.ts';
export const LEGAL_FILE = 'packages/shared/src/legal.ts';

const HASH = '[0-9a-f]{64}';

/**
 * @param {string | undefined} source consent.ts, or undefined when the file does not exist
 * @returns {Map<string, string> | undefined} version -> templateSha256; undefined if unreadable
 */
export function consentHashes(source) {
  if (source === undefined) return new Map();
  const entries = [
    ...source.matchAll(new RegExp(`version: '([a-z0-9-]+)',\\s*templateSha256: '(${HASH})'`, 'g')),
  ];
  if (entries.length === 0) return undefined;
  return new Map(entries.map(([, version, hash]) => [version, hash]));
}

/**
 * @param {string | undefined} source legal.ts, or undefined when the file does not exist
 * @returns {{ inUse: boolean, hashes: Map<string, string> } | undefined} undefined if unreadable
 */
export function legalHashes(source) {
  if (source === undefined) return { inUse: false, hashes: new Map() };
  const flag = /export const LEGAL_VERSIONS_IN_USE = (true|false);/.exec(source);
  const start = source.indexOf('export const LEGAL_TEXT_SHA256');
  if (!flag || start === -1) return undefined;
  const block = source.slice(start, source.indexOf('};', start));
  const entries = [...block.matchAll(new RegExp(`'([a-z]+-\\d{4}-\\d{2})':\\s*'(${HASH})'`, 'g'))];
  if (entries.length === 0) return undefined;
  return {
    inUse: flag[1] === 'true',
    hashes: new Map(entries.map(([, version, hash]) => [version, hash])),
  };
}

/**
 * @param {{ base: { consent?: string, legal?: string }, head: { consent?: string, legal?: string } }} input
 *   the two files on the base branch and at the pull request's head (undefined: no such file)
 * @returns {string[]} problems, empty when the pull request is fine
 */
export function checkVersionedText({ base, head }) {
  const problems = [];

  const consent = { base: consentHashes(base.consent), head: consentHashes(head.consent) };
  if (!consent.base || !consent.head) {
    problems.push(
      `${CONSENT_FILE}: could not read the versions and hashes in LEAD_CONSENT. Keep each entry as \`version: '...', templateSha256: '...'\`, or update scripts/check-versioned-text.mjs.`,
    );
  } else {
    for (const [version, hash] of consent.base) {
      const now = consent.head.get(version);
      if (now !== undefined && now !== hash) {
        problems.push(
          `${CONSENT_FILE}: the wording of ${version} changed. Leads may have agreed to it, so give the new wording a new version.`,
        );
      }
    }
  }

  const legal = { base: legalHashes(base.legal), head: legalHashes(head.legal) };
  if (!legal.base || !legal.head) {
    problems.push(
      `${LEGAL_FILE}: could not read LEGAL_VERSIONS_IN_USE and the versions in LEGAL_TEXT_SHA256. Keep their form, or update scripts/check-versioned-text.mjs.`,
    );
  } else if (legal.base.inUse) {
    if (!legal.head.inUse) {
      problems.push(
        `${LEGAL_FILE}: LEGAL_VERSIONS_IN_USE went back to false. Leads have accepted these versions: it stays true.`,
      );
    }
    for (const [version, hash] of legal.base.hashes) {
      const now = legal.head.hashes.get(version);
      if (now === undefined) {
        problems.push(
          `${LEGAL_FILE}: ${version} left LEGAL_TEXT_SHA256. Leads may have accepted it: keep its line.`,
        );
      } else if (now !== hash) {
        problems.push(
          `${LEGAL_FILE}: the text of ${version} changed. Leads may have accepted it, so give the page a new version and "Last updated" date.`,
        );
      }
    }
  }
  return problems;
}

function show(sha, file) {
  try {
    return execFileSync('git', ['show', `${sha}:${file}`], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  } catch {
    // The file does not exist at that commit.
    return undefined;
  }
}

function main([base, head]) {
  if (!base || !head) {
    console.error('Usage: node scripts/check-versioned-text.mjs <base-sha> <head-sha>');
    process.exit(2);
  }
  const problems = checkVersionedText({
    base: { consent: show(base, CONSENT_FILE), legal: show(base, LEGAL_FILE) },
    head: { consent: show(head, CONSENT_FILE), legal: show(head, LEGAL_FILE) },
  });
  if (problems.length) {
    for (const problem of problems) console.error(`::error::${problem}`);
    process.exit(1);
  }
  console.log('Every consent and legal version on the base branch keeps its text.');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
