import { BUSINESS_DETAILS } from '@tekmadev/abar-shared/business';

import { buildYear } from '@/lib/env/build';

export interface SiteCopyright {
  year: string;
  legalName: string;
}

/**
 * The copyright line at the foot of the opening-soon page: the company behind Abar and the
 * year. The form names Abar and this line names the company (Shajeed, 2026-12-12).
 *
 * The page is prerendered (Cache Components), where reading the clock is refused, so
 * next.config.ts fixes the year when it builds (lib/env/build.ts): it moves on with the next
 * deploy. Undefined while either is missing, and the line is then left out.
 */
export function siteCopyright(
  year: string | undefined = buildYear(),
  legalName: string | null = BUSINESS_DETAILS.legalName,
): SiteCopyright | undefined {
  if (!year || !/^20\d{2}$/.test(year) || !legalName) return undefined;
  return { year, legalName };
}
