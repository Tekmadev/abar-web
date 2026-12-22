import { type Page, type TestInfo } from '@playwright/test';
import { t } from '@tekmadev/abar-shared/copy';

import { expectNoViolations } from './axe';
import { MOCK, SUPABASE_MOCK_KEY, SUPABASE_MOCK_URL } from './supabase-mock';
import { expect, test } from './test';

// Ordering on the web (W6a), against the Supabase stand-in (supabase-mock.ts), which prices the
// order with the shared rules and keeps it until it stops. Bella Casa has tables 12 and 14. A
// test moves an order along as the kitchen would, through the stand-in.

/**
 * A fictional 555-01xx number of the test's own, after the ones the welcome gift tests use
 * (0100 to 0179): each project and retry gets another.
 */
function dinerNumber(testInfo: TestInfo, test: number): string {
  const projects = testInfo.config.projects.map((project) => project.name);
  const slot = 80 + projects.indexOf(testInfo.project.name) * 5 + testInfo.retry * 2 + test;
  return `416555${String(100 + slot).padStart(4, '0')}`;
}

const orderBar = (page: Page) => page.getByRole('button', { name: /^View order,/ });
const orderSheet = (page: Page) => page.getByRole('dialog', { name: t('cart.title') });
const placeButton = (page: Page) =>
  orderSheet(page).getByRole('button', { name: /^Place order · \$/ });
// Next.js keeps pages already seen in the document, hidden, for going back: look only at
// what shows.
const shown = (page: Page, text: string) => page.getByText(text).filter({ visible: true });

/** Adds a tiramisu (no choices) from the menu and opens the order. */
async function orderTiramisu(page: Page, path: string) {
  await page.goto(path);
  await page.getByRole('button', { name: 'Add Tiramisu', exact: true }).first().click();
  await orderBar(page).click();
  await expect(orderSheet(page)).toBeVisible();
}

const ORDER_URL = /\/r\/bella-casa\/order\/([0-9a-f-]{36})(\?new=1)?$/;

function orderIdOf(page: Page): string {
  const id = ORDER_URL.exec(new URL(page.url()).pathname + new URL(page.url()).search)?.[1];
  if (id === undefined) throw new Error(`Not an order page: ${page.url()}`);
  return id;
}

test.describe('ordering', () => {
  test('a diner orders from their table and follows the order as the kitchen works', async ({
    page,
    request,
  }) => {
    await orderTiramisu(page, `/q/${MOCK.tableCode}`);
    const sheet = orderSheet(page);
    await expect(sheet.getByText(t('cart.table', { table: '12' }))).toBeVisible();
    await expect(sheet.getByText(t('cart.payAtTable'))).toBeVisible();
    await sheet
      .getByRole('textbox', { name: new RegExp(t('cart.notesLabel')) })
      .fill('Birthday, one candle please');
    await expectNoViolations(page);
    await placeButton(page).click();

    // A7: the order, as the kitchen got it.
    await expect(page).toHaveURL(ORDER_URL);
    const id = orderIdOf(page);
    await expect(
      page.getByRole('heading', { level: 1, name: t('order.placedTitle') }),
    ).toBeVisible();
    await expect(page.getByRole('region', { name: /^Order #\d+$/ })).toBeVisible();
    await expect(shown(page, t('order.statusDetail.received'))).toBeVisible();
    await expect(shown(page, 'Birthday, one candle please')).toBeVisible();
    await expect(shown(page, t('order.liveHint'))).toBeVisible();
    await expectNoViolations(page);

    // The kitchen starts on it: the page follows on its own, within a few seconds.
    const moved = await request.post(`${SUPABASE_MOCK_URL}/mock/orders/${id}`, {
      headers: { apikey: SUPABASE_MOCK_KEY },
      data: { status: 'preparing' },
    });
    expect(moved.ok()).toBe(true);
    await expect(shown(page, t('order.statusDetail.preparing'))).toBeVisible({ timeout: 15_000 });
    await expect(
      page
        .getByRole('list', { name: t('order.progress') })
        .getByRole('listitem')
        .filter({ hasText: t('order.status.preparing') }),
    ).toHaveAttribute('aria-current', 'step');

    // Back to the same table's menu, with an empty order.
    await page.getByRole('link', { name: t('order.backToMenu') }).click();
    await expect(page).toHaveURL(/\/r\/bella-casa\?t=12$/);
    await expect(orderBar(page)).toHaveCount(0);
    await expect(orderSheet(page)).toHaveCount(0);
    // A second order starts afresh.
    await page.getByRole('button', { name: 'Add Tiramisu', exact: true }).first().click();
    await orderBar(page).click();
    await expect(placeButton(page)).toBeEnabled();
    await expect(orderSheet(page).getByText(t('cart.notesLabel'))).toBeVisible();
    await expect(
      orderSheet(page).getByRole('textbox', { name: /^Notes for the kitchen/ }),
    ).toHaveValue('');
    await page.keyboard.press('Escape');

    // Served: nothing more will change, so the page stops saying it updates.
    await request.post(`${SUPABASE_MOCK_URL}/mock/orders/${id}`, {
      headers: { apikey: SUPABASE_MOCK_KEY },
      data: { status: 'served' },
    });
    await page.goto(`/r/bella-casa/order/${id}`);
    await expect(
      page.getByRole('heading', {
        level: 1,
        name: t('order.activeTitle', { restaurant: 'Bella Casa' }),
      }),
    ).toBeVisible();
    await expect(shown(page, t('order.statusDetail.served'))).toBeVisible();
    await expect(page.getByText(t('order.liveHint'))).toHaveCount(0);
  });

  test('a table number the restaurant does not have is fixed in the order', async ({ page }) => {
    await orderTiramisu(page, '/r/bella-casa');
    const table = orderSheet(page).getByRole('textbox', { name: t('cart.tableLabel') });
    await table.fill('99');
    await placeButton(page).click();

    await expect(table).toHaveAccessibleDescription(t('cartIssue.table_not_found'));
    await expect(table).toBeFocused();
    await table.fill('14');
    await placeButton(page).click();
    await expect(page).toHaveURL(ORDER_URL);
    await expect(shown(page, t('cart.table', { table: '14' }))).toBeVisible();
  });

  test('an order is only for the phone that placed it', async ({ page, browser }) => {
    await orderTiramisu(page, `/q/${MOCK.tableCode}`);
    await placeButton(page).click();
    await expect(page).toHaveURL(ORDER_URL);

    const other = await browser.newContext();
    const stranger = await other.newPage();
    await stranger.goto(`/r/bella-casa/order/${orderIdOf(page)}`);
    await expect(
      stranger.getByRole('heading', { level: 1, name: t('order.notFoundTitle') }),
    ).toBeVisible();
    await expect(stranger.getByRole('link', { name: t('order.backToMenu') })).toHaveAttribute(
      'href',
      '/r/bella-casa',
    );
    await other.close();
  });

  test('orders placed before signing in stay with the diner after', async ({ page }, testInfo) => {
    await orderTiramisu(page, `/q/${MOCK.tableCode}`);
    await placeButton(page).click();
    await expect(page).toHaveURL(ORDER_URL);
    const orderPath = `/r/bella-casa/order/${orderIdOf(page)}`;

    // Signing up for what the order gives swaps the anonymous session for the diner's account.
    await page.goto(`${orderPath}/claim`);
    await page
      .getByRole('textbox', { name: t('fields.mobileNumber'), exact: true })
      .fill(dinerNumber(testInfo, 0));
    await page.getByRole('button', { name: t('signIn.sendCode') }).click();
    await page.getByRole('textbox', { name: t('fields.code'), exact: true }).fill(MOCK.smsCode);
    await expect(page.getByRole('heading', { name: t('welcome.detailsTitle') })).toBeVisible();

    await page.goto(orderPath);
    await expect(page.getByRole('region', { name: /^Order #\d+$/ })).toBeVisible();
    await expect(page.getByText('Tiramisu', { exact: true })).toBeVisible();
  });

  test('orders placed before continuing with Google stay with the diner after', async ({
    page,
    context,
  }, testInfo) => {
    // The Google account the stand-in signs in as, one per project and retry.
    await context.addCookies([
      {
        name: MOCK.googleCookie,
        value: `google-order-${testInfo.project.name}-${String(testInfo.retry)}`,
        url: SUPABASE_MOCK_URL,
      },
    ]);
    await orderTiramisu(page, `/q/${MOCK.tableCode}`);
    await placeButton(page).click();
    await expect(page).toHaveURL(ORDER_URL);
    const orderPath = `/r/bella-casa/order/${orderIdOf(page)}`;

    await page.goto(`${orderPath}/claim`);
    await page.getByRole('link', { name: t('welcome.google') }).click();
    // Back from Google, signed in: the sign-up page asks for the number next.
    await expect(
      page.getByRole('textbox', { name: t('fields.mobileNumber'), exact: true }),
    ).toBeVisible();

    await page.goto(orderPath);
    await expect(page.getByRole('region', { name: /^Order #\d+$/ })).toBeVisible();
  });
});
