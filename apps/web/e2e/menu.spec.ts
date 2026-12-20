import { type Page } from '@playwright/test';
import { t, tPlural } from '@tekmadev/abar-shared/copy';

import { MOCK } from './supabase-mock';
import { expect, test } from './test';

// A diner's menu on the web (W5a), against the Supabase stand-in (supabase-mock.ts), which
// serves the seed's fictional restaurants.

const orderBar = (page: Page) => page.getByRole('button', { name: /^View order,/ });
// Popular dishes are listed twice: under Popular, then in their own section.
const addButton = (page: Page, dish: string) =>
  page.getByRole('button', { name: `Add ${dish}`, exact: true }).first();

test.describe('table QR codes', () => {
  test("a table's code opens the menu with the table", async ({ page }) => {
    // As printed, with a dash and in lower case.
    await page.goto(`/q/${MOCK.tableCode.slice(0, 4).toLowerCase()}-${MOCK.tableCode.slice(4)}`);
    await expect(page).toHaveURL(/\/r\/bella-casa\?t=12$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Bella Casa' })).toBeVisible();
    await expect(page.getByText(t('app.restaurant.table', { table: '12' }))).toBeVisible();
  });

  test("a counter's code opens the menu without a table", async ({ page }) => {
    await page.goto(`/q/${MOCK.counterCode}`);
    await expect(page).toHaveURL(/\/r\/harbour$/);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByText(/^Table /)).toHaveCount(0);
  });

  test('an unknown code is not found', async ({ page }) => {
    const response = await page.goto('/q/ZZZZZZZZ');
    expect(response?.status()).toBe(404);
    await expect(page).toHaveURL(/\/q\/unknown-code$/);
    await expect(
      page.getByRole('heading', { level: 1, name: t('app.restaurant.notFoundTitle') }),
    ).toBeVisible();
    await expect(page.locator('meta[name="robots"][content*="noindex"]').first()).toBeAttached();
  });

  test('a code that could not be checked offers to try again', async ({ page }) => {
    await page.goto(`/q/${MOCK.failingCode}`);
    await expect(page).toHaveURL(new RegExp(`/q/unavailable\\?code=${MOCK.failingCode}$`));
    await expect(
      page.getByRole('heading', { level: 1, name: t('app.restaurant.loadError') }),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: t('common.retry') })).toHaveAttribute(
      'href',
      `/q/${MOCK.failingCode}`,
    );
    await expect(page.locator('meta[name="robots"][content*="noindex"]').first()).toBeAttached();
  });
});

test.describe('the menu', () => {
  test('a diner adds dishes to an order and clears it', async ({ page }) => {
    await page.goto('/r/bella-casa?t=12');
    await expect(orderBar(page)).toHaveCount(0);

    // A dish without choices goes straight in from its "+".
    await addButton(page, 'Tiramisu').click();
    // No toast over the order bar: the "+" becomes a count, the bar counts it, and screen
    // readers hear it from the page's status line.
    await expect(
      page.getByRole('status').filter({ hasText: t('app.restaurant.addedToOrder') }),
    ).toHaveCount(1);
    await expect(page.getByRole('group', { name: 'Tiramisu' }).first()).toBeVisible();
    await expect(orderBar(page)).toHaveAccessibleName(/^View order, \$\d+\.\d{2}, 1 item$/);

    // A dish with choices opens its sheet.
    await addButton(page, 'Margherita').click();
    const sheet = page.getByRole('dialog', { name: 'Margherita' });
    await expect(sheet.getByRole('radio', { name: 'Classic' })).toBeChecked();
    await sheet.getByText('Mushrooms').click();
    await expect(sheet.getByRole('checkbox', { name: /^Mushrooms/ })).toBeChecked();
    await sheet.getByRole('button', { name: /^Add to order · \$/ }).click();
    await expect(sheet).toHaveCount(0);
    await expect(orderBar(page)).toHaveAccessibleName(/^View order, \$\d+\.\d{2}, 2 items$/);

    // The order stays on this phone.
    await page.reload();
    await expect(orderBar(page)).toHaveAccessibleName(/^View order, \$\d+\.\d{2}, 2 items$/);

    await orderBar(page).click();
    const order = page.getByRole('dialog', { name: t('cart.title') });
    await expect(order.getByRole('button', { name: /^Place order · \$/ })).toBeVisible();
    await expect(order.getByText('Tiramisu')).toBeVisible();
    await expect(order.getByText(/^With (Classic, Mushrooms|Mushrooms, Classic)$/)).toBeVisible();
    await expect(order.getByText(t('cart.subtotal'))).toBeVisible();

    await order.getByRole('button', { name: t('cart.clear') }).click();
    await expect(order).toHaveCount(0);
    await expect(orderBar(page)).toHaveCount(0);
  });

  test('a dish opens from the keyboard and closes back to where the diner was', async ({
    page,
  }) => {
    await page.goto('/r/bella-casa');
    const dish = page.getByRole('button', { name: /(^|, )Bistecca, / }).first();
    await dish.focus();
    await page.keyboard.press('Enter');
    const sheet = page.getByRole('dialog', { name: 'Bistecca' });
    await expect(sheet.getByRole('radio', { name: 'Medium rare' })).toBeChecked();
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
    await expect(dish).toBeFocused();
  });

  test('the browser draws the same menu as the server', async ({ page }) => {
    // Words that differ in the browser (Safari writes "10 PM" for "10 p.m.") make React redraw
    // the page after it loads, dropping what the diner typed or focused.
    const errors: string[] = [];
    page.on('pageerror', (error) => {
      errors.push(error.message);
    });
    await page.goto('/r/bella-casa');
    await page.waitForLoadState('networkidle');
    const search = page.getByRole('searchbox', { name: t('fields.searchMenu') });
    await search.fill('gnocchi');
    await expect(page.getByRole('button', { name: /(^|, )Tiramisu, / })).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('search finds dishes and says when nothing matches', async ({ page }) => {
    await page.goto('/r/bella-casa');
    const search = page.getByRole('searchbox', { name: t('fields.searchMenu') });
    await search.fill('gnocchi');
    await expect(page.getByRole('button', { name: /(^|, )Gnocchi al pesto, / })).toBeVisible();
    await expect(page.getByRole('button', { name: /(^|, )Tiramisu, / })).toHaveCount(0);
    await search.fill('sushi');
    await expect(
      page.getByRole('heading', { name: t('app.restaurant.noResults', { query: 'sushi' }) }),
    ).toBeVisible();
  });

  test('the section chips move to their section', async ({ page }) => {
    await page.goto('/r/bella-casa');
    const chips = page.getByRole('navigation', { name: t('menu.sections') });
    await chips.getByRole('button', { name: 'Dolci' }).click();
    await expect(chips.getByRole('button', { name: 'Dolci' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(page.getByRole('heading', { level: 2, name: 'Dolci' })).toBeInViewport();
  });

  test('a paused restaurant shows its menu without ordering', async ({ page }) => {
    await page.goto(`/r/${MOCK.pausedSlug}`);
    await expect(
      page.getByText(t('app.restaurant.paused', { restaurant: 'Petal (paused)' })).first(),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: /^Add / })).toHaveCount(0);
  });

  test('a restaurant without a menu yet says so', async ({ page }) => {
    await page.goto(`/r/${MOCK.emptySlug}`);
    await expect(page.getByRole('heading', { name: t('app.restaurant.menuEmpty') })).toBeVisible();
  });

  test('a menu that did not load offers to try again', async ({ page }) => {
    await page.goto(`/r/${MOCK.failingSlug}`);
    await expect(
      page.getByRole('heading', { level: 1, name: t('app.restaurant.loadError') }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: t('common.retry') })).toBeVisible();
  });

  test('the order counts dishes in words a screen reader can say', async ({ page }) => {
    await page.goto('/r/bella-casa');
    await addButton(page, 'Espresso').click();
    await page
      .getByRole('group', { name: 'Espresso' })
      .first()
      .getByRole('button', {
        name: t('quantity.increase'),
      })
      .click();
    await expect(orderBar(page)).toHaveAccessibleName(
      new RegExp(`^View order, \\$\\d+\\.\\d{2}, ${tPlural('cart.itemCount', 2)}$`),
    );
  });
});
