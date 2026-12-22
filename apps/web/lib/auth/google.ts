import { createHash, randomBytes } from 'node:crypto';

import { readOrderClaimPath } from '@/lib/orders/paths';

/**
 * "Continue with Google" (behind ABAR_GOOGLE_SIGN_IN): the PKCE pair and the short-lived cookie
 * that carries the verifier and the page to return to from /auth/google to /auth/callback.
 */

export const GOOGLE_FLOW_COOKIE = 'abar_google';
/** Long enough to choose an account at Google; Supabase's flow state lasts about as long. */
export const GOOGLE_FLOW_SECONDS = 10 * 60;

export interface GoogleFlow {
  verifier: string;
  /** The page to come back to, where the guest signs up (`safeNext`). */
  next: string;
}

export function newCodeVerifier(): string {
  return randomBytes(32).toString('base64url');
}

/** S256: base64url of the SHA-256 of the verifier. */
export function codeChallenge(verifier: string): string {
  return createHash('sha256').update(verifier).digest('base64url');
}

/** Only the pages on this site where a guest signs up (`orderClaimPath`), else null. */
export function safeNext(value: string | null | undefined): string | null {
  return readOrderClaimPath(value ?? '');
}

export function encodeGoogleFlow(flow: GoogleFlow): string {
  return Buffer.from(JSON.stringify([flow.verifier, flow.next]), 'utf8').toString('base64url');
}

export function decodeGoogleFlow(value: string | undefined): GoogleFlow | null {
  if (value === undefined || value.length > 1024) return null;
  try {
    const parsed: unknown = JSON.parse(Buffer.from(value, 'base64url').toString('utf8'));
    if (!Array.isArray(parsed) || parsed.length !== 2) return null;
    const [verifier, next] = parsed as unknown[];
    if (typeof verifier !== 'string' || !/^[A-Za-z0-9_-]{43,128}$/.test(verifier)) return null;
    const page = safeNext(typeof next === 'string' ? next : null);
    return page === null ? null : { verifier, next: page };
  } catch {
    return null;
  }
}
