import { type Page } from '@playwright/test';
import { t } from '@tekmadev/abar-shared/copy';

import { expectNoViolations } from './axe';
import { PRELAUNCH_BASE_URL } from './prelaunch-server';
import { MOCK } from './supabase-mock';
import { expect, test } from './test';

// The menu chat (W5b): the page and its route against the real Edge Function's rules, with Claude
// and the database played by the Supabase stand-in (chat-mock.ts, which lists the words it knows).

const askButton = (page: Page) => page.getByRole('button', { name: t('chat.title') });
const chat = (page: Page) => page.getByRole('dialog', { name: t('chat.title') });
const forServer = (page: Page) => page.getByRole('dialog', { name: t('chat.forServer.title') });
const field = (page: Page) => chat(page).getByRole('textbox', { name: t('chat.title') });

async function openChat(page: Page, path = '/r/bella-casa') {
  await page.goto(path);
  await askButton(page).click();
  await expect(chat(page)).toBeVisible();
}

async function ask(page: Page, question: string) {
  await field(page).fill(question);
  await chat(page)
    .getByRole('button', { name: t('chat.send') })
    .click();
  await expect(chat(page).getByRole('listitem').filter({ hasText: question })).toBeVisible();
}

async function expectNoSidewaysScroll(page: Page) {
  const wider = await page.evaluate(() =>
    [...document.querySelectorAll('[role="dialog"], [role="dialog"] *')]
      .filter(
        (element) =>
          element.scrollWidth > element.clientWidth + 1 &&
          getComputedStyle(element).overflowX !== 'visible' &&
          !element.classList.contains('sr-only'),
      )
      .map((element) => element.className),
  );
  expect(wider).toEqual([]);
}

test.describe('the menu chat', () => {
  test('a guest asks what is popular and orders from the answer', async ({ page }) => {
    await openChat(page);
    // The suggestions show first, not the keyboard.
    await expect(field(page)).not.toBeFocused();
    await expectNoViolations(page);
    await chat(page)
      .getByRole('button', { name: t('chat.prompts.popular') })
      .click();
    await expect(
      chat(page)
        .getByText(/The kitchen makes each one fresh\./)
        .first(),
    ).toBeVisible();
    const add = chat(page).getByRole('button', {
      name: t('quantity.addItem', { item: 'Lasagna al forno' }),
    });
    await expect(add).toBeVisible();
    await expect(
      chat(page).getByText(t('safety.allergenDisclaimer'), { exact: true }),
    ).toBeVisible();
    await expectNoViolations(page);
    await expectNoSidewaysScroll(page);
    await add.click();

    await page.keyboard.press('Escape');
    await expect(chat(page)).toBeHidden();
    await expect(page.getByRole('button', { name: /^View order, / })).toBeVisible();
    // The conversation is still there, next to the order.
    await askButton(page).click();
    await expect(
      chat(page)
        .getByText(/The kitchen makes each one fresh\./)
        .first(),
    ).toBeVisible();
  });

  test('an allergy is answered from confirmed tags, and shown to the server', async ({ page }) => {
    await openChat(page);
    await ask(page, 'I have a tree nut allergy. What can I have?');
    await expect(chat(page).getByText(t('chat.forNeeds', { needs: 'no tree nuts' }))).toBeVisible();
    const conflicts = chat(page)
      .locator('section')
      .filter({ has: page.getByRole('heading', { name: t('chat.verdicts.conflicts') }) });
    await expect(conflicts.getByRole('button', { name: /^Cannoli, / })).toBeVisible();
    // A dish that does not fit opens, but has no "+".
    await expect(conflicts.getByRole('button', { name: /^Add / })).toHaveCount(0);
    await expect(chat(page).getByRole('heading', { name: t('chat.verdicts.fits') })).toHaveCount(0);
    await expectNoViolations(page);
    await expectNoSidewaysScroll(page);

    await chat(page)
      .getByRole('button', { name: t('safety.confirmWithServer') })
      .click();
    await expect(
      forServer(page).getByText('I have a tree nut allergy. What can I have?'),
    ).toBeVisible();
    await expect(forServer(page).getByText('No tree nuts')).toBeVisible();
    await expect(forServer(page).getByText('Cannoli')).toBeVisible();
    await expectNoViolations(page);
    await forServer(page)
      .getByRole('button', { name: t('chat.forServer.back') })
      .click();

    // It still counts for the next question.
    await ask(page, 'Is the Tiramisu good?');
    const next = chat(page).getByRole('listitem').filter({ hasText: 'Is the Tiramisu good?' });
    await expect(next.getByText(t('chat.forNeeds', { needs: 'no tree nuts' }))).toBeVisible();
    await expect(next.getByRole('heading', { name: t('chat.verdicts.ask') })).toBeVisible();
    await expect(next.getByText(/is on the menu today/)).toHaveCount(0);
  });

  test('a halal menu is said to be one by the restaurant, with who certified it', async ({
    page,
  }) => {
    const certifier = MOCK.halalCertifier;
    const said = `${t('chat.allHalal')} ${t('chat.allHalalCertified', { certifier })}`;
    await openChat(page, `/r/${MOCK.halalSlug}`);
    await ask(page, 'Is everything here halal?');
    await expect(chat(page).getByText(said, { exact: true })).toBeVisible();
    await expect(chat(page).getByRole('heading', { name: t('chat.verdicts.fits') })).toBeVisible();
    await expect(chat(page).getByRole('heading', { name: t('chat.verdicts.ask') })).toHaveCount(0);
    await expectNoViolations(page);
    await expectNoSidewaysScroll(page);

    // Elsewhere a dish nobody marked is one to ask about.
    await openChat(page);
    await ask(page, 'Is the Margherita halal?');
    await expect(chat(page).getByRole('heading', { name: t('chat.verdicts.ask') })).toBeVisible();
    await expect(chat(page).getByText(/whole menu is halal/)).toHaveCount(0);
  });

  test('the question stays in view above an open keyboard', async ({ page }) => {
    await openChat(page);
    // A phone's keyboard takes over half of the height.
    const size = page.viewportSize();
    await page.setViewportSize({ width: size?.width ?? 360, height: 360 });
    await ask(page, 'Tell me about the Margherita');
    await expect(chat(page).getByRole('button', { name: /^Margherita, / })).toBeInViewport();
    await expect(field(page)).toBeInViewport({ ratio: 1 });
    await expect(chat(page).getByRole('button', { name: t('chat.send') })).toBeInViewport({
      ratio: 1,
    });
  });

  test('says so when there is no answer, when it cannot help and when a chat is full', async ({
    page,
  }) => {
    await openChat(page);
    await ask(page, 'please break');
    await expect(chat(page).getByRole('button', { name: t('common.retry') })).toBeVisible();
    await expect(chat(page).getByText(t('chat.error')).first()).toBeVisible();
    await ask(page, 'weather tomorrow, my last question');
    await expect(chat(page).getByText(t('chat.offTopic')).first()).toBeVisible();
    await expect(chat(page).getByText(t('chat.full'))).toBeVisible();
    await expectNoViolations(page);
    await chat(page)
      .getByRole('button', { name: t('chat.startNew') })
      .click();
    await expect(chat(page).getByRole('button', { name: t('chat.prompts.popular') })).toBeVisible();
  });

  test('other sites cannot ask', async ({ request }) => {
    const response = await request.post('/r/bella-casa/ask', {
      headers: { 'sec-fetch-site': 'cross-site' },
      data: { sessionId: null, message: 'What is popular here?' },
    });
    expect(response.status()).toBe(403);
  });
});

test('before launch, only the team can ask, and nobody can while it is off', async ({
  request,
  page,
}) => {
  test.skip(PRELAUNCH_BASE_URL === undefined, 'Needs the local prelaunch server');
  const response = await request.post(`${String(PRELAUNCH_BASE_URL)}/r/bella-casa/ask`, {
    data: { sessionId: null, message: 'What is popular here?' },
    maxRedirects: 0,
  });
  expect(response.status()).toBe(307);
  // That server has the chat off, like production until it is released.
  await page.goto(`${String(PRELAUNCH_BASE_URL)}/r/bella-casa`);
  await expect(askButton(page)).toHaveCount(0);
});
