import { type Browser, type Page, type TestInfo } from '@playwright/test';
import { t } from '@tekmadev/abar-shared/copy';
import { tStaff, tStaffPlural } from '@tekmadev/abar-shared/copy/staff';
import { MAX_TABLES } from '@tekmadev/abar-shared/opening';
import jsQR from 'jsqr';
import { PDFDocument } from 'pdf-lib';
import sharp from 'sharp';

import { button, heading, openMenus } from './menu-owner';
import { checkPage } from './page-fit';
import { MOCK } from './supabase-mock';
import { expect, test } from './test';

// Opening a restaurant (W9, C1 and C4): its tables with their QR codes, the gift for first-time
// guests, and the step that lets guests in, against the Supabase stand-in (opening-mock.ts).

/** No other file uses these area codes. */
const owner = (test: number) => ({ areaCode: '825', test });
function newNumber(testInfo: TestInfo): string {
  const projects = testInfo.config.projects.map(({ name }) => name);
  const slot = projects.indexOf(testInfo.project.name) * 4 + testInfo.retry;
  return `873555${String(100 + slot).padStart(4, '0')}`;
}

// Next.js keeps pages already seen in the document, hidden, for going back.
const shown = (page: Page) => page.locator('main').filter({ visible: true });
const field = (page: Page, label: string) =>
  shown(page).getByRole('textbox', { name: new RegExp(`^${label}`) });
const link = (page: Page, name: string | RegExp) =>
  page.getByRole('link', { name, exact: true }).filter({ visible: true });
const row = (page: Page, name: string) => shown(page).getByRole('row', { name });
const dialog = (page: Page) => page.getByRole('dialog');
const openNow = (page: Page) => button(page, tStaff('setup.open.open'));
/** One of the things a restaurant needs, on the last step. */
const part = (page: Page, key: 'details' | 'menu' | 'gift' | 'codes') =>
  shown(page)
    .getByRole('listitem')
    .filter({ hasText: tStaff(`setup.open.parts.${key}`) });

async function fillDetails(page: Page, name?: string) {
  const goOn = button(page, tStaff('setup.continue'));
  await expect(goOn).toBeEnabled();
  if (name !== undefined) await field(page, tStaff('setup.basics.name')).fill(name);
  await field(page, tStaff('setup.basics.city')).fill('Toronto');
  await shown(page)
    .getByRole('combobox', { name: tStaff('setup.basics.region') })
    .selectOption('ON');
  for (const day of ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']) {
    await shown(page)
      .getByRole('switch', { name: tStaff('setup.hours.openOn', { day }) })
      .click();
  }
  await goOn.click();
  await expect(heading(page, tStaff('setup.brand.logo'), 2)).toBeVisible();
}

/** Without a logo, a color of one's own. */
async function pickColor(page: Page) {
  await page.getByRole('textbox', { name: tStaff('setup.brand.hex') }).fill('#1F6F54');
  await button(page, tStaff('setup.brand.confirm')).click();
}

async function pickGift(page: Page, minimum: string) {
  await button(page, tStaff('setup.gift.ideas.dessert')).click();
  await field(page, tStaff('setup.gift.minSpend')).fill(minimum);
  await button(page, tStaff('setup.gift.save')).click();
}

/** A guest of their own, on their own phone. */
async function asGuest(browser: Browser, testInfo: TestInfo, path: string) {
  const { baseURL, viewport } = testInfo.project.use;
  const context = await browser.newContext({ baseURL, viewport });
  const page = await context.newPage();
  await page.goto(path);
  return page;
}

/** What a phone reads in a picture of a code. */
async function scan(picture: Buffer): Promise<string | undefined> {
  const { data, info } = await sharp(picture)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return jsQR(new Uint8ClampedArray(data), info.width, info.height)?.data;
}

test('from signing up to open in under ten minutes', async ({ page, browser }, testInfo) => {
  test.slow();
  const name = `Nonna ${testInfo.project.name}`;
  const started = Date.now();

  await page.goto('/dashboard/setup');
  await page
    .getByRole('textbox', { name: t('fields.mobileNumber'), exact: true })
    .filter({ visible: true })
    .fill(newNumber(testInfo));
  await button(page, t('signIn.sendCode')).click();
  await page.getByRole('textbox', { name: t('fields.code'), exact: true }).fill(MOCK.smsCode);
  await expect(field(page, tStaff('setup.basics.name'))).toBeVisible();
  await fillDetails(page, name);
  await pickColor(page);

  // Its menu, from a photo of it.
  await link(page, tStaff('setup.next.menu')).click();
  await link(page, tStaff('menuPage.imports.action')).click();
  await expect(heading(page, tStaff('menuImport.title'))).toBeVisible();
  // Files given to the page before its scripts run would be lost.
  await expect(button(page, tStaff('menuImport.choose.action'))).toBeEnabled();
  await page
    .locator('input[type=file]')
    .last()
    .setInputFiles({
      name: 'lunch.jpg',
      mimeType: 'image/jpeg',
      buffer: await sharp({
        create: { width: 900, height: 1200, channels: 3, background: 'white' },
      })
        .jpeg()
        .toBuffer(),
    });
  await button(page, tStaff('menuImport.choose.start')).click();
  await expect(heading(page, tStaff('menuImport.done.title'))).toBeVisible({ timeout: 30_000 });
  await shown(page)
    .getByRole('link', { name: /Lunch$/ })
    .click();
  await expect(heading(page, 'Lunch')).toBeVisible();
  await button(page, tStaff('menuPage.editor.publish')).click();
  await dialog(page)
    .getByRole('checkbox', { name: tStaff('menuPage.publish.check') })
    .click();
  await button(page, tStaff('menuPage.publish.confirm')).click();

  // The menus lead on to the rest.
  await link(page, tStaff('dashboard.finishSetup')).click();
  await expect(heading(page, tStaff('setup.gift.title'))).toBeFocused();
  await pickGift(page, '20');
  await expect(heading(page, tStaff('setup.open.title', { restaurant: name }))).toBeFocused();
  await expect(part(page, 'gift')).toContainText(tStaff('setup.gift.ideas.dessert'));
  await part(page, 'codes').getByRole('link').click();
  await field(page, tStaff('codesPage.start.count')).fill('12');
  await button(page, tStaff('codesPage.start.make')).click();
  await expect(page.getByText(tStaffPlural('codesPage.added', 12))).toBeVisible();
  await link(page, tStaff('dashboard.finishSetup')).click();
  await openNow(page).click();
  await expect(heading(page, tStaff('setup.live.title', { restaurant: name }))).toBeFocused();

  // A guest finds it at the address it gives.
  const address = await shown(page)
    .getByRole('group', { name: tStaff('setup.live.link') })
    .textContent();
  const guest = await asGuest(browser, testInfo, address?.replace('abar.food', '') ?? '');
  await expect(guest.getByRole('heading', { level: 1, name })).toBeVisible();
  expect(Date.now() - started).toBeLessThan(10 * 60_000);
});

test('the last steps ask for what is missing, and then let guests in', async ({
  page,
  request,
  browser,
}, testInfo) => {
  test.slow();
  const menus = await openMenus(page, request, testInfo, owner(0));
  const slug = new URLSearchParams(menus.split('?')[1]).get('restaurant') ?? '';
  const setup = `/dashboard/setup?restaurant=${slug}`;

  // The menu is published already, so the step leads on.
  await page.goto(`${setup}&step=menu`);
  await expect(heading(page, tStaff('setup.next.doneTitle'))).toBeVisible();
  await checkPage(page);
  await link(page, tStaff('setup.continue')).click();

  // The gift, with what it needs marked from the top.
  await expect(heading(page, tStaff('setup.gift.title'))).toBeFocused();
  await checkPage(page);
  const what = field(page, tStaff('setup.gift.own'));
  await button(page, tStaff('setup.gift.save')).click();
  await expect(what).toBeFocused();
  await expect(what).toHaveAttribute('aria-invalid', 'true');
  await checkPage(page);
  await pickGift(page, '25');

  // What is needed first.
  await expect(
    heading(page, tStaff('setup.open.title', { restaurant: 'Trattoria Prova' })),
  ).toBeFocused();
  await expect(openNow(page)).toBeDisabled();
  await expect(part(page, 'details')).toContainText(tStaff('setup.open.missing'));
  await expect(part(page, 'codes')).toContainText(tStaff('setup.open.optional'));
  await checkPage(page);
  const closed = await asGuest(browser, testInfo, `/r/${slug}`);
  await expect(closed.getByText('Trattoria Prova')).toHaveCount(0);
  await part(page, 'details').getByRole('link').click();
  await fillDetails(page);
  await pickColor(page);
  await expect(heading(page, tStaff('setup.next.doneTitle'))).toBeVisible();

  await page.goto(`${setup}&step=open`);
  await expect(openNow(page)).toBeEnabled();
  await checkPage(page);
  await openNow(page).click();
  await expect(
    heading(page, tStaff('setup.live.title', { restaurant: 'Trattoria Prova' })),
  ).toBeFocused();
  await checkPage(page);

  // A guest gets the gift that was set.
  const guest = await asGuest(browser, testInfo, `/r/${slug}`);
  await expect(guest.getByRole('heading', { level: 1, name: 'Trattoria Prova' })).toBeVisible();
  await expect(guest.getByText(tStaff('setup.gift.ideas.dessert'))).toBeVisible();
  await expect(guest.getByText(/\$25/)).toBeVisible();

  // Something for guests to save up for, at a price that fits a café.
  await link(page, tStaff('setup.live.addReward')).click();
  await expect(heading(page, tStaff('rewardsPage.title'))).toBeVisible();
  await button(page, tStaff('rewardsPage.add')).click();
  await button(page, tStaff('rewardsPage.form.places.cafe')).click();
  await expect(page.getByRole('dialog').getByRole('textbox', { name: /points/ })).toHaveValue(
    '500',
  );
  await checkPage(page);
  await page.goto(`${setup}&step=live`);

  // The dashboard's home takes it from there: one thing at a time, and numbers once guests come.
  await link(page, tStaff('setup.live.dashboard')).click();
  await expect(heading(page, tStaff('homePage.title'))).toBeVisible();
  await expect(shown(page).getByText(tStaff('homePage.empty.title'))).toBeVisible();
  await checkPage(page);
  await link(page, tStaff('homePage.next.codes.action')).click();
  await button(page, tStaff('codesPage.start.counter')).click();
  const whole = tStaff('codesPage.list.whole');
  const printed = link(
    page,
    new RegExp(`^${tStaff('codesPage.list.printNamed', { table: whole })}`),
  );
  const code = /code=(\w+)/.exec((await printed.getAttribute('href')) ?? '')?.[1] ?? '';
  const scanned = await asGuest(browser, testInfo, `/q/${code}`);
  await expect(scanned.getByRole('heading', { level: 1, name: 'Trattoria Prova' })).toBeVisible();
  await link(page, tStaff('dashboard.nav.home')).click();
  await expect(heading(page, tStaff('homePage.next.staff.title'), 2)).toBeVisible();
  await expect(shown(page).getByRole('definition').filter({ hasText: /^1$/ })).toHaveCount(1);
  // No days before it opened to compare with.
  await expect(shown(page).getByText(/^Since you opened on/)).toBeVisible();
  await expect(shown(page).getByText(tStaff('homePage.change.same'))).toHaveCount(0);
  await checkPage(page);

  // The gift is changed on the Rewards page from now on.
  await page.goto(`/dashboard/rewards?restaurant=${slug}`);
  await checkPage(page);
  await link(page, tStaff('rewardsPage.welcome.change')).click();
  await expect(heading(page, tStaff('setup.gift.title'))).toBeFocused();
  await checkPage(page);
  await field(page, tStaff('setup.gift.own')).fill('A free espresso');
  await button(page, tStaff('setup.gift.saveChange')).click();
  await expect(heading(page, tStaff('rewardsPage.title'))).toBeVisible();
  await expect(shown(page).getByText('A free espresso')).toBeVisible();
});

test('tables and their codes: made, printed, renamed and taken away', async ({
  page,
  request,
}, testInfo) => {
  test.slow();
  await openMenus(page, request, testInfo, owner(1));
  await link(page, tStaff('dashboard.nav.codes')).click();
  await expect(heading(page, tStaff('codesPage.title'))).toBeVisible();
  await checkPage(page);

  const count = field(page, tStaff('codesPage.start.count'));
  const make = button(page, tStaff('codesPage.start.make'));
  await make.click();
  await expect(count).toBeFocused();
  await expect(page.getByText(tStaff('codesPage.errors.count', { max: MAX_TABLES }))).toBeVisible();
  await checkPage(page);
  await count.fill('3');
  await count.press('Enter');
  await expect(page.getByText(tStaffPlural('codesPage.added', 3))).toBeVisible();
  await checkPage(page);

  // More of them, as a range.
  await button(page, tStaff('codesPage.add.button')).click();
  const names = dialog(page).getByRole('textbox');
  await expect(names).toBeFocused();
  await names.fill('3-5, Patio 1 to 2');
  await checkPage(page);
  await names.press('Enter');
  await expect(page.getByText(tStaffPlural('codesPage.added', 4))).toBeVisible();
  await expect(row(page, 'Patio 2')).toBeVisible();
  await button(page, tStaff('codesPage.list.addWhole')).click();
  await expect(row(page, tStaff('codesPage.list.whole'))).toBeVisible();

  // The cards open as a PDF: eight codes, two on a page.
  const all = link(page, new RegExp(`^${tStaffPlural('codesPage.print.all', 8)}`));
  const pdf = await page.request.get((await all.getAttribute('href')) ?? '');
  expect(pdf.headers()['content-type']).toBe('application/pdf');
  expect((await PDFDocument.load(await pdf.body())).getPageCount()).toBe(4);

  // A new name keeps the code, which scans from its picture.
  const edit = (table: string) => button(page, tStaff('codesPage.list.editNamed', { table }));
  await edit('Patio 2').click();
  await expect(dialog(page).getByRole('textbox')).toBeFocused();
  await checkPage(page);
  const address = await dialog(page)
    .getByRole('link', { name: tStaff('codesPage.list.picture') })
    .getAttribute('href');
  const picture = await page.request.get(address ?? '');
  expect(picture.headers()['content-disposition']).toContain('-patio-2-qr.png');
  const code = new URLSearchParams(address?.split('?')[1]).get('code') ?? '';
  expect(await scan(await picture.body())).toBe(`https://abar.food/q/${code}`);
  await dialog(page).getByRole('textbox').fill('Window');
  await button(page, tStaff('codesPage.editForm.save')).click();
  await expect(page.getByText(tStaff('codesPage.renamed', { table: 'Window' }))).toBeVisible();
  await expect(row(page, 'Window').getByRole('link')).toHaveAttribute('href', new RegExp(code));

  // Taking one away asks first.
  await edit('Table 5').click();
  await button(page, tStaff('codesPage.editForm.remove')).click();
  await expect(button(page, tStaff('codesPage.removeForm.cancel'))).toBeFocused();
  await checkPage(page);
  await button(page, tStaff('codesPage.removeForm.confirm')).click();
  await expect(page.getByText(tStaff('codesPage.removed', { table: 'Table 5' }))).toBeVisible();
  await expect(row(page, 'Table 5')).toHaveCount(0);
  await checkPage(page);
});

test('the files of a restaurant are for the people who run it', async ({
  page,
  request,
}, testInfo) => {
  await openMenus(page, request, testInfo, owner(2));
  const other = await page.request.get('/dashboard/codes/print?restaurant=bella-casa');
  expect(other.status()).toBe(404);
  await page.context().clearCookies();
  await page.goto('/dashboard/codes/print?restaurant=bella-casa');
  await expect(page).toHaveURL(/\/dashboard\/codes$/);
  await expect(button(page, t('signIn.sendCode'))).toBeVisible();
});
