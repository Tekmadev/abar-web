import type { StaffError, StaffMember } from '@tekmadev/abar-shared/schemas';

/** The answer to "Save" and "Remove" on the Staff page. The page's list comes with it. */
export type StaffActionResult =
  | { ok: true; staff: StaffMember }
  | { ok: false; error: StaffError | 'signed_out' | 'unavailable' };
