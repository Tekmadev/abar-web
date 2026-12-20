import { expect, test } from '@playwright/test';
import { t } from '@tekmadev/abar-shared/copy';

const LOADER = 'img[src="/brand/abar-loader-on-cream.svg"]';
const STILL = 'img[src="/brand/abar-symbol-color.svg"]';
/** A page with the Table sun as its welcome (`TableSunArt`). */
const WELCOME = '/g/K7M3QP2AK7M3QP2A';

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

  test("a group link's page shows the logo, and its Table sun settles within five seconds", async ({
    page,
  }) => {
    await page.goto(WELCOME);
    await expect(page.getByRole('img', { name: t('brand.name') })).toBeVisible();
    await expect(page.locator(LOADER)).toBeVisible();
    // The loader plays twice, then the still symbol takes its place (WCAG 2.2.2).
    await expect(page.locator(LOADER)).toBeHidden({ timeout: 5000 });
    await expect(page.locator(STILL)).toBeVisible();
    await expect(page.locator(STILL)).toHaveCSS('opacity', '1');
  });

  test.describe('with Reduce Motion on', () => {
    test.use({ reducedMotion: 'reduce' });

    test("a group link's page shows only the still symbol", async ({ page }) => {
      await page.goto(WELCOME);
      await expect(page.locator(STILL)).toBeVisible();
      await expect(page.locator(STILL)).toHaveCSS('opacity', '1');
      await expect(page.locator(LOADER)).toBeHidden();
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
