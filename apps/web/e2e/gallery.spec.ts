import { expect, test } from '@playwright/test';
import { t } from '@tekmadev/abar-shared/copy';
import { abarPage, DEMO_THEME_IDS, demoThemes } from '@tekmadev/abar-shared/theme';

test.beforeEach(async ({ page }) => {
  await page.goto('/dev/components');
});

test('switching themes changes only the theme and page colors', async ({ page }) => {
  const scope = page.locator('[data-abar-theme]').first();
  const read = () =>
    scope.evaluate((element) => {
      const style = getComputedStyle(element);
      const value = (name: string) => style.getPropertyValue(name).trim().toLowerCase();
      return {
        primary: value('--abar-primary'),
        bg: value('--abar-bg'),
        ink: value('--abar-ink'),
        primarySoft: value('--abar-primary-soft'),
        radiusCard: value('--abar-radius-card'),
        buttonHeight: value('--abar-button-height'),
        fontFamily: style.fontFamily,
      };
    });
  const before = await read();
  for (const themeId of DEMO_THEME_IDS) {
    const theme = demoThemes[themeId];
    // A theme with page colors (Noir) changes the whole page; the others keep Abar's light page.
    const expectedPage = theme.page ?? abarPage(theme.colors.primarySoft);
    await page.getByRole('button', { name: theme.name, exact: true }).click();
    await expect(scope).toHaveAttribute('data-abar-theme', themeId);
    const now = await read();
    expect(now.primary).toBe(theme.colors.primary.toLowerCase());
    expect(now.bg).toBe(expectedPage.bg.toLowerCase());
    expect(now.ink).toBe(expectedPage.ink.toLowerCase());
    expect(now.primarySoft).toBe(expectedPage.primarySoft.toLowerCase());
    expect(now.radiusCard).toBe(before.radiusCard);
    expect(now.buttonHeight).toBe(before.buttonHeight);
    expect(now.fontFamily).toBe(before.fontFamily);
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

test('the restaurant lead form shows each of its states', async ({ page }) => {
  const invalid = page.getByTestId('lead-form-invalid');
  await expect(invalid.getByText(t('leads.invalid.title'))).toBeVisible();
  const contact = invalid.getByLabel(t('leads.contactName'));
  await expect(contact).toHaveAttribute('aria-invalid', 'true');
  await expect(contact).toHaveAccessibleDescription(t('leads.errors.required'));
  // What the person typed is still there.
  await expect(invalid.getByLabel(t('leads.restaurantName'))).toHaveValue('Bella Casa');

  // The honeypot is for bots: out of the tab order and hidden from assistive technology.
  const honeypot = invalid.locator('input[name="website"]');
  await expect(honeypot).toHaveAttribute('tabindex', '-1');
  await expect(honeypot).toHaveAttribute('autocomplete', 'off');
  await expect(invalid.getByRole('textbox', { name: t('leads.honeypot') })).toHaveCount(0);

  // Sending: one request at a time, and screen readers hear that it is on its way.
  const sending = page.getByTestId('lead-form-pending');
  const busy = sending.locator('button[type="submit"]');
  await expect(busy).toBeDisabled();
  await expect(busy).toHaveAttribute('aria-busy', 'true');
  await expect(
    sending.getByRole('status').filter({ hasText: t('leads.submitting') }),
  ).toBeAttached();

  for (const [id, role, title] of [
    ['rate-limited', 'status', t('leads.rateLimited.title')],
    ['error', 'alert', t('leads.error.title')],
    ['offline', 'status', t('leads.offline.title')],
  ] as const) {
    await expect(
      page.getByTestId(`lead-form-${id}`).getByRole(role).filter({ hasText: title }),
    ).toBeVisible();
  }

  const sent = page.getByTestId('lead-form-success');
  await expect(sent.getByRole('heading', { name: t('leads.success.title') })).toBeVisible();
  await expect(sent.locator('form')).toHaveCount(0);

  // The consent statement sits right above the button and describes it.
  const idle = page.getByTestId('lead-form-idle');
  const submit = idle.getByRole('button', { name: t('leads.submit') });
  await expect(submit).toHaveAccessibleDescription(/emails from Abar \(/);
  const box = await submit.boundingBox();
  expect(box?.height).toBeGreaterThanOrEqual(48);

  // The required box links to the terms and the privacy notice, each in a new tab.
  const terms = idle.getByRole('checkbox', { name: 'I agree to the Terms and Privacy Notice.' });
  await expect(terms).not.toBeChecked();
  await expect(terms).toHaveAttribute('aria-invalid', 'false');
  await expect(terms).toHaveAttribute('required', '');
  await expect(idle.getByRole('link')).toHaveCount(2);
  for (const [name, href] of [
    [t('leads.acceptTerms.terms'), '/terms'],
    [t('leads.acceptTerms.privacy'), '/privacy'],
  ] as const) {
    const link = idle.getByRole('link', { name, exact: true });
    await expect(link).toHaveAttribute('href', href);
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(link).toHaveAccessibleDescription(t('a11y.newTab'));
  }
  // Both boxes are full-size targets.
  for (const checkbox of await idle.locator('label:has(input[type="checkbox"])').all()) {
    expect((await checkbox.boundingBox())?.height).toBeGreaterThanOrEqual(48);
  }

  // Its error is tied to the box.
  const invalidTerms = invalid.getByRole('checkbox', {
    name: 'I agree to the Terms and Privacy Notice.',
  });
  await expect(invalidTerms).toHaveAttribute('aria-invalid', 'true');
  await expect(invalidTerms).toHaveAccessibleDescription(t('leads.errors.acceptTerms'));

  // Closed, as the page starts: only the button shows, and it opens the form.
  const closed = page.getByTestId('lead-form-closed');
  const reveal = closed.locator('summary');
  await expect(reveal).toHaveText(t('leads.reveal'));
  await expect(closed.locator('form')).toBeHidden();
  expect((await reveal.boundingBox())?.height).toBeGreaterThanOrEqual(48);
  await reveal.click();
  await expect(closed.locator('details')).toHaveJSProperty('open', true);
  await expect(closed.locator('form')).toBeVisible();
});
