import type { Page } from '@playwright/test';
import { t } from '@tekmadev/abar-shared/copy';
import { RobotCheckMessage } from '@tekmadev/abar-shared/schemas';

import { checkPage } from './page-fit';
import { SUPABASE_MOCK_KEY, SUPABASE_MOCK_URL } from './supabase-mock';
import { expect, test } from './test';
import { TURNSTILE_MOCK } from './turnstile-mock';

/**
 * The check against robots before a code is texted, on the owner's sign-in (a guest's sign-up
 * asks the same way). Every other test that signs somebody in passes it without seeing it.
 */

const codeStep = { name: t('signIn.codeTitle') };

test.beforeEach(async ({ page, context, baseURL }, testInfo) => {
  const mode = /\[(robot|press)\]/.exec(testInfo.title)?.[1];
  if (mode !== undefined && baseURL !== undefined) {
    await context.addCookies([{ name: TURNSTILE_MOCK.cookie, value: mode, url: baseURL }]);
  }
  await page.goto('/dashboard');
});

/** Fictional 555-01xx numbers: one per test and browser, since each number gets 3 codes. */
let next = 0;
async function askForACode(page: Page) {
  next += 1;
  const digits = `437555${String(100 + ((test.info().workerIndex * 7 + next) % 100)).padStart(4, '0')}`;
  await page.getByLabel(t('fields.mobileNumber')).fill(digits);
  await page.getByRole('button', { name: t('signIn.sendCode') }).click();
}

test('a person sees nothing of it', async ({ page }) => {
  await askForACode(page);
  await expect(page.getByRole('heading', codeStep)).toBeVisible();
});

test('nothing is loaded from Cloudflare until somebody starts on the form', async ({ page }) => {
  const asked: string[] = [];
  page.on('request', (request) => {
    if (request.url().startsWith('https://challenges.cloudflare.com')) asked.push(request.url());
  });
  await page.reload();
  await expect(page.getByRole('button', { name: t('signIn.sendCode') })).toBeEnabled();
  expect(asked).toEqual([]);
  await page.getByLabel(t('fields.mobileNumber')).focus();
  await expect.poll(() => asked.length).toBe(1);
});

test('[press] a person Cloudflare is not sure about presses the box', async ({ page }) => {
  await askForACode(page);
  const box = page.getByRole('group', { name: t('signIn.robotCheck') });
  await expect(box.getByRole('button', { name: TURNSTILE_MOCK.box })).toBeInViewport();
  await expect(box).toBeFocused();
  await checkPage(page);
  await box.getByRole('button').click();
  await expect(page.getByRole('heading', codeStep)).toBeVisible();
});

test('[robot] a robot gets no code, and a person who was taken for one can try again', async ({
  page,
  context,
}) => {
  await askForACode(page);
  await expect(page.getByText(t('signInError.robot_check'))).toBeVisible();
  await checkPage(page);
  await context.clearCookies({ name: TURNSTILE_MOCK.cookie });
  await page.getByRole('button', { name: t('signIn.sendCode') }).click();
  await expect(page.getByRole('heading', codeStep)).toBeVisible();
});

test('without Cloudflare there is no code, and the page says so', async ({ page, context }) => {
  await context.route(TURNSTILE_MOCK.scriptUrl, (route) => route.abort());
  await page.reload();
  await askForACode(page);
  await expect(page.getByText(t('signInError.robot_check'))).toBeVisible();
});

test('a script that asks Supabase itself is refused there', async ({ request }) => {
  for (const [path, data] of [
    ['otp', { phone: '+14375550100', create_user: true }],
    ['signup', { data: {} }],
  ] as const) {
    const answer = await request.post(`${SUPABASE_MOCK_URL}/auth/v1/${path}`, {
      headers: { apikey: SUPABASE_MOCK_KEY },
      data,
    });
    expect(answer.status(), path).toBe(400);
  }
});

test('the app gets a token from its own page, for one request', async ({ page }) => {
  await page.addInitScript(() => {
    const told: string[] = [];
    Object.assign(window, {
      told,
      ReactNativeWebView: { postMessage: (message: string) => told.push(message) },
    });
  });
  await page.goto('/robot-check');
  await expect(page.getByRole('heading', { name: t('signIn.robotCheck') })).toBeVisible();
  const told = () => page.evaluate(() => (window as unknown as { told: string[] }).told);
  await expect.poll(async () => (await told()).length).toBe(1);
  const [message] = (await told()).map((text) => RobotCheckMessage.parse(JSON.parse(text)));
  expect(message?.robotCheck).toBe('token');
  await checkPage(page);
});
