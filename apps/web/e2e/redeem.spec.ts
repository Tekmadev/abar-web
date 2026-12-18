import { type APIRequestContext, expect, type Page, test } from '@playwright/test';
import { t } from '@tekmadev/abar-shared/copy';
import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import { rewardQrPayload } from '@tekmadev/abar-shared/rules';
import { encode } from 'uqr';

import { encodeSession } from '../lib/auth/session';
import { expectNoViolations } from './axe';
import { MOCK_STAFF } from './redeem-mock';
import { SUPABASE_MOCK_KEY, SUPABASE_MOCK_URL } from './supabase-mock';

// Staff redeem (W7, D1 to D3) at /orders/redeem, against the Supabase stand-in (redeem-mock.ts).
// Each test has an Orders screen and a reward of its own, so they run at the same time.

interface Reward {
  code: string;
}

async function make<T>(request: APIRequestContext, path: string, data: object): Promise<T> {
  const response = await request.post(`${SUPABASE_MOCK_URL}/mock/${path}`, {
    headers: { apikey: SUPABASE_MOCK_KEY },
    data,
  });
  expect(response.ok()).toBe(true);
  return (await response.json()) as T;
}

const makeReward = (request: APIRequestContext, reward: object = {}) =>
  make<Reward>(request, 'rewards', reward);

/** Makes this browser one of Bella Casa's Orders screens and opens the redeem page. */
async function openRedeem(page: Page, request: APIRequestContext, baseURL: string | undefined) {
  const session = await make<{ access_token: string; refresh_token: string; expires_at: number }>(
    request,
    'screens',
    { slug: 'bella-casa', label: 'Counter' },
  );
  await page.context().addCookies([
    {
      name: 'abar_device',
      value: encodeSession({
        accessToken: session.access_token,
        refreshToken: session.refresh_token,
        expiresAt: session.expires_at,
      }),
      url: baseURL ?? 'http://localhost:3100',
      httpOnly: true,
      sameSite: 'Lax',
    },
  ]);
  await page.goto('/orders/redeem');
  await expect(heading(page, tStaff('redeem.pin.title'))).toBeVisible();
}

const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const codeField = (page: Page) => page.getByRole('textbox', { name: tStaff('redeem.code.label') });

async function enterPin(page: Page, pin: string) {
  for (const digit of pin) await button(page, digit).click();
  await button(page, tStaff('redeem.pin.unlock')).click();
}

async function unlock(page: Page) {
  await enterPin(page, MOCK_STAFF.ana.pin);
  await expect(codeField(page)).toBeFocused();
}

test('a staff member redeems a reward, and the same code is refused after', async ({
  page,
  request,
  baseURL,
}) => {
  await openRedeem(page, request, baseURL);
  await expectNoViolations(page);
  // A tablet with a keyboard: the page opens on its heading, and the digits and Enter just work.
  await page.keyboard.type(MOCK_STAFF.ana.pin);
  await page.keyboard.press('Enter');
  await expect(codeField(page)).toBeFocused();
  await expect(page.getByText('Signed in as Ana')).toBeVisible();
  await expectNoViolations(page);

  const { code } = await makeReward(request, {
    first_name: 'Maya',
    rules: { minSpendCents: 3000, dineInOnly: true },
  });
  // As the guest reads it out: small letters, with the dash it is shown with.
  await codeField(page).pressSequentially(`${code.slice(0, 3)}-${code.slice(3)}`.toLowerCase());
  await expect(heading(page, 'A free dessert in your birthday week.')).toBeFocused();
  await expect(page.getByText('Maya', { exact: true })).toBeVisible();
  await expect(page.getByText('Check that the bill is $30 or more')).toBeVisible();
  await expect(page.getByText(tStaff('redeem.verify.dineIn'))).toBeVisible();
  await expectNoViolations(page);

  await button(page, tStaff('redeem.verify.redeem')).click();
  await expect(heading(page, tStaff('redeem.done.title'))).toBeFocused();
  await expect(page.getByText(tStaff('redeem.done.forGuest', { name: 'Maya' }))).toBeVisible();
  await expectNoViolations(page);

  await button(page, tStaff('redeem.done.next')).click();
  await expect(codeField(page)).toBeFocused();
  await codeField(page).fill(code);
  await expect(heading(page, tStaff('redeem.refused.already_redeemed.title'))).toBeFocused();
  await expect(page.getByText(/^Ana redeemed it today at/)).toBeVisible();
  await expectNoViolations(page);
  await button(page, tStaff('redeem.refused.another')).click();
  await expect(codeField(page)).toHaveValue('');
});

test('an expired reward, another restaurant and the wrong day are refused with the reason', async ({
  page,
  request,
  baseURL,
}) => {
  await openRedeem(page, request, baseURL);
  await unlock(page);

  const expired = await makeReward(request, { days_left: -2 });
  await codeField(page).fill(expired.code);
  await expect(heading(page, tStaff('redeem.refused.expired.title'))).toBeVisible();
  await button(page, tStaff('redeem.refused.another')).click();

  // Any day but today in Toronto, where Bella Casa is.
  const today = new Intl.DateTimeFormat('en-CA', { weekday: 'short', timeZone: 'America/Toronto' })
    .format(new Date())
    .slice(0, 3);
  const isoDay = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(today) + 1;
  const otherDay = (isoDay % 7) + 1;
  const wrongDay = await makeReward(request, { rules: { validDays: [otherDay] } });
  await codeField(page).fill(wrongDay.code);
  await expect(heading(page, tStaff('redeem.refused.not_valid_now.title'))).toBeVisible();
  await button(page, tStaff('redeem.refused.another')).click();

  // Harbour's reward is unknown here: the code stays, to fix a letter.
  const harbour = await makeReward(request, { slug: 'harbour' });
  await codeField(page).fill(harbour.code);
  await expect(codeField(page)).toHaveAccessibleDescription(
    new RegExp(tStaff('redeem.refused.not_found.title')),
  );
  await expect(codeField(page)).toHaveValue(harbour.code);
  await expectNoViolations(page);
});

test('five wrong PINs lock the screen, also after a reload', async ({ page, request, baseURL }) => {
  await openRedeem(page, request, baseURL);
  for (const left of [4, 3, 2, 1]) {
    await enterPin(page, '1234');
    await expect(
      page.getByLabel(tStaff('redeem.pin.label'), { exact: true }),
    ).toHaveAccessibleDescription(new RegExp(`${String(left)} tr(y|ies) left`));
  }
  await enterPin(page, '1234');
  await expect(heading(page, tStaff('redeem.wait.pinTitle'))).toBeVisible();
  await expectNoViolations(page);
  await page.reload();
  await expect(heading(page, tStaff('redeem.wait.pinTitle'))).toBeVisible();
});

test('leaving the page locks it', async ({ page, request, baseURL }) => {
  await openRedeem(page, request, baseURL);
  await unlock(page);
  // Its words are the number of new orders when any wait, and another test may place one.
  await page
    .getByRole('navigation', { name: tStaff('redeem.backToOrders') })
    .getByRole('link')
    .click();
  await expect(heading(page, 'Bella Casa · Orders')).toBeVisible();
  await page.getByRole('link', { name: tStaff('redeem.open') }).click();
  await expect(heading(page, tStaff('redeem.pin.title'))).toBeVisible();
  await page.reload();
  await expect(heading(page, tStaff('redeem.pin.title'))).toBeVisible();
});

test("the camera reads the guest's QR code", async ({ page, request, baseURL }) => {
  const { code } = await makeReward(request);
  // The camera shows a still picture with the guest's code in it, as a phone held up to it would.
  await page.addInitScript(
    ({ rows }) => {
      const pixel = 8;
      const media = {
        getUserMedia: () => {
          const canvas = document.createElement('canvas');
          canvas.width = 640;
          canvas.height = 480;
          const draw = () => {
            const context = canvas.getContext('2d');
            if (context === null) return;
            context.fillStyle = 'white';
            context.fillRect(0, 0, canvas.width, canvas.height);
            context.fillStyle = 'black';
            rows.forEach((row, y) => {
              row.forEach((dark, x) => {
                if (dark) context.fillRect(160 + x * pixel, 80 + y * pixel, pixel, pixel);
              });
            });
          };
          draw();
          // A canvas sends a new frame only when it is drawn.
          window.setInterval(draw, 100);
          return Promise.resolve(canvas.captureStream(10));
        },
        enumerateDevices: () => Promise.resolve([{ kind: 'videoinput' }]),
      };
      Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: media });
    },
    { rows: encode(rewardQrPayload(code)).data },
  );
  await openRedeem(page, request, baseURL);
  await unlock(page);
  await button(page, tStaff('redeem.code.scan')).click();
  await expect(heading(page, 'A free dessert in your birthday week.')).toBeVisible({
    timeout: 15_000,
  });
  await expect(button(page, tStaff('redeem.verify.redeem'))).toBeVisible();
});

test('only the Orders area may use the camera', async ({ request }) => {
  const policy = async (path: string) =>
    (await request.get(path)).headers()['permissions-policy'] ?? '';
  expect(await policy('/orders/redeem')).toContain('camera=(self)');
  expect(await policy('/r/bella-casa')).toContain('camera=()');
});

test('a browser that is not an Orders screen is asked to become one', async ({ page }) => {
  await page.goto('/orders/redeem');
  await expect(heading(page, tStaff('ordersScreen.setup.title'))).toBeVisible();
  await expect(page).toHaveTitle(new RegExp(t('brand.name')));
});
