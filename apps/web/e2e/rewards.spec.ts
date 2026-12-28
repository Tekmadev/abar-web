import { randomUUID } from 'node:crypto';

import { type APIRequestContext, type Page, type TestInfo } from '@playwright/test';
import { t } from '@tekmadev/abar-shared/copy';
import { tStaff, tStaffPlural } from '@tekmadev/abar-shared/copy/staff';
import { WINBACK_DAYS } from '@tekmadev/abar-shared/opening';

import { encodeSession } from '../lib/auth/session';
import { openMenus } from './menu-owner';
import { checkPage } from './page-fit';
import { MOCK_STAFF } from './redeem-mock';
import { MOCK, SUPABASE_MOCK_KEY, SUPABASE_MOCK_URL } from './supabase-mock';
import { expect, test } from './test';

// The Rewards page (W7, the first part of C5) at /dashboard/rewards, against the Supabase
// stand-in (rewards-mock.ts). Every project works on the same Bella Casa at the same time, so each
// test adds rewards of its own and looks only at those.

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

async function openRewards(
  page: Page,
  request: APIRequestContext,
  baseURL: string | undefined,
  testInfo: TestInfo,
) {
  const session = await make<MockSession>(request, 'sessions', { phone: ownerPhone(testInfo) });
  await keepSession(page, 'abar_session', session, baseURL);
  await page.goto('/dashboard/rewards');
}

const heading = (page: Page, name: string, level = 1) =>
  page.getByRole('heading', { level, name, exact: true });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const form = (page: Page) => page.getByRole('dialog');
const field = (page: Page, key: 'name' | 'details' | 'price' | 'expiry' | 'minSpend') =>
  form(page).getByRole('textbox', { name: new RegExp(`^${tStaff(`rewardsPage.form.${key}`)}`) });
const save = (page: Page) =>
  form(page).getByRole('button', { name: tStaff('rewardsPage.form.save') });
const row = (page: Page, reward: string) => page.getByRole('row', { name: new RegExp(reward) });

test('an owner opens the rewards from the menu and sees what each costs', async ({
  page,
  request,
  baseURL,
}, testInfo) => {
  await openRewards(page, request, baseURL, testInfo);
  await page.getByRole('link', { name: tStaff('dashboard.nav.staff'), exact: true }).click();
  await expect(heading(page, tStaff('staffPage.title'))).toBeVisible();
  await page.getByRole('link', { name: tStaff('dashboard.nav.rewards'), exact: true }).click();
  await expect(heading(page, tStaff('rewardsPage.title'))).toBeVisible();
  await expect(page).toHaveTitle(`${tStaff('rewardsPage.title')} · ${t('brand.name')}`);

  const pizza = row(page, 'Any pizza, on us');
  await expect(pizza).toContainText(tStaffPlural('rewardsPage.points', 2500));
  await expect(pizza).toContainText(tStaff('rewardsPage.list.spend', { amount: '$250' }));
  await expect(pizza).toContainText(tStaff('rewardsPage.list.minSpend', { amount: '$30' }));
  await expect(heading(page, tStaff('rewardsPage.former.title'), 2)).toBeVisible();
  const welcome = page
    .getByRole('region', { name: tStaff('rewardsPage.given.title') })
    .getByRole('listitem')
    .filter({ has: heading(page, tStaff('rewardsPage.welcome.title'), 3) });
  await expect(
    welcome.getByRole('link', { name: tStaff('rewardsPage.welcome.change') }),
  ).toBeVisible();
  await checkPage(page);
});

test('adding a reward, changing it, stopping it and offering it again', async ({
  page,
  request,
  baseURL,
}, testInfo) => {
  const coffee = `Free coffee ${randomUUID().slice(0, 4)}`;
  await openRewards(page, request, baseURL, testInfo);
  await button(page, tStaff('rewardsPage.add')).click();
  await expect(field(page, 'name')).toBeFocused();
  await expect(field(page, 'price')).toHaveValue('1000');
  await checkPage(page);

  // What is missing shows at its field.
  await field(page, 'price').fill('');
  await form(page)
    .getByRole('checkbox', { name: tStaff('rewardsPage.form.someDays') })
    .click();
  await save(page).click();
  await expect(field(page, 'name')).toBeFocused();
  await expect(field(page, 'price')).toHaveAccessibleDescription(
    new RegExp(tStaff('rewardsPage.errors.invalid_price')),
  );
  await expect(form(page).getByText(tStaff('rewardsPage.errors.invalid_days'))).toBeVisible();
  await checkPage(page);

  await field(page, 'name').fill(coffee);
  await field(page, 'price').fill('450');
  await expect(field(page, 'price')).toHaveAccessibleDescription(
    tStaff('rewardsPage.form.priceSpend', { amount: '$45' }),
  );
  await form(page).getByRole('button', { name: 'Mon', exact: true }).click();
  await save(page).click();
  await expect(form(page)).toHaveCount(0);
  await expect(page.getByText(tStaff('rewardsPage.added', { reward: coffee }))).toBeVisible();
  await expect(row(page, coffee)).toContainText('On Monday');
  await expect(button(page, tStaff('rewardsPage.add'))).toBeFocused();

  await button(page, tStaff('rewardsPage.list.editNamed', { reward: coffee })).click();
  await expect(field(page, 'name')).toHaveValue(coffee);
  await field(page, 'price').fill('600');
  await field(page, 'minSpend').fill('12.50');
  await save(page).click();
  await expect(page.getByText(tStaff('rewardsPage.saved', { reward: coffee }))).toBeVisible();
  await expect(row(page, coffee)).toContainText(tStaffPlural('rewardsPage.points', 600));
  await expect(row(page, coffee)).toContainText(
    tStaff('rewardsPage.list.minSpend', { amount: '$12.50' }),
  );

  await button(page, tStaff('rewardsPage.list.stopNamed', { reward: coffee })).click();
  await expect(page.getByText(tStaff('rewardsPage.stopped', { reward: coffee }))).toBeVisible();
  await expect(row(page, coffee)).toHaveCount(0);
  await checkPage(page);
  await button(page, tStaff('rewardsPage.former.offerAgainNamed', { reward: coffee })).click();
  await expect(
    page.getByText(tStaff('rewardsPage.offeredAgain', { reward: coffee })),
  ).toBeVisible();
  await page.reload();
  await expect(row(page, coffee)).toBeVisible();

  // Leave the list as it was for the other projects: 20 rewards are the most.
  await button(page, tStaff('rewardsPage.list.stopNamed', { reward: coffee })).click();
  await expect(row(page, coffee)).toHaveCount(0);
});

test('a restaurant without rewards is asked to add one', async ({
  page,
  request,
  baseURL,
}, testInfo) => {
  await openRewards(page, request, baseURL, testInfo);
  await page
    .getByRole('combobox', { name: tStaff('dashboard.switchRestaurant') })
    .filter({ visible: true })
    .selectOption('harbour');
  await expect(heading(page, tStaff('rewardsPage.empty.title'), 2)).toBeVisible();
  await checkPage(page);
});

test('staff see what a guest paid for with points', async ({ page, request, baseURL }) => {
  const screen = await make<MockSession>(request, 'screens', {
    slug: 'bella-casa',
    label: 'Counter',
  });
  await keepSession(page, 'abar_device', screen, baseURL);
  const { code } = await make<{ code: string }>(request, 'rewards', {
    title: 'Free tiramisu',
    description: '',
    points_spent: 1000,
  });
  await page.goto('/orders/redeem');
  await expect(heading(page, tStaff('redeem.pin.title'))).toBeVisible();
  for (const digit of MOCK_STAFF.ana.pin) await button(page, digit).click();
  await button(page, tStaff('redeem.pin.unlock')).click();
  await page.getByRole('textbox', { name: tStaff('redeem.code.label') }).fill(code);
  await expect(heading(page, 'Free tiramisu')).toBeVisible();
  await expect(page.getByText(tStaffPlural('redeem.verify.paidWith', 1000))).toBeVisible();
  await checkPage(page);
  await button(page, tStaff('redeem.verify.redeem')).click();
  await expect(heading(page, tStaff('redeem.done.title'))).toBeVisible();
  await expect(page.getByText('Free tiramisu').filter({ visible: true }).first()).toBeVisible();
});

test('an owner sets a birthday gift, changes it, stops it, and switches reminders off', async ({
  page,
  request,
}, testInfo) => {
  // A restaurant of this test's own: the gift is one for the whole restaurant.
  const menus = await openMenus(
    page,
    request,
    testInfo,
    { areaCode: '672', test: 7 },
    { open: true },
  );
  const rewards = menus.replace('/dashboard/menu', '/dashboard/rewards');
  await page.goto(rewards);
  await expect(heading(page, tStaff('rewardsPage.title'))).toBeVisible();
  const birthday = page
    .getByRole('listitem')
    .filter({ has: heading(page, tStaff('rewardsPage.birthday.title'), 3) });
  await expect(birthday).toContainText(tStaff('rewardsPage.birthday.none'));
  await checkPage(page);

  await button(page, tStaff('rewardsPage.birthday.addNamed')).click();
  await expect(form(page)).toContainText(tStaff('rewardsPage.birthday.form'));
  await checkPage(page);
  await save(page).click();
  await expect(field(page, 'name')).toBeFocused();
  await field(page, 'name').fill('A free dessert');
  await field(page, 'minSpend').fill('20');
  await save(page).click();
  await expect(form(page)).toBeHidden();
  await expect(
    page.getByText(tStaff('rewardsPage.birthday.saved', { gift: 'A free dessert' })),
  ).toBeVisible();
  await expect(birthday).toContainText('A free dessert');
  await expect(birthday).toContainText(tStaff('rewardsPage.birthday.bodyFrom', { amount: '$20' }));

  await button(page, tStaff('rewardsPage.birthday.changeNamed')).click();
  await expect(field(page, 'name')).toHaveValue('A free dessert');
  await expect(field(page, 'expiry')).toHaveValue('14');
  await field(page, 'minSpend').fill('');
  await save(page).click();
  await expect(birthday).toContainText(tStaff('rewardsPage.birthday.body'));

  const reminders = page.getByRole('switch', { name: tStaff('rewardsPage.reminders.title') });
  await expect(reminders).toBeChecked();
  await reminders.click();
  await expect(reminders).not.toBeChecked();
  await checkPage(page);

  await button(page, tStaff('rewardsPage.birthday.stopNamed')).click();
  await expect(page.getByText(tStaff('rewardsPage.birthday.stopped'))).toBeVisible();
  await expect(birthday).toContainText(tStaff('rewardsPage.birthday.none'));
  await checkPage(page);

  // It is all kept, and a stopped gift is gone from the page.
  await page.reload();
  await expect(birthday).toContainText(tStaff('rewardsPage.birthday.none'));
  await expect(reminders).not.toBeChecked();
});

test('an owner sets a gift for guests who stop coming, after how many days, and stops it', async ({
  page,
  request,
}, testInfo) => {
  const menus = await openMenus(
    page,
    request,
    testInfo,
    { areaCode: '879', test: 0 },
    { open: true },
  );
  await page.goto(menus.replace('/dashboard/menu', '/dashboard/rewards'));
  const winback = page
    .getByRole('listitem')
    .filter({ has: heading(page, tStaff('rewardsPage.winback.title'), 3) });
  await expect(winback).toContainText(tStaff('rewardsPage.winback.none'));

  await button(page, tStaff('rewardsPage.winback.addNamed')).click();
  const since = page.getByRole('textbox', { name: tStaff('rewardsPage.winback.since') });
  await expect(since).toHaveValue('30');
  await checkPage(page);
  await field(page, 'name').fill('A free mango lassi');
  await since.fill('3');
  await save(page).click();
  await expect(since).toBeFocused();
  await expect(form(page)).toContainText(tStaff('rewardsPage.winback.sinceError', WINBACK_DAYS));
  await checkPage(page);
  await since.fill('45');
  await save(page).click();
  await expect(form(page)).toBeHidden();
  await expect(
    page.getByText(tStaff('rewardsPage.winback.saved', { gift: 'A free mango lassi' })),
  ).toBeVisible();
  await expect(winback).toContainText('A free mango lassi');
  await expect(winback).toContainText(tStaffPlural('rewardsPage.winback.body', 45));
  await checkPage(page);

  await page.reload();
  await button(page, tStaff('rewardsPage.winback.changeNamed')).click();
  await expect(since).toHaveValue('45');
  await field(page, 'minSpend').fill('15');
  await save(page).click();
  await expect(winback).toContainText(
    tStaffPlural('rewardsPage.winback.bodyFrom', 45, { amount: '$15' }),
  );

  await button(page, tStaff('rewardsPage.winback.stopNamed')).click();
  await expect(page.getByText(tStaff('rewardsPage.winback.stopped'))).toBeVisible();
  await expect(winback).toContainText(tStaff('rewardsPage.winback.none'));
});
