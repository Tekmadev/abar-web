import { type APIRequestContext, expect, type Page, type TestInfo } from '@playwright/test';
import { tStaff } from '@tekmadev/abar-shared/copy/staff';

import { encodeSession } from '../lib/auth/session';
import { expectNoViolations } from './axe';
import { MOCK, SUPABASE_MOCK_KEY, SUPABASE_MOCK_URL } from './supabase-mock';

/** What the tests of the dashboard share: an owner with a restaurant of their own, or of the seed's. */

interface MockSession {
  access_token: string;
  refresh_token: string;
  expires_at: number;
}
interface MadeRestaurant {
  session: MockSession;
  slug: string;
}

/** Puts a session in this browser, as signing in there would. */
async function keepSession(page: Page, testInfo: TestInfo, session: MockSession) {
  await page.context().addCookies([
    {
      name: 'abar_session',
      value: encodeSession({
        accessToken: session.access_token,
        refreshToken: session.refresh_token,
        expiresAt: session.expires_at,
      }),
      url: testInfo.project.use.baseURL ?? 'http://localhost:3100',
      httpOnly: true,
      sameSite: 'Lax',
    },
  ]);
}

/** Signs in as this project's owner of the seed's restaurants (`MOCK.ownerPhones`). */
export async function signInAsSeedOwner(
  page: Page,
  request: APIRequestContext,
  testInfo: TestInfo,
) {
  const projects = testInfo.config.projects.map((project) => project.name);
  const phone = MOCK.ownerPhones[projects.indexOf(testInfo.project.name)];
  if (phone === undefined) throw new Error('Add an owner number for this project.');
  const response = await request.post(`${SUPABASE_MOCK_URL}/mock/sessions`, {
    headers: { apikey: SUPABASE_MOCK_KEY },
    data: { phone },
  });
  expect(response.ok()).toBe(true);
  await keepSession(page, testInfo, (await response.json()) as MockSession);
}

/**
 * A fictional number of the test's own, one for each project and retry (up to eight tests), in an
 * area code no other file uses.
 */
function ownerNumber(testInfo: TestInfo, areaCode: string, test: number): string {
  const projects = testInfo.config.projects.map((project) => project.name);
  const slot = projects.indexOf(testInfo.project.name) * 24 + testInfo.retry * 8 + test;
  return `+1${areaCode}555${String(100 + slot).padStart(4, '0')}`;
}

/** Signs in as the owner of a restaurant made for this test, and opens its menus: their address. */
export async function openMenus(
  page: Page,
  request: APIRequestContext,
  testInfo: TestInfo,
  owner: { areaCode: string; test: number },
  data: { live?: boolean; review?: string[]; open?: boolean } = {},
) {
  const response = await request.post(`${SUPABASE_MOCK_URL}/mock/menus`, {
    headers: { apikey: SUPABASE_MOCK_KEY },
    data: {
      phone: ownerNumber(testInfo, owner.areaCode, owner.test),
      restaurant: 'Trattoria Prova',
      ...data,
    },
  });
  expect(response.ok()).toBe(true);
  const { session, slug } = (await response.json()) as MadeRestaurant;
  await keepSession(page, testInfo, session);
  const menus = `/dashboard/menu?restaurant=${slug}`;
  await page.goto(menus);
  await expect(heading(page, tStaff('menuPage.title'))).toBeVisible();
  return menus;
}

export const heading = (page: Page, name: string, level = 1) =>
  page.getByRole('heading', { level, name, exact: true });
export const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: true });

/** axe, and nothing wider than the screen. */
export async function checkPage(page: Page) {
  // A filled button under the pointer is paler than WCAG asks (OPEN_QUESTIONS 73).
  await page.mouse.move(0, 0);
  await expectNoViolations(page);
  const sideways = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(sideways, 'the page scrolls sideways').toBeLessThanOrEqual(0);
}
