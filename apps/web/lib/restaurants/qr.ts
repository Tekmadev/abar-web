import { normalizeQrCode } from '@tekmadev/abar-shared/rules';
import type { ResolvedQrCode } from '@tekmadev/abar-shared/schemas';

/** `/r/<slug>`, with `?t=<table>` for a table's code (the shared link format). */
export function qrRedirectPath(resolved: ResolvedQrCode): string {
  const path = `/r/${resolved.restaurant_slug}`;
  const table = resolved.table_label?.trim() ?? '';
  return table === '' ? path : `${path}?t=${encodeURIComponent(table)}`;
}

/** The scan link to try again from the "couldn't open" page, or null for what cannot be a code. */
export function retryPath(code: string | string[] | undefined): string | null {
  const value = Array.isArray(code) ? code[0] : code;
  if (value === undefined) return null;
  const stored = normalizeQrCode(value);
  return stored === null ? null : `/q/${stored}`;
}
