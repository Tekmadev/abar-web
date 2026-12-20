import { type Locator, type Page } from '@playwright/test';
import { t } from '@tekmadev/abar-shared/copy';
import { tLegal } from '@tekmadev/abar-shared/copy/legal';
import { ABAR_INSTAGRAM_URL } from '@tekmadev/abar-shared/rules';

import { expect, test } from './test';

// /dev/opening-soon is the opening-soon page with the restaurant lead form on, with fictional
// business details. This build leaves the real switch (ABAR_LEAD_FORM) off, so the server
// action stores nothing: it still checks every field, then answers that it couldn't send.
// Enough to check what a person sees, with and without JavaScript.

const PATH = '/dev/opening-soon';
const TERMS = 'I agree to the Terms and Privacy Notice.';

function leadForm(page: Page) {
  const section = page.locator(`section#restaurants`);
  const form = page.getByRole('form', { name: t('leads.heading') });
  return {
    section,
    details: section.locator('details'),
    reveal: section.locator('summary'),
    form,
    field: (label: string) => form.getByRole('textbox', { name: label, exact: true }),
    terms: form.getByRole('checkbox', { name: TERMS }),
    news: form.getByRole('checkbox', { name: /news and offers/ }),
    submit: form.getByRole('button', { name: t('leads.submit') }),
  };
}

/**
 * Presses Tab until `target` has focus, as a keyboard user would. Safari moves Tab focus to
 * buttons and links only with Option+Tab, which is what a keyboard user on a Mac presses.
 */
async function tabTo(page: Page, target: Locator, browserName: string) {
  const key = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
  for (let presses = 0; presses < 10; presses += 1) {
    await page.keyboard.press(key);
    if (await target.evaluate((element) => element === document.activeElement)) return;
  }
  throw new Error('Tab never reached the element');
}

async function fillRequired(page: Page) {
  const { field } = leadForm(page);
  await field(t('leads.restaurantName')).fill('Bella Casa');
  await field(t('leads.contactName')).fill('Mary Example');
  await field(t('leads.email')).fill('mary@example.com');
}

test.describe('restaurant lead form', () => {
  test('starts closed: the intro and an "I\'m interested" button', async ({ page }) => {
    await page.goto(PATH);
    const { section, details, reveal, form } = leadForm(page);
    await expect(section.getByRole('heading', { name: t('leads.heading') })).toBeVisible();
    await expect(section.getByText(t('leads.intro'))).toBeVisible();
    await expect(reveal).toHaveText(t('leads.reveal'));
    await expect(reveal).toBeVisible();
    await expect(details).toHaveJSProperty('open', false);
    await expect(form).toBeHidden();
    // A full-size target.
    const box = await reveal.boundingBox();
    expect(box?.height).toBeGreaterThanOrEqual(48);
  });

  test('opens with the keyboard and takes the person to the first field', async ({
    page,
    browserName,
  }) => {
    await page.goto(PATH);
    const { section, details, reveal, form, field } = leadForm(page);
    // The form's code has run once it has written the time the page started.
    await expect(section.locator('input[name="startedAt"]')).not.toHaveValue('');

    await tabTo(page, reveal, browserName);
    // The focus ring shows.
    expect(await reveal.evaluate((element) => getComputedStyle(element).outlineStyle)).not.toBe(
      'none',
    );
    await page.keyboard.press('Enter');
    await expect(details).toHaveJSProperty('open', true);
    await expect(form).toBeVisible();
    await expect(field(t('leads.restaurantName'))).toBeFocused();

    // The same button closes it again.
    await reveal.focus();
    await page.keyboard.press('Enter');
    await expect(details).toHaveJSProperty('open', false);
    await expect(form).toBeHidden();
  });

  test('links the terms and the privacy notice, each in a new tab', async ({ page }) => {
    await page.goto(PATH);
    const { reveal, form, field } = leadForm(page);
    await reveal.click();
    await expect(field(t('leads.restaurantName'))).toBeFocused();
    for (const [name, href] of [
      [t('leads.acceptTerms.terms'), '/terms'],
      [t('leads.acceptTerms.privacy'), '/privacy'],
    ] as const) {
      const link = form.getByRole('link', { name, exact: true });
      await expect(link).toHaveAttribute('href', href);
      await expect(link).toHaveAttribute('target', '_blank');
      await expect(link).toHaveAttribute('rel', /\bnoopener\b/);
      await expect(link).toHaveAccessibleDescription(t('a11y.newTab'));
    }
    const [tab] = await Promise.all([
      page.waitForEvent('popup'),
      form.getByRole('link', { name: t('leads.acceptTerms.terms'), exact: true }).click(),
    ]);
    await expect(tab).toHaveURL(/\/terms$/);
    await tab.close();
    // The form is as the person left it.
    await expect(form).toBeVisible();
    // There is no separate privacy link any more.
    await expect(form.getByRole('link')).toHaveCount(2);
  });

  test('the server refuses the form until the terms box is ticked', async ({ page }) => {
    await page.goto(PATH);
    const { reveal, field, terms, news, submit } = leadForm(page);
    await reveal.click();
    await expect(field(t('leads.restaurantName'))).toBeFocused();
    await fillRequired(page);
    await news.check();
    await submit.click();

    // The box is not required in the browser (the form has noValidate): this answer is the
    // server's, and focus goes to the box.
    await expect(terms).toBeFocused();
    await expect(terms).toHaveAttribute('aria-invalid', 'true');
    await expect(terms).toHaveAccessibleDescription(t('leads.errors.acceptTerms'));
    await expect(page.getByText(t('leads.errors.acceptTerms'))).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`${PATH}$`));
    await expect(field(t('leads.email'))).toHaveValue('mary@example.com');
    await expect(news).toBeChecked();

    await terms.check();
    await submit.click();
    // Accepted: the switch is off here, so the server answers that it could not send.
    await expect(page.getByRole('alert').filter({ hasText: t('leads.error.title') })).toBeVisible();
    await expect(terms).toHaveAttribute('aria-invalid', 'false');
  });

  test('the unticked terms box is not read as invalid before the form is sent', async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', "Reads Chromium's accessibility tree");
    // Chromium falls back to a box's native validity when aria-invalid is left out, so a
    // required, unticked box would be read as "invalid entry" as soon as a screen reader
    // reaches it. The box says aria-invalid="false" until the server finds a problem.
    await page.goto(PATH);
    const { reveal, field, terms } = leadForm(page);
    await reveal.click();
    await expect(field(t('leads.restaurantName'))).toBeFocused();
    await expect(terms).not.toBeChecked();
    const cdp = await page.context().newCDPSession(page);
    const { nodes } = (await cdp.send('Accessibility.getFullAXTree')) as {
      nodes: {
        role?: { value?: unknown };
        name?: { value?: unknown };
        properties?: { name: string; value: { value?: unknown } }[];
      }[];
    };
    const box = nodes.find((node) => node.role?.value === 'checkbox' && node.name?.value === TERMS);
    expect(box).toBeDefined();
    const invalid = box?.properties?.find((property) => property.name === 'invalid');
    expect(invalid?.value.value ?? 'false').toBe('false');
  });

  test('links to the privacy notice and the terms at the foot, with the form still closed', async ({
    page,
  }) => {
    await page.goto(PATH);
    const { details } = leadForm(page);
    await expect(details).toHaveJSProperty('open', false);
    const footer = page.getByRole('contentinfo');
    for (const [name, href] of [
      [t('social.instagram'), ABAR_INSTAGRAM_URL],
      [t('legal.privacyLink'), '/privacy'],
      [t('legal.termsLink'), '/terms'],
    ] as const) {
      const link = footer.getByRole('link', { name, exact: true });
      await expect(link).toBeVisible();
      await expect(link).toHaveAttribute('href', href);
      // A full-size target.
      expect((await link.boundingBox())?.height).toBeGreaterThanOrEqual(48);
    }
    await footer.getByRole('link', { name: t('legal.privacyLink'), exact: true }).click();
    await expect(page).toHaveURL(/\/privacy$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(tLegal('privacy.title'));
  });
});

test.describe('restaurant lead form without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('opens with the keyboard', async ({ page, browserName }) => {
    await page.goto(PATH);
    const { details, reveal, field } = leadForm(page);
    await expect(details).toHaveJSProperty('open', false);
    await tabTo(page, reveal, browserName);
    await page.keyboard.press('Space');
    await expect(details).toHaveJSProperty('open', true);
    await expect(reveal).toBeFocused();
    await tabTo(page, field(t('leads.restaurantName')), browserName);
  });

  test('a sent form comes back open and scrolled to its result; the server requires the terms box', async ({
    page,
  }) => {
    await page.goto(PATH);
    const { details, reveal, field, terms, news, submit } = leadForm(page);
    await reveal.click();
    await expect(details).toHaveJSProperty('open', true);
    await fillRequired(page);
    // Native checkboxes, so they can be ticked before any script runs.
    await news.check();
    await submit.click();

    // The form posts to its section's anchor: the page comes back at the form, open, not at
    // the top (on a phone the hero fills the first screen).
    await expect(page).toHaveURL(/\/dev\/opening-soon#restaurants$/);
    await expect(details).toHaveJSProperty('open', true);
    await expect(
      page.getByRole('status').filter({ hasText: t('leads.invalid.title') }),
    ).toBeInViewport();
    await expect(terms).toHaveAttribute('aria-invalid', 'true');
    await expect(terms).toHaveAccessibleDescription(t('leads.errors.acceptTerms'));
    await expect(terms).not.toBeChecked();
    await expect(field(t('leads.restaurantName'))).toHaveValue('Bella Casa');
    await expect(news).toBeChecked();

    await terms.check();
    await submit.click();
    await expect(page).toHaveURL(/\/dev\/opening-soon#restaurants$/);
    await expect(details).toHaveJSProperty('open', true);
    await expect(
      page.getByRole('alert').filter({ hasText: t('leads.error.title') }),
    ).toBeInViewport();
    await expect(field(t('leads.restaurantName'))).toHaveValue('Bella Casa');
    await expect(terms).toBeChecked();
    await expect(terms).toHaveAttribute('aria-invalid', 'false');
    await expect(news).toBeChecked();
  });
});
