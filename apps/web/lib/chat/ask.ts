import 'server-only';

import { type ChatErrorCode, chatErrorCode } from '@tekmadev/abar-shared/chat';
import { MenuChatInput } from '@tekmadev/abar-shared/schemas';

import type { Session } from '@/lib/auth/session';
import type { MenuChatEnv } from '@/lib/env/menu-chat';

/**
 * A guest's question about a menu, passed on to the `menu-chat` Edge Function and its answer
 * passed back as it is written (server-sent events, read by lib/chat/use-menu-chat.ts). The
 * browser never talks to Supabase itself: the session stays in its httpOnly cookie, and the
 * secret key, which lets this server say whose address a question comes from, stays here.
 */

/** Longer than the function gives itself, so it ends the answer, not this. */
export const MENU_CHAT_TIMEOUT_MS = 45_000;

export interface AskDeps {
  env: MenuChatEnv;
  supabase: { url: string | undefined; publishableKey: string | undefined };
  /** The guest's session, refreshed, or null without an account. */
  session: () => Promise<Session | null>;
  /** Signs the guest out here: Supabase no longer takes their session. */
  signOut: () => Promise<void>;
  reportError: (error: unknown) => Promise<void>;
}

export class MenuChatError extends Error {
  override name = 'MenuChatError';
}

function refuse(error: ChatErrorCode | 'bad_request' | 'not_found', status: number): Response {
  return Response.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } });
}

/** Questions cost money: only Abar's own pages may send them, not another site's. */
function fromThisSite(request: Request): boolean {
  const site = request.headers.get('sec-fetch-site');
  if (site !== null) return site === 'same-origin';
  const origin = request.headers.get('origin');
  return origin === null || URL.parse(origin)?.host === request.headers.get('host');
}

export async function askMenuChat(
  request: Request,
  slug: string,
  { env, supabase, session: readSession, signOut, reportError }: AskDeps,
): Promise<Response> {
  if (!env.ABAR_MENU_CHAT) return refuse('not_found', 404);
  if (!fromThisSite(request)) return refuse('bad_request', 403);
  const body: unknown = await request.json().catch(() => null);
  const input = MenuChatInput.safeParse({
    ...(typeof body === 'object' ? body : {}),
    restaurantSlug: slug,
  });
  if (!input.success) return refuse('bad_request', 400);

  const key = env.SUPABASE_SECRET_KEY ?? supabase.publishableKey;
  if (supabase.url === undefined || key === undefined) {
    await reportError(new MenuChatError('Supabase is not configured for this build.'));
    return refuse('unavailable', 503);
  }
  const session = await readSession();
  // Only Vercel's own header is trustworthy; a browser can send any other.
  const address = env.VERCEL ? request.headers.get('x-real-ip') : null;

  let answer: Response;
  try {
    answer = await fetch(`${supabase.url.replace(/\/+$/, '')}/functions/v1/menu-chat`, {
      method: 'POST',
      headers: {
        apikey: key,
        'content-type': 'application/json',
        accept: 'text/event-stream',
        ...(session === null ? {} : { authorization: `Bearer ${session.accessToken}` }),
        ...(address === null ? {} : { 'x-abar-client-address': address }),
      },
      body: JSON.stringify(input.data),
      cache: 'no-store',
      // A guest who leaves stops the answer, and what it costs.
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(MENU_CHAT_TIMEOUT_MS)]),
    });
  } catch (error) {
    if (!request.signal.aborted) {
      await reportError(new MenuChatError('menu-chat could not be reached.', { cause: error }));
    }
    return refuse('unavailable', 503);
  }

  if (answer.ok && answer.body !== null) {
    return new Response(answer.body, {
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-store, no-transform',
        'X-Accel-Buffering': 'no',
      },
    });
  }
  const code = chatErrorCode(await answer.json().catch(() => null));
  if (code === 'signed_out') await signOut();
  // A restaurant without a chat is a 404; anything else unexpected is worth knowing about.
  if (code === 'unavailable' && answer.status !== 404) {
    await reportError(new MenuChatError(`menu-chat answered ${String(answer.status)}.`));
  }
  return refuse(code, answer.status);
}
