/**
 * A second local server for e2e/team-access.spec.ts: the site as abar.food shows it before
 * launch (ABAR_PRELAUNCH=1), with team access set up. The settings below are fictional and only
 * reach that local server: never a real code or secret in this public repo.
 */

export const PRELAUNCH_PORT = Number(process.env.PLAYWRIGHT_PRELAUNCH_PORT ?? '3101');

/** Only when Playwright starts its own servers (not against a deployed site). */
export const PRELAUNCH_BASE_URL = process.env.PLAYWRIGHT_BASE_URL
  ? undefined
  : `http://localhost:${String(PRELAUNCH_PORT)}`;

export const E2E_TEAM_ACCESS = {
  code: 'e2e'.repeat(6),
  secret: 's'.repeat(40),
};
