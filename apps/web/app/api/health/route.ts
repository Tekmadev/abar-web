import { connection } from 'next/server';

import { serverEnv } from '@/lib/env/server';

/** Liveness check for uptime monitors and deploy checks. Never cached. */
export async function GET(): Promise<Response> {
  await connection();
  return Response.json(
    {
      status: 'ok',
      environment: serverEnv.VERCEL_ENV ?? serverEnv.NODE_ENV,
      time: new Date().toISOString(),
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
