import { randomInt, randomUUID } from 'node:crypto';

import { type APIRequestContext, type Page, type TestInfo } from '@playwright/test';
import { t } from '@tekmadev/abar-shared/copy';
import { tStaff, tStaffPlural } from '@tekmadev/abar-shared/copy/staff';

import { encodeSession } from '../lib/auth/session';
import { expectNoViolations } from './axe';
import { MOCK_STAFF } from './redeem-mock';
import { MOCK, SUPABASE_MOCK_KEY, SUPABASE_MOCK_URL } from './supabase-mock';
import { expect, test } from './test';

// The Staff page (W7, C6) at /dashboard/staff, against the Supabase stand-in (redeem-mock.ts).
// Every project works on the same Bella Casa at the same time, so each test adds people of its
// own and looks only at those.

/** This project's owner (fictional; see `MOCK.ownerPhones`). */
function ownerPhone(testInfo: TestInfo): string {
  const projects = testInfo.config.projects.map((project) => project.name);
  const phone = MOCK.ownerPhones[projects.indexOf(testInfo.project.name)];
  if (phone === undefined) throw new Error('Add an owner number for this project.');
  return phone;
}

async function make<T>(request: APIRequestContext, path: string, data: object): Promise<T> {
  const response = await request.post(`${SUPABASE_MOCK_URL}/mock/${path}`, {
    headers: { apikey: SUPABASE_MOCK_KEY },
    data,
  });
  expect(response.ok()).toBe(true);
  return (await response.json()) as T;
}

interface MockSession {
  access_token: string;
  refresh_token: string;
  expires_at: number;
}

/** Puts a session in this browser, as signing in there would. */
async function keepSession(
  page: Page,
  name: 'abar_session' | 'abar_device',
  session: MockSession,
  baseURL: string | undefined,
) {
  await page.context().addCookies([
    {
      name,
      value: encodeSession({
        accessToken: session.access_token,
        refreshToken: session.refresh_token,
        expiresAt: session.expires_at,
      }),
      url: baseURL ?? 'http://localhost:3100',
      httpOnly: true,
      sameSite: 'Lax',
    },
  ]);
}

async function openStaff(
  page: Page,
  request: APIRequestContext,
  baseURL: string | undefined,
  phone: string,
) {
  const session = await make<MockSession>(request, 'sessions', { phone });
  await keepSession(page, 'abar_session', session, baseURL);
  await page.goto('/dashboard/staff');
}

const heading = (page: Page, name: string, level = 1) =>
  page.getByRole('heading', { level, name, exact: true });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const form = (page: Page) => page.getByRole('dialog');
const nameField = (page: Page) =>
  form(page).getByRole('textbox', { name: tStaff('staffPage.form.name') });
const pinField = (page: Page) =>
  form(page).getByRole('textbox', { name: tStaff('staffPage.form.pin'), exact: true });
const save = (page: Page) =>
  form(page).getByRole('button', { name: tStaff('staffPage.form.save') });
const row = (page: Page, name: string) => page.getByRole('row', { name: new RegExp(`^${name} `) });

/**
 * Checks the page with axe, with the pointer off its buttons: a filled button under the pointer is
 * paler than WCAG asks, which is known and waits for a decision (OPEN_QUESTIONS 73).
 */
async function checkPage(page: Page) {
  await page.mouse.move(0, 0);
  await expectNoViolations(page);
}

/** A person and PINs no other test uses. */
const someone = () => ({
  name: `Priya ${randomUUID().slice(0, 4)}`,
  pin: String(randomInt(500_000, 700_000)),
  newPin: String(randomInt(700_000, 900_000)),
});

test('an owner signs in with a texted code and sees the people and the activity', async ({
  page,
}, testInfo) => {
  await page.goto('/dashboard/staff');
  await expect(heading(page, tStaff('dashboard.signIn.title'))).toBeVisible();
  await checkPage(page);
  await page
    .getByRole('textbox', { name: t('fields.mobileNumber'), exact: true })
    .fill(ownerPhone(testInfo).slice(2));
  await button(page, t('signIn.sendCode')).click();
  await expect(heading(page, t('signIn.codeTitle'), 2)).toBeVisible();
  await page.getByRole('textbox', { name: t('fields.code'), exact: true }).fill(MOCK.smsCode);

  await expect(heading(page, tStaff('staffPage.title'))).toBeVisible();
  await expect(page).toHaveTitle(`${tStaff('staffPage.title')} · ${t('brand.name')}`);
  await expect(page.getByRole('cell', { name: 'Leo' })).toBeVisible();
  await expect(heading(page, tStaff('staffPage.activity.title'), 2)).toBeVisible();
  await expect(page.getByRole('link', { name: tStaff('staffPage.openRedeem') })).toHaveAttribute(
    'href',
    '/orders/redeem',
  );
  await checkPage(page);

  await button(page, tStaff('dashboard.signOut')).filter({ visible: true }).click();
  await expect(heading(page, tStaff('dashboard.signIn.title'))).toBeVisible();
});

test('adding someone, a new PIN, removing them and bringing them back', async ({
  page,
  request,
  baseURL,
}, testInfo) => {
  const { name, pin, newPin } = someone();
  await openStaff(page, request, baseURL, ownerPhone(testInfo));
  await button(page, tStaff('staffPage.add')).click();
  await expect(nameField(page)).toBeFocused();
  await checkPage(page);

  // What is wrong shows at the field: a PIN anyone would try, then one Ana has.
  await nameField(page).fill(name);
  await pinField(page).fill('1234');
  await save(page).click();
  await expect(pinField(page)).toHaveAccessibleDescription(
    new RegExp(tStaff('staffPage.errors.easy_pin')),
  );
  await pinField(page).fill(MOCK_STAFF.ana.pin);
  await save(page).click();
  await expect(pinField(page)).toHaveAccessibleDescription(
    new RegExp(tStaff('staffPage.errors.pin_taken')),
  );
  await checkPage(page);

  await pinField(page).fill(pin);
  await save(page).click();
  await expect(form(page)).toHaveCount(0);
  await expect(page.getByText(tStaff('staffPage.added', { name, pin }))).toBeVisible();
  await expect(row(page, name)).toBeVisible();
  await expect(button(page, tStaff('staffPage.add'))).toBeFocused();
  await checkPage(page);
  // The PIN shows once: not after a reload.
  await page.reload();
  await expect(row(page, name)).toBeVisible();
  await expect(page.getByText(pin)).toHaveCount(0);

  await button(page, tStaff('staffPage.list.newPinFor', { name })).click();
  await expect(pinField(page)).toBeFocused();
  await pinField(page).fill(newPin);
  await save(page).click();
  await expect(page.getByText(tStaff('staffPage.pinSaved', { name, pin: newPin }))).toBeVisible();

  await button(page, tStaff('staffPage.list.removeNamed', { name })).click();
  await expect(form(page)).toHaveAccessibleName(tStaff('staffPage.remove.title', { name }));
  await checkPage(page);
  await form(page)
    .getByRole('button', { name: tStaff('staffPage.remove.confirm'), exact: true })
    .click();
  await expect(page.getByText(tStaff('staffPage.removed', { name }))).toBeVisible();
  await expect(row(page, name)).toHaveCount(0);

  await button(page, tStaff('staffPage.former.bringBackNamed', { name })).click();
  await form(page)
    .getByRole('button', { name: tStaff('staffPage.form.suggest') })
    .click();
  await expect(pinField(page)).toHaveValue(/^\d{4}$/);
  await pinField(page).fill(pin);
  await save(page).click();
  await expect(page.getByText(tStaff('staffPage.added', { name, pin }))).toBeVisible();
  await expect(row(page, name)).toBeVisible();
});

test('what someone the owner adds does on the Orders screen shows in the activity', async ({
  page,
  request,
  baseURL,
}, testInfo) => {
  const { name, pin } = someone();
  const guest = `Maya ${randomUUID().slice(0, 4)}`;
  await openStaff(page, request, baseURL, ownerPhone(testInfo));
  await button(page, tStaff('staffPage.add')).click();
  await nameField(page).fill(name);
  await pinField(page).fill(pin);
  await save(page).click();
  await expect(row(page, name)).toBeVisible();

  const screen = await make<MockSession>(request, 'screens', {
    slug: 'bella-casa',
    label: 'Counter',
  });
  await keepSession(page, 'abar_device', screen, baseURL);
  const { code } = await make<{ code: string }>(request, 'rewards', { first_name: guest });
  await page.goto('/orders/redeem');
  await expect(heading(page, tStaff('redeem.pin.title'))).toBeVisible();
  for (const digit of pin) await button(page, digit).click();
  await button(page, tStaff('redeem.pin.unlock')).click();
  await page.getByRole('textbox', { name: tStaff('redeem.code.label') }).fill(code);
  await button(page, tStaff('redeem.verify.redeem')).click();
  await expect(heading(page, tStaff('redeem.done.title'))).toBeVisible();

  const regular = `Noor ${randomUUID().slice(0, 4)}`;
  const account = await make<{ code: string }>(request, 'guests', { first_name: regular });
  await button(page, tStaff('redeem.done.next')).click();
  await page.getByRole('tab', { name: tStaff('redeem.modes.points') }).click();
  await page.getByRole('textbox', { name: tStaff('redeem.points.label') }).fill(account.code);
  await page.getByRole('textbox', { name: tStaff('redeem.points.bill') }).fill('64.95');
  await button(page, tStaffPlural('redeem.points.give', 649)).click();
  await expect(heading(page, tStaffPlural('redeem.points.done.title', 649))).toBeVisible();

  await page.goto('/dashboard/staff');
  await expect(row(page, name)).toBeVisible();
  // Other tests redeem at Bella Casa too, so this one may be further down by now.
  const showAll = page.getByRole('button', { name: /^Show all \d+$/ });
  if (await showAll.isVisible()) await showAll.click();
  const redeemed = page.getByRole('listitem').filter({ hasText: guest });
  await expect(redeemed).toContainText('A free dessert in your birthday week.');
  await expect(redeemed).toContainText(tStaff('staffPage.activity.redeemedBy', { name }));
  const bill = page.getByRole('listitem').filter({ hasText: regular });
  await expect(bill).toContainText(tStaffPlural('staffPage.activity.points', 649));
  await expect(bill).toContainText(tStaff('staffPage.activity.bill', { amount: '$64.95' }));
  await checkPage(page);
});

test('someone who runs two restaurants switches between them', async ({
  page,
  request,
  baseURL,
}, testInfo) => {
  await openStaff(page, request, baseURL, ownerPhone(testInfo));
  const picker = page
    .getByRole('combobox', { name: tStaff('dashboard.switchRestaurant') })
    .filter({ visible: true });
  await expect(picker).toHaveValue('bella-casa');
  await picker.selectOption('harbour');
  await expect(page).toHaveURL(/\?restaurant=harbour$/);
  // Harbour's people are its own.
  await expect(page.getByRole('cell', { name: 'Leo' }).filter({ visible: true })).toHaveCount(0);
  await expect(picker).toHaveValue('harbour');
});

test("a diner's account is told it runs no restaurant, and can sign in as another", async ({
  page,
  request,
  baseURL,
}) => {
  // Another area code's fictional number, which no other test signs in with.
  await openStaff(page, request, baseURL, '+16475550123');
  await expect(heading(page, tStaff('ordersScreen.setup.notOwnerTitle'))).toBeVisible();
  await checkPage(page);
  await button(page, tStaff('ordersScreen.setup.useAnother')).click();
  await expect(heading(page, tStaff('dashboard.signIn.title'))).toBeVisible();
});
