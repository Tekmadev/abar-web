/**
 * The database and this package each hold some of the same lists (tag codes, badges, the
 * code alphabet, features, order transitions, enum values). These tests read the migrations
 * and the generated types and fail when the two drift apart.
 */
import { readdirSync, readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import {
  ALLERGEN_CODES,
  CODE_ALPHABET,
  DIET_CODES,
  ITEM_BADGES,
  LEAD_LIMITS,
  LEAD_LOCALES,
  TAG_CODES,
  TAG_STATUSES,
  tagKind,
} from '../constants';
import { en } from '../copy';
import { FEATURES } from '../features';
import { LEGAL_TEXT_SHA256, LEGAL_VERSIONS } from '../legal';
import { ORDER_TRANSITIONS } from '../rules/orders';
import type { CartIssueCode } from '../rules/pricing';
import {
  AUTOMATION_KINDS,
  OFFER_KINDS,
  ORDER_CHANNELS,
  ORDER_STATUSES,
  ORDERING_MODES,
  POS_PROVIDERS,
  RESTAURANT_STATUSES,
  REWARD_STATUSES,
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
  ] as const)('%s', (name, values) => {
    expect(enums[name]).toEqual(values);
  });

  it('every redemption result has copy for staff', () => {
    expect(Object.keys(en.redeemResult)).toEqual([...enums.redemption_result]);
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
  expect(Object.keys(en.cartIssue).sort()).toEqual(Object.keys(codes).sort());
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
