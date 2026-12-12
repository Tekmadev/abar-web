import { expect, test } from '@playwright/test';
import { t } from '@tekmadev/abar-shared/copy';

test.describe('areas', () => {
  test('home page', async ({ page }) => {
    await page.goto('/');
    await expect(
      page.getByRole('heading', { level: 1, name: t('areas.home.title') }),
    ).toBeVisible();
    await expect(page).toHaveTitle(t('brand.name'));
  });

  test('dashboard placeholder', async ({ page }) => {
    await page.goto('/dashboard');
    await expect(
      page.getByRole('heading', { level: 1, name: t('areas.dashboard.title') }),
    ).toBeVisible();
  });

  test('orders placeholder', async ({ page }) => {
    await page.goto('/orders');
    await expect(
      page.getByRole('heading', { level: 1, name: t('areas.orders.title') }),
    ).toBeVisible();
  });

  test('restaurant page uses the restaurant theme', async ({ page }) => {
    await page.goto('/r/bella-casa');
    const title = t('areas.diner.title', { restaurant: 'Bella Casa' });
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
    await expect(page.locator('[data-abar-theme="bella-casa"]')).toHaveCount(1);
  });

  test('a restaurant slug that cannot exist shows not found and is not indexed', async ({
    page,
  }) => {
    await page.goto('/r/Not_A_Slug');
    await expect(page.getByRole('heading', { level: 1, name: t('errors.notFound') })).toBeVisible();
    await expect(page.locator('meta[name="robots"][content*="noindex"]').first()).toBeAttached();
  });

  test('opening-soon page', async ({ page }) => {
    // The page abar.food shows before launch. The redirect rules around it are unit tested
    // (lib/routing/prelaunch.test.ts, proxy.test.ts); this build runs with them off.
    await page.goto('/opening-soon');
    await expect(page.getByRole('heading', { level: 1, name: t('launch.title') })).toBeVisible();
    await expect(page).toHaveTitle(`${t('launch.metaTitle')} · ${t('brand.name')}`);
    await expect(page.getByText(t('launch.signoff'))).toBeVisible();
    await expect(page.locator('[lang="bn"]')).toHaveCount(0);
    // The restaurant lead form is off unless ABAR_LEAD_FORM is set, and this build leaves it off.
    await expect(page.getByRole('heading', { name: t('leads.heading') })).toHaveCount(0);
    await expect(page.locator('form')).toHaveCount(0);
  });

  test('privacy notice', async ({ page }) => {
    // Business details are not filled in yet, so this build shows either the draft (dev pages
    // on, with [missing: ...] markers) or the short "being finalised" notice.
    const response = await page.goto('/privacy');
    expect(response?.status()).toBe(200);
    await expect(page).toHaveTitle(`${t('privacy.metaTitle')} · ${t('brand.name')}`);
    await expect(
      page.getByRole('heading', {
        level: 1,
        name: new RegExp(`^(${t('privacy.title')}|${t('privacy.pendingTitle')})$`),
      }),
    ).toBeVisible();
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
    expect(await response.text()).toContain(t('areas.dashboard.title'));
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
