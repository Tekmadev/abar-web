import { type BrowserContext, type Page } from '@playwright/test';
import { t } from '@tekmadev/abar-shared/copy';
import { tLaunch } from '@tekmadev/abar-shared/copy/launch';
import { tStaff } from '@tekmadev/abar-shared/copy/staff';

import { TEAM_RETURN_COOKIE } from '../lib/access/return-to';
import { newTeamAccess, TEAM_ACCESS_COOKIE } from '../lib/access/token';
import { expectNoViolations } from './axe';
import { E2E_TEAM_ACCESS, PRELAUNCH_BASE_URL } from './prelaunch-server';
import { MOCK } from './supabase-mock';
import { expect, test } from './test';

// Against the second local server (e2e/prelaunch-server.ts): the site as abar.food shows it
// before launch, with team access set up with fictional values. Each code sent counts towards
// the server's limit of 60 tries an hour (lib/access/enter.ts), so most tests here start with
// the cookie set directly and only a few send the form.

test.skip(PRELAUNCH_BASE_URL === undefined, 'Needs the local prelaunch server');
test.use({ baseURL: PRELAUNCH_BASE_URL });

async function giveTeamAccess(context: BrowserContext) {
  await context.addCookies([
    {
      name: TEAM_ACCESS_COOKIE,
      value: newTeamAccess(E2E_TEAM_ACCESS, Date.now()),
      url: PRELAUNCH_BASE_URL,
    },
  ]);
}

const codeField = (page: Page) => page.getByLabel(tStaff('access.codeLabel'));
const submit = (page: Page) => page.getByRole('button', { name: tStaff('access.submit') });
const homeHeading = (page: Page) =>
  page.getByRole('heading', { level: 1, name: t('areas.home.title') });
const startHeading = (page: Page) =>
  page.getByRole('heading', { level: 2, name: tStaff('access.start.title') });
const openingSoonHeading = (page: Page) =>
  page.getByRole('heading', { level: 1, name: tLaunch('title') });

test('everyone else sees only the opening-soon page', async ({ page }) => {
  await page.goto('/r/bella-casa');
  await expect(page).toHaveURL(`${String(PRELAUNCH_BASE_URL)}/`);
  await expect(openingSoonHeading(page)).toBeVisible();
  // Its pictures get past the gate too.
  const table = page.getByRole('img', { name: tLaunch('pictures.table') });
  expect(
    await table.evaluate(async (img: HTMLImageElement) => {
      await img.decode();
      return img.naturalWidth;
    }),
  ).toBeGreaterThan(0);
});

test('search engines get the public pages, and nothing about the ones that are not', async ({
  request,
}) => {
  const home = await request.get('/');
  expect(home.status()).toBe(200);
  const html = await home.text();
  expect(html).toContain('<link rel="canonical" href="https://abar.food"/>');
  expect(html).toContain('<script type="application/ld+json">');
  for (const path of ['/robots.txt', '/sitemap.xml']) {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.status(), path).toBe(200);
    expect(await response.text(), path).not.toMatch(/access|dashboard|orders|\/r\/|\/q\//);
  }
});

test('the access page is open to all, says nothing about the site and is not indexed', async ({
  page,
}) => {
  const response = await page.goto('/access');
  expect(response?.status()).toBe(200);
  await expect(page).toHaveTitle(`${tStaff('access.metaTitle')} · ${t('brand.name')}`);
  await expect(page.getByRole('heading', { level: 1, name: tStaff('access.title') })).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow');
  await expect(codeField(page)).toHaveAttribute('type', 'password');
  await expectNoViolations(page);
});

test('the team enters the code, sees the whole site, then signs out', async ({ page, context }) => {
  await page.goto('/access');

  // From the keyboard: Enter in the field sends the form.
  await codeField(page).fill('not-the-team-code');
  await codeField(page).press('Enter');
  await expect(codeField(page)).toHaveAccessibleDescription(tStaff('access.wrong'));
  await expect(codeField(page)).toBeFocused();
  await expect(codeField(page)).toHaveValue('');
  await expectNoViolations(page);

  await codeField(page).fill(E2E_TEAM_ACCESS.code);
  await submit(page).click();
  // The code leads to what there is to test, on the same page.
  await expect(page).toHaveURL(`${String(PRELAUNCH_BASE_URL)}/access`);
  await expect(startHeading(page)).toBeVisible();

  const cookie = (await context.cookies()).find(({ name }) => name === TEAM_ACCESS_COOKIE);
  expect(cookie).toMatchObject({ httpOnly: true, sameSite: 'Lax', path: '/' });
  const days = ((cookie?.expires ?? 0) * 1000 - Date.now()) / (24 * 60 * 60 * 1000);
  expect(days).toBeGreaterThan(29.9);
  expect(days).toBeLessThanOrEqual(30);

  await page.goto('/r/bella-casa');
  await expect(page.getByRole('heading', { level: 1, name: 'Bella Casa' })).toBeVisible();

  await page.goto('/access');
  await expect(page.getByText(tStaff('access.granted'))).toBeVisible();
  await page.getByRole('button', { name: tStaff('access.signOut') }).click();
  await expect(codeField(page)).toBeVisible();
  expect((await context.cookies()).map(({ name }) => name)).not.toContain(TEAM_ACCESS_COOKIE);

  await page.goto('/r/bella-casa');
  await expect(openingSoonHeading(page)).toBeVisible();
});

test('a table scanned before the code opens once the code is in', async ({ page, context }) => {
  // A teammate's phone without team access scans a table's QR code: the opening-soon page.
  await page.goto(`/q/${MOCK.tableCode}`);
  await expect(openingSoonHeading(page)).toBeVisible();
  // Nothing on the public page points at team access.
  await expect(page.locator('a[href*="/access"]')).toHaveCount(0);

  await page.goto('/access');
  await codeField(page).fill(E2E_TEAM_ACCESS.code);
  await submit(page).click();
  // Straight to the scan's menu, with its table, instead of the list of what to test.
  await expect(page).toHaveURL(`${String(PRELAUNCH_BASE_URL)}/r/bella-casa?t=${MOCK.tableLabel}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Bella Casa' })).toBeVisible();
  await expect(page.getByText(t('app.restaurant.table', { table: MOCK.tableLabel }))).toBeVisible();

  // Only once: the next time the code is entered, the page lists what to test.
  expect((await context.cookies()).map(({ name }) => name)).not.toContain(TEAM_RETURN_COOKIE);
});

test.describe('with team access', () => {
  test.beforeEach(async ({ context }) => {
    await giveTeamAccess(context);
  });

  test('every area of the site opens as it will after launch', async ({ page }) => {
    await page.goto('/');
    await expect(homeHeading(page)).toBeVisible();
    await page.goto('/dashboard');
    await expect(
      page.getByRole('heading', { level: 1, name: tStaff('dashboard.signIn.title') }),
    ).toBeVisible();
    await page.goto('/orders');
    await expect(
      page.getByRole('heading', { level: 1, name: t('areas.orders.title') }),
    ).toBeVisible();
  });

  test('the access page lists what to test, by full address, and a sign-out', async ({ page }) => {
    const base = String(PRELAUNCH_BASE_URL);
    await page.goto('/access');
    await expect(page.getByText(tStaff('access.granted'))).toBeVisible();
    await expect(page.getByText(tStaff('access.grantedHint', { days: 30 }))).toBeVisible();
    await expect(startHeading(page)).toBeVisible();
    const links = page.getByRole('listitem').getByRole('link');
    // ABAR_TEAM_RESTAURANT_SLUG is the seed's Bella Casa on the prelaunch server, and
    // ABAR_TEAM_TABLE_CODE the stand-in's code for its table 12.
    const hrefs = [
      '/r/bella-casa',
      `/q/${MOCK.tableCode}`,
      '/dashboard/setup',
      '/dashboard',
      '/dashboard/menu',
      '/dashboard/codes',
      '/orders',
      '/dashboard/staff',
      '/dashboard/rewards',
      '/dashboard/settings',
      '/orders/redeem',
      '/opening-soon',
    ];
    await expect(links).toHaveCount(hrefs.length);
    for (const [index, path] of hrefs.entries()) {
      await expect(links.nth(index)).toHaveAttribute('href', base + path);
      // The address is written out too, to copy to another device.
      await expect(links.nth(index)).toContainText(base + path);
    }
    await expect(links.first()).toContainText(tStaff('access.start.restaurant.title'));
    await expect(page.getByText(tStaff('access.start.noRestaurant'))).toHaveCount(0);
    await expect(page.getByRole('button', { name: tStaff('access.signOut') })).toBeVisible();
    await expect(codeField(page)).toHaveCount(0);
    await expectNoViolations(page);

    await links.first().click();
    await expect(page).toHaveURL(base + '/r/bella-casa');
    await expect(page.getByRole('heading', { level: 1, name: 'Bella Casa' })).toBeVisible();
  });

  test('the table link opens the menu with the table set, as a scan does', async ({ page }) => {
    await page.goto('/access');
    const table = page.getByRole('link', { name: new RegExp(tStaff('access.start.table.title')) });
    await expect(table).toContainText(tStaff('access.start.table.body'));
    await table.click();
    await expect(page).toHaveURL(`${String(PRELAUNCH_BASE_URL)}/r/bella-casa?t=${MOCK.tableLabel}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Bella Casa' })).toBeVisible();
    await expect(
      page.getByText(t('app.restaurant.table', { table: MOCK.tableLabel })),
    ).toBeVisible();
  });
});
