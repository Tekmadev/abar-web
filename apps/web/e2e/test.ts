import { expect, test as base } from '@playwright/test';

/**
 * Playwright's `test`, which also fails when a page asks for something the content security
 * policy forbids (lib/security/content-security-policy.ts). Browsers say so in the console.
 */
export const test = base.extend<{ contentSecurityPolicy: undefined }>({
  contentSecurityPolicy: [
    async ({ context }, use) => {
      const refused: string[] = [];
      context.on('console', (message) => {
        if (message.text().includes('Content Security Policy')) refused.push(message.text());
      });
      await use(undefined);
      expect(refused, 'nothing the content security policy forbids').toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
