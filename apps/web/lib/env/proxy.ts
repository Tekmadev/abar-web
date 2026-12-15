import { parseEnv, serverEnvSchema } from './schema';

const proxyEnvSchema = serverEnvSchema.pick({
  VERCEL_ENV: true,
  ABAR_PRELAUNCH: true,
  ABAR_TEAM_ACCESS_CODE: true,
  ABAR_TEAM_ACCESS_SECRET: true,
});

/**
 * The server variables `proxy.ts` uses, read on each request (cheap, and lets tests change
 * them). next.config.ts validates them at build time, so a bad value stops the build rather
 * than failing requests.
 */
export function readProxyEnv() {
  return parseEnv(proxyEnvSchema, process.env, 'proxy');
}
