import { type Page, type TestInfo } from '@playwright/test';
import { t } from '@tekmadev/abar-shared/copy';
import { tOrderPerks } from '@tekmadev/abar-shared/copy/order-perks';
import { formatNanp } from '@tekmadev/abar-shared/phone';

import { expectNoViolations } from './axe';
import { checkPage } from './page-fit';
import { MOCK, SUPABASE_MOCK_KEY, SUPABASE_MOCK_URL } from './supabase-mock';
import { expect, test } from './test';

// The welcome gift on the web (W4): from a first order at the table, placed without an account, to
// the gift for the next visit, against the Supabase stand-in (supabase-mock.ts), which plays
// Supabase Auth and the database. Its texted code is always MOCK.smsCode, and it keeps one welcome
// gift per number per restaurant, as the database does. The full way runs at the two phone sizes,
// 390 and 360 px.

/**
 * A fictional 555-01xx number of the test's own: each project and retry gets another, so
 * runs never share a gift, and the per-number code limits never carry over.
 */
function dinerNumber(testInfo: TestInfo, test: number): string {
  const projects = testInfo.config.projects.map((project) => project.name);
  const slot = projects.indexOf(testInfo.project.name) * 20 + testInfo.retry * 5 + test;
  return `416555${String(100 + slot).padStart(4, '0')}`;
}

const GIFT = 'A free tiramisu';
const ORDER_PAGE = /\/r\/bella-casa\/order\/[0-9a-f-]{36}/;

// Next.js keeps pages already seen in the document, hidden, for going back: look only at
// what shows.
const shown = (page: Page, text: string) => page.getByText(text).filter({ visible: true });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const link = (page: Page, name: string) => page.getByRole('link', { name, exact: true });
const field = (page: Page, name: string) => page.getByRole('textbox', { name, exact: true });

/** The menu's card about the gift. */
const menuGift = (page: Page) => page.getByRole('region', { name: tOrderPerks('gift.menu') });
/** What the order's page says about the gift, by where the gift has got to. */
const orderGift = (page: Page, state: 'offered' | 'coming' | 'given') =>
  page.getByRole('region', { name: tOrderPerks(`gift.${state}`) });

/** Orders a tiramisu at table 12. Ends on the order's page, and answers the order's id. */
async function placeOrder(page: Page): Promise<string> {
  await page.goto('/r/bella-casa?t=12');
  await button(page, 'Add Tiramisu').first().click();
  await page.getByRole('button', { name: /^View order,/ }).click();
  await page.getByRole('button', { name: /^Place order · \$/ }).click();
  await expect(page).toHaveURL(new RegExp(`${ORDER_PAGE.source}\\?new=1$`));
  return /order\/([0-9a-f-]{36})/.exec(page.url())?.[1] ?? '';
}

/** As the kitchen moves it on the Orders screen. */
async function moveOrder(page: Page, orderId: string, status: string) {
  const answer = await page.request.post(`${SUPABASE_MOCK_URL}/mock/orders/${orderId}`, {
    headers: { apikey: SUPABASE_MOCK_KEY },
    data: { status },
  });
  expect(answer.status()).toBe(200);
}

const enterCode = (page: Page, code: string = MOCK.smsCode) =>
  // A full code checks itself, as when the phone fills it in from the text.
  field(page, t('fields.code')).fill(code);

/** From the order's card: the number and its texted code. */
async function signIn(page: Page, number: string) {
  await expect(page.getByRole('heading', { name: tOrderPerks('signUp.title') })).toBeVisible();
  await field(page, t('fields.mobileNumber')).fill(number);
  await button(page, t('signIn.sendCode')).click();
  await expect(page.getByRole('heading', { name: t('signIn.codeTitle') })).toBeVisible();
  await enterCode(page);
}

const termsBox = (page: Page) =>
  page.getByRole('checkbox', {
    name: t('welcome.acceptTerms.label', {
      terms: t('welcome.acceptTerms.terms'),
      privacy: t('welcome.acceptTerms.privacy'),
    }),
  });
const promoBox = (page: Page) => page.getByRole('checkbox', { name: /may send me/ });
const rewardCode = (page: Page) => page.locator('p.font-mono').filter({ visible: true });

const signOut = (page: Page) =>
  button(page, `${t('welcome.notYou')} ${t('welcome.signOut')}`).click();

test.describe('welcome gift', () => {
  test.skip(
    ({ isMobile }) => !isMobile,
    'The full way to the gift runs on the phone projects (390 and 360 px).',
  );

  test('a first order brings the gift and its points to a guest who signs up', async ({
    page,
    request,
  }, testInfo) => {
    // Three orders, two of them waiting for the kitchen's news: half a minute on a busy machine.
    test.slow();
    const number = dinerNumber(testInfo, 0);

    // A1: the table's code opens the menu, which says what a first order brings.
    await page.goto(`/q/${MOCK.tableCode}`);
    await expect(page).toHaveURL(/\/r\/bella-casa\?t=12$/);
    await expect(menuGift(page)).toContainText(GIFT);
    await expect(menuGift(page)).toContainText(tOrderPerks('gift.nextVisit'));
    await expect(menuGift(page)).toContainText('When you spend $20 or more');
    await expectNoViolations(page);

    // A7: ordered without an account. The order's page offers the gift and the points.
    const orderId = await placeOrder(page);
    await expect(orderGift(page, 'offered')).toContainText(GIFT);
    await expect(orderGift(page, 'offered')).toContainText('points for this order');
    await checkPage(page);
    await link(page, tOrderPerks('getGift')).click();

    // A2: number, code, details. Both boxes start unticked; only the terms are required.
    await expect(page).toHaveURL(new RegExp(`/order/${orderId}/claim$`));
    // The address changes before the new page has arrived; its title comes with it.
    await expect(page).toHaveTitle(`${tOrderPerks('signUp.metaTitle')} · ${t('brand.name')}`);
    await expect(page.getByRole('heading', { level: 1, name: GIFT })).toBeVisible();
    await checkPage(page);
    await signIn(page, number);
    await expect(page.getByRole('heading', { name: t('welcome.detailsTitle') })).toBeVisible();
    await expect(termsBox(page)).not.toBeChecked();
    await expect(promoBox(page)).not.toBeChecked();
    await checkPage(page);
    await field(page, t('fields.firstName')).fill('Sam');
    await field(page, t('welcome.email')).fill('sam@example');
    await button(page, tOrderPerks('getGift')).click();
    await expect(shown(page, t('welcome.termsRequired'))).toBeVisible();
    await expect(shown(page, t('welcome.emailInvalid'))).toBeVisible();
    await checkPage(page);
    await field(page, t('welcome.email')).fill('sam@example.com');
    await termsBox(page).check();
    await button(page, tOrderPerks('getGift')).click();

    // Back on the order: both are on their way, until the kitchen does its part.
    await expect(page).toHaveURL(new RegExp(`/order/${orderId}\\?claim=claimed$`));
    await expect(orderGift(page, 'coming')).toContainText(tOrderPerks('gift.comingBody'));
    await expect(orderGift(page, 'coming')).toContainText('points are on the way');
    await checkPage(page);
    await moveOrder(page, orderId, 'accepted');
    // The page asks for news by itself.
    await expect(orderGift(page, 'given')).toBeVisible({ timeout: 15_000 });
    await checkPage(page);
    await moveOrder(page, orderId, 'served');
    await expect(shown(page, tOrderPerks('points.given.body'))).toBeVisible({ timeout: 15_000 });

    // A3: the gift, with its code and QR code, and the day it can be used from.
    await link(page, tOrderPerks('gift.open')).click();
    await expect(page).toHaveURL(/\/rewards\/[0-9a-f-]{36}$/);
    const rewardUrl = new URL(page.url()).pathname;
    await expect(
      page.getByRole('heading', { level: 1, name: t('reward.readyTitle') }),
    ).toBeVisible();
    await expect(rewardCode(page)).toHaveText(/^[2-9A-HJ-NP-TV-Z]{3}-[2-9A-HJ-NP-TV-Z]{3}$/);
    await expect(page.getByRole('img', { name: t('qr.label', { label: GIFT }) })).toBeVisible();
    await expect(
      page.getByText(/^Use it from \w+ \d+, \d{4}$/).filter({ visible: true }),
    ).toBeVisible();
    await expect(shown(page, 'When you spend $20 or more')).toBeVisible();
    await expect(shown(page, t('reward.forName', { name: 'Sam' }))).toBeVisible();
    await checkPage(page);

    // "Save to the app" says the app is coming.
    await button(page, t('reward.saveToApp')).click();
    await expect(page.getByRole('dialog', { name: t('appSoon.title') })).toBeVisible();
    await button(page, t('common.done')).click();

    // Signed in, the menu opens the gift instead of telling about it.
    await link(page, t('reward.seeMenu')).click();
    await expect(page).toHaveURL(/\/r\/bella-casa$/);
    await expect(link(page, tOrderPerks('gift.menuBar', { gift: GIFT }))).toHaveAttribute(
      'href',
      rewardUrl,
    );
    await expect(menuGift(page)).toHaveCount(0);
    // Opening the menu signed in makes it the account's most recent restaurant, for the app's
    // Scan tab. It is saved once the page is sent, so it may take a moment.
    await expect
      .poll(async () => {
        const recent = await request.get(`${SUPABASE_MOCK_URL}/mock/recent-restaurants`, {
          headers: { apikey: SUPABASE_MOCK_KEY },
          params: { phone: `+1${number}` },
        });
        return (await recent.json()) as unknown;
      })
      .toEqual(['bella-casa']);

    // Signed in, the next order's points come by themselves, and there is no second gift.
    await placeOrder(page);
    await expect(shown(page, tOrderPerks('points.coming.body'))).toBeVisible();
    await expect(shown(page, GIFT)).toHaveCount(0);

    // Signed out, an order is offered again. The number has the gift already: the code is all it
    // takes for the points, and the page says why there is no other gift.
    await page.goto(rewardUrl);
    await signOut(page);
    await expect(page).toHaveURL(/\/r\/bella-casa$/);
    await placeOrder(page);
    await link(page, tOrderPerks('getGift')).click();
    await signIn(page, number);
    await expect(page).toHaveURL(new RegExp(`${ORDER_PAGE.source}\\?claim=claimed$`));
    await expect(shown(page, tOrderPerks('gift.before'))).toBeVisible();
    await expect(shown(page, tOrderPerks('points.coming.body'))).toBeVisible();
    await checkPage(page);
  });

  test('a wrong code and an unsent text say what happened', async ({ page }, testInfo) => {
    await placeOrder(page);
    await link(page, tOrderPerks('getGift')).click();
    await field(page, t('fields.mobileNumber')).fill(MOCK.smsFailingPhone.slice(2));
    await button(page, t('signIn.sendCode')).click();
    await expect(page.getByText(t('signInError.sms_failed'))).toBeVisible();

    await field(page, t('fields.mobileNumber')).fill(dinerNumber(testInfo, 1));
    await button(page, t('signIn.sendCode')).click();
    await enterCode(page, '000000');
    await expect(page.getByText(t('signInError.invalid_code'))).toBeVisible();
    await expectNoViolations(page);
  });

  test('with Google, a guest gives only their number', async ({ page, context }, testInfo) => {
    const number = dinerNumber(testInfo, 2);
    // The Google account the stand-in signs in as, as if picked at Google; one per run.
    await context.addCookies([
      { name: MOCK.googleCookie, value: `google-${number}`, url: SUPABASE_MOCK_URL },
    ]);
    const orderId = await placeOrder(page);
    await link(page, tOrderPerks('getGift')).click();
    await link(page, t('welcome.google')).click();

    // The name and email come from Google. The boxes are here, as nothing else is asked.
    await expect(page.getByRole('heading', { name: t('welcome.phoneTitle') })).toBeVisible();
    await expect(page.getByText(/^From Google: Sam, .+@/)).toBeVisible();
    await checkPage(page);
    await field(page, t('fields.mobileNumber')).fill(number);
    await button(page, t('signIn.sendCode')).click();
    await expect(shown(page, t('welcome.termsRequired'))).toBeVisible();
    await termsBox(page).check();
    await button(page, t('signIn.sendCode')).click();
    await enterCode(page);

    // The code is the last step.
    await expect(page).toHaveURL(new RegExp(`/order/${orderId}\\?claim=claimed$`));
    await expect(orderGift(page, 'coming')).toContainText(GIFT);

    // Signed out, Google alone opens the same account. One tap adds the points of the next order.
    await context.clearCookies({ name: 'abar_session' });
    const next = await placeOrder(page);
    await link(page, tOrderPerks('getGift')).click();
    await link(page, t('welcome.google')).click();
    await expect(page).toHaveURL(new RegExp(`/order/${next}$`));
    await button(page, tOrderPerks('getGift')).click();
    await expect(page).toHaveURL(new RegExp(`/order/${next}\\?claim=claimed$`));
    await expect(shown(page, tOrderPerks('points.coming.body'))).toBeVisible();
  });

  test('a guest who signed up with their number connects Google to that account', async ({
    page,
    context,
  }, testInfo) => {
    const number = dinerNumber(testInfo, 3);
    await context.addCookies([
      { name: MOCK.googleCookie, value: `google-${number}`, url: SUPABASE_MOCK_URL },
    ]);

    // First, the number signs up, for the points and the gift of an order.
    await placeOrder(page);
    await link(page, tOrderPerks('getGift')).click();
    await signIn(page, number);
    await field(page, t('fields.firstName')).fill('Sam');
    await field(page, t('welcome.email')).fill('sam@example.com');
    await termsBox(page).check();
    await button(page, tOrderPerks('getGift')).click();
    await expect(orderGift(page, 'coming')).toBeVisible();
    await context.clearCookies({ name: 'abar_session' });

    // Later, Google: a new Google-only account, which asks for the number.
    const orderId = await placeOrder(page);
    await link(page, tOrderPerks('getGift')).click();
    await link(page, t('welcome.google')).click();
    await field(page, t('fields.mobileNumber')).fill(number);
    await termsBox(page).check();
    await button(page, t('signIn.sendCode')).click();

    // The number has an account: its code signs in there and connects Google. That account has all
    // it takes, so the order is claimed, and its page says Google is connected.
    const formatted = `+1 ${formatNanp(number)}`;
    await expect(shown(page, t('welcome.linkCodeBody', { phone: formatted }))).toBeVisible();
    await expectNoViolations(page);
    await enterCode(page);
    await expect(page).toHaveURL(new RegExp(`/order/${orderId}\\?claim=claimed&google=linked$`));
    await expect(shown(page, t('welcome.googleLinked'))).toBeVisible();
    await checkPage(page);
  });

  test('an order with nothing to sign up for has no sign-up page', async ({ page }) => {
    const orderId = await placeOrder(page);
    await moveOrder(page, orderId, 'cancelled');
    await page.goto(`/r/bella-casa/order/${orderId}/claim`);
    await expect(page).toHaveURL(new RegExp(`/order/${orderId}$`));
    await expect(shown(page, GIFT)).toHaveCount(0);
  });

  test('a reward that is not yours, or no longer there, is not found', async ({ page }) => {
    const response = await page.goto('/rewards/00000000-0000-4000-8000-000000000001');
    expect(response?.status()).toBe(200);
    await expect(
      page.getByRole('heading', { level: 1, name: t('reward.notFoundTitle') }),
    ).toBeVisible();
    await expect(page.locator('meta[name="robots"][content*="noindex"]').first()).toBeAttached();
  });
});

test.describe('"Get the app" bar', () => {
  test('says the app is coming, and stays hidden for a week once dismissed', async ({
    page,
    context,
  }) => {
    await page.goto('/r/bella-casa');
    const bar = page.getByText(t('appBanner.text'));
    await expect(bar).toBeVisible();
    await page.getByRole('button', { name: t('appBanner.cta'), exact: true }).click();
    await expect(page.getByRole('dialog', { name: t('appSoon.title') })).toBeVisible();
    await page.getByRole('button', { name: t('common.done') }).click();

    await page.getByRole('button', { name: t('appBanner.dismiss') }).click();
    await expect(bar).toHaveCount(0);
    const cookie = (await context.cookies()).find(({ name }) => name === 'abar_app_banner');
    expect(cookie?.value).toBe('1');
    // Seven days, give or take the test's own run time.
    expect((cookie?.expires ?? 0) - Date.now() / 1000).toBeGreaterThan(7 * 24 * 3600 - 300);
    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name: 'Bella Casa' })).toBeVisible();
    await expect(bar).toHaveCount(0);
  });
});
