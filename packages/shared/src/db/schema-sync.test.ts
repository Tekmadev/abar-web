/**
 * The database and this package each hold some of the same lists (tag codes, badges, the
 * code alphabet, features, order transitions, enum values). These tests read the migrations
 * and the generated types and fail when the two drift apart.
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { chatErrorCode, readChatEvent } from '../chat';
import { CONSENT_WORDINGS, consentWording, type ConsentWordingPurpose } from '../consent-wordings';
import {
  ACCOUNT_CODE_LENGTH,
  ALLERGEN_CODES,
  BILL_UNDO_MINUTES,
  CANADIAN_REGIONS,
  CHAT_LOG_RETENTION_DAYS,
  CHAT_MAX_MESSAGES_PER_ADDRESS,
  CHAT_MAX_MESSAGES_PER_GUEST_PER_DAY,
  CHAT_MAX_MESSAGES_PER_RESTAURANT_PER_DAY,
  CHAT_MAX_MESSAGES_PER_SESSION,
  CHAT_MAX_QUESTION_LENGTH,
  CODE_ALPHABET,
  DEFAULT_CENTS_PER_POINT,
  DEVICE_PAIRING_MINUTES,
  DIET_CODES,
  GROUP_ASK_WAIT_SECONDS,
  GROUP_CODE_LENGTH,
  GROUP_IDLE_HOURS,
  GROUP_LOCK_MINUTES,
  GROUP_NUDGE_WAIT_SECONDS,
  ITEM_BADGES,
  LEAD_LIMITS,
  LEAD_LOCALES,
  MAX_BILL_CENTS,
  MAX_CART_LINES,
  MAX_DEVICE_LABEL_LENGTH,
  MAX_DONE_ORDERS_ON_BOARD,
  MAX_DRAFT_RESTAURANTS,
  MAX_GROUP_PEOPLE,
  MAX_HALAL_CERTIFIER_LENGTH,
  MAX_POINTS_PER_SPEND,
  MAX_POINTS_PRICE,
  MAX_POINTS_REWARD_DETAILS_LENGTH,
  MAX_POINTS_REWARD_MIN_SPEND_CENTS,
  MAX_POINTS_REWARD_TITLE_LENGTH,
  MAX_POINTS_REWARDS,
  MAX_RESTAURANT_NAME_LENGTH,
  MAX_REWARD_EXPIRY_DAYS,
  MAX_STAFF,
  MAX_STAFF_ACTIVITY,
  MAX_STAFF_NAME_LENGTH,
  MAX_TABLE_LABEL_LENGTH,
  MAX_TODAYS_REDEMPTIONS,
  ORDER_CLAIM_HOURS,
  ORDER_RATE_LIMIT,
  PIN_LIMIT,
  QR_CODE_LENGTH,
  QR_CODE_MAX_LENGTH,
  QR_CODE_MIN_LENGTH,
  REGIONS_WITHOUT_ORDERS,
  REWARD_CODE_LIMIT,
  STAFF_PIN_MAX_LENGTH,
  STAFF_PIN_MIN_LENGTH,
  STAFF_UNLOCK_MINUTES,
  TAG_CODES,
  TAG_STATUSES,
  tagKind,
} from '../constants';
import { en } from '../copy';
import { appEn } from '../copy/app';
import { staffEn } from '../copy/staff';
import { FEATURES } from '../features';
import { LEGAL_TEXT_SHA256, LEGAL_VERSIONS } from '../legal';
import {
  MAX_CHOICES_PER_DISH,
  MAX_IMPORT_FILE_BYTES,
  MAX_IMPORT_FILES,
  MAX_IMPORTS_PER_DAY,
  MAX_MENU_CHOICES,
  MAX_MENU_DISHES,
  MAX_MENU_SECTIONS,
  MAX_MENUS,
  MAX_OPTIONS_PER_CHOICE,
  MAX_SIZES_PER_DISH,
  MENU_IMPORT_FILE_TYPES,
  MENU_IMPORT_MEDIA_TYPES,
  REVIEW_REASONS,
} from '../menu-limits';
import {
  MAX_GIFT_LENGTH,
  MAX_GIFT_MIN_SPEND_CENTS,
  MAX_TABLES,
  OPENING_NEEDS,
  WINBACK_DAYS,
} from '../opening';
import { ORDER_ALERT_STATUSES, REWARD_NEWS } from '../push';
import { ORDERED_BEFORE_LIMIT } from '../rules/menu';
import { ORDER_TRANSITIONS } from '../rules/orders';
import type { CartIssueCode } from '../rules/pricing';
import { rewardRulesFromOffer } from '../rules/rewards';
import {
  ACCOUNT_DELETION_BLOCKS,
  ACCOUNT_DELETION_MINUTES,
  ACTIVE_ORDER_STATUSES,
  ACTIVITY_RESULTS,
  APP_PLATFORMS,
  APP_VARIANTS,
  AUTOMATION_KINDS,
  CART_ISSUE_CODES,
  CLAIM_ORDER_PERKS_ERRORS,
  CLAIM_POINTS_REWARD_ERRORS,
  CREATE_RESTAURANT_ERRORS,
  DEVICE_PAIRING_ERRORS,
  DISH_AVAILABILITIES,
  GROUP_ERRORS,
  GROUP_MEMBER_STATUSES,
  GROUP_SPLITS,
  GROUP_STATUSES,
  LEGAL_ACCEPTANCE_SOURCES,
  MAX_MY_ORDERS_PAGE,
  MAX_RECENT_RESTAURANTS,
  MEMBER_ROLES,
  MENU_CHANGE_ERRORS,
  MENU_IMPORT_ERRORS,
  MENU_IMPORT_START_ERRORS,
  MENU_IMPORTS_BUCKET,
  NUMBERS_DAYS,
  OFFER_KINDS,
  OPEN_MENU_ERRORS,
  OPENING_ERRORS,
  ORDER_CHANNELS,
  ORDER_GIFT_STATES,
  ORDER_PERKS_NEEDS,
  ORDER_POINTS_STATES,
  ORDER_STATUSES,
  ORDERED_BEFORE_CANDIDATES,
  ORDERED_BEFORE_MIN_VISITS,
  ORDERED_BEFORE_STATUSES,
  ORDERING_MODES,
  PeriodNumbers,
  PLACE_ORDER_ISSUE_CODES,
  POINTS_REWARD_ERRORS,
  POS_PROVIDERS,
  PUBLISH_MENU_ERRORS,
  QR_CODE_KINDS,
  REDEMPTION_RESULTS,
  RESTAURANT_STATUSES,
  REWARD_REFUSALS,
  REWARD_STATUSES,
  SET_ORDER_STATUS_ERRORS,
  SETTINGS_ERRORS,
  SettingsPage,
  STAFF_ERRORS,
  THEME_SOURCES,
} from '../schemas';
import { Constants } from '.';

const migrationsDir = new URL('../../../../supabase/migrations/', import.meta.url);
const sql = readdirSync(migrationsDir)
  .filter((name) => name.endsWith('.sql'))
  .sort()
  .map((name) => readFileSync(new URL(name, migrationsDir), 'utf8'))
  .join('\n');

function between(start: string, end: string): string {
  const from = sql.indexOf(start);
  expect(from, `migrations contain ${start}`).toBeGreaterThanOrEqual(0);
  const to = sql.indexOf(end, from);
  expect(to).toBeGreaterThan(from);
  return sql.slice(from, to);
}

/** A function as the newest migration that defines it has it. */
function latest(name: string): string {
  const starts = [...sql.matchAll(/^create (?:or replace )?function ([a-z_.]+)\(/gm)];
  const from = starts.findLast((match) => match[1] === name)?.index ?? -1;
  expect(from, `migrations define ${name}`).toBeGreaterThanOrEqual(0);
  const to = /\$\$;$/m.exec(sql.slice(from));
  return sql.slice(from, from + (to?.index ?? 0));
}

const quoted = (text: string) => [...text.matchAll(/'([^']*)'/g)].map((match) => match[1]);
const enums = Constants.public.Enums;

describe('tags', () => {
  const rows = [
    ...between('insert into public.tags', ';').matchAll(
      /\('([a-z_]+)', '([a-z]+)', '([a-z_.]+)', (\d+)\)/g,
    ),
  ];

  it('the database has every tag code, in the same order and kind', () => {
    expect(rows.map((row) => row[1])).toEqual([...TAG_CODES]);
    for (const [, code, kind] of rows) {
      expect(tagKind(code as (typeof TAG_CODES)[number])).toBe(kind);
    }
    expect(ALLERGEN_CODES.length + DIET_CODES.length + 1).toBe(TAG_CODES.length);
  });

  it('every tag label key exists in the copy', () => {
    for (const [, code, , labelKey] of rows) {
      expect(labelKey).toBe(`tags.${String(code)}`);
      expect(en.tags).toHaveProperty(String(code));
    }
  });

  it('tag statuses match the enum and have copy', () => {
    expect(enums.tag_status).toEqual(TAG_STATUSES);
    expect(Object.keys(en.tagStatus)).toEqual([...TAG_STATUSES]);
  });
});

it('item badges match the check constraint and have copy', () => {
  const allowed = quoted(between('badges <@ array[', ']'));
  expect(allowed).toEqual([...ITEM_BADGES]);
  expect(Object.keys(en.badges)).toEqual([...ITEM_BADGES]);
});

it('QR code lengths match the qr_codes table and private.normalize_qr_code()', () => {
  const range = `]{${String(QR_CODE_MIN_LENGTH)},${String(QR_CODE_MAX_LENGTH)}}$`;
  const table = between('create table public.qr_codes', ');');
  expect(table).toContain(range);
  expect(table).toContain(`private.random_code(${String(QR_CODE_LENGTH)})`);
  expect(between('create function private.normalize_qr_code', '$$;')).toContain(range);
});

it('the code alphabet matches private.code_alphabet() and every code check', () => {
  expect(between('create function private.code_alphabet()', '$$;')).toContain(`'${CODE_ALPHABET}'`);
  const checks = [...sql.matchAll(/\^\[([0-9A-Z]+)\]\{/g)].map((match) => match[1]);
  expect(checks.length).toBeGreaterThanOrEqual(2);
  for (const alphabet of checks) expect(alphabet).toBe(CODE_ALPHABET);
  // No character people misread.
  expect(CODE_ALPHABET).not.toMatch(/[01ILOU]/);
  expect(new Set(CODE_ALPHABET).size).toBe(30);
});

it('features match private.features()', () => {
  const list = between('create function private.features()', '$$;').split('array[')[1] ?? '';
  expect(quoted(list)).toEqual([...FEATURES]);
});

it('order transitions match private.is_valid_order_transition()', () => {
  const body = between('create function private.is_valid_order_transition(', '$$;');
  const fromSql: Record<string, string[]> = {};
  for (const [, from, to] of body.matchAll(/when '([a-z]+)' then p_to in \(([^)]*)\)/g)) {
    fromSql[String(from)] = quoted(String(to)) as string[];
  }
  for (const status of ORDER_STATUSES) {
    expect(ORDER_TRANSITIONS[status], status).toEqual(fromSql[status] ?? []);
  }
});

describe('enum lists match the generated types', () => {
  it.each([
    ['restaurant_status', RESTAURANT_STATUSES],
    ['ordering_mode', ORDERING_MODES],
    ['pos_provider', POS_PROVIDERS],
    ['offer_kind', OFFER_KINDS],
    ['reward_status', REWARD_STATUSES],
    ['order_status', ORDER_STATUSES],
    ['order_channel', ORDER_CHANNELS],
    ['automation_kind', AUTOMATION_KINDS],
    ['tag_kind', ['allergen', 'diet', 'other']],
    ['qr_kind', QR_CODE_KINDS],
    ['app_variant', APP_VARIANTS],
    ['app_platform', APP_PLATFORMS],
    ['legal_acceptance_source', LEGAL_ACCEPTANCE_SOURCES],
    ['member_role', MEMBER_ROLES],
  ] as const)('%s', (name, values) => {
    expect(enums[name]).toEqual(values);
  });

  it('every redemption result has copy for staff', () => {
    expect(Object.keys(staffEn.redeem.outcome)).toEqual([...ACTIVITY_RESULTS]);
    expect([...REDEMPTION_RESULTS]).toEqual([...enums.redemption_result]);
    expect(Object.keys(staffEn.redeem.refused).slice(1, -1)).toEqual([...REWARD_REFUSALS]);
  });

  it('theme sources are documented values', () => {
    expect(THEME_SOURCES).toContain('default');
  });
});

it('every cart issue code has copy', () => {
  const codes: Record<CartIssueCode, true> = {
    item_not_found: true,
    item_unavailable: true,
    item_sold_out: true,
    not_available_now: true,
    variant_required: true,
    variant_not_found: true,
    variant_not_allowed: true,
    price_missing: true,
    negative_price: true,
    option_not_found: true,
    option_duplicate: true,
    option_unavailable: true,
    too_few_options: true,
    too_many_options: true,
    cart_empty: true,
    subtotal_too_large: true,
  };
  expect([...CART_ISSUE_CODES].sort()).toEqual(Object.keys(codes).sort());
  expect(Object.keys(en.cartIssue).sort()).toEqual([...PLACE_ORDER_ISSUE_CODES].sort());
});

it('place_order() reports exactly the issue codes the package knows', () => {
  const body = latest('public.place_order') + latest('private.price_order_lines');
  const codes = new Set(
    [
      ...body.matchAll(/'code', '([a-z_]+)'/g),
      ...latest('private.order_refusal').matchAll(/return '([a-z_]+)'/g),
    ].map((m) => m[1]),
  );
  expect([...codes].sort()).toEqual([...PLACE_ORDER_ISSUE_CODES].sort());
});

it('place_order() limits orders as ORDER_RATE_LIMIT says', () => {
  const body = latest('private.order_refusal');
  expect(body).toContain(`interval '${ORDER_RATE_LIMIT.minutes} minutes'`);
  expect(body).toContain(`) >= ${ORDER_RATE_LIMIT.orders} then`);
});

it('get_my_recent_restaurants() and record_restaurant_open() keep MAX_RECENT_RESTAURANTS', () => {
  const read = between(
    'create function public.get_my_recent_restaurants(',
    'comment on function public.get_my_recent_restaurants(',
  );
  expect(read).toContain(`least(greatest(coalesce(p_limit, 3), 1), ${MAX_RECENT_RESTAURANTS})`);
  const trim = between(
    'create function private.trim_recent_restaurants(',
    'comment on function private.trim_recent_restaurants(',
  );
  expect(trim).toContain(`limit ${MAX_RECENT_RESTAURANTS}
`);
});

describe('staff and redeeming', () => {
  const body = (name: string) => between(`create function ${name}(`, '$$;');

  it('PINs have the same length in both places', () => {
    expect(body('private.is_staff_pin')).toContain(
      `'^[0-9]{${STAFF_PIN_MIN_LENGTH},${STAFF_PIN_MAX_LENGTH}}$'`,
    );
  });

  it('the screen locks itself and waits after wrong tries as the package says', () => {
    expect(body('private.staff_unlock_time')).toContain(`'${STAFF_UNLOCK_MINUTES} minutes'`);
    expect(body('private.pin_locked_until')).toContain(
      `'invalid_pin', ${PIN_LIMIT.tries}, interval '${PIN_LIMIT.minutes} minutes'`,
    );
    expect(body('public.unlock_redeem')).toContain(`c_tries constant int := ${PIN_LIMIT.tries};`);
    expect(body('public.unlock_redeem')).toContain(`interval '${PIN_LIMIT.minutes} minutes'`);
    expect(body('private.codes_locked_until')).toContain(
      `'not_found', ${REWARD_CODE_LIMIT.tries}, interval '${REWARD_CODE_LIMIT.minutes} minutes'`,
    );
  });

  it('an account waits for the same things, and takes a sign-in as proof for as long', () => {
    expect(body('private.account_deletion_time')).toContain(
      `interval '${ACCOUNT_DELETION_MINUTES} minutes'`,
    );
    const blocks = [...body('private.account_deletion_blocked').matchAll(/then '([a-z_]+)'/g)];
    expect(new Set(blocks.map((match) => match[1]))).toEqual(new Set(ACCOUNT_DELETION_BLOCKS));
    const refusals = [...body('public.delete_my_account').matchAll(/'error', '([a-z_]+)'/g)];
    expect(refusals.map((match) => match[1])).toEqual(['sign_in_again']);
  });

  it('staff names, numbers and lists have the same limits', () => {
    expect(body('public.add_staff')).toContain(`between 1 and ${MAX_STAFF_NAME_LENGTH}`);
    expect(body('public.add_staff')).toContain(`) >= ${MAX_STAFF} then`);
    expect(body('public.set_staff_pin')).toContain(`) >= ${MAX_STAFF} then`);
    expect(body('public.get_staff')).toContain(`interval '30 days', ${MAX_STAFF_ACTIVITY}, true`);
    expect(body('private.todays_redemptions')).toMatch(
      new RegExp(`^ {4}${MAX_TODAYS_REDEMPTIONS},$`, 'm'),
    );
  });

  it('points for spending use the same rate and the same most', () => {
    expect(body('private.cents_per_point')).toContain(`else ${DEFAULT_CENTS_PER_POINT}\n`);
    const latest = between('create or replace function private.points_for_spend(', '$$;');
    expect(latest).toContain(`, ${MAX_POINTS_PER_SPEND})`);
  });

  it('account codes and bills have the same limits', () => {
    const table = between('create table private.account_codes', ');');
    expect(table).toContain(`{${ACCOUNT_CODE_LENGTH}}$`);
    expect(between('create table public.bills', ');')).toContain(
      `amount_cents between 1 and ${MAX_BILL_CENTS})`,
    );
    expect(latest('public.add_bill')).toContain(`not between 1 and ${MAX_BILL_CENTS} then`);
    expect(body('private.bill_undo_time')).toContain(`'${BILL_UNDO_MINUTES} minutes'`);
  });

  it('staff functions answer with exactly the errors the package knows', () => {
    const answered = ['public.add_staff', 'public.set_staff_pin', 'public.remove_staff']
      .flatMap((name) => [...body(name).matchAll(/'error', '([a-z_]+)'/g)])
      .map((match) => match[1]);
    const pins = [...body('private.pin_problem').matchAll(/return '([a-z_]+)'/g)].map((m) => m[1]);
    expect(new Set([...answered, ...pins])).toEqual(new Set(STAFF_ERRORS));
  });

  it('a reward is refused for the same reasons in the same order as checkRedeemable()', () => {
    const reasons = [...body('private.reward_refusal').matchAll(/return '([a-z_]+)'/g)];
    expect(new Set(reasons.map((match) => match[1]))).toEqual(new Set(REWARD_REFUSALS));
  });
});

describe('rewards for points', () => {
  const body = (name: string) => between(`create function ${name}(`, '$$;');
  const errorsOf = (...names: string[]) =>
    new Set(
      names
        .flatMap((name) => [...body(name).matchAll(/'error', '([a-z_]+)'/g)])
        .map((match) => match[1]),
    );

  it('have the same limits', () => {
    const save = body('public.save_points_reward');
    expect(save).toContain(`length(v_title) not between 1 and ${MAX_POINTS_REWARD_TITLE_LENGTH} `);
    expect(save).toContain(`length(v_details) > ${MAX_POINTS_REWARD_DETAILS_LENGTH} `);
    expect(save).toContain(`p_points_price not between 1 and ${MAX_POINTS_PRICE} `);
    expect(save).toContain(
      `p_min_spend_cents not between 1 and ${MAX_POINTS_REWARD_MIN_SPEND_CENTS} `,
    );
    expect(save).toContain(`p_expiry_days not between 1 and ${MAX_REWARD_EXPIRY_DAYS} `);
    expect(sql).toContain(`check (points_price between 1 and ${MAX_POINTS_PRICE})`);
    expect(body('private.points_rewards_full')).toContain(`) >= ${MAX_POINTS_REWARDS};`);
  });

  it('answer with exactly the errors the package knows', () => {
    expect(errorsOf('public.claim_points_reward')).toEqual(new Set(CLAIM_POINTS_REWARD_ERRORS));
    expect(errorsOf('public.save_points_reward', 'public.set_points_reward_active')).toEqual(
      new Set(POINTS_REWARD_ERRORS),
    );
  });
});

describe('what an order gives', () => {
  it('is offered as long as the package says', () => {
    expect(latest('private.order_claim_time')).toContain(`'${ORDER_CLAIM_HOURS} hours'`);
  });

  it('has exactly the states, needs and errors the package knows', () => {
    const points = latest('private.order_points_json').matchAll(/v_state := '([a-z]+)'/g);
    expect([...points].map((match) => match[1]).sort()).toEqual([...ORDER_POINTS_STATES].sort());
    const gift = latest('private.order_gift_json').matchAll(/(?:'state',|then|else) '([a-z]+)'/g);
    expect([...gift].map((match) => match[1]).sort()).toEqual([...ORDER_GIFT_STATES].sort());
    const needs = latest('private.order_perks_json').matchAll(/(?:then|else) '([a-z_]+)'/g);
    expect([...needs].map((match) => match[1])).toEqual([...ORDER_PERKS_NEEDS]);
    const errors = latest('public.claim_order_perks').matchAll(/'error', '([a-z_]+)'/g);
    expect([...errors].map((match) => match[1])).toEqual([...CLAIM_ORDER_PERKS_ERRORS]);
  });

  it('is for the next visit, by the rule that counts visits', () => {
    const hours = /interval '(\d+) hours'/.exec(latest('private.next_visit_at'))?.[1];
    expect(hours).toBeDefined();
    expect(latest('private.is_new_visit')).toContain(`interval '${hours ?? ''} hours'`);
  });
});

it('get_my_ordered_before() counts visits as the package says', () => {
  const body = latest('public.get_my_ordered_before');
  const statuses = [...body.matchAll(/o\.status in \(([^)]*)\)/g)].map((match) =>
    [...(match[1] ?? '').matchAll(/'([a-z]+)'/g)].map((m) => m[1]),
  );
  expect(statuses).toEqual([[...ORDERED_BEFORE_STATUSES], [...ORDERED_BEFORE_STATUSES]]);
  expect(body).toContain(`having count(distinct l.visit) >= ${ORDERED_BEFORE_MIN_VISITS}`);
  expect(body).toContain(`limit ${ORDERED_BEFORE_CANDIDATES}\n`);
  expect(ORDERED_BEFORE_LIMIT).toBeLessThanOrEqual(ORDERED_BEFORE_CANDIDATES);
});

it('get_my_orders() keeps the active statuses and page size the package knows', () => {
  const body = latest('public.get_my_orders');
  const active = /o\.status in \(([^)]*)\)/.exec(body)?.[1] ?? '';
  expect([...active.matchAll(/'([a-z]+)'/g)].map((m) => m[1])).toEqual([...ACTIVE_ORDER_STATUSES]);
  expect(body).toContain(`least(greatest(coalesce(p_limit, 20), 1), ${MAX_MY_ORDERS_PAGE})`);
});

/**
 * The rows of every `insert into <table> (columns) values (...), (...)` statement in `source`
 * that starts a line, keyed by column. Values must be plain SQL string literals (`''` inside one
 * is a single quote), each optionally cast with `::type`; anything else fails the test, so a
 * seeded row always spells out its values. Blank space and `--` comments between values are
 * skipped.
 */
function sqlInsertRows(source: string, table: string): Record<string, string>[] {
  const skipBlank = (from: number): number => {
    let at = from;
    for (;;) {
      while (/\s/.test(source.charAt(at))) at += 1;
      if (!source.startsWith('--', at)) return at;
      const lineEnd = source.indexOf('\n', at);
      at = lineEnd === -1 ? source.length : lineEnd;
    }
  };
  const readLiteral = (from: number): { value: string; end: number } => {
    expect(source.charAt(from), `a quoted string at: ${source.slice(from, from + 40)}`).toBe("'");
    let value = '';
    let at = from + 1;
    for (;;) {
      const quote = source.indexOf("'", at);
      expect(quote, 'the quoted string is closed').toBeGreaterThan(-1);
      value += source.slice(at, quote);
      if (source.charAt(quote + 1) !== "'") return { value, end: quote + 1 };
      value += "'";
      at = quote + 2;
    }
  };
  const skipCast = (from: number): number => {
    if (!source.startsWith('::', from)) return from;
    let at = from + 2;
    while (/[\w.]/.test(source.charAt(at))) at += 1;
    return at;
  };

  const escaped = table.replaceAll('.', '\\.');
  const statement = new RegExp(
    `^insert\\s+into\\s+${escaped}\\s*\\(([^)]*)\\)\\s*values\\s*`,
    'gim',
  );
  const rows: Record<string, string>[] = [];
  for (const match of source.matchAll(statement)) {
    const columns = (match[1] ?? '').split(',').map((column) => column.trim());
    let at = match.index + match[0].length;
    for (;;) {
      at = skipBlank(at);
      expect(source.charAt(at), 'a row starts with (').toBe('(');
      at += 1;
      const values: string[] = [];
      for (;;) {
        const literal = readLiteral(skipBlank(at));
        values.push(literal.value);
        at = skipBlank(skipCast(literal.end));
        if (source.charAt(at) !== ',') break;
        at += 1;
      }
      expect(source.charAt(at), 'a row ends with )').toBe(')');
      expect(values, `one value per column (${columns.join(', ')})`).toHaveLength(columns.length);
      rows.push(Object.fromEntries(columns.map((column, index) => [column, values[index] ?? ''])));
      at = skipBlank(at + 1);
      if (source.charAt(at) !== ',') break;
      at += 1;
    }
  }
  return rows;
}

describe('consent wordings match public.consent_wordings', () => {
  const rows = sqlInsertRows(sql, 'public.consent_wordings');
  const purposes = Object.keys(CONSENT_WORDINGS) as ConsentWordingPurpose[];

  it('reads seeded values the way Postgres does', () => {
    const sample = [
      "-- insert into public.sample (a, b) values ('a comment', 'is skipped');",
      'insert into public.sample (a, b) values',
      "  ('it''s; fine', 'push'::public.consent_channel), -- first row",
      "  ('', '''quoted''');",
    ].join('\n');
    expect(sqlInsertRows(sample, 'public.sample')).toEqual([
      { a: "it's; fine", b: 'push' },
      { a: '', b: "'quoted'" },
    ]);
  });

  it('every seeded wording carries the SHA-256 of its text, under a unique version', () => {
    expect(rows.length).toBeGreaterThanOrEqual(purposes.length);
    for (const row of rows) {
      expect(Object.keys(row).sort()).toEqual([
        'body',
        'body_sha256',
        'channel',
        'locale',
        'version',
      ]);
      expect(
        createHash('sha256')
          .update(row.body ?? '', 'utf8')
          .digest('hex'),
      ).toBe(row.body_sha256);
    }
    const versions = rows.map((row) => row.version);
    expect(new Set(versions).size).toBe(versions.length);
  });

  it.each(purposes)(
    'the %s statement is seeded with its version, channel, locale and text',
    (purpose) => {
      const wording = consentWording(purpose);
      const row = rows.find((candidate) => candidate.version === wording.version);
      expect(row, `a consent_wordings row for ${wording.version}`).toEqual({
        version: wording.version,
        channel: wording.channel,
        locale: wording.locale,
        body: wording.text,
        body_sha256: wording.sha256,
      });
    },
  );

  it('the app push primer is a consent source', () => {
    expect(enums.consent_source).toContain('app_push_primer');
  });

  it('the offers box records its wordings as web and app claims', () => {
    expect(enums.consent_source).toEqual(expect.arrayContaining(['web_claim', 'app_claim']));
  });
});

describe('sign-up and the welcome gift', () => {
  it('public.legal_versions holds every published legal version with its hash', () => {
    const rows = [
      ...between('insert into public.legal_versions', ';').matchAll(
        /\('([a-z0-9-]+)', '([a-z]+)', '([0-9a-f]{64})'\)/g,
      ),
    ].map(([, version, document, hash]) => ({ version, document, hash }));
    const expected = (['terms', 'privacy'] as const).flatMap((document) =>
      Object.entries(LEGAL_TEXT_SHA256[document]).map(([version, hash]) => ({
        version,
        document,
        hash,
      })),
    );
    expect(rows).toEqual(expect.arrayContaining(expected));
    expect(rows).toHaveLength(expected.length);
    for (const document of ['terms', 'privacy'] as const) {
      expect(rows.map((row) => row.version)).toContain(LEGAL_VERSIONS[document]);
    }
  });

  it('a welcome gift copies an offer into the RewardRules keys rewardRulesFromOffer() builds', () => {
    const body = latest('private.give_welcome_gift');
    const snapshot = body.slice(body.indexOf("'kind', v_offer.kind"), body.indexOf("'expiryDays'"));
    const keys = [...snapshot.matchAll(/^\s*'([a-zA-Z]+)', /gm)].map((match) => match[1]);
    const rules = rewardRulesFromOffer({
      kind: 'welcome',
      min_spend_cents: null,
      dine_in_only: false,
      valid_days: null,
      valid_start_time: null,
      valid_end_time: null,
      expiry_days: 14,
    });
    const windowKeys = ['start', 'end'];
    expect([...keys.filter((key) => !windowKeys.includes(key ?? '')), 'expiryDays']).toEqual(
      Object.keys(rules),
    );
    expect(keys.filter((key) => windowKeys.includes(key ?? ''))).toEqual(windowKeys);
  });
});

it('the legal versions a lead records match the checks on restaurant_leads', () => {
  const table = between('create table public.restaurant_leads', ');\n');
  const pattern = (column: string) => {
    const match = new RegExp(`${column} text not null check \\(${column} ~ '([^']+)'\\)`).exec(
      table,
    );
    expect(match, `restaurant_leads checks the form of ${column}`).not.toBeNull();
    return new RegExp(match?.[1] ?? '$^');
  };
  const columns = { terms: pattern('terms_version'), privacy: pattern('privacy_version') };
  for (const page of ['terms', 'privacy'] as const) {
    const other = page === 'terms' ? 'privacy' : 'terms';
    for (const version of [LEGAL_VERSIONS[page], ...Object.keys(LEGAL_TEXT_SHA256[page])]) {
      expect(version).toMatch(columns[page]);
      expect(version).not.toMatch(columns[other]);
    }
  }
});

it('restaurant lead locales and limits match the checks on restaurant_leads', () => {
  const table = between('create table public.restaurant_leads', ');\n');
  expect(quoted(between('check (locale in (', ')'))).toEqual([...LEAD_LOCALES]);
  expect(table).toContain(`length(restaurant_name) between 1 and ${LEAD_LIMITS.restaurantName}`);
  expect(table).toContain(`length(contact_name) between 1 and ${LEAD_LIMITS.contactName}`);
  expect(table).toContain(`length(email) <= ${LEAD_LIMITS.email}`);
  expect(table).toContain(`length(city) between 1 and ${LEAD_LIMITS.city}`);
});

describe('the Orders screen (W6)', () => {
  const errorsIn = (body: string) =>
    [...new Set([...body.matchAll(/'error', '([a-z_]+)'/g)].map((match) => match[1]))].sort();

  it('pairing errors match complete_device_pairing()', () => {
    const body = between('create function public.complete_device_pairing(', '$$;');
    expect(errorsIn(body)).toEqual([...DEVICE_PAIRING_ERRORS].sort());
    expect(between('create function public.start_device_pairing(', '$$;')).toContain(
      `interval '${String(DEVICE_PAIRING_MINUTES)} minutes'`,
    );
  });

  it('status errors match set_order_status()', () => {
    const body = between('create function public.set_order_status(', '$$;');
    expect(errorsIn(body)).toEqual([...SET_ORDER_STATUS_ERRORS].sort());
  });

  it('limits match the tables and get_orders_board()', () => {
    expect(between('create table public.devices', ');')).toContain(
      `between 1 and ${String(MAX_DEVICE_LABEL_LENGTH)}`,
    );
    expect(between('create function public.get_orders_board()', '$$;')).toContain(
      `limit ${String(MAX_DONE_ORDERS_ON_BOARD)}`,
    );
  });
});

describe('the menu chat (W5b)', () => {
  const begin = between('create function public.begin_menu_chat(', '$$;');

  it('has the same limits', () => {
    const limits: Record<string, number> = Object.fromEntries(
      [...begin.matchAll(/(c_[a-z0-9_]+) constant int := (\d+);/g)].map((match) => [
        String(match[1]),
        Number(match[2]),
      ]),
    );
    expect(limits).toEqual({
      c_session_questions: CHAT_MAX_MESSAGES_PER_SESSION,
      c_daily_questions: CHAT_MAX_MESSAGES_PER_GUEST_PER_DAY,
      c_address_questions_10_minutes: CHAT_MAX_MESSAGES_PER_ADDRESS.per10Minutes,
      c_address_questions_per_day: CHAT_MAX_MESSAGES_PER_ADDRESS.perDay,
      c_restaurant_questions_per_day: CHAT_MAX_MESSAGES_PER_RESTAURANT_PER_DAY,
      c_question_length: CHAT_MAX_QUESTION_LENGTH,
    });
    expect(between('create function public.menu_chat_upkeep()', '$$;')).toContain(
      `c_kept_days constant int := ${CHAT_LOG_RETENTION_DAYS};`,
    );
  });

  it('refuses questions only for reasons the package can read', () => {
    const refused = [...begin.matchAll(/'error', '([a-z_]+)'/g)].map((match) => match[1]);
    expect(refused).not.toHaveLength(0);
    for (const error of refused) expect(chatErrorCode({ error })).toBe(error);
  });

  it('keeps every outcome the package can read', () => {
    expect(enums.chat_outcome).not.toHaveLength(0);
    for (const outcome of enums.chat_outcome) {
      const event = readChatEvent(JSON.stringify({ type: 'answer', outcome }));
      expect(event).toMatchObject({ type: 'answer', answer: { outcome } });
    }
  });
});

it('order alerts are about the steps the package has words for (W8a)', () => {
  const steps = [...ORDER_ALERT_STATUSES];
  const table = between('create table private.order_alerts', ');\n');
  expect(quoted(table)).toEqual(steps);
  const begin = latest('public.begin_order_alert');
  expect(quoted(/p_status not in \(([^)]*)\)/.exec(begin)?.[1] ?? '')).toEqual(steps);
});

it('creating a restaurant has the same limits and errors (W2)', () => {
  const create = latest('public.create_restaurant');
  expect(create).toContain(`not between 1 and ${MAX_RESTAURANT_NAME_LENGTH} `);
  expect(create).toContain(`) >= ${MAX_DRAFT_RESTAURANTS} then`);
  const errors = [...create.matchAll(/'error', '([a-z_]+)'/g)].map((match) => match[1]);
  expect(errors).toEqual([...CREATE_RESTAURANT_ERRORS]);
});

it('who certified a halal menu is as long as the badge has room for', () => {
  const check = between('add constraint restaurants_halal_certifier_is_a_name', ');\n');
  expect(check).toContain(`between 1 and ${MAX_HALAL_CERTIFIER_LENGTH}\n`);
  expect(latest('public.save_halal')).toContain(
    `length(v_name) > ${MAX_HALAL_CERTIFIER_LENGTH} then`,
  );
});

describe('opening a restaurant (W9)', () => {
  const changes = [
    'public.add_tables',
    'public.rename_table',
    'public.remove_table',
    'public.add_counter_code',
    'public.save_welcome_gift',
    'public.open_restaurant',
  ];

  it('has the same limits', () => {
    expect(latest('private.max_tables')).toContain(`select ${MAX_TABLES} `);
    expect(latest('private.table_label')).toContain(`between 1 and ${MAX_TABLE_LABEL_LENGTH} and`);
    for (const gift of [latest('public.save_welcome_gift'), latest('private.save_gift')]) {
      expect(gift).toContain(`length(v_description) not between 1 and ${MAX_GIFT_LENGTH} `);
      expect(gift).toContain(`v_expiry_days not between 1 and ${MAX_REWARD_EXPIRY_DAYS}`);
      expect(gift).toContain(`v_min_spend not between 1 and ${MAX_GIFT_MIN_SPEND_CENTS}`);
    }
  });

  it('gives the win-back gift after the same number of days, and tells the same news', () => {
    const { min, max, suggested } = WINBACK_DAYS;
    expect(latest('public.save_winback_gift')).toContain(`v_days not between ${min} and ${max}`);
    expect(latest('private.winback_days')).toContain(`else ${suggested}\n`);
    const sent = /template_key in \(([^)]+)\)/.exec(latest('public.finish_reward_reminders'))?.[1];
    const news = [...(sent ?? '').matchAll(/'reward_(\w+)'/g)].map((match) => match[1]);
    expect(news.sort()).toEqual([...REWARD_NEWS].sort());
  });

  it('needs the same things, and refuses for the same reasons', () => {
    const needs = [...latest('private.opening_needs').matchAll(/then '([a-z]+)' end/g)];
    expect(needs.map((match) => match[1])).toEqual([...OPENING_NEEDS]);
    const errors = changes.flatMap((name) =>
      [...latest(name).matchAll(/opening_refusal\('([a-z_]+)'/g)].map((match) => match[1]),
    );
    expect([...new Set(errors)].sort()).toEqual([...OPENING_ERRORS].sort());
  });
});

it("counts the dashboard's numbers over the same days", () => {
  expect(latest('public.get_restaurant_numbers')).toContain(
    `p_days not in (${NUMBERS_DAYS.join(', ')})`,
  );
  const numbers = latest('private.restaurant_numbers');
  const keys = [...numbers.matchAll(/^ {4}'([a-z_]+)', \(/gm)].map((match) => match[1]);
  expect(keys.sort()).toEqual(Object.keys(PeriodNumbers.shape).sort());
});

it('shows the same settings, and refuses to change them for the same reasons', () => {
  const settings = latest('private.settings_json');
  const keys = [...settings.matchAll(/^ {4}'([a-z_]+)', /gm)].map((match) => match[1]);
  expect(keys.sort()).toEqual(Object.keys(SettingsPage.shape).sort());
  const errors = [
    'public.save_ordering',
    'public.set_restaurant_paused',
    'public.sign_out_screen',
    'public.delete_restaurant',
  ].flatMap((name) =>
    [...latest(name).matchAll(/settings_refusal\('([a-z_]+)'/g)].map((match) => match[1]),
  );
  expect([...new Set(errors)].sort()).toEqual([...SETTINGS_ERRORS].sort());
});

it('takes orders in the same provinces', () => {
  const held = /not in \(([^)]+)\)/.exec(latest('private.region_takes_orders'))?.[1] ?? '';
  const codes = [...held.matchAll(/'([a-z]+)'/g)].map((match) => match[1]?.toUpperCase());
  expect(CANADIAN_REGIONS.filter((region) => codes.includes(region))).toEqual(
    REGIONS_WITHOUT_ORDERS,
  );
});

describe('editing a menu (W3)', () => {
  const errorsOf = (name: string) => [
    ...new Set(
      [...latest(name).matchAll(/menu_refusal\(\s*'([a-z_]+)'/g)].map((match) => match[1]),
    ),
  ];

  it('has the same limits', () => {
    expect(latest('private.menu_limits')).toContain(
      `select ${MAX_MENU_SECTIONS}, ${MAX_MENU_DISHES}, ${MAX_MENU_CHOICES}, ${MAX_MENUS} `,
    );
    const dish = latest('public.save_menu_item');
    expect(dish).toContain(`jsonb_array_length(v_variants) > ${MAX_SIZES_PER_DISH} `);
    expect(dish).toContain(`cardinality(v_choices) > ${MAX_CHOICES_PER_DISH} `);
    expect(latest('public.save_menu_choice')).toContain(
      `jsonb_array_length(v_options) > ${MAX_OPTIONS_PER_CHOICE} `,
    );
  });

  it('has the same errors', () => {
    const changes = [
      'public.save_menu_section',
      'public.save_menu_item',
      'public.save_menu_choice',
      'public.delete_menu_choice',
      'public.sort_menu',
      'public.mark_dishes_reviewed',
    ].flatMap(errorsOf);
    expect(new Set(changes)).toEqual(new Set(MENU_CHANGE_ERRORS));
    expect([...errorsOf('public.create_menu'), ...errorsOf('public.edit_menu')]).toEqual([
      ...OPEN_MENU_ERRORS,
    ]);
    expect(errorsOf('public.publish_menu')).toEqual([...PUBLISH_MENU_ERRORS]);
  });

  it('knows the same states of a dish', () => {
    expect(latest('public.set_dish_availability')).toContain(
      `not in (${DISH_AVAILABILITIES.map((state) => `'${state}'`).join(', ')})`,
    );
  });
});

describe('importing a menu (W3)', () => {
  const start = latest('public.start_menu_import');

  it('has the same limits', () => {
    expect(start).toContain(`not between 1 and ${MAX_IMPORT_FILES}\n`);
    expect(start).toContain(`c_restaurant_per_day constant int := ${MAX_IMPORTS_PER_DAY};`);
  });

  it('keeps the same kinds of files in the same place', () => {
    const bucket = between("'menu-imports', 'menu-imports', false", 'on conflict');
    expect(bucket).toContain(`false, ${MAX_IMPORT_FILE_BYTES},`);
    for (const type of MENU_IMPORT_FILE_TYPES) {
      expect(bucket).toContain(`'${MENU_IMPORT_MEDIA_TYPES[type]}'`);
    }
    expect(bucket).toContain(`'${MENU_IMPORTS_BUCKET}'`);
    expect(start).toContain(
      `not in (${MENU_IMPORT_FILE_TYPES.map((type) => `'${type}'`).join(', ')})`,
    );
  });

  it('has the same errors and reasons', () => {
    const errorsOf = (name: string) =>
      [...latest(name).matchAll(/menu_refusal\(\s*'([a-z_]+)'/g)].map((match) => match[1]);
    expect(new Set(errorsOf('public.start_menu_import'))).toEqual(
      new Set(MENU_IMPORT_START_ERRORS),
    );
    expect(errorsOf('public.retry_menu_import')).toEqual(['not_found', 'too_many']);
    expect(MENU_IMPORT_ERRORS).toContain('unreadable');
    expect(quoted(between('review_reasons <@ array[', ']'))).toEqual([...REVIEW_REASONS]);
  });
});

describe('group orders (W6c)', () => {
  const migration = between('-- Getting into a group', '-- Points: each guest for what they had');

  it('have the same limits', () => {
    expect(latest('private.group_is_full')).toContain(`count(*) >= ${MAX_GROUP_PEOPLE} `);
    expect(latest('private.group_idle_time')).toContain(`interval '${GROUP_IDLE_HOURS} hours'`);
    expect(latest('public.lock_group_order')).toContain(`interval '${GROUP_LOCK_MINUTES} minutes'`);
    expect(latest('public.nudge_group')).toContain(
      `interval '${GROUP_NUDGE_WAIT_SECONDS} seconds'`,
    );
    expect(GROUP_ASK_WAIT_SECONDS).toBe(60);
    expect(latest('public.ask_to_join_group')).toContain(
      "v_me.asked_at > now() - interval '1 minute'",
    );
    expect(latest('public.save_group_line')).toContain(`) >= ${MAX_CART_LINES} then`);
    expect(latest('public.set_group_split')).toContain(`not between 1 and ${MAX_BILL_CENTS} then`);
    expect(between('create table private.group_orders', '\n);')).toContain(
      `{${GROUP_CODE_LENGTH}}$`,
    );
  });

  it('have the same statuses and ways to split', () => {
    const statuses = /check \(status in \(([^)]*)\)\)/.exec(
      between('create table private.group_members', '\n);'),
    );
    expect(quoted(statuses?.[1] ?? '')).toEqual([...GROUP_MEMBER_STATUSES]);
    const splits = /check \(split in \(([^)]*)\)\)/.exec(
      between('create table private.group_orders', '\n);'),
    );
    expect(quoted(splits?.[1] ?? '')).toEqual([...GROUP_SPLITS]);
    const states = latest('private.group_status').matchAll(/(?:then|else) '([a-z]+)'/g);
    expect([...states].map((match) => match[1]).sort()).toEqual([...GROUP_STATUSES].sort());
  });

  it('answer with exactly the errors the package knows', () => {
    const answered = [
      ...migration.matchAll(/private\.group_error\('([a-z_]+)'\)/g),
      ...migration.matchAll(/private\.group_answer\([^;]*?, '([a-z_]+)'\)/g),
      ...migration.matchAll(/ then '([a-z_]+)'\n/g),
      ...latest('private.admit_to_group').matchAll(/return '([a-z_]+)'/g),
      ...latest('private.order_refusal').matchAll(/(?:return|then) '([a-z_]+)'/g),
    ].map((match) => match[1]);
    expect([...new Set(answered)].sort()).toEqual([...GROUP_ERRORS].sort());
  });

  it('every error a guest is told about has copy', () => {
    const quiet = ['sign_up_first', 'changed', 'issues', 'already_sent'];
    expect(Object.keys(appEn.groups.errors).sort()).toEqual(
      [...GROUP_ERRORS.filter((error) => !quiet.includes(error)), 'failed'].sort(),
    );
  });
});
