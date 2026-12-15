/** @vitest-environment node */
import { describe, expect, it } from 'vitest';

import {
  claimPagePath,
  codeChallenge,
  decodeGoogleFlow,
  encodeGoogleFlow,
  newCodeVerifier,
  safeNext,
} from './google';

describe('PKCE', () => {
  it('derives the challenge as RFC 7636 does', () => {
    // Appendix B of RFC 7636.
    expect(codeChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe(
      'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
    );
  });

  it('makes a new 43-character verifier each time', () => {
    const verifier = newCodeVerifier();
    expect(verifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(newCodeVerifier()).not.toBe(verifier);
  });
});

describe('where Google returns to', () => {
  it('is only a claim page on this site', () => {
    expect(safeNext('/r/bella-casa/welcome')).toBe('/r/bella-casa/welcome');
    expect(claimPagePath('bella-casa')).toBe('/r/bella-casa/welcome');
    for (const value of [
      null,
      undefined,
      '',
      '/r/bella-casa',
      'https://evil.example/r/bella-casa/welcome',
      '//evil.example/r/x/welcome',
      '/r/Bella/welcome',
      '/r/../welcome',
      '/r/bella-casa/welcome?x=1',
    ]) {
      expect(safeNext(value)).toBeNull();
    }
  });

  it('carries the verifier and the page in its cookie', () => {
    const flow = { verifier: newCodeVerifier(), next: '/r/bella-casa/welcome' };
    expect(decodeGoogleFlow(encodeGoogleFlow(flow))).toEqual(flow);
  });

  it('refuses a cookie that was changed', () => {
    const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
    expect(decodeGoogleFlow(undefined)).toBeNull();
    expect(decodeGoogleFlow('nope')).toBeNull();
    expect(decodeGoogleFlow(encode(['short', '/r/bella-casa/welcome']))).toBeNull();
    expect(decodeGoogleFlow(encode([newCodeVerifier(), 'https://evil.example']))).toBeNull();
    expect(decodeGoogleFlow('x'.repeat(2000))).toBeNull();
  });
});
