import type { Page } from '@playwright/test';

import { expectNoViolations } from './axe';
import { expect } from './test';

/** Guest pages that have to hold on a narrow screen and with large text. */
export const GUEST_PAGES = [
  '/r/bella-casa?t=12',
  // With "100% Halal" and who certified it in its header.
  '/r/cedar-table?t=12',
  '/dev/claim',
  '/dev/reward',
  '/opening-soon',
  '/delete-account',
  '/terms',
];

/**
 * Waits for a page's own content. A waiting page has its title already, and what comes in the place
 * of its grey blocks would be missed, or be read while it is still being drawn.
 */
async function drawn(page: Page) {
  await expect(page.locator('.animate-shimmer').filter({ visible: true })).toHaveCount(0);
}

/** What sticks out of the page at the side, and the controls and lines whose words do not fit. */
export async function sticksOut(page: Page): Promise<string[]> {
  // By its tag: an open sheet takes the rest of the page away from assistive technology.
  await expect(page.locator('h1').filter({ visible: true }).first()).toBeVisible();
  await drawn(page);
  return page.evaluate(() => {
    const found: string[] = [];
    const root = document.documentElement;
    if (root.scrollWidth > root.clientWidth + 1) {
      found.push(`the page: ${String(root.scrollWidth)} of ${String(root.clientWidth)}`);
    }
    for (const control of document.querySelectorAll<HTMLElement>('button, a, h1, h2, h3, p')) {
      // Words only a screen reader gets have no place of their own. Without words, what is wider
      // is the area a finger may touch, such as a switch's.
      if (control.closest('.sr-only') !== null) continue;
      const words = control.innerText.trim();
      if (words === '' || control.scrollWidth <= control.clientWidth + 1) continue;
      if (control.getAttribute('role') === 'switch') {
        // Its touch area is wider than it is, also beside "On": what counts is what is in it.
        const inside = document.createRange();
        inside.selectNodeContents(control);
        const [box, content] = [control.getBoundingClientRect(), inside.getBoundingClientRect()];
        if (content.left >= box.left - 1 && content.right <= box.right + 1) continue;
      }
      found.push(words);
    }
    return found;
  });
}

/** What every page has to pass, in each of its states: axe, and everything fits. */
export async function checkPage(page: Page) {
  await drawn(page);
  await expectNoViolations(page);
  expect(await sticksOut(page), 'what does not fit').toEqual([]);
}
