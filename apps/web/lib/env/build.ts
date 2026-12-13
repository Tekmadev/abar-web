/**
 * Values fixed when the site is built (next.config.ts, `env`), not read from the environment
 * at run time. Next.js writes them into the code at build time.
 */

/** The year of the build, for the copyright line (lib/legal/copyright.ts). */
export function buildYear(): string | undefined {
  return process.env.ABAR_BUILD_YEAR;
}
