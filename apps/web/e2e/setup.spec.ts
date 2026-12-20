import { type Page, type TestInfo } from '@playwright/test';
import { t } from '@tekmadev/abar-shared/copy';
import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import { colors } from '@tekmadev/abar-shared/tokens';
import sharp from 'sharp';

import { expectNoViolations } from './axe';
import { MOCK } from './supabase-mock';
import { expect, test } from './test';

// Setting up a restaurant (W2, C1) at /dashboard/setup, against the Supabase stand-in
// (setup-mock.ts): a new owner signs in with a texted code, gives the restaurant's details and its
// logo, and picks its colors. The logos are drawn here.

/** A fictional number of the test's own, one for each project and retry, in an area code no other test uses. */
function ownerNumber(testInfo: TestInfo, test: number): string {
  const projects = testInfo.config.projects.map((project) => project.name);
  const slot = projects.indexOf(testInfo.project.name) * 20 + testInfo.retry * 5 + test;
  return `905555${String(100 + slot).padStart(4, '0')}`;
}

// Next.js keeps pages already seen in the document, hidden, for going back.
const shown = (page: Page) => page.locator('main').filter({ visible: true });
const heading = (page: Page, name: string, level = 1) =>
  page.getByRole('heading', { level, name, exact: true });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const field = (page: Page, key: 'name' | 'city' | 'postalCode') =>
  shown(page).getByRole('textbox', { name: new RegExp(`^${tStaff(`setup.basics.${key}`)}`) });
const day = (page: Page, name: string) =>
  shown(page).getByRole('switch', { name: tStaff('setup.hours.openOn', { day: name }) });
const goOn = (page: Page) => button(page, tStaff('setup.continue'));
const looksGood = (page: Page) => button(page, tStaff('setup.brand.confirm'));
const colorCode = (page: Page) => page.getByRole('textbox', { name: tStaff('setup.brand.hex') });
const swatch = (page: Page, key: 'logo' | 'own' | 'deeper') =>
  page.getByRole('radio', { name: tStaff(`setup.brand.swatches.${key}`) });
/** The restaurant's page in the phone, drawn with the colors chosen. */
const phone = (page: Page, restaurant: string) =>
  page
    .getByRole('img', { name: tStaff('setup.brand.previewAlt', { restaurant }) })
    .filter({ visible: true });
const headerColor = (page: Page, restaurant: string) =>
  phone(page, restaurant)
    .getByText(restaurant, { exact: true })
    .evaluate((name) => {
      let at: Element | null = name;
      while (at !== null && getComputedStyle(at).backgroundColor === 'rgba(0, 0, 0, 0)') {
        at = at.parentElement;
      }
      return at === null ? '' : getComputedStyle(at).backgroundColor;
    });
const rgb = (hex: string) =>
  `rgb(${[1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16)).join(', ')})`;

async function checkPage(page: Page) {
  // A filled button under the pointer is paler than WCAG asks (OPEN_QUESTIONS 73).
  await page.mouse.move(0, 0);
  await expectNoViolations(page);
  const sideways = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(sideways, 'the page scrolls sideways').toBeLessThanOrEqual(0);
}

/** A round logo of one color, cut out of its background. */
const drawnLogo = (color: string) =>
  sharp(
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400"><circle cx="200" cy="200" r="180" fill="${color}"/></svg>`,
    ),
  )
    .png()
    .toBuffer();

async function upload(page: Page, color: string) {
  await page
    .getByLabel(tStaff('setup.brand.logo'), { exact: true })
    .and(page.locator('input'))
    .setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: await drawnLogo(color) });
  await expect(button(page, tStaff('setup.brand.replace'))).toBeEnabled();
}

/** Signs a new owner in on the setup pages, with the code from the text. */
async function signIn(page: Page, number: string) {
  await page
    .getByRole('textbox', { name: t('fields.mobileNumber'), exact: true })
    .filter({ visible: true })
    .fill(number);
  await button(page, t('signIn.sendCode')).click();
  await page.getByRole('textbox', { name: t('fields.code'), exact: true }).fill(MOCK.smsCode);
  await expect(field(page, 'name')).toBeVisible();
}

async function fillBasics(page: Page, name: string) {
  await expect(goOn(page)).toBeEnabled();
  await field(page, 'name').fill(name);
  await field(page, 'city').fill('Toronto');
  await shown(page)
    .getByRole('combobox', { name: tStaff('setup.basics.region') })
    .selectOption('ON');
  await day(page, 'Tuesday').click();
  await goOn(page).click();
  await expect(heading(page, tStaff('setup.brand.logo'), 2)).toBeVisible();
}

test('a new owner sets up their restaurant, in the colors of its logo', async ({
  page,
}, testInfo) => {
  const name = `Olive ${testInfo.project.name}`;
  await page.goto('/dashboard');
  await page.getByRole('link', { name: tStaff('dashboard.signIn.setUp') }).click();
  await expect(heading(page, tStaff('setup.titleNew'))).toBeVisible();
  await checkPage(page);
  await signIn(page, ownerNumber(testInfo, 0));

  // What is missing is marked, from the top.
  await goOn(page).click();
  await expect(field(page, 'name')).toBeFocused();
  await expect(page.getByText(tStaff('setup.errors.hoursNone'))).toBeVisible();
  await checkPage(page);

  await fillBasics(page, name);
  await expect(heading(page, tStaff('setup.title', { restaurant: name }))).toBeVisible();
  expect(await headerColor(page, name)).toBe(rgb(colors.brand));
  await checkPage(page);

  await upload(page, '#0B5FA5');
  await expect(swatch(page, 'logo')).toBeChecked();
  expect(await headerColor(page, name)).toBe(rgb('#0B5FA5'));
  await expect(shown(page).getByText(tStaff('setup.brand.checks.button'))).toBeVisible();
  await checkPage(page);
  await page.getByText(tStaff('setup.brand.swatches.deeper')).click();
  await expect(swatch(page, 'deeper')).toBeChecked();
  const deeper = await headerColor(page, name);
  expect(deeper).not.toBe(rgb('#0B5FA5'));
  await looksGood(page).click();

  await expect(heading(page, tStaff('setup.next.title', { restaurant: name }))).toBeVisible();
  expect(await headerColor(page, name)).toBe(deeper);
  await checkPage(page);

  // On to its menu, where there is nothing yet. The dashboard leads back here while it is not open.
  await page.getByRole('link', { name: tStaff('setup.next.menu') }).click();
  await expect(page.getByText(name)).toBeVisible();
  await expect(heading(page, tStaff('menuPage.title'))).toBeVisible();
  await expect(page.getByText(tStaff('menuPage.empty.title'))).toBeVisible();
  await checkPage(page);
  await page.getByRole('link', { name: tStaff('dashboard.nav.setup') }).click();
  await expect(heading(page, tStaff('setup.next.title', { restaurant: name }))).toBeVisible();
});

test('a logo that is nearly white asks for a color', async ({ page }, testInfo) => {
  const name = `Pearl ${testInfo.project.name}`;
  await page.goto('/dashboard/setup');
  await signIn(page, ownerNumber(testInfo, 1));
  await fillBasics(page, name);

  await upload(page, '#FBFBFA');
  await expect(page.getByText(tStaff('setup.brand.colorsNeutral'))).toBeVisible();
  await expect(page.getByRole('radiogroup')).toHaveCount(0);
  expect(await headerColor(page, name)).toBe(rgb(colors.brand));
  await goOn(page).click();
  await expect(colorCode(page)).toBeFocused();
  await expect(colorCode(page)).toHaveAccessibleDescription(tStaff('setup.errors.color'));
  await checkPage(page);

  await colorCode(page).fill('#1F6F54');
  await expect(swatch(page, 'own')).toBeChecked();
  expect(await headerColor(page, name)).toBe(rgb('#1F6F54'));
  await looksGood(page).click();
  await expect(heading(page, tStaff('setup.next.title', { restaurant: name }))).toBeVisible();
});

test('saving to finish later keeps everything, and makes one restaurant', async ({
  page,
}, testInfo) => {
  const name = `Sage ${testInfo.project.name}`;
  await page.goto('/dashboard/setup');
  await signIn(page, ownerNumber(testInfo, 2));
  await expect(goOn(page)).toBeEnabled();
  await field(page, 'name').fill(name);
  await button(page, tStaff('setup.saveAndExit')).click();
  await expect(heading(page, tStaff('homePage.draft.title', { restaurant: name }))).toBeVisible();

  // It opens where it stopped, with what was there.
  await page.getByRole('link', { name: tStaff('dashboard.nav.setup') }).click();
  await expect(heading(page, tStaff('setup.title', { restaurant: name }))).toBeVisible();
  await expect(field(page, 'name')).toHaveValue(name);
  await fillBasics(page, name);
  await colorCode(page).fill('#8C1C2B');
  await button(page, tStaff('setup.back')).click();
  await expect(field(page, 'city')).toHaveValue('Toronto');
  await field(page, 'city').fill('Ottawa');
  await goOn(page).click();
  await expect(swatch(page, 'own')).toBeChecked();

  // The browser's own Back shows what was saved, not what was there before.
  await page.goBack();
  await expect(field(page, 'city')).toHaveValue('Ottawa');
  await button(page, tStaff('setup.saveAndExit')).click();
  await expect(heading(page, tStaff('homePage.draft.title', { restaurant: name }))).toBeVisible();
  // One restaurant: there is nothing to switch between.
  await expect(
    page.getByRole('combobox', { name: tStaff('dashboard.switchRestaurant') }),
  ).toHaveCount(0);
});
