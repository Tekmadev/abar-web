import { describe, expect, it } from 'vitest';

import { fakeSettings } from '@/test/settings-fixture';

import {
  certifierName,
  checkOrdering,
  isItsName,
  lossLine,
  orderingChanged,
  settingsAnswer,
  type SettingsProblem,
  settingsProblem,
  typedOrdering,
} from './settings-flow';

const LINK = 'https://order.example.test/bella';

describe('how guests order', () => {
  it('needs a link only where they do not order through Abar', () => {
    expect(checkOrdering({ takesOrders: true, link: 'what' }, true)).toEqual({
      takes_orders: true,
      order_url: null,
    });
    expect(checkOrdering({ takesOrders: false, link: ` ${LINK} ` }, true)).toEqual({
      takes_orders: false,
      order_url: LINK,
    });
    // The https:// people leave out.
    expect(checkOrdering({ takesOrders: false, link: 'order.example.test/bella' }, true)).toEqual({
      takes_orders: false,
      order_url: LINK,
    });
    for (const link of [
      '',
      '  ',
      'order here',
      'http://order.example.test',
      'mailto:a@example.test',
    ]) {
      expect(checkOrdering({ takesOrders: false, link }, true), link).toBeNull();
    }
  });

  it('may go without a link where Abar takes no orders', () => {
    expect(checkOrdering({ takesOrders: false, link: ' ' }, false)).toEqual({
      takes_orders: false,
      order_url: null,
    });
    expect(checkOrdering({ takesOrders: false, link: 'order here' }, false)).toBeNull();
  });

  it('is saved only once it differs', () => {
    const abar = fakeSettings();
    expect(orderingChanged(typedOrdering(abar), abar)).toBe(false);
    expect(orderingChanged({ takesOrders: false, link: '' }, abar)).toBe(true);
    const elsewhere = fakeSettings({ takes_orders: false, order_url: LINK });
    expect(typedOrdering(elsewhere)).toEqual({ takesOrders: false, link: LINK });
    expect(orderingChanged({ takesOrders: false, link: `${LINK} ` }, elsewhere)).toBe(false);
    expect(orderingChanged({ takesOrders: false, link: `${LINK}2` }, elsewhere)).toBe(true);
    expect(orderingChanged({ takesOrders: true, link: LINK }, elsewhere)).toBe(true);
    // A link from before this page: no change by itself.
    const kept = fakeSettings({ order_url: LINK });
    expect(orderingChanged({ takesOrders: true, link: 'other' }, kept)).toBe(false);
  });
});

it('keeps the name of who certified the food on one line', () => {
  expect(certifierName('  Example \n Halal   Board ')).toBe('Example Halal Board');
  expect(certifierName(' \n ')).toBe('');
});

describe('deleting a restaurant', () => {
  it('says what its guests lose', () => {
    expect(lossLine(fakeSettings())).toBeNull();
    expect(lossLine(fakeSettings({ guests: 1 }))).toBe('1 guest loses their points.');
    expect(lossLine(fakeSettings({ guests: 1204, waiting_rewards: 1 }))).toBe(
      '1,204 guests lose their points and 1 unused reward.',
    );
    expect(lossLine(fakeSettings({ guests: 2, waiting_rewards: 31 }))).toBe(
      '2 guests lose their points and 31 unused rewards.',
    );
  });

  it('takes the name however it is spaced or cased, and no other', () => {
    expect(isItsName('  bella   CASA ', 'Bella Casa')).toBe(true);
    expect(isItsName('Bella', 'Bella Casa')).toBe(false);
    expect(isItsName('', 'Bella Casa')).toBe(false);
  });
});

it('has words for everything that can go wrong', () => {
  const said: Record<SettingsProblem, string> = {
    needs_link: 'Check the address. It starts with https://',
    needs_certifier: 'Type the full name of who certified your food.',
    not_in_region: 'Abar takes no orders in your province yet. Guests get your menu and rewards.',
    wrong_name: 'Type the name as it is: Bella Casa',
    orders_open: 'Guests are waiting for their orders. Finish those first.',
    owner_only: 'Only the owner can delete the restaurant.',
    not_found: 'This is not there any more. The page shows what is.',
    not_open: 'This is not there any more. The page shows what is.',
    signed_out: 'You are signed out. Sign in again.',
    unavailable: 'That did not work. Check the connection and try again.',
  };
  for (const [problem, words] of Object.entries(said)) {
    expect(settingsProblem(problem as SettingsProblem, 'Bella Casa')).toBe(words);
  }
});

it('takes a dropped connection as an answer', async () => {
  const done = { ok: true as const, settings: fakeSettings() };
  await expect(settingsAnswer(Promise.resolve(done))).resolves.toBe(done);
  await expect(settingsAnswer(Promise.reject(new Error('offline')))).resolves.toEqual({
    ok: false,
    error: 'unavailable',
  });
});
