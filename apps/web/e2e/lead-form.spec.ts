import { expect, test } from '@playwright/test';
import { t } from '@tekmadev/abar-shared/copy';

// /dev/opening-soon is the opening-soon page with the restaurant lead form on, with fictional
// business details. This build leaves the real switch (ABAR_LEAD_FORM) off, so the server
// action stores nothing and answers that it couldn't send: enough to check what a person sees.

test.describe('restaurant lead form without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('a sent form comes back scrolled to its result, with what was typed', async ({ page }) => {
    await page.goto('/dev/opening-soon');
    const form = page.getByRole('form', { name: t('leads.heading') });
    const field = (label: string) => form.getByRole('textbox', { name: label, exact: true });
    await field(t('leads.restaurantName')).fill('Bella Casa');
    await field(t('leads.contactName')).fill('Mary Example');
    await field(t('leads.email')).fill('mary@example.com');
    // A native checkbox, so it can be ticked before any script runs.
    await form.getByRole('checkbox').check();
    await form.getByRole('button', { name: t('leads.submit') }).click();

    // The form posts to its section's anchor: the page comes back at the form, not at the top
    // (on a phone the hero fills the first screen).
    await expect(page).toHaveURL(/\/dev\/opening-soon#restaurants$/);
    await expect(
      page.getByRole('alert').filter({ hasText: t('leads.error.title') }),
    ).toBeInViewport();
    await expect(field(t('leads.restaurantName'))).toHaveValue('Bella Casa');
    await expect(page.getByRole('checkbox')).toBeChecked();
  });
});
