import { randomUUID } from 'node:crypto';

import { type Browser, type Cookie, type Page, type TestInfo } from '@playwright/test';
import { t } from '@tekmadev/abar-shared/copy';
import { tStaff, tStaffPlural } from '@tekmadev/abar-shared/copy/staff';

import { expectNoViolations } from './axe';
import { MOCK, SUPABASE_MOCK_KEY, SUPABASE_MOCK_URL } from './supabase-mock';
import { expect, test } from './test';

// The restaurant's Orders screen (W6b, D1) at /orders, against the Supabase stand-in
// (supabase-mock.ts), which plays Realtime too. One screen is set up per project and kept for
// the tests after it, so they run in order. Diners order at Bella Casa from their own browser.
// Other projects use Bella Casa at the same time: a test finds its own order by its number.

test.describe.configure({ mode: 'serial' });

/** The owner's number for this project (fictional; see `MOCK.ownerPhones`). */
function ownerNumber(testInfo: TestInfo): string {
  const projects = testInfo.config.projects.map((project) => project.name);
  const phone = MOCK.ownerPhones[projects.indexOf(testInfo.project.name)];
  if (phone === undefined) throw new Error('Add an owner number for this project.');
  return phone.slice(2);
}

const board = (page: Page) => page.getByRole('heading', { level: 1, name: 'Bella Casa · Orders' });
const ticket = (page: Page, number: number) =>
  page.locator(`article[data-order-number="${String(number)}"]`).filter({ visible: true });
const shown = (page: Page, text: string) => page.getByText(text).filter({ visible: true });

/** A diner in their own browser orders a tiramisu at table 12; gives the page and the number. */
async function dinerOrders(browser: Browser): Promise<{ diner: Page; number: number }> {
  const context = await browser.newContext();
  const diner = await context.newPage();
  await diner.goto(`/q/${MOCK.tableCode}`);
  await diner.getByRole('button', { name: 'Add Tiramisu', exact: true }).first().click();
  await diner.getByRole('button', { name: /^View order,/ }).click();
  await diner
    .getByRole('dialog', { name: t('cart.title') })
    .getByRole('button', { name: /^Place order · \$/ })
    .click();
  const region = diner.getByRole('region', { name: /^Order #\d+$/ });
  await expect(region).toBeVisible();
  const name = (await region.getAttribute('aria-label')) ?? (await region.innerText());
  const number = Number(/#(\d+)/.exec(name)?.[1] ?? Number.NaN);
  expect(number).toBeGreaterThan(0);
  return { diner, number };
}

/**
 * Checks the page with axe once it has its title: after a refresh, the title can arrive a moment
 * after the content.
 */
async function checkPage(page: Page) {
  await expect(page).toHaveTitle(`${t('areas.orders.title')} · ${t('brand.name')}`);
  await expectNoViolations(page);
}

/** Waits until the screen has joined its restaurant's live topic. */
async function untilLive(page: Page) {
  await expect(page.locator('main[data-live="live"]')).toBeAttached({ timeout: 15_000 });
}

/** The screen's own session, kept from the first test for the ones after it. */
let screenCookies: Cookie[] = [];

async function openScreen(page: Page) {
  expect(screenCookies).not.toHaveLength(0);
  await page.context().addCookies(screenCookies);
  await page.goto('/orders');
  await expect(board(page)).toBeVisible();
  await untilLive(page);
}

test('an owner turns this browser into the Orders screen', async ({ page }, testInfo) => {
  await page.goto('/orders');
  await expect(
    page.getByRole('heading', { level: 1, name: tStaff('ordersScreen.setup.title') }),
  ).toBeVisible();
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', '/orders/manifest');
  await checkPage(page);

  await page
    .getByRole('textbox', { name: t('fields.mobileNumber'), exact: true })
    .fill(ownerNumber(testInfo));
  await page.getByRole('button', { name: t('signIn.sendCode') }).click();
  await expect(page.getByRole('heading', { name: t('signIn.codeTitle') })).toBeVisible();
  // A full code checks itself, as when the phone fills it in from the text.
  await page.getByRole('textbox', { name: t('fields.code'), exact: true }).fill(MOCK.smsCode);

  await expect(
    page.getByRole('heading', { name: tStaff('ordersScreen.setup.chooseTitle') }),
  ).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Bella Casa' })).toBeChecked();
  await expect(page.getByRole('radio', { name: 'Harbour' })).toBeVisible();
  await checkPage(page);
  await page
    .getByRole('textbox', { name: tStaff('ordersScreen.setup.nameLabel'), exact: true })
    .fill('Kitchen');
  await page.getByRole('button', { name: tStaff('ordersScreen.setup.use') }).click();

  await expect(board(page)).toBeVisible();
  await expect(page.getByRole('tab', { name: /^Active · \d+$/ })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await untilLive(page);
  await checkPage(page);

  // The screen keeps its own session; the owner's sign-in ended on this device.
  const cookies = await page.context().cookies();
  expect(cookies.map((cookie) => cookie.name)).not.toContain('abar_session');
  screenCookies = cookies.filter((cookie) => cookie.name === 'abar_device');
  expect(screenCookies).toHaveLength(1);
  expect(screenCookies[0]?.httpOnly).toBe(true);
});

test('an order shows on the screen within 2 seconds, and the diner sees each step', async ({
  page,
  browser,
}) => {
  // Three steps, each waiting on the diner's page, which asks the server every 5 seconds.
  test.slow();
  await openScreen(page);
  const { diner, number } = await dinerOrders(browser);

  const card = ticket(page, number);
  await expect(card).toBeVisible({ timeout: 2000 });
  await expect(card.getByRole('heading', { name: 'Table 12' })).toBeVisible();
  await expect(card.getByText('Tiramisu')).toBeVisible();
  await expect(card).toHaveAccessibleDescription(tStaff('ordersScreen.stage.new'));
  await checkPage(page);

  await card.getByRole('button', { name: tStaff('ordersScreen.action.accept') }).click();
  await expect(card).toHaveAccessibleDescription(tStaff('ordersScreen.stage.preparing'));
  await expect(shown(diner, t('order.statusDetail.preparing'))).toBeVisible({ timeout: 15_000 });

  await card.getByRole('button', { name: tStaff('ordersScreen.action.markReady') }).click();
  await expect(card).toHaveAccessibleDescription(tStaff('ordersScreen.stage.ready'));
  await expect(shown(diner, t('order.statusDetail.ready'))).toBeVisible({ timeout: 15_000 });

  await card.getByRole('button', { name: tStaff('ordersScreen.action.served') }).click();
  await expect(card).toHaveCount(0);
  await page.getByRole('tab', { name: /^Done today · \d+$/ }).click();
  await expect(ticket(page, number)).toHaveAccessibleDescription(
    tStaff('ordersScreen.stage.served'),
  );
  await expect(shown(diner, t('order.statusDetail.served'))).toBeVisible({ timeout: 15_000 });
  await diner.context().close();
});

test('a cancelled order tells the diner why', async ({ page, browser }) => {
  await openScreen(page);
  const { diner, number } = await dinerOrders(browser);
  const card = ticket(page, number);
  await expect(card).toBeVisible({ timeout: 2000 });

  await card.getByRole('button', { name: tStaff('ordersScreen.cancel.open') }).click();
  const dialog = page.getByRole('dialog', {
    name: tStaff('ordersScreen.cancel.title', { number }),
  });
  await expect(
    dialog.getByRole('radio', { name: tStaff('ordersScreen.cancel.reasons.soldOut') }),
  ).toBeChecked();
  await checkPage(page);
  await dialog.getByRole('button', { name: tStaff('ordersScreen.cancel.confirm') }).click();
  await expect(dialog).toHaveCount(0);
  await expect(card).toHaveCount(0);

  await expect(shown(diner, t('order.statusDetail.cancelled'))).toBeVisible({ timeout: 15_000 });
  await expect(shown(diner, tStaff('ordersScreen.cancel.reasons.soldOut'))).toBeVisible();
  await diner.context().close();
});

test('a table that orders together has names on its ticket, and a bill staff tick off and close', async ({
  page,
  request,
}) => {
  await openScreen(page);
  // Every project has its own table, at the same Bella Casa.
  const table = randomUUID().slice(0, 6);
  const made = await request.post(`${SUPABASE_MOCK_URL}/mock/groups`, {
    headers: { apikey: SUPABASE_MOCK_KEY },
    data: { table },
  });
  expect(made.ok()).toBe(true);
  const { number } = (await made.json()) as { number: number };

  // The kitchen's ticket: which round, and who each dish is for.
  const card = ticket(page, number);
  await expect(card).toBeVisible({ timeout: 5000 });
  await expect(
    card.getByText(`Round 1 · ${tStaffPlural('ordersScreen.round.people', 3)}`),
  ).toBeVisible();
  const dish = (name: string) => card.getByRole('listitem').filter({ hasText: name });
  await expect(dish('Margherita')).toContainText('Sam 2');
  await expect(dish('Tiramisu')).toContainText(tStaff('ordersScreen.round.everyone'));
  await checkPage(page);

  // The bill: Sam pays, then changes their mind, then everyone pays.
  await page.getByRole('tab', { name: /^Groups · \d+$/ }).click();
  const bill = page.getByRole('article', { name: `Table ${table}` }).filter({ visible: true });
  const part = (name: string) => bill.getByRole('checkbox', { name, exact: true });
  await expect(bill.getByText(tStaff('ordersScreen.groups.split.own'))).toBeVisible();
  await expect(part('Maya $28.00')).not.toBeChecked();
  await checkPage(page);
  await bill.getByText('$26.00').click();
  await expect(part('Sam 2 $26.00')).toBeChecked();
  await expect(bill.getByText('$32.00')).toBeVisible();

  // Closing asks first while something is open, and can be called off.
  await bill.getByRole('button', { name: tStaff('ordersScreen.groups.close') }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toHaveAccessibleDescription(/^\$32\.00 isn't ticked as paid\./);
  await checkPage(page);
  await dialog.getByRole('button', { name: tStaff('ordersScreen.groups.closeKeep') }).click();
  await expect(dialog).toHaveCount(0);

  // The ticks are the restaurant's, not this browser's.
  await page.reload();
  await untilLive(page);
  await page.getByRole('tab', { name: /^Groups · \d+$/ }).click();
  await expect(part('Sam 2 $26.00')).toBeChecked();
  await bill.getByText('$28.00').click();
  await bill.getByText('$4.00', { exact: true }).first().click();
  await expect(bill.getByText(tStaff('ordersScreen.groups.allPaid'))).toBeVisible();
  await checkPage(page);
  await bill.getByRole('button', { name: tStaff('ordersScreen.groups.close') }).click();
  await expect(bill).toHaveCount(0);
  // The kitchen still has the round.
  await page.getByRole('tab', { name: /^Active · \d+$/ }).click();
  await expect(card).toBeVisible();
});

test('the screen says when it lost its connection, and catches up after', async ({
  page,
  browser,
  request,
}) => {
  await openScreen(page);
  const reconnecting = page.getByText(t('connection.reconnecting')).filter({ visible: true });
  await expect(reconnecting).toHaveCount(0);

  // The live link drops: the screen says so, joins again by itself, and reads what it missed.
  const dropped = await request.post(`${SUPABASE_MOCK_URL}/mock/realtime/drop`, {
    headers: { apikey: SUPABASE_MOCK_KEY },
  });
  expect(dropped.ok()).toBe(true);
  await expect(reconnecting).toBeVisible();
  const { diner, number } = await dinerOrders(browser);
  await expect(reconnecting).toHaveCount(0, { timeout: 15_000 });
  await expect(ticket(page, number)).toBeVisible({ timeout: 5000 });

  // The tablet goes offline.
  await page.context().setOffline(true);
  await expect(reconnecting).toBeVisible();
  await page.context().setOffline(false);
  await expect(reconnecting).toHaveCount(0, { timeout: 15_000 });
  await diner.context().close();
});

test('signing the screen out stops it until it is set up again', async ({ page }) => {
  await openScreen(page);
  await page.getByRole('button', { name: tStaff('ordersScreen.leave.open') }).click();
  const dialog = page.getByRole('dialog', { name: tStaff('ordersScreen.leave.title') });
  await checkPage(page);
  await dialog.getByRole('button', { name: tStaff('ordersScreen.leave.confirm') }).click();
  // Straight back to setting it up, with the screen's session gone.
  await expect(
    page.getByRole('heading', { level: 1, name: tStaff('ordersScreen.setup.title') }),
  ).toBeVisible();
  expect((await page.context().cookies()).map((cookie) => cookie.name)).not.toContain(
    'abar_device',
  );

  // The old session no longer opens the board: the screen says so, and sets up afresh.
  await page.context().addCookies(screenCookies);
  await page.goto('/orders');
  await expect(
    page.getByRole('heading', { level: 1, name: tStaff('ordersScreen.signedOut.title') }),
  ).toBeVisible();
  await checkPage(page);
  await page.getByRole('button', { name: tStaff('ordersScreen.signedOut.action') }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: tStaff('ordersScreen.setup.title') }),
  ).toBeVisible();
  expect((await page.context().cookies()).map((cookie) => cookie.name)).not.toContain(
    'abar_device',
  );
});

test('the screen installs as its own landscape app', async ({ request }) => {
  const response = await request.get('/orders/manifest');
  expect(response.ok()).toBe(true);
  expect(response.headers()['content-type']).toContain('application/manifest+json');
  expect(await response.json()).toMatchObject({
    start_url: '/orders',
    scope: '/orders',
    display: 'standalone',
    orientation: 'landscape',
  });
});
