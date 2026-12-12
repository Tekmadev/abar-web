import { expect, test } from '@playwright/test';
import { DEMO_THEME_IDS, demoThemes } from '@tekmadev/abar-shared/theme';

test.beforeEach(async ({ page }) => {
  await page.goto('/dev/components');
});

test('switching themes changes only the theme colors', async ({ page }) => {
  const scope = page.locator('[data-abar-theme]').first();
  const read = () =>
    scope.evaluate((element) => {
      const style = getComputedStyle(element);
      return {
        primary: style.getPropertyValue('--abar-primary').trim(),
        ink: style.getPropertyValue('--abar-ink').trim(),
      };
    });
  const before = await read();
  for (const themeId of DEMO_THEME_IDS) {
    await page.getByRole('button', { name: demoThemes[themeId].name, exact: true }).click();
    await expect(scope).toHaveAttribute('data-abar-theme', themeId);
    const now = await read();
    expect(now.primary.toLowerCase()).toBe(demoThemes[themeId].colors.primary.toLowerCase());
    expect(now.ink).toBe(before.ink);
  }
});

test('the sheet opens, traps focus and closes with Escape', async ({ page }) => {
  const trigger = page.getByRole('button', { name: 'Open sheet' });
  await trigger.click();
  const sheet = page.getByRole('dialog', { name: 'Margherita' });
  await expect(sheet).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(sheet.locator(':focus')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await expect(trigger).toBeFocused();
});

test('a toast appears and its undo action works', async ({ page }) => {
  await page.getByRole('button', { name: 'Undo toast' }).click();
  const toast = page
    .getByRole('region', { name: /Notifications/ })
    .getByRole('listitem')
    .filter({ hasText: 'Item removed' });
  await expect(toast).toBeVisible();
  await toast.getByRole('button', { name: 'Undo' }).click();
  await expect(toast).toBeHidden();
});

test('the phone field formats a Canadian number', async ({ page }) => {
  const field = page.getByLabel('Mobile number').first();
  await field.fill('');
  await field.pressSequentially('4165550199');
  await expect(field).toHaveValue('(416) 555-0199');
});

test('keyboard focus is always visible', async ({ page, browserName }) => {
  // Safari only moves Tab focus to links when "Press Tab to highlight each item" is on;
  // Option+Tab always does, which is what a keyboard user on a Mac would press.
  const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
  await page.keyboard.press(tab);
  const skip = page.getByRole('link', { name: 'Skip to main content' });
  await expect(skip).toBeFocused();
  await expect(skip).toBeVisible();
  await page.keyboard.press(tab);
  const outline = await page.evaluate(() => {
    const element = document.activeElement;
    if (!element) return 'none';
    const style = getComputedStyle(element);
    return style.outlineStyle !== 'none' || style.boxShadow !== 'none' ? 'visible' : 'none';
  });
  expect(outline).toBe('visible');
});
