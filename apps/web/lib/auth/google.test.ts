/** @vitest-environment node */
import { describe, expect, it } from 'vitest';

import { orderClaimPath } from '@/lib/orders/paths';

import {
  codeChallenge,
  decodeGoogleFlow,
  encodeGoogleFlow,
  newCodeVerifier,
  safeNext,
} from './google';

const ORDER_ID = '3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f';
const CLAIM_PAGE = `/r/bella-casa/order/${ORDER_ID}/claim`;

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
    expect(safeNext(CLAIM_PAGE)).toBe(CLAIM_PAGE);
    expect(orderClaimPath('bella-casa', ORDER_ID)).toBe(CLAIM_PAGE);
    for (const value of [
      null,
      undefined,
      '',
      '/r/bella-casa',
      `https://evil.example${CLAIM_PAGE}`,
      `//evil.example${CLAIM_PAGE}`,
      `/r/Bella/order/${ORDER_ID}/claim`,
      `/r/../order/${ORDER_ID}/claim`,
      '/r/bella-casa/order/12/claim',
      `/r/bella-casa/order/${ORDER_ID}`,
      `${CLAIM_PAGE}?x=1`,
    ]) {
      expect(safeNext(value)).toBeNull();
    }
  });

  it('carries the verifier and the page in its cookie', () => {
    const flow = { verifier: newCodeVerifier(), next: CLAIM_PAGE };
    expect(decodeGoogleFlow(encodeGoogleFlow(flow))).toEqual(flow);
  });

  it('refuses a cookie that was changed', () => {
    const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
    expect(decodeGoogleFlow(undefined)).toBeNull();
    expect(decodeGoogleFlow('nope')).toBeNull();
    expect(decodeGoogleFlow(encode(['short', CLAIM_PAGE]))).toBeNull();
    expect(decodeGoogleFlow(encode([newCodeVerifier(), 'https://evil.example']))).toBeNull();
    expect(decodeGoogleFlow('x'.repeat(2000))).toBeNull();
  });
});
