import { type BusinessDetailField } from '@tekmadev/abar-shared/business';

import type { ServerEnv } from './schema';

export interface LegalPagesCheckInput {
  server: Pick<ServerEnv, 'ABAR_LEGAL_PAGES'>;
  /** From `missingBusinessDetails()` in the shared package. */
  missingDetails: readonly BusinessDetailField[];
}

/**
 * What stops /privacy and /terms from being published while ABAR_LEGAL_PAGES is on. Without
 * every business detail they would quietly say they are being finalised
 * (lib/legal/page-view.ts). Empty while the switch is off.
 */
export function legalPagesProblems({ server, missingDetails }: LegalPagesCheckInput): string[] {
  if (!server.ABAR_LEGAL_PAGES || missingDetails.length === 0) return [];
  return [
    `Business details are missing in packages/shared/src/business.ts: ${missingDetails.join(', ')}.`,
  ];
}

/** Stops the build (next.config.ts) with one readable message listing every problem. */
export function assertLegalPagesReady(input: LegalPagesCheckInput): void {
  const problems = legalPagesProblems(input);
  if (problems.length === 0) return;
  throw new Error(
    [
      'The legal pages are switched on (ABAR_LEGAL_PAGES) but cannot be published:',
      ...problems.map((problem) => `  - ${problem}`),
      'Fill them in. Once leads exist, keep ABAR_LEGAL_PAGES on: see docs/RUNBOOK.md, "Restaurant lead form".',
    ].join('\n'),
  );
}
