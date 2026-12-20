import { t } from '@tekmadev/abar-shared/copy';

import { GUEST_PAGES, sticksOut } from './page-fit';
import { expect, test } from './test';

/** Pages hold on the narrowest screen and with only a keyboard (WCAG 1.4.10, 2.4.2 and 2.4.11). */

test.describe('a screen 320 wide', () => {
  test.use({ viewport: { width: 320, height: 640 } });

  for (const path of GUEST_PAGES) {
    test(`${path} holds`, async ({ page }) => {
      await page.goto(path);
      expect(await sticksOut(page)).toEqual([]);
    });
  }
});

test('the keyboard never reaches something behind a bar on the menu', async ({
  page,
  browserName,
}) => {
  await page.goto('/r/bella-casa?t=12');
  await expect(page.getByRole('button', { name: t('chat.title') })).toBeVisible();
  const next = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
  const covered = () =>
    page.evaluate(() => {
      const reached = document.activeElement;
      if (!(reached instanceof HTMLElement) || reached === document.body) return null;
      const { left, top, width, height } = reached.getBoundingClientRect();
      const there = document.elementFromPoint(left + width / 2, top + height / 2);
      return reached.contains(there) ? null : (reached.ariaLabel ?? reached.innerText);
    });
  for (let step = 0; step < 35; step += 1) {
    await page.keyboard.press(next);
    await expect.poll(covered, `going down, step ${String(step)}`).toBeNull();
  }
  for (let step = 0; step < 20; step += 1) {
    await page.keyboard.press(`Shift+${next}`);
    await expect.poll(covered, `going back up, step ${String(step)}`).toBeNull();
  }
});

for (const [path, title] of [
  ['/r/nobody-here', t('app.restaurant.notFoundTitle')],
  ['/r/broken-kitchen', t('app.restaurant.loadError')],
  ['/q/unknown-code', t('app.restaurant.notFoundTitle')],
  ['/q/unavailable?code=ERR5RVR9', t('app.restaurant.loadError')],
  ['/this-page-does-not-exist', t('errors.notFound')],
] as const) {
  test(`${path} says what went wrong in its title`, async ({ page }) => {
    await page.goto(path);
    await expect(page).toHaveTitle(`${title} · ${t('brand.name')}`);
  });
}
