import {
  type APIRequestContext,
  expect,
  type Locator,
  type Page,
  test,
  type TestInfo,
} from '@playwright/test';
import { tStaff, tStaffPlural } from '@tekmadev/abar-shared/copy/staff';
import sharp from 'sharp';

import { encodeSession } from '../lib/auth/session';
import { expectNoViolations } from './axe';
import { SUPABASE_MOCK_KEY, SUPABASE_MOCK_URL } from './supabase-mock';

// The menu editor (W3) at /dashboard/menu, against the Supabase stand-in (menu-editor-mock.ts).
// Every test works on a restaurant of its own, with Bella Casa's menu live in it or none yet.

/** What Bella Casa's menu is called. */
const LIVE = 'Menu';

/** A fictional number of the test's own, one for each project and retry, in an area code no other test uses. */
function ownerNumber(testInfo: TestInfo, test: number): string {
  const projects = testInfo.config.projects.map((project) => project.name);
  const slot = projects.indexOf(testInfo.project.name) * 24 + testInfo.retry * 8 + test;
  return `+1506555${String(100 + slot).padStart(4, '0')}`;
}

interface MadeRestaurant {
  session: { access_token: string; refresh_token: string; expires_at: number };
  slug: string;
}

/** Signs in as the owner of a restaurant made for this test, and opens its menus: their address. */
async function openMenus(
  page: Page,
  request: APIRequestContext,
  testInfo: TestInfo,
  test: number,
  data: { live?: boolean; review?: string[] } = {},
) {
  const response = await request.post(`${SUPABASE_MOCK_URL}/mock/menus`, {
    headers: { apikey: SUPABASE_MOCK_KEY },
    data: { phone: ownerNumber(testInfo, test), restaurant: 'Trattoria Prova', ...data },
  });
  expect(response.ok()).toBe(true);
  const { session, slug } = (await response.json()) as MadeRestaurant;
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
  const menus = `/dashboard/menu?restaurant=${slug}`;
  await page.goto(menus);
  await expect(heading(page, tStaff('menuPage.title'))).toBeVisible();
  return menus;
}

const heading = (page: Page, name: string, level = 1) =>
  page.getByRole('heading', { level, name, exact: true });
const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: true });
const dialog = (page: Page) => page.getByRole('dialog');
const inDialog = (page: Page, name: string) =>
  dialog(page).getByRole('button', { name, exact: true });
/** A field of the page or the dialog in front. An optional one says so after its name. */
const field = (page: Page, name: string) =>
  page.getByRole('textbox', { name: new RegExp(`^${name}( |$)`) }).filter({ visible: true });
/** A dish in the menu, by its name. */
const dish = (page: Page, name: string) => button(page, new RegExp(`^${name}`));
/** Opens the draft of the live menu. */
const editMenu = async (page: Page) => {
  await button(page, tStaff('menuPage.list.editNamed', { menu: LIVE })).click();
  await expect(publish(page)).toBeVisible();
};
const saveDish = (page: Page) => button(page, tStaff('menuPage.dish.save'));
const publish = (page: Page) => button(page, tStaff('menuPage.editor.publish'));
async function confirmPublish(page: Page) {
  await publish(page).click();
  await expect(inDialog(page, tStaff('menuPage.publish.confirm'))).toBeDisabled();
  await dialog(page)
    .getByRole('checkbox', { name: tStaff('menuPage.publish.check') })
    .click();
  await inDialog(page, tStaff('menuPage.publish.confirm')).click();
}

/** axe, and nothing wider than the screen. */
async function checkPage(page: Page) {
  // A filled button under the pointer is paler than WCAG asks (OPEN_QUESTIONS 73).
  await page.mouse.move(0, 0);
  await expectNoViolations(page);
  const sideways = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(sideways, 'the page scrolls sideways').toBeLessThanOrEqual(0);
}

/** Goes on with the keyboard, and expects the bar at the bottom never to cover what has the focus. */
async function tabInView(page: Page, browserName: string, times: number) {
  for (let step = 0; step < times; step += 1) {
    // Safari moves to buttons with Option+Tab.
    await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
    // Safari scrolls a moment after the focus moves.
    await expect
      .poll(
        () =>
          page.evaluate(() => {
            const focused = document.activeElement;
            if (focused === null || focused === document.body) return null;
            const box = focused.getBoundingClientRect();
            const top = document.elementFromPoint(box.left + box.width / 2, box.top + 4);
            const label = focused.closest('label');
            return top === null || !(focused.contains(top) || label?.contains(top) === true)
              ? focused.outerHTML.slice(0, 200)
              : null;
          }),
        { message: 'what has the focus is covered' },
      )
      .toBeNull();
  }
}

test('a first menu goes from nothing to published', async ({ page, request }, testInfo) => {
  await openMenus(page, request, testInfo, 0, { live: false });
  await expect(heading(page, tStaff('menuPage.empty.title'), 2)).toBeVisible();
  await checkPage(page);
  await button(page, tStaff('menuPage.empty.action')).click();
  await expect(heading(page, tStaff('menuPage.editor.empty.title'), 2)).toBeVisible();
  await checkPage(page);

  await button(page, tStaff('menuPage.editor.addSection')).first().click();
  await field(page, tStaff('menuPage.section.name')).fill('Starters');
  await inDialog(page, tStaff('menuPage.save')).click();
  await expect(heading(page, 'Starters', 2)).toBeVisible();

  await button(page, tStaff('menuPage.editor.addDishTo', { section: 'Starters' })).click();
  await expect(heading(page, tStaff('menuPage.dish.newTitle'))).toBeVisible();
  await field(page, tStaff('menuPage.dish.name')).fill('Arancini');
  await button(page, tStaff('menuPage.dish.saveAndNew')).click();
  await expect(page.getByText('Arancini is saved.')).toBeVisible();
  await expect(field(page, tStaff('menuPage.dish.name'))).toHaveValue('');
  await field(page, tStaff('menuPage.dish.name')).fill('Olives');
  await field(page, tStaff('menuPage.dish.price')).fill('6.50');
  await saveDish(page).click();
  await expect(page.getByText('Olives is saved.')).toBeVisible();

  // A dish without a price stops it, and the way there is one tap.
  await publish(page).click();
  await expect(dialog(page)).toContainText(tStaffPlural('menuPage.publish.noPrice', 1));
  await inDialog(page, 'Arancini').click();
  await expect(heading(page, 'Arancini')).toBeVisible();
  await field(page, tStaff('menuPage.dish.price')).fill('12');
  await page
    .getByRole('group', { name: tStaff('menuPage.dish.allergens.contains'), exact: true })
    .getByRole('button', { name: 'Gluten', exact: true })
    .click();
  await saveDish(page).click();
  await expect(dish(page, 'Arancini')).toContainText('$12');

  await confirmPublish(page);
  // The restaurant itself is a draft: guests see the menu once it opens.
  await expect(
    page.getByText(tStaff('menuPage.done.publishedDraft', { menu: tStaff('menuPage.empty.name') })),
  ).toBeVisible();
  await expect(page.getByText(tStaff('menuPage.list.live'), { exact: true })).toBeVisible();
  await checkPage(page);
});

test('changes to a live menu wait until they are published', async ({
  page,
  request,
}, testInfo) => {
  const menus = await openMenus(page, request, testInfo, 1, { review: ['Margherita'] });
  await checkPage(page);
  await editMenu(page);
  await checkPage(page);

  // Read by the AI, so the owner looks at it first.
  await publish(page).click();
  await expect(dialog(page)).toContainText(tStaffPlural('menuPage.publish.needsReview', 1));
  await checkPage(page);
  await inDialog(page, 'Margherita').click();
  await expect(heading(page, 'Margherita')).toBeVisible();
  await checkPage(page);
  const guests = page.getByRole('region', { name: tStaff('menuPage.dish.guests.title') });
  await expect(guests).toContainText('Ask staff');
  await page.getByRole('checkbox', { name: tStaff('menuPage.dish.allergens.agree') }).click();
  await expect(guests).not.toContainText('Ask staff');
  await field(page, tStaff('menuPage.dish.price')).fill('99');
  await saveDish(page).click();
  await expect(dish(page, 'Margherita')).toContainText('$99');

  const view = page.getByRole('link', {
    name: tStaff('menuPage.list.viewNamed', { menu: LIVE }),
  });
  await page.getByRole('link', { name: tStaff('menuPage.editor.back') }).click();
  await expect(page.getByText(tStaff('menuPage.list.changes'))).toBeVisible();
  await view.click();
  await expect(page.getByText(tStaff('menuPage.preview.bodyLive'))).toBeVisible();
  await expect(page.getByText('$99').filter({ visible: true })).toHaveCount(0);

  await page.goto(menus);
  await editMenu(page);
  await confirmPublish(page);
  await expect(
    page.getByText(tStaff('menuPage.done.publishedDraft', { menu: LIVE })),
  ).toBeVisible();
  await expect(page.getByText(tStaff('menuPage.list.changes'))).toHaveCount(0);
  await view.click();
  await expect(page.getByText(tStaff('menuPage.preview.bodyLive'))).toBeVisible();
  await expect(page.getByText('$99').filter({ visible: true }).first()).toBeVisible();
  await checkPage(page);
});

test('a dish gets sizes and a choice, and leaving asks first', async ({
  page,
  request,
  browserName,
}, testInfo) => {
  await openMenus(page, request, testInfo, 2);
  await editMenu(page);
  await dish(page, 'Margherita').click();
  await expect(heading(page, 'Margherita')).toBeFocused();
  await tabInView(page, browserName, 30);
  await page.getByRole('checkbox', { name: tStaff('menuPage.dish.hasSizes') }).click();
  await saveDish(page).click();
  await expect(page.getByText(tStaff('menuPage.errors.sizesCount'))).toBeVisible();
  const size = (number: number) => field(page, tStaff('menuPage.dish.sizes.name', { number }));
  const price = (number: number) => field(page, tStaff('menuPage.dish.sizes.price', { number }));
  await expect(size(1)).toBeFocused();
  await checkPage(page);
  await size(1).fill('Small');
  await price(1).fill('14');
  await size(2).fill('Large');
  await price(2).fill('19');

  await button(page, tStaff('menuPage.dish.choices.add')).click();
  await expect(dialog(page)).toBeVisible();
  await field(page, 'What do guests pick\\?').fill('Dip');
  await field(page, tStaff('menuPage.choice.option', { number: 1 })).fill('Aioli');
  await field(page, tStaff('menuPage.choice.extra', { number: 1 })).fill('1.50');
  await field(page, tStaff('menuPage.choice.option', { number: 2 })).fill('Pesto');
  await checkPage(page);
  await inDialog(page, tStaff('menuPage.save')).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(button(page, 'Edit Dip')).toBeVisible();

  // Nothing is saved yet, so leaving asks.
  await button(page, tStaff('menuPage.dish.back', { menu: LIVE })).click();
  await expect(dialog(page)).toContainText(tStaff('menuPage.confirm.leaveBody'));
  await checkPage(page);
  await inDialog(page, tStaff('menuPage.confirm.stay')).click();
  await expect(size(2)).toHaveValue('Large');
  await saveDish(page).click();
  await expect(page.getByText('Margherita is saved.')).toBeVisible();
  await expect(dish(page, 'Margherita')).toBeFocused();
  await expect(page).not.toHaveURL(/dish=/);
  // As saved, not as typed: the page is read again.
  await page.reload();
  await dish(page, 'Margherita').click();
  await expect(size(1)).toHaveValue('Small');
  await expect(price(2)).toHaveValue('19');
  await expect(button(page, 'Edit Dip')).toBeVisible();
});

/** A plate as a phone takes it: upright, with the dish above the middle. */
const takenPhoto = () =>
  sharp(
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="1500" height="2000"><rect width="1500" height="2000" fill="#6B4A33"/><circle cx="750" cy="700" r="560" fill="#F4EFE6"/><circle cx="750" cy="700" r="430" fill="#C4622D"/></svg>`,
    ),
  )
    .jpeg()
    .toBuffer();

/** The picture of a dish has loaded. It only does once it is on the screen. */
async function loaded(picture: Locator) {
  await picture.scrollIntoViewIfNeeded();
  await expect
    .poll(() => picture.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth))
    .toBe(480);
}

test('a dish gets a photo, placed by its owner, and guests get it once it is published', async ({
  page,
  request,
}, testInfo) => {
  const menus = await openMenus(page, request, testInfo, 6);
  await editMenu(page);
  await dish(page, 'Margherita').click();
  const photo = page.getByRole('region', { name: tStaff('menuPage.dish.photo.title') });
  const chosen = page.locator('input[type=file]');
  await chosen.setInputFiles({
    name: 'menu.jpg',
    mimeType: 'image/jpeg',
    buffer: Buffer.from('not a picture'),
  });
  await expect(photo.getByRole('alert')).toHaveText(tStaff('menuPage.dish.photo.errors.type'));

  await chosen.setInputFiles({
    name: 'plate.jpg',
    mimeType: 'image/jpeg',
    buffer: await takenPhoto(),
  });
  const frame = button(page, tStaff('menuPage.dish.photo.place.move'));
  await expect(frame).toBeVisible();
  const top = () => frame.locator('img').evaluate((image: HTMLElement) => image.offsetTop);
  const before = await top();
  // Dragged down, the dish above the middle comes into the frame.
  const box = await frame.boundingBox();
  if (box === null) throw new Error('The frame is on the page');
  const middle = box.x + box.width / 2;
  await page.mouse.move(middle, box.y + box.height * 0.4);
  await page.mouse.down();
  await page.mouse.move(middle, box.y + box.height * 0.6, { steps: 4 });
  await page.mouse.up();
  expect(await top()).toBeGreaterThan(before + 20);
  await inDialog(page, tStaff('menuPage.dish.photo.place.zoomIn')).click();
  await checkPage(page);
  await inDialog(page, tStaff('menuPage.dish.photo.place.use')).click();
  await expect(dialog(page)).toHaveCount(0);
  await loaded(photo.locator('img'));
  // From the top: where the page stands now, the bar at the bottom cuts a chip in two, which axe
  // takes for a button too small to touch.
  await page.evaluate(() => {
    window.scrollTo(0, 0);
  });
  await checkPage(page);
  await saveDish(page).click();
  await expect(page.getByText('Margherita is saved.')).toBeVisible();

  // Guests get it with the menu, once that is published. It is the only photo on this menu.
  const shown = page.locator('img[src*="/items/"]').filter({ visible: true }).first();
  const list = () => page.getByRole('link', { name: tStaff('menuPage.editor.back') }).click();
  const asGuest = async () => {
    await page
      .getByRole('link', { name: tStaff('menuPage.list.viewNamed', { menu: LIVE }) })
      .click();
    await expect(page.getByText(tStaff('menuPage.preview.bodyLive'))).toBeVisible();
    await expect(button(page, /^Margherita/).first()).toBeVisible();
  };
  const published = async () => {
    await confirmPublish(page);
    await expect(
      page.getByText(tStaff('menuPage.done.publishedDraft', { menu: LIVE })),
    ).toBeVisible();
  };
  await list();
  await asGuest();
  await expect(shown).toHaveCount(0);
  await page.goto(menus);
  await editMenu(page);
  await published();
  await asGuest();
  await loaded(shown);
  const stored = (await shown.getAttribute('src')) ?? '';

  // Taken off and published, the file goes too.
  await page.goto(menus);
  await editMenu(page);
  await dish(page, 'Margherita').click();
  await button(page, tStaff('menuPage.dish.photo.remove')).click();
  await expect(photo.locator('img')).toHaveCount(0);
  await saveDish(page).click();
  await expect(page.getByText('Margherita is saved.')).toBeVisible();
  expect((await request.get(stored)).ok(), 'the live menu still has it').toBe(true);
  await published();
  await expect.poll(async () => (await request.get(stored)).ok()).toBe(false);
});

test('sections have times, and the order changes with the keyboard', async ({
  page,
  request,
}, testInfo) => {
  await openMenus(page, request, testInfo, 3);
  await editMenu(page);
  const sections = page.getByRole('region').getByRole('heading', { level: 2 });
  const [first, second] = await sections.allTextContents();
  if (first === undefined || second === undefined) throw new Error('The menu has sections.');

  await button(page, tStaff('menuPage.editor.editSectionNamed', { section: first })).click();
  await dialog(page)
    .getByRole('combobox', { name: tStaff('menuPage.section.served') })
    .selectOption({ label: tStaff('menuPage.section.newTime') });
  await field(page, tStaff('menuPage.section.timeName')).fill('Happy hour');
  await dialog(page).getByLabel(tStaff('menuPage.section.from'), { exact: true }).fill('16:00');
  await dialog(page).getByLabel(tStaff('menuPage.section.to'), { exact: true }).fill('18:30');
  await checkPage(page);
  await inDialog(page, tStaff('menuPage.save')).click();
  await expect(page.getByText('Happy hour, 4 p.m. to 6:30 p.m.').first()).toBeVisible();

  await button(page, tStaff('menuPage.editor.order.change')).click();
  await expect(heading(page, tStaff('menuPage.editor.order.title'))).toBeVisible();
  await checkPage(page);
  const down = button(page, tStaff('menuPage.editor.order.down', { name: first }));
  await down.focus();
  await page.keyboard.press('Enter');
  // The same arrow stays under the finger, or under the keyboard.
  await expect(down).toBeFocused();
  await button(page, tStaff('menuPage.editor.order.save')).click();
  await expect(page.getByText(tStaff('menuPage.editor.ordered'))).toBeVisible();
  await page.reload();
  await expect(sections.first()).toHaveText(second);
});

test('what a dish says about today reaches guests at once; drafts and menus can go', async ({
  page,
  request,
}, testInfo) => {
  const menus = await openMenus(page, request, testInfo, 4);
  await editMenu(page);
  await dish(page, 'Margherita').click();
  const now = page.getByRole('combobox', { name: tStaff('menuPage.dish.now.title') });
  await now.selectOption({ label: tStaff('menuPage.dish.now.sold_out_today') });
  await expect(now).toHaveValue('sold_out_today');
  await button(page, tStaff('menuPage.dish.back', { menu: LIVE })).click();
  await expect(dish(page, 'Margherita')).toContainText(tStaff('menuPage.editor.status.soldOut'));

  await page.getByRole('link', { name: tStaff('menuPage.editor.back') }).click();
  await button(page, tStaff('menuPage.list.discardNamed', { menu: LIVE })).click();
  await expect(dialog(page)).toContainText(tStaff('menuPage.confirm.discardBody'));
  await checkPage(page);
  await inDialog(page, tStaff('menuPage.confirm.discard')).click();
  await expect(page.getByText(tStaff('menuPage.done.discarded', { menu: LIVE }))).toBeVisible();

  // The live menu has it too: it was not part of the draft.
  await page.getByRole('link', { name: tStaff('menuPage.list.viewNamed', { menu: LIVE }) }).click();
  await expect(page.getByText(tStaff('menuPage.preview.bodyLive'))).toBeVisible();
  await expect(
    page
      .getByRole('button', { name: /^Margherita.*Sold out/ })
      .filter({ visible: true })
      .first(),
  ).toBeVisible();

  await page.goto(menus);
  await button(page, tStaff('menuPage.list.takeDownNamed', { menu: LIVE })).click();
  await inDialog(page, tStaff('menuPage.confirm.takeDown')).click();
  await expect(page.getByText(tStaff('menuPage.done.takenDown', { menu: LIVE }))).toBeVisible();
  await expect(page.getByText(tStaff('menuPage.list.notLive'), { exact: true })).toBeVisible();
});

test('a draft published on another screen says so', async ({ page, request }, testInfo) => {
  await openMenus(page, request, testInfo, 5);
  await page.goto('/dashboard/menu/5c1d2e3f-4a5b-4c6d-8e7f-000000000009');
  await expect(heading(page, tStaff('menuPage.editor.gone.title'))).toBeVisible();
  await checkPage(page);
  await page.getByRole('link', { name: tStaff('menuPage.editor.gone.action') }).click();
  await expect(heading(page, tStaff('menuPage.title'))).toBeVisible();
});
