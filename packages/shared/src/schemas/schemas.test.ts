import { describe, expect, it } from 'vitest';

import { demoThemes, THEME_COLOR_KEYS } from '../tokens/themes';
import {
  AutomationConfigs,
  Birthday,
  ClaimWelcomeInput,
  HexColor,
  MenuImportResult,
  MenuItemExtras,
  ModifierSnapshot,
  OfferInput,
  OpeningHours,
  optionalText,
  OrderLineRecord,
  parseAutomationConfig,
  PlaceOrderInput,
  PublishedMenu,
  RedeemRewardInput,
  RegisterPushTokenInput,
  RestaurantProfile,
  RestaurantSettings,
  RestaurantTheme,
  RewardRules,
  SubmitRatingInput,
  text,
  ThemeColorsSchema,
  TimeOfDay,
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

  it('Harbour takes orders on its own site', () => {
    const profile = RestaurantProfile.parse(fixture.profiles.harbour);
    expect(profile.ordering_mode).toBe('loyalty_only');
    expect(profile.external_order_url).toMatch(/^https:\/\//);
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
      pointsPerVisit: 1,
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

it('MenuImportResult describes an extracted menu', () => {
  const result = MenuImportResult.safeParse({
    menus: [
      {
        name: 'Dinner',
        sections: [
          {
            name: 'Pasta',
            description: null,
            items: [
              {
                name: 'Carbonara',
                description: 'Egg, pecorino, guanciale',
                base_price_cents: 2200,
                variants: [],
                modifier_groups: [
                  {
                    name: 'Add',
                    min_select: 0,
                    max_select: null,
                    options: [{ name: 'Truffle', price_delta_cents: 500 }],
                  },
                ],
                tags: [{ code: 'egg', status: 'contains' }],
                badges: [],
                extras: {},
                confidence: 0.92,
              },
            ],
          },
        ],
      },
    ],
    warnings: [],
  });
  expect(result.success).toBe(true);
  expect(MenuImportResult.safeParse({ menus: [], warnings: [] }).success).toBe(false);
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

  it('ClaimWelcomeInput needs a name and an explicit consent answer', () => {
    const claim = {
      restaurantSlug: 'bella-casa',
      firstName: ' Priya ',
      smsConsent: { granted: false, wordingVersion: 'claim-2026-12' },
      qrCode: 'BCASA234',
    };
    expect(ClaimWelcomeInput.parse(claim).firstName).toBe('Priya');
    expect(ClaimWelcomeInput.safeParse({ ...claim, firstName: '  ' }).success).toBe(false);
    expect(ClaimWelcomeInput.safeParse({ ...claim, smsConsent: { granted: true } }).success).toBe(
      false,
    );
    expect(ClaimWelcomeInput.safeParse({ ...claim, phone: '+14165550100' }).success).toBe(false);
  });

  it('UpdateConsentInput covers every channel', () => {
    expect(
      UpdateConsentInput.safeParse({
        restaurantId: null,
        channel: 'push',
        consent: { granted: true, wordingVersion: 'settings-1' },
      }).success,
    ).toBe(true);
  });

  it('Birthday knows month lengths and leap years', () => {
    expect(Birthday.safeParse({ month: 2, day: 29, year: null }).success).toBe(true);
    expect(Birthday.safeParse({ month: 2, day: 29, year: 2024 }).success).toBe(true);
    expect(Birthday.safeParse({ month: 2, day: 29, year: 2023 }).success).toBe(false);
    expect(Birthday.safeParse({ month: 4, day: 31, year: null }).success).toBe(false);
  });

  it('UpdateGuestProfileInput accepts partial updates', () => {
    expect(UpdateGuestProfileInput.parse({})).toEqual({});
    expect(
      UpdateGuestProfileInput.safeParse({ dietaryPrefs: ['vegan', 'peanut'], email: null }).success,
    ).toBe(true);
    expect(UpdateGuestProfileInput.safeParse({ dietaryPrefs: ['vegan', 'vegan'] }).success).toBe(
      false,
    );
    expect(UpdateGuestProfileInput.safeParse({ dietaryPrefs: ['bacon'] }).success).toBe(false);
  });

  it('RedeemRewardInput normalizes the code', () => {
    expect(RedeemRewardInput.parse({ code: 'k7m-3qp', pin: '1234' }).code).toBe('K7M3QP');
    expect(RedeemRewardInput.safeParse({ code: 'K7M-3Q0', pin: '1234' }).success).toBe(false);
    expect(RedeemRewardInput.safeParse({ code: 'K7M3QP', pin: '12' }).success).toBe(false);
  });

  it('RegisterPushTokenInput checks the Expo token shape', () => {
    const token = {
      expoPushToken: 'ExponentPushToken[abcdefgh1234]',
      platform: 'ios',
      appVersion: null,
    };
    expect(RegisterPushTokenInput.safeParse(token).success).toBe(true);
    expect(RegisterPushTokenInput.safeParse({ ...token, expoPushToken: 'abc' }).success).toBe(
      false,
    );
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
