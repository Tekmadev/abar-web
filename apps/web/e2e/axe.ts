import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

// WCAG 2.2 AA (build plan section 14). Every page and every theme must be clean.
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

/**
 * Waits until the page's scripts run. Until then some controls wait, faded, as `usePageLive` says;
 * axe would read their colours just before they come on, and judge them as controls that are on.
 */
async function untilLive(page: Page) {
  // React leaves a mark on every element it has taken over.
  await page.waitForFunction(() =>
    [...document.querySelectorAll('button, input, select, textarea')]
      .filter((control) => control.checkVisibility())
      .every((control) => Object.keys(control).some((key) => key.startsWith('__react'))),
  );
  // What it changes once it has, such as switching them on, is drawn a frame later.
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            resolve();
          });
        });
      }),
  );
}

/** Runs axe on the page as it is once its animations have finished, and expects nothing. */
export async function expectNoViolations(page: Page) {
  await untilLive(page);
  // Colours that change while axe reads the page (an order arriving from another test) would be
  // caught half-way: with reduced motion they change at once, as for people who ask for that.
  const reduced = await page.evaluate(
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  await page.emulateMedia({ reducedMotion: 'reduce' });
  // Let open and close animations finish: half-faded text would fail the contrast check.
  // Looping animations (spinners, skeleton shimmer) never finish, so they are left out.
  await page.waitForFunction(() =>
    document
      .getAnimations()
      .filter((animation) => animation.effect?.getTiming().iterations !== Infinity)
      .every((animation) => animation.playState !== 'running'),
  );
  // Next.js takes the old title out a few milliseconds before it puts the new one in, when a link
  // or a choice changes the page. A page that never gets a title fails here.
  await expect(page).toHaveTitle(/\S/);
  const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  if (!reduced) await page.emulateMedia({ reducedMotion: null });
  // Each with where it is and axe's reason (the colours and ratio, for contrast), so a failure
  // in CI says what to fix.
  expect(
    results.violations.map(
      (violation) =>
        `${violation.id}: ${violation.help} ${JSON.stringify(
          violation.nodes.slice(0, 3).map((node) => ({
            target: node.target.join(' '),
            why: node.any[0]?.message ?? node.all[0]?.message ?? node.none[0]?.message,
          })),
        )}`,
    ),
  ).toEqual([]);
}
