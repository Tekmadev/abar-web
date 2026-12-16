'use server';

import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { after } from 'next/server';

import { sessionCookieOptions } from '@/lib/auth/session';
import { publicEnv } from '@/lib/env/public';
import { readTeamAccessEnv } from '@/lib/env/team-access';
import { createWindowLimiter } from '@/lib/rate-limit';
import { reportServerError } from '@/lib/report-server-error';
import { openQrCode } from '@/lib/restaurants/open-qr';
import { ACCESS_PATH } from '@/lib/routing/prelaunch';
import { QR_SOURCE_COOKIE, QR_SOURCE_SECONDS } from '@/lib/welcome/cookies';

import { teamAccessConfig } from './config';
import { enterTeamAccess, TEAM_ACCESS_LIMITS, type TeamAccessResult } from './enter';
import { TEAM_RETURN_COOKIE, teamReturnPath } from './return-to';
import type { TeamAccessFormState } from './state';
import { TEAM_ACCESS_COOKIE, teamAccessCookieOptions } from './token';

const AREA = 'team-access';

/** Tries at /access, kept for as long as this server instance lives (see enter.ts). */
const limiter = createWindowLimiter(TEAM_ACCESS_LIMITS);

/**
 * The team access form's server action (`useActionState`). With the right code it sets the
 * cookie, then goes back to where the opening-soon page stopped this browser (a table's QR code,
 * say: lib/access/return-to.ts), or else to /access, which then lists what there is to test.
 * Every other outcome is a state the form shows; it never throws.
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
  const rootDomain = publicEnv.NEXT_PUBLIC_ROOT_DOMAIN;
  cookieStore.set(TEAM_ACCESS_COOKIE, result.cookie, teamAccessCookieOptions(host, rootDomain));
  const returnTo = teamReturnPath(cookieStore.get(TEAM_RETURN_COOKIE)?.value);
  if (cookieStore.has(TEAM_RETURN_COOKIE)) {
    cookieStore.set(TEAM_RETURN_COOKIE, '', teamAccessCookieOptions(host, rootDomain, 0));
  }
  // A QR code's address is a route, not a page, and a redirect from an action cannot follow
  // it: open the code here, as the route does, and go to where it leads.
  const qrCode = returnTo === null ? undefined : /^\/q\/([^/?]+)$/.exec(returnTo)?.[1];
  if (qrCode === undefined) redirect(returnTo ?? ACCESS_PATH);
  const { path, keep } = await openQrCode(qrCode);
  if (keep !== null) {
    cookieStore.set(QR_SOURCE_COOKIE, keep, {
      ...sessionCookieOptions(host),
      maxAge: QR_SOURCE_SECONDS,
    });
  }
  redirect(path);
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
