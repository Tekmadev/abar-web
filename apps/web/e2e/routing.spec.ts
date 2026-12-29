import { t } from '@tekmadev/abar-shared/copy';
import { tLaunch } from '@tekmadev/abar-shared/copy/launch';
import { tLegal } from '@tekmadev/abar-shared/copy/legal';
import { tStaff } from '@tekmadev/abar-shared/copy/staff';

import { expect, test } from './test';

test.describe('areas', () => {
  test('home page', async ({ page }) => {
    await page.goto('/');
    await expect(
      page.getByRole('heading', { level: 1, name: t('areas.home.title') }),
    ).toBeVisible();
    await expect(page).toHaveTitle(t('brand.name'));
  });

  test('the dashboard asks an owner to sign in', async ({ page }) => {
    await page.goto('/dashboard');
    await expect(
      page.getByRole('heading', { level: 1, name: tStaff('dashboard.signIn.title') }),
    ).toBeVisible();
  });

  test('orders placeholder', async ({ page }) => {
    await page.goto('/orders');
    await expect(
      page.getByRole('heading', { level: 1, name: t('areas.orders.title') }),
    ).toBeVisible();
  });

  test("restaurant page shows the restaurant's menu in its colors", async ({ page }) => {
    await page.goto('/r/bella-casa');
    await expect(page).toHaveTitle(`Bella Casa · ${t('brand.name')}`);
    const header = page.getByRole('banner');
    await expect(header.getByRole('heading', { level: 1, name: 'Bella Casa' })).toBeVisible();
    // The header band is drawn in Bella Casa's own header color (#A3162B in the seed).
    await expect(header).toHaveCSS('background-color', 'rgb(163, 22, 43)');
  });

  for (const path of ['/r/Not_A_Slug', '/r/nobody-here']) {
    test(`a restaurant that does not exist (${path}) shows not found and is not indexed`, async ({
      page,
    }) => {
      await page.goto(path);
      await expect(
        page.getByRole('heading', { level: 1, name: t('app.restaurant.notFoundTitle') }),
      ).toBeVisible();
      await expect(page.locator('meta[name="robots"][content*="noindex"]').first()).toBeAttached();
    });
  }

  test('opening-soon page', async ({ page }) => {
    // The page abar.food shows before launch. The redirect rules around it are unit tested
    // (lib/routing/prelaunch.test.ts, proxy.test.ts); this build runs with them off.
    await page.goto('/opening-soon');
    await expect(page.getByRole('heading', { level: 1, name: tLaunch('title') })).toBeVisible();
    await expect(page).toHaveTitle(`${t('brand.name')} · ${tLaunch('metaTitle')}`);
    await expect(page.getByText(tLaunch('signoff'))).toBeVisible();
    await expect(page.locator('[lang="bn"]')).toHaveCount(0);
    // The restaurant lead form is off unless ABAR_LEAD_FORM is set, and this build leaves it off.
    await expect(page.getByRole('heading', { name: t('leads.heading') })).toHaveCount(0);
    await expect(page.locator('form')).toHaveCount(0);
  });

  test('privacy notice', async ({ page }) => {
    // The public site publishes the notice only with the lead form or ABAR_LEGAL_PAGES on
    // (lib/legal/page-view.ts, unit tested). E2E builds always have dev pages (they need
    // /dev/opening-soon), and with dev pages the notice shows in full: never the short "being
    // finalised" view here.
    const response = await page.goto('/privacy');
    expect(response?.status()).toBe(200);
    await expect(page).toHaveTitle(`${tLegal('privacy.metaTitle')} · ${t('brand.name')}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(tLegal('privacy.title'));
    await expect(page.getByText(tLegal('privacy.updated'))).toBeVisible();
    await expect(
      page.getByRole('heading', { level: 2, name: tLegal('privacy.contactTitle') }),
    ).toBeVisible();
    await expect(page.getByText(tLegal('privacy.pendingTitle'))).toHaveCount(0);
  });

  test('terms of use', async ({ page }) => {
    // Published on the same rule as the privacy notice, so in full here too.
    const response = await page.goto('/terms');
    expect(response?.status()).toBe(200);
    await expect(page).toHaveTitle(`${tLegal('terms.metaTitle')} · ${t('brand.name')}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(tLegal('terms.title'));
    await expect(page.getByText(tLegal('terms.updated'))).toBeVisible();
    await expect(
      page.getByRole('heading', { level: 2, name: tLegal('terms.lawTitle') }),
    ).toBeVisible();
    await expect(page.getByText(tLegal('terms.pendingTitle'))).toHaveCount(0);
  });

  test('unknown pages return 404', async ({ page }) => {
    const response = await page.goto('/this-page-does-not-exist');
    expect(response?.status()).toBe(404);
    await expect(page.getByRole('heading', { level: 1, name: t('errors.notFound') })).toBeVisible();
  });
});

test.describe('host routing', () => {
  test('the dashboard host serves the dashboard at its root', async ({ request }) => {
    const response = await request.get('/', { headers: { host: 'dashboard.abar.food' } });
    expect(response.status()).toBe(200);
    expect(await response.text()).toContain(tStaff('dashboard.title'));
  });

  test('a dashboard path on the diner host moves to the dashboard host in one hop', async ({
    request,
  }) => {
    const response = await request.get('/dashboard?tab=offers', {
      headers: { host: 'www.abar.food' },
      maxRedirects: 0,
    });
    expect(response.status()).toBe(308);
    expect(response.headers().location).toBe('https://dashboard.abar.food/?tab=offers');
  });
});

test.describe('search engines', () => {
  test('robots.txt opens the site and names the sitemap', async ({ request }) => {
    const response = await request.get('/robots.txt');
    expect(response.status()).toBe(200);
    expect((await response.text()).trim().split(/\n+/)).toEqual([
      'User-Agent: *',
      'Allow: /',
      'Sitemap: https://abar.food/sitemap.xml',
    ]);
  });

  test('the sitemap names the public pages and nothing else', async ({ request }) => {
    const response = await request.get('/sitemap.xml');
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain('xml');
    const xml = await response.text();
    expect([...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map(([, url]) => url)).toEqual([
      'https://abar.food/',
      'https://abar.food/privacy',
      'https://abar.food/terms',
    ]);
  });

  for (const [path, address] of [
    ['/opening-soon', 'https://abar.food'],
    ['/privacy', 'https://abar.food/privacy'],
    ['/terms', 'https://abar.food/terms'],
    ['/r/bella-casa?ref=somewhere', 'https://abar.food/r/bella-casa'],
  ] as const) {
    test(`${path} names its one address and may be indexed`, async ({ page }) => {
      await page.goto(path);
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', address);
      await expect(page.locator('meta[name="robots"]')).toHaveCount(0);
    });
  }
});

test('health check', async ({ request }) => {
  const response = await request.get('/api/health');
  expect(response.status()).toBe(200);
  expect(response.headers()['cache-control']).toContain('no-store');
  const body = (await response.json()) as { status: string };
  expect(body.status).toBe('ok');
});

test('security headers', async ({ request }) => {
  const headers = (await request.get('/')).headers();
  expect(headers['x-frame-options']).toBe('DENY');
  expect(headers['x-content-type-options']).toBe('nosniff');
  expect(headers['strict-transport-security']).toContain('max-age=');
  expect(headers['x-powered-by']).toBeUndefined();
});
