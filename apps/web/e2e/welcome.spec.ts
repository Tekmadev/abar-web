import { type Page, type TestInfo } from '@playwright/test';
import { t } from '@tekmadev/abar-shared/copy';
import { formatNanp } from '@tekmadev/abar-shared/phone';

import { expectNoViolations } from './axe';
import { checkPage } from './page-fit';
import { MOCK, SUPABASE_MOCK_KEY, SUPABASE_MOCK_URL } from './supabase-mock';
import { expect, test } from './test';

// The welcome gift on the web (W4): from a table's QR code to the reward, against the Supabase
// stand-in (supabase-mock.ts), which plays Supabase Auth and the database. Its texted code is
// always MOCK.smsCode, and it keeps one welcome gift per number per restaurant, as the
// database does. The full claim runs at the two phone sizes, 390 and 360 px.

/**
 * A fictional 555-01xx number of the test's own: each project and retry gets another, so
 * runs never share a gift, and the per-number code limits never carry over.
 */
function dinerNumber(testInfo: TestInfo, test: number): string {
  const projects = testInfo.config.projects.map((project) => project.name);
  const slot = projects.indexOf(testInfo.project.name) * 20 + testInfo.retry * 5 + test;
  return `416555${String(100 + slot).padStart(4, '0')}`;
}

const offerCard = (page: Page) => page.getByRole('region', { name: t('welcome.offerTitle') });

/** Signs in with the number and the texted code, from the claim page's first step. */
async function signIn(page: Page, number: string) {
  await expect(page.getByRole('heading', { name: t('welcome.signUpTitle') })).toBeVisible();
  await page.getByRole('textbox', { name: t('fields.mobileNumber'), exact: true }).fill(number);
  await page.getByRole('button', { name: t('signIn.sendCode') }).click();
  await expect(page.getByRole('heading', { name: t('signIn.codeTitle') })).toBeVisible();
  // A full code checks itself, as when the phone fills it in from the text.
  await page.getByRole('textbox', { name: t('fields.code'), exact: true }).fill(MOCK.smsCode);
}

const termsBox = (page: Page) =>
  page.getByRole('checkbox', {
    name: t('welcome.acceptTerms.label', {
      terms: t('welcome.acceptTerms.terms'),
      privacy: t('welcome.acceptTerms.privacy'),
    }),
  });

// Next.js keeps pages already seen in the document, hidden, for going back: look only at
// what shows.
const rewardCode = (page: Page) => page.locator('p.font-mono').filter({ visible: true });
const shown = (page: Page, text: string) => page.getByText(text).filter({ visible: true });

const emailField = (page: Page) =>
  page.getByRole('textbox', { name: t('reward.email.label'), exact: true });

test.describe('welcome gift', () => {
  test.skip(
    ({ isMobile }) => !isMobile,
    'The full claim runs on the phone projects (390 and 360 px).',
  );

  test('a diner claims the gift from their table, and claiming again opens the same reward', async ({
    page,
    request,
  }, testInfo) => {
    const number = dinerNumber(testInfo, 0);

    // A1: the table's code opens the menu, with the offer at the top.
    await page.goto(`/q/${MOCK.tableCode}`);
    await expect(page).toHaveURL(/\/r\/bella-casa\?t=12$/);
    await expect(offerCard(page)).toContainText('A free tiramisu with your first meal.');
    await expect(offerCard(page)).toContainText('When you spend $20 or more');
    await expectNoViolations(page);
    await offerCard(page)
      .getByRole('link', { name: t('welcome.claim') })
      .click();

    // A2: number, code, details. Both boxes start unticked; only the terms are required.
    await expect(page).toHaveURL(/\/r\/bella-casa\/welcome$/);
    // The address changes before the new page has arrived; its title comes with it.
    await expect(page).toHaveTitle(`${t('welcome.signUpTitle')} · ${t('brand.name')}`);
    await expectNoViolations(page);
    await signIn(page, number);
    await expect(page.getByRole('heading', { name: t('welcome.detailsTitle') })).toBeVisible();
    await expect(termsBox(page)).not.toBeChecked();
    await expect(page.getByRole('checkbox', { name: /may send me/ })).not.toBeChecked();
    await expectNoViolations(page);
    await page.getByRole('textbox', { name: t('fields.firstName'), exact: true }).fill('Sam');
    await page.getByRole('button', { name: t('welcome.getReward') }).click();
    await expect(shown(page, t('welcome.termsRequired'))).toBeVisible();
    await termsBox(page).check();
    await page.getByRole('button', { name: t('welcome.getReward') }).click();

    // A3: the reward, with its code, its QR code and the days left.
    await expect(page).toHaveURL(/\/rewards\/[0-9a-f-]{36}\?new=1$/);
    const rewardUrl = new URL(page.url()).pathname;
    await expect(
      page.getByRole('heading', { level: 1, name: t('reward.readyTitle') }),
    ).toBeVisible();
    await expect(rewardCode(page)).toHaveText(/^[2-9A-HJ-NP-TV-Z]{3}-[2-9A-HJ-NP-TV-Z]{3}$/);
    const code = await rewardCode(page).textContent();
    await expect(
      page.getByRole('img', {
        name: t('qr.label', { label: 'A free tiramisu with your first meal.' }),
      }),
    ).toBeVisible();
    await expect(shown(page, '14 days left')).toBeVisible();
    await expect(shown(page, 'When you spend $20 or more')).toBeVisible();
    await expect(shown(page, t('reward.forName', { name: 'Sam' }))).toBeVisible();
    await checkPage(page);

    // Only now an email, for those who like. One that is not an address is put right first.
    await emailField(page).fill('sam@example');
    await page.getByRole('button', { name: t('common.save'), exact: true }).click();
    await expect(shown(page, t('welcome.emailInvalid'))).toBeVisible();
    await expect(emailField(page)).toHaveValue('sam@example');
    await checkPage(page);
    await emailField(page).fill('sam@example.com');
    await page.getByRole('button', { name: t('common.save'), exact: true }).click();
    await expect(shown(page, t('reward.email.saved', { email: 'sam@example.com' }))).toBeVisible();
    await expect(emailField(page)).toHaveCount(0);
    await checkPage(page);
    // It is on the account: opened again, the page has nothing to ask.
    await page.reload();
    await expect(rewardCode(page)).toHaveText(code ?? '');
    await expect(emailField(page)).toHaveCount(0);

    // "Save to the app" says the app is coming.
    await page.getByRole('button', { name: t('reward.saveToApp') }).click();
    await expect(page.getByRole('dialog', { name: t('appSoon.title') })).toBeVisible();
    await page.getByRole('button', { name: t('common.done') }).click();

    // Signed in, the menu opens the reward and the claim page goes straight to it.
    await page.getByRole('link', { name: t('reward.seeMenu') }).click();
    await expect(page).toHaveURL(/\/r\/bella-casa$/);
    await expect(offerCard(page)).toHaveCount(0);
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
    await page.goto('/r/bella-casa/welcome');
    await expect(page).toHaveURL(new RegExp(`${rewardUrl}\\?again=1$`));
    await expect(
      page.getByRole('heading', { level: 1, name: t('reward.alreadyTitle') }),
    ).toBeVisible();

    // Signed out, the same number signs in again: straight to the same reward, same code.
    await page
      .getByRole('button', { name: `${t('welcome.notYou')} ${t('welcome.signOut')}` })
      .click();
    await expect(page).toHaveURL(/\/r\/bella-casa$/);
    await offerCard(page)
      .getByRole('link', { name: t('welcome.claim') })
      .click();
    await signIn(page, number);
    await expect(page).toHaveURL(new RegExp(`${rewardUrl}\\?again=1$`));
    await expect(
      page.getByRole('heading', { level: 1, name: t('reward.alreadyTitle') }),
    ).toBeVisible();
    await expect(rewardCode(page)).toHaveText(code ?? '');
  });

  test('a wrong code and an unsent text say what happened', async ({ page }, testInfo) => {
    await page.goto('/r/bella-casa/welcome');
    await page
      .getByRole('textbox', { name: t('fields.mobileNumber'), exact: true })
      .fill(MOCK.smsFailingPhone.slice(2));
    await page.getByRole('button', { name: t('signIn.sendCode') }).click();
    await expect(page.getByText(t('signInError.sms_failed'))).toBeVisible();

    await page
      .getByRole('textbox', { name: t('fields.mobileNumber'), exact: true })
      .fill(dinerNumber(testInfo, 1));
    await page.getByRole('button', { name: t('signIn.sendCode') }).click();
    await page.getByRole('textbox', { name: t('fields.code'), exact: true }).fill('000000');
    await expect(page.getByText(t('signInError.invalid_code'))).toBeVisible();
    await expectNoViolations(page);
  });

  test('a diner who signed up with their number connects Google to that account', async ({
    page,
    context,
  }, testInfo) => {
    const number = dinerNumber(testInfo, 2);
    // The Google account the stand-in signs in as, as if picked at Google; one per run.
    const googleAccount = `google-${number}`;
    await context.addCookies([
      { name: MOCK.googleCookie, value: googleAccount, url: SUPABASE_MOCK_URL },
    ]);

    // First, the number signs up and claims the gift.
    await page.goto('/r/bella-casa/welcome');
    await signIn(page, number);
    await page.getByRole('textbox', { name: t('fields.firstName'), exact: true }).fill('Sam');
    await termsBox(page).check();
    await page.getByRole('button', { name: t('welcome.getReward') }).click();
    await expect(page).toHaveURL(/\/rewards\/[0-9a-f-]{36}\?new=1$/);
    const rewardUrl = new URL(page.url()).pathname;
    const code = await rewardCode(page).textContent();
    await page
      .getByRole('button', { name: `${t('welcome.notYou')} ${t('welcome.signOut')}` })
      .click();
    await expect(page).toHaveURL(/\/r\/bella-casa$/);

    // Later, Google: a new Google-only account, which asks for the number.
    await page.goto('/r/bella-casa/welcome');
    await page.getByRole('link', { name: t('welcome.google') }).click();
    await expect(page.getByRole('heading', { name: t('welcome.phoneTitle') })).toBeVisible();
    await page.getByRole('textbox', { name: t('fields.mobileNumber'), exact: true }).fill(number);
    await page.getByRole('button', { name: t('signIn.sendCode') }).click();

    // The number has an account: its code signs in there and connects Google. That account has
    // this gift already, so the claim page goes straight to it, and says Google is connected.
    const formatted = `+1 ${formatNanp(number)}`;
    await expect(shown(page, t('welcome.linkCodeBody', { phone: formatted }))).toBeVisible();
    await expectNoViolations(page);
    await page.getByRole('textbox', { name: t('fields.code'), exact: true }).fill(MOCK.smsCode);
    await expect(page).toHaveURL(new RegExp(`${rewardUrl}\\?again=1&google=linked$`));
    await expect(shown(page, t('welcome.googleLinked'))).toBeVisible();
    await expect(rewardCode(page)).toHaveText(code ?? '');
    await expectNoViolations(page);

    // Signed out, Google alone now opens the same account and its gift.
    await page
      .getByRole('button', { name: `${t('welcome.notYou')} ${t('welcome.signOut')}` })
      .click();
    await expect(page).toHaveURL(/\/r\/bella-casa$/);
    await page.goto('/r/bella-casa/welcome');
    await page.getByRole('link', { name: t('welcome.google') }).click();
    await expect(page).toHaveURL(new RegExp(`${rewardUrl}\\?again=1$`));
  });

  test('Google connected before the first gift: the claim goes on from the details', async ({
    page,
    context,
  }, testInfo) => {
    const number = dinerNumber(testInfo, 3);
    await context.addCookies([
      { name: MOCK.googleCookie, value: `google-${number}`, url: SUPABASE_MOCK_URL },
    ]);
    // The number has an account (signed in once), with no gift yet.
    await page.goto('/r/bella-casa/welcome');
    await signIn(page, number);
    await expect(page.getByRole('heading', { name: t('welcome.detailsTitle') })).toBeVisible();
    await page.context().clearCookies({ name: 'abar_session' });

    await page.goto('/r/bella-casa/welcome');
    await page.getByRole('link', { name: t('welcome.google') }).click();
    await page.getByRole('textbox', { name: t('fields.mobileNumber'), exact: true }).fill(number);
    await page.getByRole('button', { name: t('signIn.sendCode') }).click();
    await page.getByRole('textbox', { name: t('fields.code'), exact: true }).fill(MOCK.smsCode);
    await expect(page.getByRole('heading', { name: t('welcome.detailsTitle') })).toBeVisible();
    await expect(shown(page, t('welcome.googleLinked'))).toBeVisible();
    await expectNoViolations(page);
    await page.getByRole('textbox', { name: t('fields.firstName'), exact: true }).fill('Sam');
    await termsBox(page).check();
    await page.getByRole('button', { name: t('welcome.getReward') }).click();
    await expect(page).toHaveURL(/\/rewards\/[0-9a-f-]{36}\?new=1$/);
    // Google gave an email, so the page does not ask for one.
    await expect(rewardCode(page)).toBeVisible();
    await expect(emailField(page)).toHaveCount(0);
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
