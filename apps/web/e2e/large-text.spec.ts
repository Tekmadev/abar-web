import { t } from '@tekmadev/abar-shared/copy';

import { openMenus } from './menu-owner';
import { GUEST_PAGES, sticksOut } from './page-fit';
import { expect, test } from './test';

/**
 * Text at twice the size, as people set it in their browser (WCAG 1.4.4). Only Chrome takes the
 * setting as it starts, so these tests have a file of their own.
 */

const OWNER_PAGES = [
  '/dashboard',
  '/dashboard/menu',
  '/dashboard/codes',
  '/dashboard/rewards',
  '/dashboard/staff',
  '/dashboard/settings',
  '/dashboard/setup',
];

test.skip(({ browserName }) => browserName !== 'chromium', 'set when Chrome starts');
test.use({ launchOptions: { args: ['--blink-settings=defaultFontSize=32'] } });

for (const path of GUEST_PAGES) {
  test(`${path} holds`, async ({ page }) => {
    await page.goto(path);
    const body = page.locator('body');
    await expect(body).toHaveCSS('font-size', '32px');
    expect(await sticksOut(page)).toEqual([]);
  });
}

test('a dish and the order hold', async ({ page }) => {
  await page.goto('/r/bella-casa?t=12');
  await page
    .getByRole('button', { name: /^Margherita/ })
    .first()
    .click();
  const add = page.getByRole('dialog').getByRole('button', { name: /^Add to order/ });
  await expect(add).toBeInViewport({ ratio: 1 });
  expect(await sticksOut(page), 'the dish').toEqual([]);
  await add.click();
  const order = page.getByRole('button', { name: new RegExp(`^${t('cart.viewOrder')}`) });
  await expect(order).toBeInViewport({ ratio: 1 });
  expect(await sticksOut(page), 'the menu with the bar of the order').toEqual([]);
  await order.click();
  await expect(page.getByRole('dialog').getByText('Margherita')).toBeVisible();
  expect(await sticksOut(page), 'the order').toEqual([]);
});

test("the dashboard's pages hold", async ({ page, request }, testInfo) => {
  const owner = { areaCode: '873', test: 0 };
  await openMenus(page, request, testInfo, owner, { live: true, open: true });
  for (const path of OWNER_PAGES) {
    await page.goto(path);
    expect(await sticksOut(page), path).toEqual([]);
  }
});
