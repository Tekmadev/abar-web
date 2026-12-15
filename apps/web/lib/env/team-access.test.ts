/** @vitest-environment node */
import { afterEach, describe, expect, it, vi } from 'vitest';

import { assertTeamAccessReady, readTeamAccessEnv, teamAccessProblems } from './team-access';

const code = 'example-team-code';
const secret = 'x'.repeat(32);

describe('teamAccessProblems', () => {
  it('asks for nothing while both are unset (team access off)', () => {
    expect(teamAccessProblems({ server: {} })).toEqual([]);
  });

  it('is happy with both set', () => {
    expect(
      teamAccessProblems({
        server: { ABAR_TEAM_ACCESS_CODE: code, ABAR_TEAM_ACCESS_SECRET: secret },
      }),
    ).toEqual([]);
  });

  it('needs the other one when only one is set', () => {
    expect(teamAccessProblems({ server: { ABAR_TEAM_ACCESS_SECRET: secret } })).toEqual([
      'ABAR_TEAM_ACCESS_CODE is not set. Use at least 16 random characters.',
    ]);
    expect(teamAccessProblems({ server: { ABAR_TEAM_ACCESS_CODE: code } })).toEqual([
      'ABAR_TEAM_ACCESS_SECRET is not set. Use at least 32 random characters, different from the code.',
    ]);
  });

  it('refuses the same value for both', () => {
    const same = 'z'.repeat(32);
    expect(
      teamAccessProblems({
        server: { ABAR_TEAM_ACCESS_CODE: same, ABAR_TEAM_ACCESS_SECRET: same },
      }),
    ).toEqual(['ABAR_TEAM_ACCESS_SECRET must differ from ABAR_TEAM_ACCESS_CODE.']);
  });
});

describe('assertTeamAccessReady', () => {
  it('passes quietly when there is nothing to fix', () => {
    expect(() => {
      assertTeamAccessReady({ server: {} });
    }).not.toThrow();
  });

  it('stops the build with every problem and where to read more', () => {
    expect(() => {
      assertTeamAccessReady({ server: { ABAR_TEAM_ACCESS_CODE: code } });
    }).toThrow(
      /Team access \(\/access\) is half set up:\n {2}- ABAR_TEAM_ACCESS_SECRET is not set[\s\S]*RUNBOOK\.md, "Team access before launch"/,
    );
  });
});

describe('readTeamAccessEnv', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('reads the running server, trimming the code', () => {
    vi.stubEnv('ABAR_TEAM_ACCESS_CODE', `  ${code} `);
    vi.stubEnv('ABAR_TEAM_ACCESS_SECRET', secret);
    vi.stubEnv('VERCEL', '1');
    expect(readTeamAccessEnv()).toEqual({
      ABAR_TEAM_ACCESS_CODE: code,
      ABAR_TEAM_ACCESS_SECRET: secret,
      VERCEL: true,
    });
  });

  it('treats blank values as unset', () => {
    vi.stubEnv('ABAR_TEAM_ACCESS_CODE', '');
    vi.stubEnv('ABAR_TEAM_ACCESS_SECRET', ' ');
    vi.stubEnv('VERCEL', '');
    expect(readTeamAccessEnv()).toEqual({
      ABAR_TEAM_ACCESS_CODE: undefined,
      ABAR_TEAM_ACCESS_SECRET: undefined,
      VERCEL: false,
    });
  });

  it('refuses a short code or secret', () => {
    vi.stubEnv('ABAR_TEAM_ACCESS_CODE', 'short');
    vi.stubEnv('ABAR_TEAM_ACCESS_SECRET', 'also short');
    expect(() => readTeamAccessEnv()).toThrow(
      /Invalid team access environment variables:[\s\S]*ABAR_TEAM_ACCESS_CODE: Must be at least 16 characters[\s\S]*ABAR_TEAM_ACCESS_SECRET: Must be at least 32 characters/,
    );
  });
});
