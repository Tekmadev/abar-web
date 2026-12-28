import type { Page, TestInfo } from '@playwright/test';
import { t } from '@tekmadev/abar-shared/copy';
import {
  tAccountDeletion,
  tAccountDeletionPlural,
} from '@tekmadev/abar-shared/copy/account-deletion';
import { tOrderPerks } from '@tekmadev/abar-shared/copy/order-perks';

import { checkPage } from './page-fit';
import { MOCK, SUPABASE_MOCK_KEY, SUPABASE_MOCK_URL } from './supabase-mock';
import { expect, test } from './test';

// Deleting an account without the app (`/delete-account`), against the stand-in (deletion-mock.ts).

const projectSlot = (testInfo: TestInfo) =>
  testInfo.config.projects.findIndex(({ name }) => name === testInfo.project.name);

/** A fictional 555-01xx number of this project's and retry's own, in an area code of this file's. */
const guestNumber = (testInfo: TestInfo) =>
  `867555${String(100 + projectSlot(testInfo) * 5 + testInfo.retry).padStart(4, '0')}`;

const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const field = (page: Page, name: string) => page.getByRole('textbox', { name, exact: true });
const card = (page: Page, name: string) => page.getByRole('region', { name });

async function confirmNumber(page: Page, number: string) {
  await field(page, t('fields.mobileNumber')).fill(number);
  await button(page, t('signIn.sendCode')).click();
  await expect(page.getByRole('heading', { name: t('signIn.codeTitle') })).toBeVisible();
  await field(page, t('fields.code')).fill(MOCK.smsCode);
}

async function moveOrder(page: Page, id: string, status: string) {
  const answer = await page.request.post(`${SUPABASE_MOCK_URL}/mock/orders/${id}`, {
    headers: { apikey: SUPABASE_MOCK_KEY },
    data: { status },
  });
  expect(answer.status()).toBe(200);
}

test('a guest deletes their account, once their order is served', async ({ page }, testInfo) => {
  test.slow();
  const number = guestNumber(testInfo);

  // An order, and an account for the gift and the points it brings.
  await page.goto('/r/bella-casa?t=12');
  await button(page, 'Add Tiramisu').first().click();
  await page.getByRole('button', { name: /^View order,/ }).click();
  await page.getByRole('button', { name: /^Place order · \$/ }).click();
  await expect(page).toHaveURL(/\/order\/[0-9a-f-]{36}/);
  const orderUrl = page.url().replace(/\?.*$/, '');
  const orderId = /order\/([0-9a-f-]{36})/.exec(orderUrl)?.[1] ?? '';
  await page.getByRole('link', { name: tOrderPerks('getGift'), exact: true }).click();
  await expect(page.getByRole('heading', { name: tOrderPerks('signUp.title') })).toBeVisible();
  await confirmNumber(page, number);
  await field(page, t('fields.firstName')).fill('Sam');
  await field(page, t('welcome.email')).fill('sam@example.com');
  await page.getByRole('checkbox', { name: /^I agree to the/ }).check();
  await button(page, tOrderPerks('getGift')).click();
  await expect(card(page, tOrderPerks('gift.coming'))).toBeVisible();
  await moveOrder(page, orderId, 'accepted');

  // The page says what goes and what stays before anything is asked.
  await page.goto('/delete-account');
  await expect(page).toHaveTitle(`${tAccountDeletion('metaTitle')} · ${t('brand.name')}`);
  await expect(heading(page, tAccountDeletion('title'))).toBeVisible();
  await expect(page.getByText(tAccountDeletion('goes.rewards'))).toBeVisible();
  await expect(page.getByText(tAccountDeletion('stays.orders'))).toBeVisible();
  await checkPage(page);
  await confirmNumber(page, number);

  // The kitchen is on it: it waits.
  await expect(heading(page, tAccountDeletion('blocked.order_open.title'))).toBeFocused();
  await checkPage(page);
  await button(page, tAccountDeletion('blocked.again')).click();
  await expect(page.getByRole('status')).toHaveText(tAccountDeletion('blocked.still'));
  for (const status of ['preparing', 'ready', 'served']) await moveOrder(page, orderId, status);
  await button(page, tAccountDeletion('blocked.again')).click();

  // What there is to lose, for the number that was confirmed.
  await expect(heading(page, tAccountDeletion('confirm.title'))).toBeFocused();
  await expect(page.getByText(`+1 (867) 555-${number.slice(6)}`)).toBeVisible();
  await expect(page.getByText(tAccountDeletionPlural('confirm.rewards', 1))).toBeVisible();
  await expect(page.getByText(tAccountDeletionPlural('confirm.points', 1))).toBeVisible();
  await checkPage(page);
  await button(page, tAccountDeletion('confirm.delete')).click();
  await expect(heading(page, tAccountDeletion('done.title'))).toBeFocused();
  await checkPage(page);

  // This browser was signed in with it: not any more, and the order is nobody's.
  const cookies = await page.context().cookies();
  expect(cookies.map(({ name }) => name).filter((name) => /session|leaving/.test(name))).toEqual(
    [],
  );
  await page.goto(orderUrl);
  await expect(page.getByText('Tiramisu')).toHaveCount(0);

  // The number has no account now.
  await page.goto('/delete-account');
  await confirmNumber(page, number);
  await expect(heading(page, tAccountDeletion('none.title'))).toBeFocused();
  await checkPage(page);
  await button(page, tAccountDeletion('none.again')).click();
  await expect(heading(page, tAccountDeletion('title'))).toBeFocused();
});

test('whoever runs a restaurant keeps the account', async ({ page }, testInfo) => {
  const owner = MOCK.ownerPhones[projectSlot(testInfo)] ?? '';
  await page.goto('/delete-account');
  await confirmNumber(page, owner.slice(2));
  await expect(heading(page, tAccountDeletion('blocked.restaurant.title'))).toBeFocused();
  await expect(button(page, tAccountDeletion('blocked.again'))).toHaveCount(0);
  await checkPage(page);
  await button(page, tAccountDeletion('confirm.keep')).click();
  await expect(page).toHaveURL((url) => url.pathname === '/');
});
