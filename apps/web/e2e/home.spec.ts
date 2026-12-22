import { type Page } from '@playwright/test';
import { tStaff, tStaffPlural } from '@tekmadev/abar-shared/copy/staff';

import { heading, openMenus, signInAsSeedOwner } from './menu-owner';
import { checkPage } from './page-fit';
import { expect, test } from './test';

// The dashboard's home (W9, C3) against the Supabase stand-in (numbers-mock.ts). What it says right
// after opening is in opening.spec.ts.

const group = (page: Page, key: 'guests' | 'rewards' | 'orders') =>
  page.getByRole('region', { name: tStaff(`homePage.${key}.title`), exact: true });
const days = (page: Page, count: number) =>
  page
    .getByRole('navigation', { name: tStaff('homePage.range.label') })
    .getByRole('link', { name: tStaff('homePage.range.days', { count }) });

test('an owner sees how the restaurant is doing, for a week or longer', async ({
  page,
  request,
}, testInfo) => {
  await signInAsSeedOwner(page, request, testInfo);
  await page.goto('/dashboard');
  await expect(heading(page, tStaff('homePage.title'))).toBeVisible();
  await expect(page.getByRole('link', { name: tStaff('dashboard.nav.home') })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expect(heading(page, tStaffPlural('homePage.next.waiting.title', 24), 2)).toBeVisible();
  await expect(days(page, 7)).toHaveAttribute('aria-current', 'true');
  await expect(group(page, 'guests')).toContainText('312');
  await expect(group(page, 'guests')).toContainText('23 of 64 guests');
  await expect(group(page, 'guests')).toContainText(
    tStaff('homePage.change.down', { before: '52' }),
  );
  await expect(group(page, 'orders')).toContainText('$3,420.50');
  await checkPage(page);

  await days(page, 90).click();
  await expect(group(page, 'guests')).toContainText('3,702');
  await expect(days(page, 90)).toHaveAttribute('aria-current', 'true');
  await expect(days(page, 7)).not.toHaveAttribute('aria-current');
  await expect(page).toHaveURL(/[?&]days=90$/);
  await checkPage(page);
});

test('a restaurant that is not open yet leads back to its setup', async ({
  page,
  request,
}, testInfo) => {
  const menus = await openMenus(page, request, testInfo, { areaCode: '639', test: 0 });
  await page.goto(menus.replace('/dashboard/menu', '/dashboard'));
  await expect(
    heading(page, tStaff('homePage.draft.title', { restaurant: 'Trattoria Prova' })),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: tStaff('dashboard.nav.home') })).toHaveCount(0);
  await checkPage(page);
  await page
    .getByRole('main')
    .getByRole('link', { name: tStaff('dashboard.finishSetup') })
    .click();
  await expect(page).toHaveURL(/\/dashboard\/setup\?restaurant=/);
});
