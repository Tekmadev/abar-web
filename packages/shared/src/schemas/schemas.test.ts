import { describe, expect, it } from 'vitest';

import { Constants } from '../db';
import { PAGE_COLOR_KEYS } from '../tokens/page';
import { demoThemes, THEME_COLOR_KEYS } from '../tokens/themes';
import {
  ACCOUNT_DELETION_BLOCKS,
  AccountDeletion,
  ACTIVE_ORDER_STATUSES,
  APP_PLATFORMS,
  APP_VARIANTS,
  AppRelease,
  AutomationConfigs,
  Birthday,
  ClaimOrderPerksInput,
  ClaimOrderPerksResult,
  ClaimPointsRewardInput,
  ClaimPointsRewardResult,
  CLIENT_CONSENT_SOURCES,
  CONSENT_CHANNELS,
  DeleteAccountResult,
  EnsureGuestInput,
  HexColor,
  LatestAppReleaseInput,
  LEGAL_ACCEPTANCE_SOURCES,
  MenuItemExtras,
  ModifierSnapshot,
  MyAccount,
  MyOrders,
  MyPoints,
  MyRecentRestaurant,
  MyRestaurant,
  MyReward,
  OfferInput,
  OpeningHours,
  optionalText,
  OrderBroadcast,
  ORDERED_BEFORE_CANDIDATES,
  OrderedBefore,
  OrderLineRecord,
  OrderPerks,
  orderTopic,
  PageTheme,
  parseAutomationConfig,
  PhoneCodeRequestInput,
  PhoneCodeVerifyInput,
  PlacedOrder,
  PlaceOrderInput,
  PlaceOrderResult,
  PointsRewardInput,
  PublishedMenu,
  PUSH_PLATFORMS,
  RedeemMergeTicketInput,
  RedeemMergeTicketResult,
  RedeemRewardInput,
  RegisterPushTokenInput,
  ResolvedQrCode,
  RestaurantAppearance,
  restaurantOrdersTopic,
  RestaurantProfile,
  RestaurantSettings,
  RestaurantTheme,
  RewardRules,
  RobotCheckMessage,
  SaveMyEmailInput,
  SignUpDetailsInput,
  SubmitRatingInput,
  text,
  ThemeColorsSchema,
  TimeOfDay,
  UnregisterPushTokenInput,
  UpdateConsentInput,
  UpdateGuestProfileInput,
  UpdateOrderStatusInput,
} from '.';
import fixture from './fixtures/seed-public-api.json';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

describe('the public API output for the demo restaurants', () => {
  const slugs = ['bella-casa', 'verde-kitchen', 'harbour', 'noir', 'petal'] as const;

  it.each(slugs)('%s profile parses', (slug) => {
    const profile = RestaurantProfile.parse(fixture.profiles[slug]);
    expect(profile.slug).toBe(slug);
    expect(profile.theme).not.toBeNull();
  });

  it("only Noir has page colors, the demo theme's dark page", () => {
    for (const slug of slugs) {
      const profile = RestaurantProfile.parse(fixture.profiles[slug]);
      expect(profile.page_theme, slug).toEqual(slug === 'noir' ? demoThemes.noir.page : null);
    }
  });

  it.each(slugs)('%s menu parses', (slug) => {
    const menu = PublishedMenu.parse(fixture.menus[slug]);
    expect(menu.menus.length).toBeGreaterThan(0);
  });

  it('Bella Casa has a welcome offer and a full menu', () => {
    const profile = RestaurantProfile.parse(fixture.profiles['bella-casa']);
    expect(profile.welcome_offer?.min_spend_cents).toBe(2000);
    const menu = PublishedMenu.parse(fixture.menus['bella-casa']);
    const items = menu.menus.flatMap((m) => m.sections.flatMap((s) => s.items));
    expect(items.length).toBeGreaterThanOrEqual(25);
    expect(items.some((item) => item.variants.length > 0)).toBe(true);
    expect(items.some((item) => item.modifier_groups.length > 0)).toBe(true);
    expect(items.some((item) => item.allergens_unconfirmed)).toBe(true);
    expect(menu.menus[0]?.sections.some((s) => s.availability !== null)).toBe(true);
  });

  it('says whether guests may ask about the menu, and off when the database does not say', () => {
    const { menu_chat, ...before } = fixture.profiles.petal;
    expect([menu_chat, RestaurantProfile.parse(fixture.profiles.petal).menu_chat]).toEqual([
      true,
      true,
    ]);
    expect(RestaurantProfile.parse(before).menu_chat).toBe(false);
  });

  it('Harbour takes orders on its own site', () => {
    const profile = RestaurantProfile.parse(fixture.profiles.harbour);
    expect(profile.ordering_mode).toBe('loyalty_only');
    expect(profile.external_order_url).toMatch(/^https:\/\//);
  });
});

describe('scanning and Home', () => {
  it('reads what resolve_qr_code returns for a table and for the counter', () => {
    const table = ResolvedQrCode.parse({
      restaurant_slug: 'bella-casa',
      restaurant_name: 'Bella Casa',
      table_id: id(1),
      table_label: '12',
      kind: 'table',
    });
    expect(table.table_label).toBe('12');
    const counter = ResolvedQrCode.parse({
      restaurant_slug: 'bella-casa',
      restaurant_name: 'Bella Casa',
      table_id: null,
      table_label: null,
      kind: 'counter',
    });
    expect(counter.table_id).toBeNull();
    expect(() => ResolvedQrCode.parse({ ...counter, kind: 'menu' })).toThrow();
  });

  it('reads a row of get_my_restaurants', () => {
    const row = MyRestaurant.parse({
      slug: 'verde-kitchen',
      name: 'Verde Kitchen',
      logo_path: null,
      theme: fixture.profiles['verde-kitchen'].theme,
      status: 'live',
      visit_count: 3,
      last_visit_at: '2026-12-11T15:20:00.123456+00:00',
      points_balance: 0,
    });
    expect(row.visit_count).toBe(3);
    expect(row.page_theme).toBeNull();
    expect(() => MyRestaurant.parse({ ...row, visit_count: -1 })).toThrow();
    const noir = MyRestaurant.parse({ ...row, page_theme: demoThemes.noir.page });
    expect(noir.page_theme?.scheme).toBe('dark');
  });

  it('reads a row of get_my_recent_restaurants', () => {
    const row = MyRecentRestaurant.parse({
      slug: 'verde-kitchen',
      name: 'Verde Kitchen',
      logo_path: null,
      theme: fixture.profiles['verde-kitchen'].theme,
      page_theme: null,
      status: 'paused',
      last_opened_at: '2026-12-16T21:05:00.123456+00:00',
    });
    expect(row.status).toBe('paused');
    expect(() => MyRecentRestaurant.parse({ ...row, last_opened_at: null })).toThrow();
    expect(() => MyRecentRestaurant.parse({ ...row, slug: 'Not A Slug' })).toThrow();
  });
});

describe('app releases', () => {
  const release = {
    version: '0.4.0',
    build_number: 5,
    install_url: 'https://example.com/builds/5',
    min_supported_build: 4,
    released_at: '2026-12-14T15:00:00+00:00',
  };

  it('reads what get_latest_app_release returns', () => {
    expect(AppRelease.parse(release).build_number).toBe(5);
    expect(
      AppRelease.parse({ ...release, min_supported_build: null }).min_supported_build,
    ).toBeNull();
  });

  it('refuses what the database refuses', () => {
    expect(() => AppRelease.parse({ ...release, install_url: 'http://example.com/5' })).toThrow();
    expect(() => AppRelease.parse({ ...release, version: 'v0.4' })).toThrow();
    expect(() => AppRelease.parse({ ...release, build_number: 0 })).toThrow();
    expect(() => AppRelease.parse({ ...release, min_supported_build: 6 })).toThrow();
  });

  it('takes a variant and a platform', () => {
    expect(LatestAppReleaseInput.parse({ p_variant: 'preview', p_platform: 'android' })).toEqual({
      p_variant: 'preview',
      p_platform: 'android',
    });
    expect(() =>
      LatestAppReleaseInput.parse({ p_variant: 'staging', p_platform: 'android' }),
    ).toThrow();
    expect(APP_VARIANTS).toContain('production');
    expect(APP_PLATFORMS).toEqual(['android', 'ios']);
  });
});

describe('RestaurantTheme', () => {
  it('its color keys match the tokens', () => {
    expect(Object.keys(ThemeColorsSchema.shape)).toEqual([...THEME_COLOR_KEYS]);
  });

  it('accepts every demo theme', () => {
    for (const theme of Object.values(demoThemes)) {
      expect(
        RestaurantTheme.safeParse({ colors: theme.colors, source: 'owner_pick' }).success,
      ).toBe(true);
    }
  });

  it('rejects text that would be hard to read, naming the color', () => {
    const colors = {
      ...demoThemes['bella-casa'].colors,
      onPrimary: '#B0B0B0',
      onHeader: '#A0A0A0',
      primarySoft: '#555555',
    };
    const result = RestaurantTheme.safeParse({ colors, source: 'logo_ai' });
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path.join('.'))).toEqual([
      'colors.onPrimary',
      'colors.onHeader',
      'colors.primarySoft',
    ]);
  });

  it('rejects unknown keys and short hex', () => {
    expect(
      RestaurantTheme.safeParse({ colors: demoThemes.verde.colors, source: 'x' }).success,
    ).toBe(false);
    expect(HexColor.safeParse('#FFF').success).toBe(false);
    expect(HexColor.safeParse('#GGGGGG').success).toBe(false);
  });
});

describe('PageTheme', () => {
  const page = demoThemes.noir.page;
  if (!page) throw new Error('The Noir demo theme has a page');

  it('its color keys match the tokens', () => {
    expect(Object.keys(PageTheme.shape)).toEqual(['scheme', ...PAGE_COLOR_KEYS]);
  });

  it('accepts the demo dark page', () => {
    expect(PageTheme.parse(page)).toEqual(page);
  });

  it('rejects text that would be hard to read, naming the page color to change', () => {
    const result = PageTheme.safeParse({ ...page, muted: '#5A534B', primarySoft: '#8A7A50' });
    expect(result.success).toBe(false);
    const paths = new Set(result.error?.issues.map((issue) => issue.path.join('.')));
    expect(paths).toEqual(new Set(['muted', 'ink']));
  });

  it('rejects a dark page that says it is light', () => {
    expect(PageTheme.safeParse({ ...page, scheme: 'light' }).success).toBe(false);
  });

  it('rejects unknown keys, a missing color and short hex', () => {
    expect(PageTheme.safeParse({ ...page, header: '#000000' }).success).toBe(false);
    const { line: _line, ...withoutLine } = page;
    expect(PageTheme.safeParse(withoutLine).success).toBe(false);
    expect(PageTheme.safeParse({ ...page, bg: '#111' }).success).toBe(false);
  });

  it('reads as null on a profile when the app cannot read it, instead of hiding the restaurant', () => {
    const profile = { ...fixture.profiles.noir, page_theme: { ...page, scheme: 'sepia' } };
    expect(RestaurantProfile.parse(profile).page_theme).toBeNull();
    const { page_theme: _pageTheme, ...withoutPage } = fixture.profiles.noir;
    expect(RestaurantProfile.parse(withoutPage).page_theme).toBeNull();
  });
});

describe('RestaurantAppearance', () => {
  const page = demoThemes.noir.page;
  const theme = { colors: demoThemes.noir.colors, source: 'owner_pick' } as const;

  it('accepts a theme with its page, and either one alone', () => {
    expect(RestaurantAppearance.safeParse({ theme, page_theme: page }).success).toBe(true);
    expect(RestaurantAppearance.safeParse({ theme, page_theme: null }).success).toBe(true);
    expect(RestaurantAppearance.safeParse({ theme: null, page_theme: page }).success).toBe(true);
  });

  it('rejects a primary that disappears into the page', () => {
    const dim = { ...theme, colors: { ...theme.colors, primary: '#3A2A1A', onPrimary: '#FFFFFF' } };
    const result = RestaurantAppearance.safeParse({ theme: dim, page_theme: page });
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path.join('.'))).toEqual([
      'page_theme.bg',
      'page_theme.surface',
    ]);
  });
});

describe('OpeningHours', () => {
  it('accepts periods past midnight and split days', () => {
    expect(
      OpeningHours.safeParse([
        { day: 5, open: '17:00', close: '01:00' },
        { day: 1, open: '11:00', close: '14:00' },
        { day: 1, open: '17:00', close: '22:00' },
      ]).success,
    ).toBe(true);
  });

  it('rejects equal times, bad days and more than three periods a day', () => {
    expect(OpeningHours.safeParse([{ day: 1, open: '10:00', close: '10:00' }]).success).toBe(false);
    expect(OpeningHours.safeParse([{ day: 7, open: '10:00', close: '11:00' }]).success).toBe(false);
    const four = [8, 10, 12, 14].map((hour) => ({
      day: 2,
      open: `${String(hour).padStart(2, '0')}:00`,
      close: `${String(hour + 1).padStart(2, '0')}:00`,
    }));
    expect(OpeningHours.safeParse(four).success).toBe(false);
  });
});

it('TimeOfDay accepts HH:MM and HH:MM:SS only', () => {
  expect(TimeOfDay.safeParse('09:30').success).toBe(true);
  expect(TimeOfDay.safeParse('23:59:59').success).toBe(true);
  expect(TimeOfDay.safeParse('24:00').success).toBe(false);
  expect(TimeOfDay.safeParse('9:30').success).toBe(false);
});

it('RestaurantSettings is strict', () => {
  expect(RestaurantSettings.parse({})).toEqual({});
  expect(
    RestaurantSettings.safeParse({
      quietHours: { start: '21:00', end: '09:00' },
      centsPerPoint: 10,
    }).success,
  ).toBe(true);
  expect(RestaurantSettings.safeParse({ smsProviderKey: 'x' }).success).toBe(false);
});

describe('MenuItemExtras', () => {
  it('drops blank text and keeps the known keys', () => {
    expect(MenuItemExtras.parse({ pairing: '  ', portion: 'Serves two' })).toEqual({
      portion: 'Serves two',
    });
  });

  it('rejects unknown keys', () => {
    expect(MenuItemExtras.safeParse({ wine: 'Chianti' }).success).toBe(false);
  });
});

describe('automation configs', () => {
  it('fill in defaults', () => {
    expect(parseAutomationConfig('expiry_reminder', {})).toEqual({ daysBefore: 7 });
    expect(parseAutomationConfig('winback', {})).toEqual({ daysSinceVisit: 30 });
    expect(parseAutomationConfig('rating_request', {})).toEqual({ delayMinutes: 75 });
    expect(parseAutomationConfig('birthday', { offerId: id(1) })).toEqual({
      daysBefore: 7,
      offerId: id(1),
    });
  });

  it('accept {} for every kind and reject unknown keys', () => {
    for (const schema of Object.values(AutomationConfigs)) {
      expect(schema.safeParse({}).success).toBe(true);
      expect(schema.safeParse({ extra: 1 }).success).toBe(false);
    }
  });

  it('reject out-of-range values', () => {
    expect(() => parseAutomationConfig('rating_request', { delayMinutes: 5 })).toThrow();
  });
});

it('RewardRules and snapshots are strict', () => {
  const rules = {
    kind: 'welcome',
    minSpendCents: 2000,
    dineInOnly: true,
    validDays: null,
    validTime: null,
    expiryDays: 14,
  };
  expect(RewardRules.parse(rules)).toEqual(rules);
  expect(
    RewardRules.safeParse({ ...rules, validTime: { start: '10:00', end: '10:00' } }).success,
  ).toBe(false);
  expect(RewardRules.safeParse({ ...rules, validDays: [1, 1] }).success).toBe(false);
  expect(
    ModifierSnapshot.safeParse({
      group_id: id(1),
      group: 'Milk',
      option_id: id(2),
      name: 'Oat milk',
      price_delta_cents: 75,
      free: false,
    }).success,
  ).toBe(true);
  expect(
    OrderLineRecord.safeParse({
      item_id: id(3),
      name_snapshot: 'Cappuccino',
      variant_snapshot: null,
      modifiers_snapshot: [],
      quantity: 100,
      unit_price_cents: 500,
      line_total_cents: 50000,
      notes: null,
    }).success,
  ).toBe(false);
});

describe('inputs', () => {
  const line = { itemId: id(1), variantId: null, optionIds: [id(2)], quantity: 2 };

  it('PlaceOrderInput accepts a cart and trims notes', () => {
    const order = PlaceOrderInput.parse({
      restaurantSlug: 'bella-casa',
      tableId: id(9),
      channel: 'web',
      lines: [{ ...line, notes: '  no basil  ' }],
      notes: '   ',
      idempotencyKey: id(10),
    });
    expect(order.lines[0]?.notes).toBe('no basil');
    expect(order.notes).toBeUndefined();
  });

  it('PlaceOrderInput takes a typed table number, trimmed, and drops a blank one', () => {
    const base = {
      restaurantSlug: 'bella-casa',
      tableId: null,
      channel: 'web',
      lines: [line],
      idempotencyKey: id(10),
    };
    expect(PlaceOrderInput.parse({ ...base, tableLabel: ' 12 ' }).tableLabel).toBe('12');
    expect(PlaceOrderInput.parse({ ...base, tableLabel: '  ' }).tableLabel).toBeUndefined();
    expect(PlaceOrderInput.safeParse({ ...base, tableLabel: 'x'.repeat(31) }).success).toBe(false);
  });

  it('PlaceOrderInput rejects prices, repeats and bad quantities', () => {
    const base = {
      restaurantSlug: 'bella-casa',
      tableId: null,
      channel: 'app',
      idempotencyKey: id(10),
    };
    expect(PlaceOrderInput.safeParse({ ...base, lines: [] }).success).toBe(false);
    expect(
      PlaceOrderInput.safeParse({ ...base, lines: [{ ...line, unitPriceCents: 1 }] }).success,
    ).toBe(false);
    expect(
      PlaceOrderInput.safeParse({ ...base, lines: [{ ...line, optionIds: [id(2), id(2)] }] })
        .success,
    ).toBe(false);
    expect(PlaceOrderInput.safeParse({ ...base, lines: [{ ...line, quantity: 0 }] }).success).toBe(
      false,
    );
  });

  it('UpdateOrderStatusInput only takes a reason when cancelling', () => {
    expect(
      UpdateOrderStatusInput.safeParse({
        orderId: id(1),
        status: 'cancelled',
        cancelReason: 'Closed',
      }).success,
    ).toBe(true);
    expect(
      UpdateOrderStatusInput.safeParse({ orderId: id(1), status: 'ready', cancelReason: 'x' })
        .success,
    ).toBe(false);
    expect(UpdateOrderStatusInput.safeParse({ orderId: id(1), status: 'new' }).success).toBe(false);
  });

  it('ClaimOrderPerksInput names the order, the offers box and the code that was scanned', () => {
    const claim = { orderId: id(4), promoConsent: false, qrCode: 'BCASA234' };
    expect(ClaimOrderPerksInput.parse(claim)).toEqual(claim);
    expect(ClaimOrderPerksInput.safeParse({ ...claim, qrCode: null }).success).toBe(true);
    expect(ClaimOrderPerksInput.safeParse({ ...claim, promoConsent: 'yes' }).success).toBe(false);
    expect(ClaimOrderPerksInput.safeParse({ ...claim, orderId: 'A12' }).success).toBe(false);
    expect(ClaimOrderPerksInput.safeParse({ ...claim, phone: '+14165550100' }).success).toBe(false);
  });

  it('phone code inputs take a +1 number and the texted digits', () => {
    expect(PhoneCodeRequestInput.safeParse({ phone: '+14165550100' }).success).toBe(true);
    expect(PhoneCodeRequestInput.safeParse({ phone: '+4402079460000' }).success).toBe(false);
    expect(PhoneCodeRequestInput.safeParse({ phone: '4165550100' }).success).toBe(false);
    expect(PhoneCodeRequestInput.safeParse({ phone: '+1416555010' }).success).toBe(false);
    const verify = { phone: '+14165550100', code: '123456' };
    expect(PhoneCodeVerifyInput.safeParse(verify).success).toBe(true);
    expect(PhoneCodeVerifyInput.safeParse({ ...verify, code: '12345' }).success).toBe(false);
    expect(PhoneCodeVerifyInput.safeParse({ ...verify, code: '12345a' }).success).toBe(false);
  });

  it('SignUpDetailsInput needs a name and the terms box; email and birthday are optional', () => {
    const details = {
      firstName: ' Priya ',
      email: 'priya@example.test',
      birthday: null,
      acceptTerms: true,
    };
    expect(SignUpDetailsInput.parse(details).firstName).toBe('Priya');
    expect(SignUpDetailsInput.parse({ ...details, email: null }).email).toBeNull();
    expect(SignUpDetailsInput.safeParse({ ...details, email: '' }).success).toBe(false);
    expect(SignUpDetailsInput.safeParse({ ...details, email: 'priya' }).success).toBe(false);
    expect(SignUpDetailsInput.safeParse({ ...details, acceptTerms: false }).success).toBe(false);
    expect(SignUpDetailsInput.safeParse({ ...details, firstName: '  ' }).success).toBe(false);
    expect(
      SignUpDetailsInput.safeParse({ ...details, birthday: { month: 2, day: 29 } }).success,
    ).toBe(true);
    expect(
      SignUpDetailsInput.safeParse({ ...details, birthday: { month: 4, day: 31 } }).success,
    ).toBe(false);
    expect(
      SignUpDetailsInput.safeParse({ ...details, birthday: { month: 4, day: 3, year: 1990 } })
        .success,
    ).toBe(false);
    expect(LEGAL_ACCEPTANCE_SOURCES).toEqual(['web_sign_up', 'app_sign_up']);
  });

  it('SaveMyEmailInput needs an email address', () => {
    expect(SaveMyEmailInput.safeParse({ email: 'priya@example.test' }).success).toBe(true);
    for (const email of ['', 'priya', `${'p'.repeat(250)}@example.test`, null]) {
      expect(SaveMyEmailInput.safeParse({ email }).success).toBe(false);
    }
  });

  it('MyReward reads a row of get_my_rewards', () => {
    const row = {
      id: id(1),
      code: 'K7M3QP',
      status: 'active',
      issued_at: '2026-12-15T12:00:00+00:00',
      expires_at: '2026-12-29T12:00:00+00:00',
      redeemed_at: null,
      rules_snapshot: {
        kind: 'welcome',
        minSpendCents: 2000,
        dineInOnly: true,
        validDays: null,
        validTime: null,
        expiryDays: 14,
      },
      title: 'Welcome to Bella Casa',
      reward_description: 'A free tiramisu',
      restaurant_slug: 'bella-casa',
      restaurant_name: 'Bella Casa',
      logo_path: null,
      theme: null,
      page_theme: null,
      first_name: 'Priya',
    };
    expect(MyReward.parse(row).code).toBe('K7M3QP');
    expect(MyReward.safeParse({ ...row, code: 'K7M-3QP' }).success).toBe(false);
    expect(MyReward.safeParse({ ...row, rules_snapshot: {} }).success).toBe(false);
  });

  it("MyReward reads the restaurant's currency and time zone, and rows from before them", () => {
    const row = {
      id: id(2),
      code: 'K7M3QR',
      status: 'active',
      issued_at: '2026-12-15T12:00:00+00:00',
      expires_at: '2026-12-29T12:00:00+00:00',
      redeemed_at: null,
      rules_snapshot: {
        kind: 'welcome',
        minSpendCents: null,
        dineInOnly: false,
        validDays: null,
        validTime: null,
        expiryDays: 14,
      },
      title: 'Welcome to Bella Casa',
      reward_description: 'A free tiramisu',
      restaurant_slug: 'bella-casa',
      restaurant_name: 'Bella Casa',
      logo_path: null,
      theme: null,
      page_theme: null,
      first_name: 'Priya',
    };
    const withPlace = MyReward.parse({ ...row, currency: 'CAD', timezone: 'America/Toronto' });
    expect([withPlace.currency, withPlace.timezone]).toEqual(['CAD', 'America/Toronto']);
    expect(MyReward.parse(row).currency).toBeUndefined();
    expect(MyReward.safeParse({ ...row, currency: 'cad' }).success).toBe(false);
    // Bought with points, a gift, and a database from before there were any.
    expect(MyReward.parse({ ...row, points_spent: 1000 }).points_spent).toBe(1000);
    expect(MyReward.parse({ ...row, points_spent: null }).points_spent).toBeNull();
    expect(MyReward.parse(row).points_spent).toBeUndefined();
    const nextVisit = '2026-12-16T05:00:00+00:00';
    expect(MyReward.parse({ ...row, starts_at: nextVisit }).starts_at).toBe(nextVisit);
    expect(MyReward.parse({ ...row, starts_at: null }).starts_at).toBeNull();
    expect(MyReward.parse(row).starts_at).toBeUndefined();
  });

  it('OrderPerks and ClaimOrderPerksResult read what an order gives', () => {
    const points = {
      state: 'offered',
      points: 245,
      points_balance: 0,
      reward: { title: 'Free coffee', points_price: 500 },
    };
    const gift = {
      state: 'offered',
      title: 'Welcome to Bella Casa',
      reward_description: 'A free tiramisu',
      reward_id: null,
    };
    const perks = { needs: 'sign_up', gift, points };
    expect(OrderPerks.parse(perks)).toEqual(perks);
    expect(OrderPerks.parse({ needs: null, gift: null, points: null }).needs).toBeNull();
    const given = { ...gift, state: 'given', reward_id: id(3) };
    expect(OrderPerks.parse({ ...perks, gift: given }).gift?.reward_id).toBe(id(3));
    const billed = { ...points, state: 'billed', points: 0, reward: null };
    expect(OrderPerks.parse({ ...perks, points: billed }).points?.points).toBe(0);
    for (const wrong of [
      { ...perks, needs: 'phone' },
      { ...perks, gift: { ...gift, state: 'billed' } },
      { ...perks, points: { ...points, state: 'lost' } },
      { ...perks, points: { ...points, points: -1 } },
    ]) {
      expect(OrderPerks.safeParse(wrong).success).toBe(false);
    }
    expect(ClaimOrderPerksResult.parse({ ok: true, perks }).ok).toBe(true);
    expect(ClaimOrderPerksResult.parse({ ok: true, perks: null }).ok).toBe(true);
    expect(ClaimOrderPerksResult.parse({ ok: false, error: 'sign_up_needed' }).ok).toBe(false);
    expect(ClaimOrderPerksResult.safeParse({ ok: true }).success).toBe(false);
    expect(ClaimOrderPerksResult.safeParse({ ok: false, error: 'price_changed' }).success).toBe(
      false,
    );
  });

  it('MyPoints and ClaimPointsRewardResult read what the points functions answer', () => {
    const reward = {
      id: id(3),
      title: 'Free tiramisu',
      description: '',
      photo_path: null,
      points_price: 1000,
      min_spend_cents: null,
      dine_in_only: false,
      valid_days: [1, 2],
      valid_time: { start: '17:00', end: '21:00' },
      expiry_days: 30,
    };
    const points = {
      slug: 'bella-casa',
      name: 'Bella Casa',
      logo_path: null,
      theme: null,
      page_theme: null,
      status: 'live',
      currency: 'CAD',
      timezone: 'America/Toronto',
      points_balance: 1280,
      cents_per_point: 10,
      rewards: [reward],
    };
    expect(
      MyPoints.parse([points, { ...points, cents_per_point: null, rewards: [] }]),
    ).toHaveLength(2);
    expect(MyPoints.safeParse([{ ...points, points_balance: -1 }]).success).toBe(false);
    expect(
      MyPoints.safeParse([{ ...points, rewards: [{ ...reward, points_price: 0 }] }]).success,
    ).toBe(false);

    const refused = {
      ok: false,
      error: 'not_enough_points',
      points_balance: 280,
      points_price: 1000,
    };
    expect(ClaimPointsRewardResult.parse(refused)).toEqual(refused);
    expect(ClaimPointsRewardResult.safeParse({ ok: false, error: 'price_changed' }).success).toBe(
      false,
    );
    expect(ClaimPointsRewardResult.parse({ ok: false, error: 'unavailable' }).ok).toBe(false);
    expect(ClaimPointsRewardResult.safeParse({ ok: true, points_balance: 280 }).success).toBe(
      false,
    );
  });

  it('ClaimPointsRewardInput and PointsRewardInput take what the database takes', () => {
    const claim = { offerId: id(3), pointsPrice: 1000, requestId: id(4) };
    expect(ClaimPointsRewardInput.safeParse(claim).success).toBe(true);
    expect(ClaimPointsRewardInput.safeParse({ ...claim, pointsPrice: 0 }).success).toBe(false);
    const input = {
      title: ' Free tiramisu ',
      details: '',
      pointsPrice: 1000,
      minSpendCents: null,
      dineInOnly: false,
      validDays: null,
      expiryDays: 30,
    };
    expect(PointsRewardInput.parse(input).title).toBe('Free tiramisu');
    for (const wrong of [
      { title: ' ' },
      { title: 'x'.repeat(81) },
      { details: 'x'.repeat(301) },
      { pointsPrice: 100_001 },
      { pointsPrice: 10.5 },
      { minSpendCents: 0 },
      { validDays: [] },
      { validDays: [1, 1] },
      { expiryDays: 366 },
    ]) {
      expect(
        PointsRewardInput.safeParse({ ...input, ...wrong }).success,
        JSON.stringify(wrong),
      ).toBe(false);
    }
  });

  it('UpdateConsentInput covers every channel and the sources a client may send', () => {
    const change = {
      restaurantId: null,
      channel: 'push',
      consent: { granted: true, wordingVersion: 'push-2026-12' },
      source: 'app_push_primer',
    };
    expect(UpdateConsentInput.safeParse(change).success).toBe(true);
    for (const channel of CONSENT_CHANNELS) {
      expect(UpdateConsentInput.safeParse({ ...change, channel }).success).toBe(true);
    }
    for (const source of CLIENT_CONSENT_SOURCES) {
      expect(UpdateConsentInput.safeParse({ ...change, source }).success).toBe(true);
    }
    expect(UpdateConsentInput.safeParse({ ...change, restaurantId: id(3) }).success).toBe(true);
    // Claims, STOP and START replies and admin changes are recorded by the server only.
    for (const source of ['web_claim', 'app_claim', 'sms_stop', 'sms_start', 'admin']) {
      expect(UpdateConsentInput.safeParse({ ...change, source }).success).toBe(false);
    }
    expect(UpdateConsentInput.safeParse({ ...change, source: undefined }).success).toBe(false);
    expect(
      UpdateConsentInput.safeParse({ ...change, consent: { granted: true, wordingVersion: '' } })
        .success,
    ).toBe(false);
  });

  it('EnsureGuestInput takes a first name the way ensure_guest() does', () => {
    expect(EnsureGuestInput.parse({ firstName: '  Priya ' }).firstName).toBe('Priya');
    expect(EnsureGuestInput.safeParse({ firstName: '   ' }).success).toBe(false);
    expect(EnsureGuestInput.safeParse({ firstName: 'a'.repeat(60) }).success).toBe(true);
    expect(EnsureGuestInput.safeParse({ firstName: 'a'.repeat(61) }).success).toBe(false);
    // Postgres counts characters, not UTF-16 units: 60 emoji are 60 characters.
    expect(EnsureGuestInput.safeParse({ firstName: '\u{1F600}'.repeat(60) }).success).toBe(true);
    expect(EnsureGuestInput.safeParse({ firstName: '\u{1F600}'.repeat(61) }).success).toBe(false);
    expect(EnsureGuestInput.safeParse({ firstName: 'Anne-Marie' }).success).toBe(true);
    expect(EnsureGuestInput.safeParse({ firstName: 'Ana\nMaria' }).success).toBe(false);
    expect(EnsureGuestInput.safeParse({ firstName: 'Ana\tMaria' }).success).toBe(false);
    expect(EnsureGuestInput.safeParse({ firstName: 'Ana\u0085Maria' }).success).toBe(false);
    expect(EnsureGuestInput.safeParse({ firstName: 'Ana\u2028Maria' }).success).toBe(false);
    expect(EnsureGuestInput.safeParse({ firstName: 'Priya', phone: '+1' }).success).toBe(false);
  });

  it('Birthday knows month lengths and leap years', () => {
    expect(Birthday.safeParse({ month: 2, day: 29, year: null }).success).toBe(true);
    expect(Birthday.safeParse({ month: 2, day: 29, year: 2024 }).success).toBe(true);
    expect(Birthday.safeParse({ month: 2, day: 29, year: 2023 }).success).toBe(false);
    expect(Birthday.safeParse({ month: 4, day: 31, year: null }).success).toBe(false);
  });

  it('UpdateGuestProfileInput accepts partial updates', () => {
    expect(UpdateGuestProfileInput.parse({})).toEqual({});
    expect(UpdateGuestProfileInput.safeParse({ dietaryPrefs: ['vegan', 'peanut'] }).success).toBe(
      true,
    );
    // The email changes only through Supabase Auth.
    expect(UpdateGuestProfileInput.safeParse({ email: 'nora@example.test' }).success).toBe(false);
    expect(UpdateGuestProfileInput.safeParse({ dietaryPrefs: ['vegan', 'vegan'] }).success).toBe(
      false,
    );
    expect(UpdateGuestProfileInput.safeParse({ dietaryPrefs: ['bacon'] }).success).toBe(false);
  });

  it('RedeemRewardInput normalizes the code', () => {
    expect(RedeemRewardInput.parse({ code: 'k7m-3qp' })).toEqual({
      code: 'K7M3QP',
      minSpendConfirmed: false,
    });
    expect(RedeemRewardInput.safeParse({ code: 'K7M-3Q0' }).success).toBe(false);
    expect(RedeemRewardInput.safeParse({ code: 'K7M3QP', pin: '4827' }).success).toBe(false);
  });

  it('RegisterPushTokenInput checks the Expo token shape', () => {
    const token = {
      expoPushToken: 'ExponentPushToken[abcdefgh1234]',
      platform: 'ios',
      appVersion: null,
    };
    expect(RegisterPushTokenInput.safeParse(token).success).toBe(true);
    expect(
      RegisterPushTokenInput.safeParse({ ...token, expoPushToken: 'ExpoPushToken[ab_cd-EF12]' })
        .success,
    ).toBe(true);
    for (const expoPushToken of [
      'abc',
      'ExponentPushToken[short]',
      'ExponentPushToken[abc def gh]',
      ' ExponentPushToken[abcdefgh1234]',
      `ExponentPushToken[${'a'.repeat(182)}]`,
    ]) {
      expect(RegisterPushTokenInput.safeParse({ ...token, expoPushToken }).success).toBe(false);
    }
    // 200 characters is the longest the database accepts.
    expect(
      RegisterPushTokenInput.safeParse({
        ...token,
        expoPushToken: `ExponentPushToken[${'a'.repeat(181)}]`,
      }).success,
    ).toBe(true);
    expect(RegisterPushTokenInput.safeParse({ ...token, platform: 'web' }).success).toBe(false);
  });

  it('RegisterPushTokenInput trims the app version and sends blank as null', () => {
    const token = { expoPushToken: 'ExpoPushToken[abcdefgh1234]', platform: 'android' };
    expect(RegisterPushTokenInput.parse(token).appVersion).toBeNull();
    expect(RegisterPushTokenInput.parse({ ...token, appVersion: '   ' }).appVersion).toBeNull();
    expect(RegisterPushTokenInput.parse({ ...token, appVersion: ' 1.2.0 ' }).appVersion).toBe(
      '1.2.0',
    );
    expect(RegisterPushTokenInput.safeParse({ ...token, appVersion: '1'.repeat(40) }).success).toBe(
      true,
    );
    expect(RegisterPushTokenInput.safeParse({ ...token, appVersion: '1'.repeat(41) }).success).toBe(
      false,
    );
  });

  it('UnregisterPushTokenInput takes only a well-formed token', () => {
    const expoPushToken = 'ExponentPushToken[abcdefgh1234]';
    expect(UnregisterPushTokenInput.safeParse({ expoPushToken }).success).toBe(true);
    expect(UnregisterPushTokenInput.safeParse({ expoPushToken: 'nope' }).success).toBe(false);
    expect(UnregisterPushTokenInput.safeParse({ expoPushToken, platform: 'ios' }).success).toBe(
      false,
    );
  });

  it('RedeemMergeTicketInput takes what create_merge_ticket() returns', () => {
    // Low-entropy on purpose, so the secret scanner does not mistake it for a key.
    const token = 'a1'.repeat(32);
    expect(RedeemMergeTicketInput.safeParse({ token }).success).toBe(true);
    expect(RedeemMergeTicketInput.safeParse({ token: token.toUpperCase() }).success).toBe(false);
    expect(RedeemMergeTicketInput.safeParse({ token: token.slice(1) }).success).toBe(false);
    expect(RedeemMergeTicketInput.safeParse({ token: `${token}0` }).success).toBe(false);
    expect(RedeemMergeTicketInput.safeParse({ token: `${token.slice(1)}g` }).success).toBe(false);
  });

  it('RedeemMergeTicketResult reads what redeem_merge_ticket() returns', () => {
    const result = {
      orders_moved: 2,
      orders_skipped: 0,
      push_tokens_moved: 1,
      chat_sessions_moved: 0,
      google_linked: true,
    };
    expect(RedeemMergeTicketResult.parse(result)).toEqual(result);
    // A database from before 0.2.9 leaves google_linked out: nothing was linked.
    const { google_linked: _linked, ...older } = result;
    expect(RedeemMergeTicketResult.parse(older)).toEqual({ ...older, google_linked: false });
    expect(RedeemMergeTicketResult.safeParse({ ...result, google_linked: 'yes' }).success).toBe(
      false,
    );
    expect(RedeemMergeTicketResult.safeParse({ ...result, orders_moved: -1 }).success).toBe(false);
    expect(RedeemMergeTicketResult.safeParse({ ...result, orders_moved: 1.5 }).success).toBe(false);
  });

  it('enum lists match the database enums', () => {
    const enums = Constants.public.Enums;
    expect(CONSENT_CHANNELS).toEqual(enums.consent_channel);
    expect(PUSH_PLATFORMS).toEqual(enums.push_platform);
    for (const source of CLIENT_CONSENT_SOURCES) {
      expect(enums.consent_source).toContain(source);
    }
  });

  it('SubmitRatingInput takes 1 to 5 stars', () => {
    const rating = { restaurantId: id(1), orderId: null, stars: 5 };
    expect(SubmitRatingInput.safeParse(rating).success).toBe(true);
    expect(SubmitRatingInput.safeParse({ ...rating, stars: 6 }).success).toBe(false);
  });

  it('OfferInput keeps dates and times in order', () => {
    const offer = {
      kind: 'winback',
      title: 'We miss you',
      rewardDescription: '15% off',
      rewardItemId: null,
      minSpendCents: null,
      dineInOnly: true,
      validDays: [2, 3, 4],
      validTime: { start: '11:30', end: '15:00' },
      expiryDays: 21,
      perGuestLimit: 1,
      active: true,
      startsAt: '2026-12-01T00:00:00Z',
      endsAt: '2027-01-01T00:00:00Z',
    };
    expect(OfferInput.safeParse(offer).success).toBe(true);
    expect(OfferInput.safeParse({ ...offer, startsAt: null }).success).toBe(true);
    expect(OfferInput.safeParse({ ...offer, endsAt: '2026-11-01T00:00:00Z' }).success).toBe(false);
    expect(
      OfferInput.safeParse({ ...offer, validTime: { start: '11:30', end: '11:30' } }).success,
    ).toBe(false);
  });
});

it('text helpers trim and treat blank as missing', () => {
  expect(text(5).parse(' hi ')).toBe('hi');
  expect(text(5).safeParse('toolong').success).toBe(false);
  expect(optionalText(5).parse(undefined)).toBeUndefined();
  expect(optionalText(5).parse(' ok ')).toBe('ok');
});

describe('placing an order (W6)', () => {
  const order = {
    id: id(40),
    restaurant_id: id(41),
    daily_number: 12,
    status: 'new',
    channel: 'web',
    table_label: '12',
    notes: 'Birthday table',
    subtotal_cents: 4000,
    currency: 'CAD',
    cancel_reason: null,
    created_at: '2026-12-16T18:30:00.123456+00:00',
    updated_at: '2026-12-16T18:30:00.123456+00:00',
    items: [
      {
        item_id: id(42),
        name_snapshot: 'Spaghetti',
        variant_snapshot: { id: id(43), name: 'Full', price_cents: 1800 },
        modifiers_snapshot: [
          {
            group_id: id(44),
            group: 'Choose a sauce',
            option_id: id(45),
            name: 'Cream',
            price_delta_cents: 200,
            free: false,
          },
        ],
        quantity: 2,
        unit_price_cents: 2000,
        line_total_cents: 4000,
        notes: 'No basil',
      },
      {
        item_id: null,
        name_snapshot: 'A dish since taken off the menu',
        variant_snapshot: null,
        modifiers_snapshot: [],
        quantity: 1,
        unit_price_cents: 0,
        line_total_cents: 0,
        notes: null,
      },
    ],
  };

  it('PlaceOrderResult reads a placed order, and a retried one', () => {
    const placed = PlaceOrderResult.parse({ ok: true, replayed: false, order });
    expect(placed.ok && placed.order.items).toHaveLength(2);
    expect(PlaceOrderResult.parse({ ok: true, replayed: true, order }).ok).toBe(true);
    expect(PlacedOrder.parse(order).daily_number).toBe(12);
    expect(PlacedOrder.safeParse({ ...order, status: 'lost' }).success).toBe(false);
    expect(PlacedOrder.safeParse({ ...order, subtotal_cents: -1 }).success).toBe(false);
  });

  it('PlaceOrderResult reads every kind of issue, and needs at least one', () => {
    const refused = PlaceOrderResult.parse({
      ok: false,
      issues: [
        { line: -1, code: 'table_required' },
        { line: 0, code: 'item_sold_out', until: '2026-12-16T21:00:00.5+00:00' },
        { line: 1, code: 'not_available_now', section: 'Lunch' },
        { line: 2, code: 'option_unavailable', optionId: id(45), groupId: id(44) },
        { line: 3, code: 'too_few_options', groupId: id(44), min: 1, selected: 0 },
        { line: 4, code: 'too_many_options', groupId: id(44), max: 1, selected: 2 },
      ],
    });
    expect(refused.ok ? [] : refused.issues.map((issue) => issue.code)).toEqual([
      'table_required',
      'item_sold_out',
      'not_available_now',
      'option_unavailable',
      'too_few_options',
      'too_many_options',
    ]);
    expect(PlaceOrderResult.safeParse({ ok: false, issues: [] }).success).toBe(false);
    expect(
      PlaceOrderResult.safeParse({ ok: false, issues: [{ line: -1, code: 'out_of_pasta' }] })
        .success,
    ).toBe(false);
    expect(
      PlaceOrderResult.safeParse({ ok: false, issues: [{ line: -2, code: 'cart_empty' }] }).success,
    ).toBe(false);
  });

  it('OrderBroadcast reads what Realtime sends, on the topics the database allows', () => {
    const { items: _items, channel: _channel, notes: _notes, ...record } = order;
    expect(OrderBroadcast.parse({ operation: 'UPDATE', record }).record.status).toBe('new');
    expect(OrderBroadcast.safeParse({ operation: 'DELETE', record }).success).toBe(false);
    expect(orderTopic(id(40))).toBe(`order:${id(40)}`);
    expect(restaurantOrdersTopic(id(41))).toBe(`orders:${id(41)}`);
  });

  it('OrderedBefore reads get_my_ordered_before: dishes ordered on two visits or more', () => {
    const dish = { item_id: id(50), times: 2, last_ordered_at: '2026-12-20T19:05:00.123456+00:00' };
    expect(OrderedBefore.parse([dish, { ...dish, item_id: id(51), times: 7 }])).toHaveLength(2);
    expect(OrderedBefore.parse([])).toEqual([]);
    expect(OrderedBefore.safeParse([{ ...dish, times: 1 }]).success).toBe(false);
    expect(OrderedBefore.safeParse([{ ...dish, item_id: null }]).success).toBe(false);
    expect(
      OrderedBefore.safeParse(Array.from({ length: ORDERED_BEFORE_CANDIDATES + 1 }, () => dish))
        .success,
    ).toBe(false);
  });

  it('MyOrders reads get_my_orders: each order with its restaurant', () => {
    const restaurant = { name: 'Bella Casa', slug: 'bella-casa', timezone: 'America/Toronto' };
    const orders = MyOrders.parse([{ ...order, restaurant }]);
    expect(orders[0]?.restaurant.slug).toBe('bella-casa');
    expect(MyOrders.parse([])).toEqual([]);
    expect(MyOrders.safeParse([order]).success).toBe(false);
    expect(
      MyOrders.safeParse([{ ...order, restaurant: { ...restaurant, timezone: 'Eastern time' } }])
        .success,
    ).toBe(false);
    expect(ACTIVE_ORDER_STATUSES).toEqual(['new', 'accepted', 'preparing', 'ready']);
  });
});

describe('the account screen', () => {
  const account = {
    first_name: 'Priya',
    email: 'priya@example.test',
    email_confirmed: false,
    email_pending: null,
    email_pending_current_link: false,
    phone: '+14165550123',
    phone_pending: null,
    birthday: { month: 3, day: 14, year: null },
    locale: 'en',
    google: { connected: false, email: null, can_disconnect: false },
    consents: {
      push: { granted: true, wording_version: 'push-2026-12' },
      restaurants: [
        {
          restaurant_id: id(60),
          name: 'Bella Casa',
          slug: 'bella-casa',
          email: null,
          sms: { granted: true, wording_version: 'promo-sms-2026-12' },
          push: null,
        },
      ],
    },
  };

  it('MyAccount reads get_my_account', () => {
    expect(MyAccount.parse(account).consents.restaurants).toHaveLength(1);
    expect(
      MyAccount.parse({
        ...account,
        email: null,
        birthday: null,
        email_pending: 'priya.new@example.test',
        email_pending_current_link: true,
        phone_pending: '+14165550124',
        google: { connected: true, email: 'priya@example.test', can_disconnect: true },
        consents: { push: null, restaurants: [] },
      }).email_pending_current_link,
    ).toBe(true);
  });

  it('MyAccount refuses what get_my_account never sends', () => {
    expect(MyAccount.safeParse({ ...account, phone: '4165550123' }).success).toBe(false);
    expect(MyAccount.safeParse({ ...account, email: 'not an email' }).success).toBe(false);
    expect(
      MyAccount.safeParse({ ...account, birthday: { month: 2, day: 30, year: null } }).success,
    ).toBe(false);
    const { email_pending_current_link: _ignored, ...withoutFlag } = account;
    expect(MyAccount.safeParse(withoutFlag).success).toBe(false);
    expect(
      MyAccount.safeParse({
        ...account,
        consents: { ...account.consents, restaurants: [{ restaurant_id: id(60) }] },
      }).success,
    ).toBe(false);
  });
});

describe('deleting an account', () => {
  const account = { has_account: true, blocked: null, rewards: 2, restaurants_with_points: 1 };

  it('AccountDeletion reads get_account_deletion', () => {
    expect(AccountDeletion.parse(account).blocked).toBeNull();
    expect(AccountDeletion.parse({ ...account, blocked: 'group_open' }).blocked).toBe('group_open');
    expect(AccountDeletion.safeParse({ ...account, blocked: 'sign_in_again' }).success).toBe(false);
  });

  it('DeleteAccountResult is done, or one reason why not', () => {
    expect(DeleteAccountResult.parse({ ok: true })).toEqual({ ok: true });
    for (const error of ['sign_in_again', ...ACCOUNT_DELETION_BLOCKS]) {
      expect(DeleteAccountResult.safeParse({ ok: false, error }).success, error).toBe(true);
    }
    expect(DeleteAccountResult.safeParse({ ok: false }).success).toBe(false);
  });
});

describe('the check against robots for the app', () => {
  it('reads what the page tells', () => {
    for (const message of [
      { robotCheck: 'token', token: 'a-token' },
      { robotCheck: 'press' },
      { robotCheck: 'failed' },
    ]) {
      expect(RobotCheckMessage.parse(message)).toEqual(message);
    }
  });

  it('refuses anything else a page in the web view could send', () => {
    for (const message of [
      { robotCheck: 'token' },
      { robotCheck: 'token', token: '' },
      { robotCheck: 'token', token: 'x'.repeat(2049) },
      { robotCheck: 'other' },
      'a-token',
      null,
    ]) {
      expect(RobotCheckMessage.safeParse(message).success).toBe(false);
    }
  });
});
