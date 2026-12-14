import { connection } from 'next/server';

import { ANDROID_APPS, assetLinks, includeTestBuilds } from '@/lib/app-links/android';
import { readProxyEnv } from '@/lib/env/proxy';

/**
 * Android App Links: which apps may open abar.food links. proxy.ts never sees `.well-known/`, so
 * the opening-soon page does not hide this file before launch.
 */
export async function GET(): Promise<Response> {
  await connection();
  const env = readProxyEnv();
  const statements = assetLinks(ANDROID_APPS, {
    includeTestBuilds: includeTestBuilds({ vercelEnv: env.VERCEL_ENV, flag: env.ABAR_PRELAUNCH }),
  });
  return Response.json(statements, {
    headers: { 'Cache-Control': 'public, max-age=3600' },
  });
}
