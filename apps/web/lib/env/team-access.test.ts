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
      'ABAR_TEAM_ACCESS_CODE is not set. It is the password the team types at /access.',
    ]);
    expect(teamAccessProblems({ server: { ABAR_TEAM_ACCESS_CODE: code } })).toEqual([
      'ABAR_TEAM_ACCESS_SECRET is not set. Use at least 16 random characters, different from the code (nobody types it).',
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

  it('reads the test restaurant, trimmed, and refuses anything but a slug', () => {
    vi.stubEnv('ABAR_TEAM_RESTAURANT_SLUG', ' bella-casa ');
    expect(readTeamAccessEnv().ABAR_TEAM_RESTAURANT_SLUG).toBe('bella-casa');
    vi.stubEnv('ABAR_TEAM_RESTAURANT_SLUG', '');
    expect(readTeamAccessEnv().ABAR_TEAM_RESTAURANT_SLUG).toBeUndefined();
    for (const wrong of ['Bella Casa', 'https://abar.food/r/bella-casa', '/r/bella-casa']) {
      vi.stubEnv('ABAR_TEAM_RESTAURANT_SLUG', wrong);
      expect(() => readTeamAccessEnv()).toThrow(/ABAR_TEAM_RESTAURANT_SLUG/);
    }
  });

  it('reads a table QR code as printed, and refuses anything but a code', () => {
    vi.stubEnv('ABAR_TEAM_TABLE_CODE', ' 7kq2-mxpa ');
    expect(readTeamAccessEnv().ABAR_TEAM_TABLE_CODE).toBe('7KQ2MXPA');
    vi.stubEnv('ABAR_TEAM_TABLE_CODE', '');
    expect(readTeamAccessEnv().ABAR_TEAM_TABLE_CODE).toBeUndefined();
    // Too short, a letter outside the code alphabet (O), and a whole link.
    for (const wrong of ['7KQ2', '7KQ2MXPO', 'https://abar.food/q/7KQ2MXPA']) {
      vi.stubEnv('ABAR_TEAM_TABLE_CODE', wrong);
      expect(() => readTeamAccessEnv()).toThrow(/ABAR_TEAM_TABLE_CODE/);
    }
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

  it('takes a short code, chosen by the team', () => {
    vi.stubEnv('ABAR_TEAM_ACCESS_CODE', ' abc ');
    vi.stubEnv('ABAR_TEAM_ACCESS_SECRET', 'x'.repeat(32));
    vi.stubEnv('VERCEL', '1');
    expect(readTeamAccessEnv()).toEqual({
      ABAR_TEAM_ACCESS_CODE: 'abc',
      ABAR_TEAM_ACCESS_SECRET: 'x'.repeat(32),
      VERCEL: true,
    });
  });

  it('refuses a short secret, which signs the cookie', () => {
    vi.stubEnv('ABAR_TEAM_ACCESS_CODE', 'short');
    vi.stubEnv('ABAR_TEAM_ACCESS_SECRET', 'also short');
    let message = '';
    try {
      readTeamAccessEnv();
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toMatch(
      /Invalid team access environment variables:[\s\S]*ABAR_TEAM_ACCESS_SECRET: Must be at least 16 characters/,
    );
    expect(message).not.toContain('ABAR_TEAM_ACCESS_CODE');
  });

  it('takes a secret of 16 random characters', () => {
    vi.stubEnv('ABAR_TEAM_ACCESS_CODE', 'abc');
    vi.stubEnv('ABAR_TEAM_ACCESS_SECRET', 'k'.repeat(16));
    expect(readTeamAccessEnv().ABAR_TEAM_ACCESS_SECRET).toBe('k'.repeat(16));
    vi.stubEnv('ABAR_TEAM_ACCESS_SECRET', 'k'.repeat(15));
    expect(() => readTeamAccessEnv()).toThrow(
      /ABAR_TEAM_ACCESS_SECRET: Must be at least 16 characters/,
    );
  });

  it('refuses a code over 200 characters', () => {
    vi.stubEnv('ABAR_TEAM_ACCESS_CODE', 'c'.repeat(201));
    vi.stubEnv('ABAR_TEAM_ACCESS_SECRET', 'x'.repeat(32));
    expect(() => readTeamAccessEnv()).toThrow(
      /ABAR_TEAM_ACCESS_CODE: Must be at most 200 characters/,
    );
  });
});
