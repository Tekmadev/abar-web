import { describe, expect, expectTypeOf, it } from 'vitest';

import { ACCOUNT_DELETION_BLOCKS } from '../schemas';
import {
  accountDeletionEn,
  type AccountDeletionPluralKey,
  tAccountDeletion,
  tAccountDeletionPlural,
} from './account-deletion';
import { type AppCopyKey, appEn, tApp, tAppPlural } from './app';
import * as dinerCopy from './index';
import {
  type CopyKey,
  type CopyShape,
  createPluralTranslator,
  createTranslator,
  en,
  formatCopy,
  LOCALES,
  type PluralKey,
  t,
  tPlural,
} from './index';
import { type LaunchCopyKey, launchEn, tLaunch } from './launch';
import { type LegalCopyKey, legalEn, tLegal } from './legal';
import {
  type OrderPerksCopyKey,
  orderPerksEn,
  type OrderPerksPluralKey,
  tOrderPerks,
  tOrderPerksPlural,
} from './order-perks';
import { pushEn } from './push-en';
import { type StaffCopyKey, staffEn, type StaffPluralKey, tStaff, tStaffPlural } from './staff';

function leaves(node: unknown, path: string[] = []): [string, string][] {
  if (typeof node === 'string') return [[path.join('.'), node]];
  return Object.entries(node as Record<string, unknown>).flatMap(([k, v]) =>
    leaves(v, [...path, k]),
  );
}

// Diner copy (`en`), staff copy (`staffEn`), app-only copy (`appEn`), the legal pages' text
// (`legalEn`), the opening-soon page's words (`launchEn`), the words about an order's points
// (`orderPerksEn`), those about deleting an account (`accountDeletionEn`) and the notifications'
// words (`pushEn`) follow the same rules.
const all = [
  en,
  staffEn,
  appEn,
  legalEn,
  launchEn,
  orderPerksEn,
  accountDeletionEn,
  pushEn,
].flatMap((catalog) => leaves(catalog));

describe('copy catalog', () => {
  it('has strings', () => {
    expect(all.length).toBeGreaterThan(50);
  });

  it.each(all)('%s is clean', (_key, text) => {
    expect(text.length).toBeGreaterThan(0);
    expect(text).toBe(text.trim());
    expect(text).not.toMatch(/ {2}/);
    // Placeholders are {camelCase} only.
    for (const match of text.matchAll(/\{([^}]*)\}/g)) {
      expect(match[1]).toMatch(/^[a-z][A-Za-z0-9]*$/);
    }
    // Straight quotes and three dots keep the catalog easy to diff and translate.
    expect(text).not.toMatch(/[‘’“”…]/);
  });

  it('avoids the jargon the brief rules out', () => {
    for (const [key, text] of all) {
      expect(text, key).not.toMatch(/\b(loyalty|CRM|funnel)\b/i);
    }
  });

  it('uses no long dashes (the house style writes two sentences instead)', () => {
    for (const [key, text] of all) {
      expect(text, key).not.toMatch(/[\u2013\u2014]/);
    }
  });

  it('holds only English letters, and no other language, in what every page loads', () => {
    const words = JSON.stringify(en);
    expect(words).not.toMatch(/[^\p{Script=Latin}\p{Script=Common}]/u);
    expect(words).not.toMatch(/bengali|bangla/i);
  });

  it('only English exists so far', () => {
    expect(LOCALES).toEqual(['en']);
  });
});

describe('t()', () => {
  it('looks up a key', () => {
    expect(t('common.close')).toBe('Close');
    expect(t('safety.askStaff')).toBe('Ask staff');
  });

  it('fills placeholders', () => {
    expect(t('a11y.stepOf', { current: 2, total: 4 })).toBe('Step 2 of 4');
    expect(t('areas.diner.title', { restaurant: 'Bella Casa' })).toBe('Welcome to Bella Casa');
  });

  it('type-checks keys and placeholders', () => {
    expectTypeOf<'common.close'>().toExtend<CopyKey>();
    expectTypeOf<'common.nope'>().not.toExtend<CopyKey>();
    // @ts-expect-error a missing placeholder value is a type error
    t('a11y.stepOf');
    // @ts-expect-error a key without placeholders takes no values
    t('common.close', { x: 1 });
  });

  it('throws on a missing key', () => {
    // Bypass the types on purpose: keys can arrive as plain strings at runtime.
    const loose = t as (key: string) => string;
    expect(() => loose('nope.nothing')).toThrow(/Missing copy key: nope.nothing/);
    expect(() => loose('common')).toThrow(/Missing copy key/);
  });

  it('createTranslator defaults to English', () => {
    expect(createTranslator()('common.back')).toBe('Back');
    expect(createTranslator('en')('common.back')).toBe('Back');
  });
});

function pluralNodes(node: unknown, path: string[] = []): [string, Record<string, string>][] {
  if (typeof node !== 'object' || node === null) return [];
  const record = node as Record<string, unknown>;
  if ('other' in record) return [[path.join('.'), record as Record<string, string>]];
  return Object.entries(record).flatMap(([k, v]) => pluralNodes(v, [...path, k]));
}

describe('counted phrases', () => {
  const plurals = [...pluralNodes(en), ...pluralNodes(staffEn), ...pluralNodes(appEn)];

  it('exist', () => {
    expect(plurals.map(([key]) => key)).toContain('cart.itemCount');
  });

  it.each(plurals)('%s has exactly the English forms and shows the count', (_key, forms) => {
    expect(Object.keys(forms).sort()).toEqual(['one', 'other']);
    expect(forms.one).toContain('{count}');
    expect(forms.other).toContain('{count}');
  });
});

describe('tPlural()', () => {
  it('picks the English form for the count and fills it in', () => {
    expect(tPlural('cart.itemCount', 1)).toBe('1 item');
    expect(tPlural('cart.itemCount', 0)).toBe('0 items');
    expect(tPlural('cart.itemCount', 3)).toBe('3 items');
    expect(tPlural('countdown.daysLeft', 1)).toBe('1 day left');
    expect(tPlural('countdown.hoursLeft', 12)).toBe('12 hours left');
  });

  it('type-checks keys', () => {
    expectTypeOf<'cart.itemCount'>().toExtend<PluralKey>();
    expectTypeOf<'cart.viewOrder'>().not.toExtend<PluralKey>();
    expect(() =>
      // @ts-expect-error plain strings are read with t(), not tPlural()
      tPlural('cart.viewOrder', 2),
    ).toThrow();
    // @ts-expect-error a phrase whose only placeholder is {count} takes no other values
    tPlural('cart.itemCount', 2, { x: 1 });
  });

  it('throws on a key that is not a counted phrase', () => {
    const loose = tPlural as (key: string, count: number) => string;
    expect(() => loose('nope.nothing', 1)).toThrow(/Missing plural copy key: nope.nothing/);
    expect(() => loose('cart.viewOrder', 1)).toThrow(/Missing plural copy key/);
    expect(() => loose('cart', 1)).toThrow(/Missing plural copy key/);
  });

  it('createPluralTranslator defaults to English', () => {
    expect(createPluralTranslator()('cart.itemCount', 2)).toBe('2 items');
    expect(createPluralTranslator('en')('cart.itemCount', 1)).toBe('1 item');
  });

  it('counts the sign-in phrases', () => {
    expect(tPlural('signIn.resendIn', 1)).toBe('You can get a new code in 1 second.');
    expect(tPlural('signIn.resendIn', 45)).toBe('You can get a new code in 45 seconds.');
    expect(tPlural('signIn.rewardsFound', 1)).toBe('Welcome back. You have 1 reward waiting.');
    expect(tPlural('signIn.rewardsFound', 3)).toBe('Welcome back. You have 3 rewards waiting.');
  });

  it('leaves the singular forms readable with t() as well', () => {
    expect(t('cart.itemCount.one', { count: 1 })).toBe('1 item');
  });
});

/**
 * Keys the React Native app reads, with the placeholders it fills. The app depends on keys and
 * placeholders only, so the wording can change freely; renaming or removing one of these, or
 * changing its placeholders, breaks the app and needs a breaking release.
 */
describe('keys the app depends on', () => {
  const strings = {
    'fields.firstName': [],
    'app.tabs.home': [],
    'app.tabs.scan': [],
    'app.tabs.rewards': [],
    'app.tabs.profile': [],
    'app.placeholder.body': [],
    'app.permissions.camera': [],
    // 0.2.0: sign-in, onboarding, the push primer and Profile.
    'signIn.phoneTitle': [],
    'signIn.phoneBody': [],
    'signIn.sendCode': [],
    'signIn.codeTitle': [],
    'signIn.codeSentTo': ['phone'],
    'signIn.changeNumber': [],
    'signIn.resend': [],
    'signIn.resendReady': [],
    'signIn.codeResent': [],
    'signIn.verify': [],
    'signIn.nameTitle': [],
    'signIn.nameBody': [],
    'signInError.invalid_phone': [],
    'signInError.invalid_code': [],
    'signInError.too_many_attempts': [],
    'signInError.sms_failed': [],
    'signInError.network': [],
    'signInError.session_expired': [],
    'signInError.unavailable': [],
    'app.onboarding.skip': [],
    'app.onboarding.getStarted': [],
    'app.onboarding.scan.title': [],
    'app.onboarding.scan.body': [],
    'app.onboarding.ask.title': [],
    'app.onboarding.ask.body': [],
    'app.onboarding.rewards.title': [],
    'app.onboarding.rewards.body': [],
    'app.pushPrimer.title': [],
    'app.pushPrimer.body': [],
    'app.pushPrimer.turnOn': [],
    'app.pushPrimer.notNow': [],
    'app.pushPrimer.blocked': [],
    'app.pushPrimer.openSettings': [],
    'app.pushPrimer.exampleReward': [],
    'app.pushPrimer.exampleBirthday': [],
    'app.notificationChannels.orders.name': [],
    'app.notificationChannels.orders.description': [],
    'app.notificationChannels.rewards.name': [],
    'app.notificationChannels.rewards.description': [],
    'app.notificationChannels.offers.name': [],
    'app.notificationChannels.offers.description': [],
    'app.profile.signIn': [],
    'app.profile.signInBody': [],
    'app.profile.signedInAs': ['phone'],
    'app.profile.signOut': [],
    'app.profile.signOutTitle': [],
    'app.profile.signOutBody': [],
    'app.profile.deleteAccount': [],
    'app.profile.language': [],
    // 0.2.9: connecting Google in Profile.
    'app.profile.google.title': [],
    'app.profile.google.connect': [],
    'app.profile.google.connectedAs': ['email'],
    'app.profile.google.disconnect': [],
    'app.profile.google.disconnectTitle': [],
    'app.profile.google.disconnectBody': [],
    'app.profile.google.connected': [],
    'app.profile.google.disconnected': [],
    'app.profile.google.alreadyUsed': [],
    'app.profile.google.failed': [],
    'app.profile.google.linkedAfterSignIn': [],
    'app.language.system': [],
    'app.language.comingSoon': [],
    'app.authGate.title': [],
    'app.authGate.body': [],
    'app.authGate.cta': [],
    // 0.2.2: scanning, entering a code, the restaurant page, the item sheet and Home.
    'app.scan.hint': [],
    'app.scan.flashlightOn': [],
    'app.scan.flashlightOff': [],
    'app.scan.enterCode': [],
    'app.scan.opening': [],
    'app.scan.notAbar': [],
    'app.scan.permissionTitle': [],
    'app.scan.allowCamera': [],
    'app.scan.deniedTitle': [],
    'app.scan.deniedBody': [],
    'app.scan.noCamera': [],
    'app.enterCode.title': [],
    'app.enterCode.hint': [],
    'app.enterCode.submit': [],
    'app.enterCode.invalid': [],
    'app.restaurant.dineIn': [],
    'app.restaurant.openUntil': ['time'],
    'app.restaurant.closedNow': [],
    'app.restaurant.opensAt': ['time'],
    'app.restaurant.opensOn': ['day', 'time'],
    'app.restaurant.table': ['table'],
    'app.restaurant.share': [],
    'app.restaurant.shareMessage': ['restaurant', 'url'],
    'app.restaurant.servedBetween': ['start', 'end'],
    'app.restaurant.notServedNow': [],
    'app.restaurant.soldOut': [],
    'app.restaurant.unavailable': [],
    'app.restaurant.priceFrom': ['price'],
    'app.restaurant.noResults': ['query'],
    'app.restaurant.noResultsHint': [],
    'app.restaurant.menuEmpty': [],
    'app.restaurant.loadError': [],
    'app.restaurant.savedMenu': [],
    'app.restaurant.notFoundTitle': [],
    'app.restaurant.notFoundBody': [],
    'app.restaurant.paused': ['restaurant'],
    'app.restaurant.orderElsewhere': [],
    'app.restaurant.addedToOrder': [],
    'app.restaurant.cartOtherRestaurantTitle': [],
    'app.restaurant.cartOtherRestaurantBody': ['restaurant'],
    'app.restaurant.cartOtherRestaurantConfirm': [],
    'app.item.addToOrder': ['price'],
    'app.item.required': [],
    'app.item.chooseOne': [],
    'app.item.chooseRange': ['min', 'max'],
    'app.item.calories': ['count'],
    'app.item.optionPrice': ['price'],
    'app.item.optionUnavailable': [],
    'app.item.variantsTitle': [],
    'app.home.greetingMorning': [],
    'app.home.greetingAfternoon': [],
    'app.home.greetingEvening': [],
    'app.home.hiName': ['name'],
    'app.home.myRestaurants': [],
    'app.home.visitAgain': [],
    'app.home.lastVisit': ['date'],
    'app.home.emptyTitle': [],
    'app.home.emptyBody': [],
    'app.home.scanCta': [],
    'app.home.nearbyTitle': [],
    'app.home.nearbyBody': [],
    'app.home.loadError': [],
    // 0.2.3: the app version and update prompts.
    'app.profile.appVersion': ['version'],
    'app.update.check': [],
    'app.update.checking': [],
    'app.update.upToDate': [],
    'app.update.downloading': [],
    'app.update.failed': [],
    'app.update.readyTitle': [],
    'app.update.readyBody': [],
    'app.update.restart': [],
    'app.update.later': [],
    'app.update.installTitle': ['version'],
    'app.update.installBody': [],
    'app.update.install': [],
    'app.update.requiredTitle': [],
    'app.update.requiredBody': [],
  } as const satisfies Partial<Record<CopyKey, readonly string[]>>;

  const counted = {
    'signIn.resendIn': [],
    'signIn.rewardsFound': [],
    'app.item.chooseUpTo': [],
    'app.item.chooseAtLeast': [],
    'app.item.includedFree': [],
    'app.home.visits': [],
  } as const satisfies Partial<Record<PluralKey, readonly string[]>>;

  const byKey = new Map(all);
  const placeholdersIn = (text: string | undefined) =>
    [...(text ?? '').matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();

  it.each(Object.entries(strings))('%s exists with its placeholders', (key, vars) => {
    expect(byKey.has(key)).toBe(true);
    expect(placeholdersIn(byKey.get(key))).toEqual([...vars].sort());
  });

  it.each(Object.entries(counted))('%s is counted, with its placeholders', (key, vars) => {
    for (const form of ['one', 'other']) {
      expect(byKey.has(`${key}.${form}`)).toBe(true);
      expect(placeholdersIn(byKey.get(`${key}.${form}`))).toEqual(['count', ...vars].sort());
    }
  });

  it('fills the phone number in', () => {
    expect(t('signIn.codeSentTo', { phone: 'PHONE' })).toBe('We sent it to PHONE.');
    expect(t('app.profile.signedInAs', { phone: 'PHONE' })).toBe("You're signed in as PHONE.");
  });
});

describe('formatCopy', () => {
  it('leaves unknown placeholders in place', () => {
    expect(formatCopy('Hi {name}, {other}', { name: 'Mary' })).toBe('Hi Mary, {other}');
    expect(formatCopy('No vars')).toBe('No vars');
    expect(formatCopy('{count} days', { count: 0 })).toBe('0 days');
  });

  it('puts a comma in a count from a thousand up, and in no other number', () => {
    const points = (count: number) => formatCopy('{count} points', { count });
    expect([999, 1000, 12_800, 1_234_567].map(points)).toEqual([
      '999 points',
      '1,000 points',
      '12,800 points',
      '1,234,567 points',
    ]);
    expect(formatCopy('in {year}', { year: 2026 })).toBe('in 2026');
  });
});

describe('CopyShape', () => {
  it('lets another locale reuse the structure with different words', () => {
    expectTypeOf(en).toExtend<CopyShape>();
  });
});

describe('staff copy', () => {
  it('stays out of the diner copy module, which every diner page downloads', () => {
    expect(Object.keys(dinerCopy)).not.toContain('staffEn');
    expect(Object.keys(dinerCopy)).not.toContain('tStaff');
  });

  it('keeps its sections apart from en, so a key never means two things', () => {
    for (const section of Object.keys(staffEn)) {
      expect(Object.keys(en), section).not.toContain(section);
    }
  });

  it('looks up keys and fills placeholders with tStaff()', () => {
    expect(tStaff('ordersScreen.soundOn')).toBe('Sound on');
    expect(tStaff('ordersScreen.title', { restaurant: 'Bella Casa' })).toBe('Bella Casa · Orders');
  });

  it('counts with tStaffPlural()', () => {
    expect(tStaffPlural('ordersScreen.age.minutes', 3)).toBe('3 min');
  });

  it('type-checks keys and placeholders', () => {
    expectTypeOf<'ordersScreen.soundOn'>().toExtend<StaffCopyKey>();
    expectTypeOf<'ordersScreen.soundOn'>().not.toExtend<CopyKey>();
    expectTypeOf<'ordersScreen.age.minutes'>().toExtend<StaffPluralKey>();
    // @ts-expect-error a missing placeholder value is a type error
    tStaff('ordersScreen.title');
    // @ts-expect-error diner copy is read with t(), so tStaff() refuses it at compile time
    expect(() => tStaff('common.close')).toThrow(/Missing staff copy key/);
  });

  it('throws on a missing key', () => {
    // Bypass the types on purpose: keys can arrive as plain strings at runtime.
    const loose = tStaff as (key: string) => string;
    expect(() => loose('ordersScreen.nope')).toThrow(/Missing staff copy key: ordersScreen.nope/);
  });
});

describe('legal copy', () => {
  it('stays out of the diner copy module, which every diner page downloads', () => {
    expect(Object.keys(dinerCopy)).not.toContain('legalEn');
    expect(Object.keys(en)).not.toContain('privacy');
    expect(Object.keys(en)).not.toContain('terms');
  });

  it('looks up keys and fills placeholders with tLegal()', () => {
    expect(tLegal('privacy.title')).toBe('Privacy notice');
    expect(
      tLegal('terms.contactBody', {
        contactEmail: 'hello@example.com',
        mailingAddress: '100 Example Street',
      }),
    ).toMatch(/hello@example\.com or write to us at 100 Example Street/);
  });

  it('type-checks keys, and throws on a missing one', () => {
    expectTypeOf<'privacy.title'>().toExtend<LegalCopyKey>();
    expectTypeOf<'privacy.title'>().not.toExtend<CopyKey>();
    // @ts-expect-error a missing placeholder value is a type error
    tLegal('terms.contactBody');
    const loose = tLegal as (key: string) => string;
    expect(() => loose('privacy.nope')).toThrow(/Missing legal copy key: privacy.nope/);
  });
});

describe('the words about what an order gives', () => {
  it('stay out of the diner copy module, which every diner page downloads', () => {
    expect(Object.keys(dinerCopy)).not.toContain('orderPerksEn');
  });

  it('looks up keys with tOrderPerks() and tOrderPerksPlural(), and throws on a missing one', () => {
    expect(tOrderPerks('getGift')).toBe('Get my gift');
    expect(tOrderPerksPlural('points.given.title', 1, { points: '1' })).toBe('You got 1 point');
    expect(tOrderPerksPlural('points.given.title', 1245, { points: '1,245' })).toBe(
      'You got 1,245 points',
    );
    expect(tOrderPerksPlural('gift.validFor', 14)).toBe('Good for 14 days');
    expectTypeOf<'points.coming.body'>().toExtend<OrderPerksCopyKey>();
    expectTypeOf<'points.coming.title'>().toExtend<OrderPerksPluralKey>();
    expectTypeOf<'points.coming.body'>().not.toExtend<CopyKey>();
    // @ts-expect-error a missing placeholder value is a type error
    tOrderPerksPlural('points.given.title', 1);
    const loose = tOrderPerks as (key: string) => string;
    expect(() => loose('nope')).toThrow(/Missing order perks copy key: nope/);
    const loosePlural = tOrderPerksPlural as (key: string, count: number) => string;
    expect(() => loosePlural('nope', 2)).toThrow(/Missing order perks plural copy key: nope/);
  });
});

describe('the words about deleting an account', () => {
  it('stay out of the diner copy module, which every diner page downloads', () => {
    expect(Object.keys(dinerCopy)).not.toContain('accountDeletionEn');
  });

  it('say why it has to wait, for every reason the database gives', () => {
    for (const reason of ACCOUNT_DELETION_BLOCKS) {
      expect(accountDeletionEn.blocked).toHaveProperty(`${reason}.title`);
      expect(accountDeletionEn.blocked).toHaveProperty(`${reason}.body`);
    }
  });

  it('looks up keys, and throws on a missing one', () => {
    expect(tAccountDeletion('confirm.keep')).toBe('Keep my account');
    expect(tAccountDeletion('blocked.restaurant.body', { email: 'hello@example.com' })).toMatch(
      /write to us at hello@example\.com\.$/,
    );
    expect(tAccountDeletionPlural('confirm.rewards', 1)).toBe("1 reward you haven't used");
    expect(tAccountDeletionPlural('confirm.points', 3)).toBe('Your points at 3 restaurants');
    expectTypeOf<'confirm.points'>().toExtend<AccountDeletionPluralKey>();
    // @ts-expect-error a missing placeholder value is a type error
    tAccountDeletion('blocked.restaurant.body');
    const loose = tAccountDeletion as (key: string) => string;
    expect(() => loose('nope')).toThrow(/Missing account deletion copy key: nope/);
    const loosePlural = tAccountDeletionPlural as (key: string, count: number) => string;
    expect(() => loosePlural('nope', 2)).toThrow(/Missing account deletion plural copy key: nope/);
  });
});

describe('opening-soon copy', () => {
  it('stays out of the diner copy module, which every diner page downloads', () => {
    expect(Object.keys(dinerCopy)).not.toContain('launchEn');
    expect(Object.keys(en)).not.toContain('launch');
  });

  it('looks up keys with tLaunch(), and throws on a missing one', () => {
    expect(tLaunch('gift.ticket.title')).toBe('Free tiramisu');
    expectTypeOf<'gift.title'>().toExtend<LaunchCopyKey>();
    expectTypeOf<'gift.title'>().not.toExtend<CopyKey>();
    const loose = tLaunch as (key: string) => string;
    expect(() => loose('nope')).toThrow(/Missing launch copy key: nope/);
  });
});

describe('notification copy', () => {
  it('stays out of the diner copy module, which every diner page downloads', () => {
    expect(Object.keys(dinerCopy)).not.toContain('pushEn');
  });

  it('says the same about a ready order as the app does on its full screen', () => {
    expect(appEn.orderReady.title).toBe(pushEn.order.ready.title);
    expect(appEn.orderReady.body).toBe(pushEn.order.ready.body);
  });
});

describe('app copy', () => {
  it('stays out of the diner copy module, which every diner page downloads', () => {
    expect(Object.keys(dinerCopy)).not.toContain('appEn');
    expect(Object.keys(dinerCopy)).not.toContain('tApp');
  });

  it('keeps its sections apart from en and staffEn, so a key never means two things', () => {
    for (const section of Object.keys(appEn)) {
      expect(Object.keys(en), section).not.toContain(section);
      expect(Object.keys(staffEn), section).not.toContain(section);
    }
  });

  it('looks up keys and fills placeholders with tApp()', () => {
    expect(tApp('account.title')).toBe('Your account');
    expect(tApp('account.google.connected', { email: 'nora@example.test' })).toBe(
      'Connected as nora@example.test',
    );
    expect(tApp('scan.recent.open', { restaurant: 'Bella Casa' })).toBe('Open Bella Casa');
    expect(tApp('orderedBefore.title')).toBe('Ordered before');
    expect(tAppPlural('accountCode.earned', 1280, { restaurant: 'Bella Casa' })).toBe(
      '1,280 points from Bella Casa',
    );
    expect(tAppPlural('points.toGoFor', 1, { reward: 'Free tiramisu' })).toBe(
      '1 point to go for Free tiramisu',
    );
  });

  it('type-checks keys and placeholders', () => {
    expectTypeOf<'account.title'>().toExtend<AppCopyKey>();
    expectTypeOf<'account.title'>().not.toExtend<CopyKey>();
    // @ts-expect-error a missing placeholder value is a type error
    expect(() => tApp('account.email.pending')).not.toThrow();
    // @ts-expect-error diner copy is read with t(), so tApp() refuses it at compile time
    expect(() => tApp('common.close')).toThrow(/Missing app copy key/);
  });
});
