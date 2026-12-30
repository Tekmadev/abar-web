import { type APIRequestContext, type Browser, type Page } from '@playwright/test';
import { t } from '@tekmadev/abar-shared/copy';
import { tStaff } from '@tekmadev/abar-shared/copy/staff';

import { encodeSession } from '../lib/auth/session';
import { button, heading, openMenus, signInAsSeedOwner } from './menu-owner';
import { checkPage } from './page-fit';
import { SUPABASE_MOCK_KEY, SUPABASE_MOCK_URL } from './supabase-mock';
import { expect, test } from './test';

// The dashboard's settings (W9, C10) against the Supabase stand-in (settings-mock.ts): what an
// owner changes there, and what their guests and tablets then see.

const NAME = 'Trattoria Prova';
/** No other file uses this area code. */
const owner = (number: number) => ({ areaCode: '672', test: number });

const shown = (page: Page) => page.locator('main').filter({ visible: true });
const part = (page: Page, name: string) => shown(page).getByRole('region', { name, exact: true });
const dialog = (page: Page) => page.getByRole('dialog');

/** The settings of a restaurant made for this test, open to guests: its address there. */
async function openSettings(
  page: Page,
  request: APIRequestContext,
  testInfo: Parameters<typeof openMenus>[2],
  number: number,
  data: { test?: boolean; check?: string[] } = {},
) {
  const menus = await openMenus(page, request, testInfo, owner(number), { open: true, ...data });
  const slug = new URLSearchParams(menus.split('?')[1]).get('restaurant') ?? '';
  // In the side column on a computer, beside "Sign out" on a phone.
  await page
    .getByRole('link', { name: tStaff('dashboard.nav.settings'), exact: true })
    .filter({ visible: true })
    .click();
  await expect(heading(page, tStaff('settingsPage.title'))).toBeVisible();
  return slug;
}

async function asGuest(browser: Browser, baseURL: string | undefined, slug: string) {
  const context = await browser.newContext({ baseURL });
  const page = await context.newPage();
  await page.goto(`/r/${slug}`);
  return page;
}

test('an owner changes the details and colors of an open restaurant', async ({
  page,
  request,
  browser,
  baseURL,
}, testInfo) => {
  const slug = await openSettings(page, request, testInfo, 0);
  const about = part(page, tStaff('settingsPage.about.title'));
  await expect(about).toContainText(`${NAME} · Toronto`);
  await checkPage(page);

  const change = (what: 'details' | 'look') =>
    about.getByRole('link', {
      name: tStaff('settingsPage.about.changeNamed', {
        what: tStaff(`settingsPage.about.${what}`),
      }),
    });
  await change('details').click();
  await expect(heading(page, tStaff('settingsPage.about.details'))).toBeVisible();
  const save = button(page, tStaff('settingsPage.about.save'));
  await expect(save).toBeEnabled();
  await checkPage(page);
  await shown(page)
    .getByRole('textbox', { name: new RegExp(`^${tStaff('setup.basics.name')}`) })
    .fill('Trattoria Nuova');
  await save.click();
  await expect(about).toContainText('Trattoria Nuova · Toronto');

  await change('look').click();
  await expect(heading(page, tStaff('settingsPage.about.look'))).toBeVisible();
  await page.getByRole('textbox', { name: tStaff('setup.brand.hex') }).fill('#1F6F54');
  await checkPage(page);
  await save.click();
  await expect(heading(page, tStaff('settingsPage.title'))).toBeVisible();
  await expect(about).not.toContainText(tStaff('settingsPage.about.noColors'));

  const guest = await asGuest(browser, baseURL, slug);
  await expect(guest.getByRole('heading', { level: 1, name: 'Trattoria Nuova' })).toBeVisible();
});

test('guests follow a link to order, or find the restaurant closed for a while', async ({
  page,
  request,
  browser,
  baseURL,
}, testInfo) => {
  const slug = await openSettings(page, request, testInfo, 1);
  const guest = await asGuest(browser, baseURL, slug);
  const elsewhere = guest.getByRole('link', { name: t('app.restaurant.orderElsewhere') });
  await expect(guest.getByRole('heading', { level: 1, name: NAME })).toBeVisible();
  await expect(elsewhere).toHaveCount(0);

  const ordering = part(page, tStaff('settingsPage.ordering.title'));
  await ordering.getByText(tStaff('settingsPage.ordering.elsewhere'), { exact: true }).click();
  const link = ordering.getByRole('textbox', { name: tStaff('settingsPage.ordering.link') });
  const save = ordering.getByRole('button', { name: tStaff('settingsPage.ordering.save') });
  await save.click();
  await expect(link).toBeFocused();
  await expect(link).toHaveAttribute('aria-invalid', 'true');
  await checkPage(page);
  await link.fill('order.example.test/prova');
  await save.click();
  await expect(ordering.getByText(tStaff('settingsPage.ordering.saved'))).toBeVisible();
  await expect(link).toHaveValue('https://order.example.test/prova');
  await expect(save).toHaveCount(0);
  await guest.reload();
  await expect(elsewhere).toHaveAttribute('href', 'https://order.example.test/prova');

  // Back to ordering here, and then closed.
  await ordering.getByText(tStaff('settingsPage.ordering.abar'), { exact: true }).click();
  await save.click();
  await expect(save).toHaveCount(0);
  await part(page, tStaff('settingsPage.closing.title'))
    .getByRole('button', { name: tStaff('settingsPage.closing.action') })
    .click();
  await expect(dialog(page)).toContainText(tStaff('settingsPage.closing.question.body'));
  await checkPage(page);
  await dialog(page)
    .getByRole('button', { name: tStaff('settingsPage.closing.action') })
    .click();
  const closed = part(page, tStaff('settingsPage.closing.closedTitle'));
  await expect(closed).toBeFocused();
  await expect(closed).toBeInViewport();
  await checkPage(page);
  await guest.reload();
  await expect(guest.getByText(t('app.restaurant.paused', { restaurant: NAME }))).toBeVisible();
  await expect(elsewhere).toHaveCount(0);

  // The dashboard's home says so too, and leads back.
  await page.goto(`/dashboard?restaurant=${slug}`);
  const next = part(page, tStaff('homePage.next.paused.title'));
  await next.getByRole('link', { name: tStaff('homePage.next.paused.action') }).click();
  await closed.getByRole('button', { name: tStaff('settingsPage.closing.openAgain') }).click();
  await expect(page.getByText(tStaff('settingsPage.closing.opened'))).toBeVisible();
  await guest.reload();
  await expect(guest.getByText(t('app.restaurant.paused', { restaurant: NAME }))).toHaveCount(0);
});

test('a test restaurant takes orders at any time once its owner says so', async ({
  page,
  request,
  browser,
  baseURL,
}, testInfo) => {
  const slug = await openSettings(page, request, testInfo, 5, { test: true });
  const guest = await asGuest(browser, baseURL, slug);
  const closedNow = guest.getByText(t('app.restaurant.closedNow'), { exact: false });
  await expect(closedNow.filter({ visible: true }).first()).toBeVisible();

  const testing = part(page, tStaff('settingsPage.testing.title'));
  const anyTime = testing.getByRole('switch', { name: tStaff('settingsPage.testing.anyTime') });
  await expect(anyTime).toBeEnabled();
  await expect(anyTime).not.toBeChecked();
  await checkPage(page);
  await anyTime.click();
  await expect(anyTime).toBeChecked();
  await checkPage(page);
  await page.reload();
  await expect(anyTime).toBeChecked();
  await guest.reload();
  await expect(guest.getByRole('heading', { level: 1, name: NAME })).toBeVisible();
  await expect(closedNow).toHaveCount(0);

  await expect(anyTime).toBeEnabled();
  await anyTime.click();
  await expect(anyTime).not.toBeChecked();
  await page.reload();
  await expect(anyTime).not.toBeChecked();
  await guest.reload();
  await expect(closedNow.filter({ visible: true }).first()).toBeVisible();
});

test('a whole menu is halal once its owner says so, with who certified it or without', async ({
  page,
  request,
  browser,
  baseURL,
}, testInfo) => {
  const slug = await openSettings(page, request, testInfo, 6, { check: ['Diavola'] });
  const guest = await asGuest(browser, baseURL, slug);
  const badge = guest.getByRole('banner').getByText(t('app.restaurant.halal'), { exact: true });
  await expect(guest.getByRole('heading', { level: 1, name: NAME })).toBeVisible();
  await expect(badge).toHaveCount(0);

  const halal = part(page, tStaff('settingsPage.halal.title'));
  const whole = halal.getByRole('switch', { name: tStaff('settingsPage.halal.whole') });
  const certifier = halal.getByRole('textbox', {
    name: new RegExp(`^${tStaff('settingsPage.halal.certifier')}`),
  });
  await expect(whole).toBeEnabled();
  await whole.click();
  await expect(halal).toContainText(tStaff('settingsPage.halal.check', { dishes: 'Diavola' }));
  await checkPage(page);
  // Guests see nothing before "Show it to guests".
  await guest.reload();
  await expect(guest.getByRole('heading', { level: 1, name: NAME })).toBeVisible();
  await expect(badge).toHaveCount(0);

  await halal.getByRole('button', { name: tStaff('settingsPage.halal.save') }).click();
  await expect(halal).toContainText(tStaff('settingsPage.halal.saved'));
  await checkPage(page);
  await guest.reload();
  await expect(badge).toBeVisible();
  await expect(guest.getByRole('banner')).toContainText(t('app.restaurant.halalStated'));
  await checkPage(guest);

  const save = halal.getByRole('button', { name: tStaff('settingsPage.halal.saveName') });
  await certifier.fill('Example Halal Board');
  await save.click();
  await expect(save).toHaveCount(0);
  await page.reload();
  await expect(certifier).toHaveValue('Example Halal Board');
  await guest.reload();
  await expect(guest.getByRole('banner')).toContainText(
    t('app.restaurant.halalCertifiedBy', { certifier: 'Example Halal Board' }),
  );
  await checkPage(guest);

  await expect(whole).toBeEnabled();
  await whole.click();
  await expect(halal).toContainText(tStaff('settingsPage.halal.removed'));
  await expect(whole).not.toBeChecked();
  await guest.reload();
  await expect(guest.getByRole('heading', { level: 1, name: NAME })).toBeVisible();
  await expect(badge).toHaveCount(0);
});

test('a restaurant in Quebec has its menu and rewards, and takes no orders', async ({
  page,
  request,
  browser,
  baseURL,
}, testInfo) => {
  const slug = await openSettings(page, request, testInfo, 4);
  const guest = await asGuest(browser, baseURL, slug);
  await expect(guest.getByRole('heading', { level: 1, name: NAME })).toBeVisible();
  const add = guest.getByRole('button', { name: /^Add / });
  await expect(add).not.toHaveCount(0);

  await page
    .getByRole('link', {
      name: tStaff('settingsPage.about.changeNamed', {
        what: tStaff('settingsPage.about.details'),
      }),
    })
    .click();
  await shown(page)
    .getByRole('combobox', { name: tStaff('setup.basics.region') })
    .selectOption('QC');
  await expect(shown(page).getByText(tStaff('canada.noOrdersYet'))).toBeVisible();
  await checkPage(page);
  await button(page, tStaff('settingsPage.about.save')).click();

  const ordering = part(page, tStaff('settingsPage.ordering.title'));
  await expect(ordering).toContainText(tStaff('canada.noOrdersYet'));
  await expect(ordering.getByRole('radio')).toHaveCount(0);
  await checkPage(page);
  await guest.reload();
  await expect(guest.getByRole('heading', { level: 1, name: NAME })).toBeVisible();
  await expect(add).toHaveCount(0);
  await checkPage(guest);

  // The cards for its tables speak of the menu, not of ordering.
  await page.goto(`/dashboard/codes?restaurant=${slug}`);
  await expect(page.getByText(tStaff('codesPage.bodyNoOrders'))).toBeVisible();
  await checkPage(page);

  // A link to where it does take orders is up to them.
  await page.goto(`/dashboard/settings?restaurant=${slug}`);
  const link = ordering.getByRole('textbox', {
    name: new RegExp(`^${tStaff('settingsPage.ordering.link')}`),
  });
  await link.fill('https://order.example.test/prova');
  await ordering.getByRole('button', { name: tStaff('settingsPage.ordering.save') }).click();
  await expect(ordering.getByText(tStaff('settingsPage.ordering.saved'))).toBeVisible();
  await guest.reload();
  await expect(
    guest.getByRole('link', { name: t('app.restaurant.orderElsewhere') }),
  ).toHaveAttribute('href', 'https://order.example.test/prova');
});

test('a lost tablet is signed out from afar', async ({
  page,
  request,
  browser,
  baseURL,
}, testInfo) => {
  const slug = await openSettings(page, request, testInfo, 2);
  const screens = part(page, tStaff('settingsPage.screens.title'));
  await expect(screens).toContainText(tStaff('settingsPage.screens.none'));

  const made = await request.post(`${SUPABASE_MOCK_URL}/mock/screens`, {
    headers: { apikey: SUPABASE_MOCK_KEY },
    data: { slug, label: 'Kitchen' },
  });
  const session = (await made.json()) as {
    access_token: string;
    refresh_token: string;
    expires_at: number;
  };
  const context = await browser.newContext({ baseURL });
  await context.addCookies([
    {
      name: 'abar_device',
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
  const tablet = await context.newPage();
  await tablet.goto('/orders');
  await expect(tablet.getByText(NAME).first()).toBeVisible();

  await page.reload();
  await expect(screens).toContainText('Kitchen');
  await checkPage(page);
  await screens
    .getByRole('button', {
      name: tStaff('settingsPage.screens.signOutNamed', { screen: 'Kitchen' }),
    })
    .click();
  await dialog(page)
    .getByRole('button', { name: tStaff('settingsPage.screens.signOut'), exact: true })
    .click();
  await expect(
    page.getByText(tStaff('settingsPage.screens.signedOut', { screen: 'Kitchen' })),
  ).toBeVisible();
  await expect(screens).toContainText(tStaff('settingsPage.screens.none'));
  await tablet.reload();
  await expect(tablet.getByText(NAME)).toHaveCount(0);
});

test('an owner deletes a restaurant by typing its name', async ({
  page,
  request,
  browser,
  baseURL,
}, testInfo) => {
  const slug = await openSettings(page, request, testInfo, 3);
  await part(page, tStaff('settingsPage.remove.title'))
    .getByRole('button', { name: tStaff('settingsPage.remove.action') })
    .click();
  const name = dialog(page).getByRole('textbox', {
    name: tStaff('settingsPage.remove.question.field'),
  });
  await name.fill('Trattoria');
  await dialog(page)
    .getByRole('button', { name: tStaff('settingsPage.remove.question.confirm') })
    .click();
  await expect(name).toBeFocused();
  await expect(name).toHaveAttribute('aria-invalid', 'true');
  await checkPage(page);
  await name.fill('trattoria prova');
  await name.press('Enter');

  // It was their only one, so the dashboard starts over. The page they left can still be in the
  // document, hidden, so look for the heading people see.
  await expect(heading(page, tStaff('ordersScreen.setup.notOwnerTitle'))).toBeVisible();
  await expect(dialog(page)).toHaveCount(0);
  const guest = await asGuest(browser, baseURL, slug);
  await expect(guest.getByRole('heading', { level: 1, name: NAME })).toHaveCount(0);
});

test('a manager changes settings, and cannot delete the restaurant', async ({
  page,
  request,
}, testInfo) => {
  await signInAsSeedOwner(page, request, testInfo);
  await page.goto('/dashboard/settings?restaurant=harbour');
  await expect(heading(page, tStaff('settingsPage.title'))).toBeVisible();
  await expect(part(page, tStaff('settingsPage.closing.title'))).toBeVisible();
  await expect(part(page, tStaff('settingsPage.remove.title'))).toHaveCount(0);
});
