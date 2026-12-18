import { clearSession, currentSession } from '@/lib/auth/server';
import { askMenuChat } from '@/lib/chat/ask';
import { readMenuChatEnv } from '@/lib/env/menu-chat';
import { publicEnv } from '@/lib/env/public';
import { reportServerError } from '@/lib/report-server-error';

/**
 * A question to the menu chat (A4, B7), from the restaurant's own page. Under `/r/` and not
 * `/api/`, so proxy.ts sees it: before launch only the Abar team can ask.
 */
export async function POST(request: Request, { params }: RouteContext<'/r/[slug]/ask'>) {
  const { slug } = await params;
  return askMenuChat(request, slug, {
    env: readMenuChatEnv(),
    supabase: {
      url: publicEnv.NEXT_PUBLIC_SUPABASE_URL,
      publishableKey: publicEnv.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    },
    session: currentSession,
    signOut: clearSession,
    reportError: (error) => reportServerError(error, 'menu-chat'),
  });
}
