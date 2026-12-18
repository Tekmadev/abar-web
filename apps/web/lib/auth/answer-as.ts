import 'server-only';

import { after } from 'next/server';

import { reportServerError } from '@/lib/report-server-error';

import type { Session } from './session';
import { UserApiError } from './user-api';

/** A call that gave no answer of its own: the sign-in is gone, or the database out of reach. */
export interface NotDone {
  ok: false;
  error: 'signed_out' | 'unavailable';
}

/**
 * Runs a server action's database call as the session `read` gives (an Orders screen's, an
 * owner's), and turns every failure into an answer, so nothing throws to the browser. `area`
 * names the part of the site in a report.
 */
export async function answerAs<T>(
  read: () => Promise<Session | null>,
  area: string,
  run: (accessToken: string) => Promise<T>,
): Promise<T | NotDone> {
  try {
    const session = await read();
    if (session === null) return { ok: false, error: 'signed_out' };
    return await run(session.accessToken);
  } catch (error) {
    if (error instanceof UserApiError && error.failure === 'signed_out') {
      return { ok: false, error: 'signed_out' };
    }
    // The network at the restaurant drops now and then: not worth a report each time. An answer
    // that does not match the schema is, and carries its cause.
    const offline =
      error instanceof UserApiError &&
      error.failure === 'unavailable' &&
      !(error.cause instanceof Error && error.cause.name === 'ZodError');
    if (!offline) after(() => reportServerError(error, area));
    return { ok: false, error: 'unavailable' };
  }
}
