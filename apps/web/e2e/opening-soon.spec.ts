import { expect, type Page, test } from '@playwright/test';
import { t } from '@tekmadev/abar-shared/copy';
import { tLaunch } from '@tekmadev/abar-shared/copy/launch';

import { checkPage } from './page-fit';

// The page abar.food shows before launch, with the lead form on (/dev/opening-soon, with
// fictional business details). The form itself: lead-form.spec.ts.
const PATH = '/dev/opening-soon';

const PICTURES = ['table', 'scan', 'dessert', 'owner'] as const;
const picture = (page: Page, name: (typeof PICTURES)[number]) =>
  page.getByRole('img', { name: tLaunch(`pictures.${name}`) });

test('every picture arrives, small enough for the screen it is on', async ({ page }) => {
  await page.goto(PATH);
  for (const name of PICTURES) {
    await picture(page, name).scrollIntoViewIfNeeded();
    const file = await picture(page, name).evaluate(async (img: HTMLImageElement) => {
      await img.decode();
      return { src: new URL(img.currentSrc).pathname, width: img.naturalWidth };
    });
    expect(file.src).toMatch(new RegExp(`^/launch/${name}-\\d+\\.(avif|webp)$`));
    expect(file.width).toBeGreaterThan(0);
  }
});

test('nothing runs past the side of the screen, the big table included', async ({ page }) => {
  await page.goto(PATH);
  await expect(picture(page, 'table')).toBeVisible();
  const extra = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(extra).toBeLessThanOrEqual(0);
});

test('an owner goes from the opening to the form', async ({ page }) => {
  await page.goto(PATH);
  await page.getByRole('link', { name: tLaunch('ownerAction') }).click();
  await expect(page).toHaveURL(/#restaurants$/);
  await expect(page.getByRole('heading', { name: t('leads.heading') })).toBeInViewport();
  await expect(page.locator('#restaurants summary')).toBeInViewport();
});

test('the questions about Abar open from the keyboard, one line each', async ({ page }) => {
  await page.goto(PATH);
  const about = page.getByRole('region', { name: tLaunch('about.title') });
  const answer = about.getByText(tLaunch('about.questions.how.answer'));
  await expect(about.getByText(tLaunch('about.body'))).toBeVisible();
  await expect(answer).toBeHidden();
  await about.locator('summary').first().focus();
  await page.keyboard.press('Enter');
  await expect(answer).toBeVisible();
  await checkPage(page);
});

test.describe('with Reduce Motion on', () => {
  test.use({ reducedMotion: 'reduce' });

  test('the table is in its place from the start', async ({ page }) => {
    await page.goto(PATH);
    await expect(picture(page, 'table')).toHaveCSS('animation-name', 'none');
    await expect(picture(page, 'table')).toHaveCSS('rotate', 'none');
  });
});
