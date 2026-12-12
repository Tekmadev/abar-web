import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';
import { DEMO_THEME_IDS } from '@tekmadev/abar-shared/theme';

// WCAG 2.2 AA (build plan section 14). Every page and every theme must be clean.
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function expectNoViolations(page: Page) {
  // Let open and close animations finish: half-faded text would fail the contrast check.
  // Looping animations (spinners, skeleton shimmer) never finish, so they are left out.
  await page.waitForFunction(() =>
    document
      .getAnimations()
      .filter((animation) => animation.effect?.getTiming().iterations !== Infinity)
      .every((animation) => animation.playState !== 'running'),
  );
  const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  expect(results.violations.map((violation) => `${violation.id}: ${violation.help}`)).toEqual([]);
}

for (const path of [
  '/',
  '/dashboard',
  '/orders',
  '/r/bella-casa',
  '/r/verde',
  '/opening-soon',
  // The opening-soon page with the restaurant lead form on (the real switch is off here).
  '/dev/opening-soon',
  '/privacy',
  '/this-page-does-not-exist',
]) {
  test(`no accessibility violations on ${path}`, async ({ page }) => {
    await page.goto(path);
    await expectNoViolations(page);
  });
}

test.describe('component gallery', () => {
  for (const themeId of DEMO_THEME_IDS) {
    test(`no accessibility violations in the ${themeId} theme`, async ({ page }) => {
      await page.goto('/dev/components');
      await page
        .getByRole('group', { name: 'Theme' })
        .getByRole('button')
        .nth(DEMO_THEME_IDS.indexOf(themeId))
        .click();
      await expect(page.locator(`[data-abar-theme="${themeId}"]`).first()).toBeVisible();
      await expectNoViolations(page);
    });
  }

  test('open sheet and modal have no violations', async ({ page }) => {
    await page.goto('/dev/components');
    await page.getByRole('button', { name: 'Open sheet' }).click();
    await expect(page.getByRole('dialog', { name: 'Margherita' })).toBeVisible();
    await expectNoViolations(page);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Open modal' }).click();
    await expect(page.getByRole('dialog', { name: 'Pause this offer?' })).toBeVisible();
    await expectNoViolations(page);
  });
});
