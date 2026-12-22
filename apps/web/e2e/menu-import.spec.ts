import { type Page } from '@playwright/test';
import { tStaff, tStaffPlural } from '@tekmadev/abar-shared/copy/staff';
import { PDFDocument } from 'pdf-lib';
import sharp from 'sharp';

import { button, heading, openMenus } from './menu-owner';
import { checkPage } from './page-fit';
import { expect, test } from './test';

// Bringing in a menu (C2) at /dashboard/menu/import: the real reader, with the Supabase stand-in
// playing the database, the storage and Claude (menu-import-mock.ts says what Claude finds).

/** No other file uses this area code. */
const owner = (test: number) => ({ areaCode: '782', test });

const pdf = async (name: string) => {
  const made = await PDFDocument.create();
  made.addPage([300, 400]);
  return { name, mimeType: 'application/pdf', buffer: Buffer.from(await made.save()) };
};
const photo = async (name: string) => ({
  name,
  mimeType: 'image/jpeg',
  buffer: await sharp({ create: { width: 900, height: 1200, channels: 3, background: 'white' } })
    .jpeg()
    .toBuffer(),
});

const link = (page: Page, name: string | RegExp) =>
  page.getByRole('link', { name, exact: true }).filter({ visible: true });
/** Behind the button. The page that was left stays in the document, so the last one. */
const files = (page: Page) => page.locator('input[type=file]').last();
const start = (page: Page) => button(page, tStaff('menuImport.choose.start'));
const right = (page: Page, dish: string) =>
  button(page, tStaff('menuPage.editor.review.rightNamed', { dish }));
/** Reading takes the stand-in a few seconds. */
const isRead = (page: Page) =>
  expect(heading(page, tStaff('menuImport.done.title'))).toBeVisible({ timeout: 30_000 });

async function openImport(page: Page, from: 'action' | 'add' = 'action') {
  await link(page, tStaff(`menuPage.imports.${from}`)).click();
  await expect(heading(page, tStaff('menuImport.title'))).toBeVisible();
  // Files given to the page before its scripts run would be lost.
  await expect(button(page, tStaff('menuImport.choose.action'))).toBeEnabled();
}

test('a menu goes from files to checked and published', async ({ page, request }, testInfo) => {
  test.slow();
  await openMenus(page, request, testInfo, owner(0), { live: false });
  await expect(page.getByText(tStaff('menuPage.empty.importBody'))).toBeVisible();
  await checkPage(page);
  await openImport(page);
  await checkPage(page);
  await files(page).setInputFiles([await pdf('Dinner.pdf'), await photo('lunch.jpg')]);
  await expect(page.getByRole('list', { name: tStaff('menuImport.choose.files') })).toContainText(
    'Dinner.pdf',
  );
  await checkPage(page);

  await start(page).click();
  await expect(heading(page, tStaff('menuImport.reading.title'))).toBeFocused();
  await expect(page.getByRole('listitem').filter({ hasText: 'Starters' })).toBeVisible({
    timeout: 20_000,
  });
  await checkPage(page);
  await isRead(page);
  await expect(heading(page, tStaff('menuImport.done.title'))).toBeFocused();
  await expect(page.getByText(tStaffPlural('menuImport.done.dishes', 36))).toBeVisible();
  await checkPage(page);

  // Straight to the dishes that were not sure, and only to those.
  await link(page, `${tStaffPlural('menuImport.done.check', 6)}: Dinner`).click();
  await expect(heading(page, 'Dinner')).toBeVisible();
  await expect(heading(page, 'Truffle arancini', 3)).toBeVisible();
  await expect(heading(page, 'Margherita', 3)).toBeHidden();
  await checkPage(page);

  // One is right, and the next one has the focus.
  await right(page, 'Truffle arancini').click();
  await expect(heading(page, 'Truffle arancini', 3)).toBeHidden();
  await expect(page.locator('[data-review]:focus')).toBeVisible();

  // No price was found for another, which takes one right here.
  const price = page.getByRole('textbox', {
    name: tStaff('menuPage.editor.review.price', { dish: 'Catch of the day' }),
  });
  await button(
    page,
    tStaff('menuPage.editor.review.savePriceNamed', { dish: 'Catch of the day' }),
  ).click();
  await expect(price).toBeFocused();
  await expect(price).toHaveAttribute('aria-invalid', 'true');
  await checkPage(page);
  await price.fill('34');
  await price.press('Enter');
  await expect(heading(page, 'Catch of the day', 3)).toBeHidden();

  // "Vegan" with dairy cannot be right: it opens, and the owner takes one of them off.
  await button(page, tStaffPlural('menuPage.editor.review.others', 3)).click();
  const fix = button(page, tStaff('menuPage.editor.review.fixNamed', { dish: 'Garden pizza' }));
  await expect(fix).toBeFocused();
  await expect(page.locator('[data-review]')).toHaveCount(1);
  await fix.click();
  await expect(heading(page, 'Garden pizza')).toBeVisible();
  await checkPage(page);
  const vegan = button(page, 'Vegan');
  await expect(vegan).toHaveAttribute('aria-pressed', 'true');
  await vegan.click();
  const agree = page.getByRole('checkbox', { name: tStaff('menuPage.dish.allergens.agree') });
  if (await agree.isVisible()) await agree.click();
  await button(page, tStaff('menuPage.dish.save')).click();
  await expect(page.getByText(tStaff('menuPage.editor.nothingToCheck'))).toBeVisible();
  await checkPage(page);

  await button(page, tStaff('menuPage.editor.publish')).click();
  await page
    .getByRole('dialog')
    .getByRole('checkbox', { name: tStaff('menuPage.publish.check') })
    .click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: tStaff('menuPage.publish.confirm'), exact: true })
    .click();
  await expect(
    page.getByText(tStaff('menuPage.done.publishedDraft', { menu: 'Dinner' })),
  ).toBeVisible();
  const menus = page.getByRole('listitem');
  await expect(menus.filter({ hasText: 'Dinner' })).toContainText('33 dishes');
  await expect(menus.filter({ hasText: 'Lunch' })).toContainText(tStaff('menuPage.list.notLive'));
});

test('files that cannot be read are left out, with the reason', async ({
  page,
  request,
}, testInfo) => {
  await openMenus(page, request, testInfo, owner(1), { live: false });
  await openImport(page);
  await files(page).setInputFiles([
    { name: 'menu.docx', mimeType: 'application/msword', buffer: Buffer.from('menu') },
    { name: 'song.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from('la') },
    await photo('page 1.jpg'),
  ]);
  const problems = page.getByRole('alert').filter({ hasText: 'menu.docx' });
  await expect(problems).toContainText(tStaff('menuImport.files.convert', { name: 'menu.docx' }));
  await expect(problems).toContainText(tStaff('menuImport.files.type', { name: 'song.mp3' }));
  await checkPage(page);

  // With the keyboard: the last file leaves, and the focus is on choosing again.
  const remove = button(page, tStaff('menuImport.choose.remove', { name: 'page 1.jpg' }));
  await remove.focus();
  await page.keyboard.press('Enter');
  await expect(button(page, tStaff('menuImport.choose.action'))).toBeFocused();
  await expect(start(page)).toBeHidden();
});

test('what is no menu says so, and other files can be sent', async ({
  page,
  request,
}, testInfo) => {
  await openMenus(page, request, testInfo, owner(2), { live: false });
  await openImport(page);
  await files(page).setInputFiles(await photo('holiday.jpg'));
  await start(page).click();
  await expect(heading(page, tStaff('menuImport.failed.title'))).toBeFocused({ timeout: 20_000 });
  await expect(page.getByText(tStaff('menuImport.failed.not_a_menu'))).toBeVisible();
  await expect(button(page, tStaff('menuImport.failed.retry'))).toBeHidden();
  await checkPage(page);
  await button(page, tStaff('menuImport.failed.chooseOther')).click();
  await expect(heading(page, tStaff('menuImport.title'))).toBeFocused();
  await button(page, tStaff('menuImport.choose.remove', { name: 'holiday.jpg' })).click();
  await files(page).setInputFiles(await photo('lunch.jpg'));
  await start(page).click();
  await isRead(page);
});

test('a busy moment passes, and the owner can leave meanwhile', async ({
  page,
  request,
}, testInfo) => {
  test.slow();
  const menus = await openMenus(page, request, testInfo, owner(3));
  await openImport(page, 'add');
  const { project, retry } = testInfo;
  await files(page).setInputFiles(await pdf(`busy ${project.name} ${String(retry)}.pdf`));
  await start(page).click();
  await expect(heading(page, tStaff('menuImport.failed.title'))).toBeFocused({ timeout: 30_000 });
  await expect(page.getByText(tStaff('menuImport.failed.busy'))).toBeVisible();

  // The menus say so too, and lead back.
  await page.goto(menus);
  await expect(page.getByText(tStaff('menuPage.imports.failed'))).toBeVisible();
  await checkPage(page);
  await link(page, tStaff('menuPage.imports.why')).click();
  await button(page, tStaff('menuImport.failed.retry')).click();
  await expect(heading(page, tStaff('menuImport.reading.title'))).toBeFocused();

  await page.goto(menus);
  await expect(page.getByText(tStaff('menuPage.imports.reading'))).toBeVisible();
  await checkPage(page);
  await link(page, tStaff('menuPage.imports.see')).click();
  await isRead(page);

  // The live menu is as it was, with the new one beside it.
  await page.goto(menus);
  const list = page
    .getByRole('list', { name: tStaff('menuPage.list.label') })
    .getByRole('listitem');
  await expect(list).toHaveText([
    new RegExp(`^Menu${tStaff('menuPage.list.live')}`),
    new RegExp(`^Dinner${tStaff('menuPage.list.notLive')}`),
  ]);
  await expect(page.getByText(tStaff('menuPage.imports.reading'))).toBeHidden();
});

test('a file that does not arrive is sent again', async ({ page, request }, testInfo) => {
  await openMenus(page, request, testInfo, owner(4), { live: false });
  await openImport(page);
  await files(page).setInputFiles([await photo('lunch 1.jpg'), await photo('lunch 2.jpg')]);
  const uploads = '**/storage/v1/object/upload/sign/menu-imports/**/2.jpg*';
  await page.route(uploads, (route) => route.abort());
  await start(page).click();
  const problem = page.getByText(tStaff('menuImport.sending.failed', { name: 'lunch 2.jpg' }));
  await expect(problem).toBeVisible();
  await checkPage(page);
  await page.unroute(uploads);
  await start(page).click();
  await isRead(page);
});
