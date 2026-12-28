import { t } from '@tekmadev/abar-shared/copy';
import { tLegal } from '@tekmadev/abar-shared/copy/legal';
import { DEMO_THEME_IDS } from '@tekmadev/abar-shared/theme';

import { expectNoViolations } from './axe';
import { expect, test } from './test';

// WCAG 2.2 AA (build plan section 14), checked by expectNoViolations (axe.ts). Team access and
// the opening-soon page as abar.food shows it before launch: team-access.spec.ts.
for (const path of [
  '/',
  '/dashboard',
  '/orders',
  // A restaurant's menu, with a table (from its QR code), in each demo restaurant's colors.
  '/r/bella-casa?t=12',
  '/r/verde-kitchen',
  '/r/petal',
  '/r/harbour',
  // Noir's whole page is dark (its page colors).
  '/r/noir',
  // Paused, no menu yet, the menu not loading, not found, and a table code that did not load.
  '/r/petal-paused',
  '/r/quiet-corner',
  '/r/broken-kitchen',
  '/r/nobody-here',
  '/q/unavailable?code=ERR5RVR9',
  '/opening-soon',
  // The opening-soon page with the restaurant lead form on (the real switch is off here), as it
  // starts: the form closed behind its button, the links to the legal pages at its foot. Open
  // and with errors: below.
  '/dev/opening-soon',
  '/delete-account',
  '/this-page-does-not-exist',
]) {
  test(`no accessibility violations on ${path}`, async ({ page }) => {
    await page.goto(path);
    // Pages that read data stream in behind a loader: check the page itself, with its heading,
    // once its scripts have run (a button that needs them fades in from disabled when they do).
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.waitForLoadState('networkidle');
    await expectNoViolations(page);
  });
}

// The legal pages in full, never their short "being finalised" view: e2e builds have dev
// pages, where both pages always show (lib/legal/page-view.ts).
for (const [path, title] of [
  ['/privacy', tLegal('privacy.title')],
  ['/terms', tLegal('terms.title')],
] as const) {
  test(`no accessibility violations on ${path}, in full`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
    await expectNoViolations(page);
  });
}

test('the restaurant lead form has no violations open, or with its errors', async ({ page }) => {
  await page.goto('/dev/opening-soon');
  await page.locator('#restaurants summary').click();
  const form = page.getByRole('form', { name: t('leads.heading') });
  await expect(form).toBeVisible();
  await expect(form.getByLabel(t('leads.restaurantName'))).toBeFocused();
  await expectNoViolations(page);

  // Sent empty: every required field and the terms box get an error.
  await form.getByRole('button', { name: t('leads.submit') }).click();
  await expect(
    form.getByRole('checkbox', { name: 'I agree to the Terms and Privacy Notice.' }),
  ).toHaveAttribute('aria-invalid', 'true');
  await expect(form.getByLabel(t('leads.restaurantName'))).toBeFocused();
  await expectNoViolations(page);
});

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
