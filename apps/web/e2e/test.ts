import { type ConsoleMessage, expect, test as base } from '@playwright/test';

import { TURNSTILE_MOCK, turnstileScript } from './turnstile-mock';

/**
 * Playwright's own request: while it records a trace, it loads a picture that came back empty a
 * second time, also one the page keeps in memory (`blob:`). That names no script, as a request
 * the page makes does.
 */
const fromTheRecorder = (message: ConsoleMessage) =>
  message.text().startsWith("Connecting to 'blob:") && message.location().url === '';

/**
 * Playwright's `test`, which also fails when a page asks for something the content security
 * policy forbids (lib/security/content-security-policy.ts). Browsers say so in the console. The
 * check against robots is played by e2e/turnstile-mock.ts, so no test asks Cloudflare.
 */
export const test = base.extend<{ contentSecurityPolicy: undefined; robotCheck: undefined }>({
  robotCheck: [
    async ({ context }, use) => {
      await context.route(TURNSTILE_MOCK.scriptUrl, (route) =>
        route.fulfill({ contentType: 'text/javascript', body: turnstileScript }),
      );
      await use(undefined);
    },
    { auto: true },
  ],
  contentSecurityPolicy: [
    async ({ context }, use) => {
      const refused: string[] = [];
      context.on('console', (message) => {
        if (!message.text().includes('Content Security Policy') || fromTheRecorder(message)) return;
        refused.push(message.text());
      });
      await use(undefined);
      expect(refused, 'nothing the content security policy forbids').toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
