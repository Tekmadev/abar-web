'use server';

import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { after } from 'next/server';

import { publicEnv } from '@/lib/env/public';
import { readTeamAccessEnv } from '@/lib/env/team-access';
import { createWindowLimiter } from '@/lib/rate-limit';
import { reportServerError } from '@/lib/report-server-error';
import { ACCESS_PATH } from '@/lib/routing/prelaunch';

import { teamAccessConfig } from './config';
import { enterTeamAccess, TEAM_ACCESS_LIMITS, type TeamAccessResult } from './enter';
import type { TeamAccessFormState } from './state';
import { TEAM_ACCESS_COOKIE, teamAccessCookieOptions } from './token';

const AREA = 'team-access';

/** Tries at /access, kept for as long as this server instance lives (see enter.ts). */
const limiter = createWindowLimiter(TEAM_ACCESS_LIMITS);

/**
 * The team access form's server action (`useActionState`). With the right code it sets the
 * cookie and goes to the home page, which proxy.ts then shows in full. Every other outcome is a
 * state the form shows; it never throws.
 */
export async function enterTeamAccessAction(
  _previous: TeamAccessFormState,
  formData: FormData,
): Promise<TeamAccessFormState> {
  let result: TeamAccessResult;
  let host: string;
  try {
    const env = readTeamAccessEnv();
    const requestHeaders = await headers();
    host = requestHeaders.get('host') ?? '';
    result = enterTeamAccess(formData, {
      config: teamAccessConfig(env),
      ip: env.VERCEL ? (requestHeaders.get('x-real-ip') ?? undefined) : undefined,
      limiter,
      now: Date.now(),
    });
  } catch (error) {
    after(() => reportServerError(error, AREA));
    return { status: 'error' };
  }
  if (result.status !== 'granted') return result;

  const cookieStore = await cookies();
  cookieStore.set(
    TEAM_ACCESS_COOKIE,
    result.cookie,
    teamAccessCookieOptions(host, publicEnv.NEXT_PUBLIC_ROOT_DOMAIN),
  );
  redirect(ACCESS_PATH);
}

/** Removes team access from this browser, then shows /access again (with the form). */
export async function signOutTeamAccessAction(): Promise<void> {
  const host = (await headers()).get('host') ?? '';
  const cookieStore = await cookies();
  cookieStore.set(
    TEAM_ACCESS_COOKIE,
    '',
    teamAccessCookieOptions(host, publicEnv.NEXT_PUBLIC_ROOT_DOMAIN, 0),
  );
  redirect(ACCESS_PATH);
}
