import type { Locator } from '@playwright/test';
import { t } from '@tekmadev/abar-shared/copy';

import { expectNoViolations } from './axe';
import { expect, test } from './test';

const SEAT_IN = '/brand/abar-seat-in-after-scan-on-cream.svg';
const ARRIVE = '/brand/abar-symbol-arrive-on-cream.svg';
const STILL = '/brand/abar-symbol-color.svg';
const MENU = '/r/bella-casa';
/** A page with the Table sun as its welcome (`TableSunArt`). */
const WELCOME = '/g/K7M3QP2AK7M3QP2A';

/** The file the browser really shows, once it has loaded: `<picture>` swaps it for Reduce Motion. */
const shownPicture = (img: Locator) =>
  img.evaluate((node: HTMLImageElement) =>
    node.complete && node.naturalWidth > 0 ? new URL(node.currentSrc).pathname : null,
  );

test.describe('brand', () => {
  test('the icons, manifest and social image load', async ({ page, request }) => {
    await page.goto('/opening-soon');
    const head = page.locator('head');
    const files = [
      await head.locator('link[rel="icon"][type="image/x-icon"]').getAttribute('href'),
      await head.locator('link[rel="icon"][type="image/svg+xml"]').getAttribute('href'),
      await head.locator('link[rel="apple-touch-icon"]').getAttribute('href'),
      await head.locator('link[rel="manifest"]').getAttribute('href'),
      new URL((await head.locator('meta[property="og:image"]').getAttribute('content')) ?? '')
        .pathname,
    ];
    for (const file of files) {
      expect(file).toBeTruthy();
      const response = await request.get(file ?? '');
      expect(response.status(), file ?? '').toBe(200);
    }
    const manifest = (await (await request.get('/manifest.webmanifest')).json()) as {
      icons: { src: string }[];
    };
    for (const icon of manifest.icons) {
      expect((await request.get(icon.src)).status(), icon.src).toBe(200);
    }
  });

  test("a group link's page shows the logo, and the Table sun arriving once", async ({ page }) => {
    await page.goto(WELCOME);
    await expect(page.getByRole('img', { name: t('brand.name') })).toBeVisible();
    // It plays once, in 2.2 seconds, so nothing on the page keeps moving (WCAG 2.2.2).
    await expect.poll(() => shownPicture(page.locator(`img[src="${ARRIVE}"]`))).toBe(ARRIVE);
  });

  test("a menu's loading screen is in the page's first bytes, and gone when the menu is there", async ({
    page,
    request,
  }) => {
    const html = await (await request.get(MENU)).text();
    expect(html).toContain(SEAT_IN);

    await page.goto(MENU);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator(`img[src="${SEAT_IN}"]`)).toHaveCount(0);
    await expect(page.locator('main')).toHaveCount(1);
  });

  test('a loading screen that stays says in a word that the page is coming', async ({ page }) => {
    await page.goto('/dev/loading');
    const status = page.getByRole('main').getByRole('status');
    await expect(status).toHaveText(t('a11y.loading'));
    await expect.poll(() => shownPicture(status.locator('img'))).toBe(SEAT_IN);
    await expect(status.getByText(t('a11y.loading'))).toHaveCSS('opacity', '1');
    await expectNoViolations(page);
  });

  test.describe('with Reduce Motion on', () => {
    test.use({ reducedMotion: 'reduce' });

    test("a group link's page shows only the still symbol", async ({ page }) => {
      await page.goto(WELCOME);
      await expect.poll(() => shownPicture(page.locator(`img[src="${ARRIVE}"]`))).toBe(STILL);
    });

    test('the loading screen shows the still symbol', async ({ page }) => {
      await page.goto('/dev/loading');
      await expect.poll(() => shownPicture(page.locator(`img[src="${SEAT_IN}"]`))).toBe(STILL);
    });

    test('the brand loader shows the still symbol', async ({ page }) => {
      await page.goto('/dev/components');
      const loaders = page.locator('#brand [role="status"] img');
      await expect(loaders.first()).toBeVisible();
      for (const loader of await loaders.all()) {
        expect(await loader.evaluate((img: HTMLImageElement) => img.currentSrc)).toMatch(
          /\/brand\/abar-symbol-(color|reversed)\.svg$/,
        );
      }
    });
  });
});
