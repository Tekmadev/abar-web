import 'server-only';

import { normalizeQrCode } from '@tekmadev/abar-shared/rules';

import { reportServerError } from '@/lib/report-server-error';

import { resolveQrCode } from './api';
import { qrRedirectPath } from './qr';

export interface OpenedQrCode {
  /** Where the code leads, on this site. */
  path: string;
  /** The code to keep for a welcome gift claimed from there, or null when it leads nowhere. */
  keep: string | null;
}

/**
 * Opening a table, counter or flyer QR code (`abar.food/q/<code>`): counts the scan and finds
 * where it leads. A code in use opens its restaurant's menu, with the table when the code is a
 * table's; a code not in use goes to the not-found page (`/q/unknown-code`); when the lookup
 * fails, it is reported and the code goes to a page that offers to try again. Never throws.
 * Used by the `/q/<code>` route and by team access, which goes on to a code scanned before the
 * team code was entered (lib/access/action.ts).
 */
export async function openQrCode(code: string): Promise<OpenedQrCode> {
  let target: string | null;
  try {
    const resolved = await resolveQrCode(code);
    target = resolved === null ? null : qrRedirectPath(resolved);
  } catch (error) {
    await reportServerError(error, 'qr-code');
    return { path: `/q/unavailable?${new URLSearchParams({ code }).toString()}`, keep: null };
  }
  if (target === null) return { path: '/q/unknown-code', keep: null };
  return { path: target, keep: normalizeQrCode(code) };
}
