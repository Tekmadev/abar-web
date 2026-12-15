/** @vitest-environment node */
import { afterEach, describe, expect, it, vi } from 'vitest';

import { teamAccessConfig, teamAccessStatus } from './config';
import { newTeamAccess } from './token';

const code = 'example-team-code';
const secret = 'x'.repeat(32);
const env = { ABAR_TEAM_ACCESS_CODE: code, ABAR_TEAM_ACCESS_SECRET: secret };
const NOW = Date.parse('2026-12-15T16:00:00.000Z');

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('teamAccessConfig', () => {
  it('is off unless both the code and the secret are set', () => {
    expect(teamAccessConfig({})).toBeUndefined();
    expect(teamAccessConfig({ ABAR_TEAM_ACCESS_CODE: code })).toBeUndefined();
    expect(teamAccessConfig({ ABAR_TEAM_ACCESS_SECRET: secret })).toBeUndefined();
    expect(teamAccessConfig(env)).toEqual({ code, secret });
  });
});

describe('teamAccessStatus', () => {
  it('is off without the settings, whatever the cookie', () => {
    expect(teamAccessStatus(newTeamAccess({ code, secret }, NOW), {}, NOW)).toBe('off');
  });

  it('grants a valid cookie and nothing else', () => {
    expect(teamAccessStatus(newTeamAccess({ code, secret }, NOW), env, NOW)).toBe('granted');
    expect(teamAccessStatus(undefined, env, NOW)).toBe('none');
    expect(teamAccessStatus('v1.1.x', env, NOW)).toBe('none');
  });

  it('reads the running server and its clock by default', () => {
    vi.stubEnv('ABAR_TEAM_ACCESS_CODE', code);
    vi.stubEnv('ABAR_TEAM_ACCESS_SECRET', secret);
    expect(teamAccessStatus(newTeamAccess({ code, secret }, Date.now()))).toBe('granted');
    vi.stubEnv('ABAR_TEAM_ACCESS_CODE', '');
    expect(teamAccessStatus(newTeamAccess({ code, secret }, Date.now()))).toBe('off');
  });
});
