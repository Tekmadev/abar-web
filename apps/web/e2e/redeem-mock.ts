/**
 * Staff redeem and the owner's Staff page in the Supabase stand-in (supabase-mock.ts): staff and
 * their PINs, unlocking a screen, checking and redeeming a code, points for a guest's bill, and
 * what happened, with the database's rules (docs/DATA_MODEL.md, "Staff and redeeming") from the
 * shared package. It leaves out what no test needs: the limits' windows never end, and a visit always earns a point.
 */
import { randomUUID } from 'node:crypto';

import {
  BILL_UNDO_MINUTES,
  MAX_BILL_CENTS,
  MAX_STAFF_ACTIVITY,
  MAX_STAFF_NAME_LENGTH,
  MAX_TODAYS_REDEMPTIONS,
  PIN_LIMIT,
  REWARD_CODE_LIMIT,
} from '@tekmadev/abar-shared/constants';
import {
  checkRedeemable,
  isEasyPin,
  isStaffPin,
  localMoment,
  normalizeAccountCode,
  normalizeRewardCode,
  pointsForSpend,
} from '@tekmadev/abar-shared/rules';
import type {
  BillReceipt,
  RecentBill,
  RedemptionActivity,
  RedemptionResult,
  RewardRules,
  StaffError,
  StaffMember,
  StaffReward,
} from '@tekmadev/abar-shared/schemas';

export interface MockStaff {
  id: string;
  slug: string;
  name: string;
  pin: string | null;
  lastUsedAt: string | null;
}

/** A reward at a restaurant, whoever claimed it. */
export interface MockReward {
  id: string;
  code: string;
  slug: string;
  title: string;
  description: string;
  /** What the guest paid in points; missing for a gift. */
  pointsSpent?: number;
  rules: RewardRules;
  /** The order that brought it, for a welcome gift. */
  orderId?: string;
  /** For the guest's next visit: not before. */
  startsAt?: Date;
  expiresAt: Date;
  redeemedAt: Date | null;
  redeemedBy: string | null;
  guest: { firstName: string; joinedAt: Date; visits: number };
}

const rewardName = (reward: MockReward | undefined) =>
  reward === undefined
    ? null
    : reward.pointsSpent === undefined
      ? reward.description
      : reward.title;

/** A guest with an account code, at Bella Casa. */
export interface MockGuest {
  code: string;
  firstName: string;
  points: number;
  /** What they ordered through Abar on this visit, until a bill counts it. */
  orderCents: number;
  /** The same for everyone in their group, or null when they ordered alone. */
  tableOrderCents: number | null;
  visits: number;
  recentBill: RecentBill | null;
}

interface MockBill {
  id: string;
  requestId: string;
  guest: MockGuest;
  attempt: Attempt;
  receipt: BillReceipt;
}

/** An Orders screen, as supabase-mock.ts keeps it. */
export interface MockScreen {
  id: string;
  label: string;
  slug: string;
}

interface Attempt {
  slug: string;
  screenId: string;
  activity: RedemptionActivity;
  staffId: string | null;
}

export interface RedeemState {
  staff: MockStaff[];
  attempts: Attempt[];
  /** Who each screen is unlocked for. */
  unlocked: Map<string, string>;
  guests: MockGuest[];
  bills: MockBill[];
}

/** Bella Casa's people. The other restaurants have nobody with a PIN. */
export const MOCK_STAFF = { ana: { name: 'Ana', pin: '4827' }, leo: { name: 'Leo', pin: '5093' } };

export function newRedeemState(): RedeemState {
  return {
    staff: Object.values(MOCK_STAFF).map(({ name, pin }) => ({
      id: randomUUID(),
      slug: 'bella-casa',
      name,
      pin,
      lastUsedAt: null,
    })),
    attempts: [],
    unlocked: new Map(),
    guests: [],
    bills: [],
  };
}

type Profile = Record<string, unknown>;
type Answer = readonly [number, unknown];

function log(
  state: RedeemState,
  screen: MockScreen,
  result: RedemptionResult,
  about: { code?: string; staff?: MockStaff; reward?: MockReward } = {},
): void {
  state.attempts.unshift({
    slug: screen.slug,
    screenId: screen.id,
    staffId: about.staff?.id ?? null,
    activity: {
      id: randomUUID(),
      at: new Date().toISOString(),
      result,
      code: about.code ?? null,
      staff_name: about.staff?.name ?? null,
      screen: screen.label,
      // As the database: a gift is its description, a reward bought with points its title.
      reward: rewardName(about.reward),
      guest_first_name: about.reward?.guest.firstName ?? null,
      points: null,
      amount_cents: null,
      currency: null,
    },
  });
}

const tries = (state: RedeemState, screen: MockScreen, result: RedemptionResult) =>
  state.attempts.filter(
    (attempt) => attempt.screenId === screen.id && attempt.activity.result === result,
  ).length;

const inMinutes = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();

const today = (state: RedeemState, slug: string) =>
  state.attempts
    .filter(
      ({ slug: at, activity }) =>
        at === slug && (activity.reward !== null || activity.points !== null),
    )
    .slice(0, MAX_TODAYS_REDEMPTIONS)
    .map((attempt) => attempt.activity);

const withPin = (state: RedeemState, slug: string) =>
  state.staff.filter((person) => person.slug === slug && person.pin !== null);

function staffReward(reward: MockReward): StaffReward {
  const { minSpendCents, dineInOnly, validDays, validTime } = reward.rules;
  return {
    id: reward.id,
    code: reward.code,
    title: reward.title,
    description: reward.description,
    points_spent: reward.pointsSpent ?? null,
    starts_at: reward.startsAt?.toISOString() ?? null,
    rules: { minSpendCents, dineInOnly, validDays, validTime },
    expires_at: reward.expiresAt.toISOString(),
    redeemed_at: reward.redeemedAt?.toISOString() ?? null,
    redeemed_by: reward.redeemedBy,
    guest: {
      first_name: reward.guest.firstName,
      joined_at: reward.guest.joinedAt.toISOString(),
      visit_number: reward.guest.visits + 1,
    },
  };
}

/** $1 is 10 points. */
const CENTS_PER_POINT = 10;

/** Finding a guest by their account code, and the points for their bill. */
function answerBill(
  state: RedeemState,
  name: string,
  args: Record<string, unknown>,
  screen: MockScreen,
  staff: MockStaff,
  currency: string,
): Answer {
  if (name === 'rpc/undo_bill') {
    const bill = state.bills.find((each) => each.id === args.p_bill_id);
    if (bill === undefined) return [200, { ok: false, error: 'not_found' }];
    if (!bill.receipt.undone) {
      bill.guest.points -= bill.receipt.points;
      bill.guest.recentBill = null;
      bill.attempt.activity.result = 'points_undone';
      bill.receipt = { ...bill.receipt, undone: true, points_balance: bill.guest.points };
    }
    return [200, { ok: true, bill: bill.receipt }];
  }
  if (tries(state, screen, 'not_found') >= REWARD_CODE_LIMIT.tries) {
    const until = inMinutes(REWARD_CODE_LIMIT.minutes);
    return [200, { ok: false, error: 'rate_limited', retry_at: until }];
  }
  const code = normalizeAccountCode(typeof args.p_code === 'string' ? args.p_code : '');
  const guest = state.guests.find((each) => each.code === code);
  if (guest === undefined) {
    log(state, screen, 'not_found', { staff });
    return [200, { ok: false, error: 'not_found' }];
  }
  if (name === 'rpc/find_guest') {
    return [
      200,
      {
        ok: true,
        guest: {
          first_name: guest.firstName,
          joined_at:
            guest.visits === 0 ? null : new Date(Date.now() - 30 * 86_400_000).toISOString(),
          visit_number: guest.visits + 1,
          points_balance: guest.points,
        },
        order_cents: guest.orderCents,
        table_order_cents: guest.tableOrderCents,
        recent_bill: guest.recentBill,
      },
    ];
  }
  const again = state.bills.find((each) => each.requestId === args.p_request_id);
  if (again !== undefined) return [200, { ok: true, bill: again.receipt }];
  const amount = typeof args.p_amount_cents === 'number' ? args.p_amount_cents : 0;
  if (amount < 1 || amount > MAX_BILL_CENTS) return [200, { ok: false, error: 'invalid_amount' }];
  if (guest.recentBill !== null && args.p_again !== true) {
    return [200, { ok: false, error: 'confirm_again', recent_bill: guest.recentBill }];
  }
  const orderCents =
    args.p_for_table === true ? (guest.tableOrderCents ?? guest.orderCents) : guest.orderCents;
  const points = pointsForSpend(amount - orderCents, { centsPerPoint: CENTS_PER_POINT });
  if (points === 0) return [200, { ok: false, error: 'no_points' }];
  const at = new Date().toISOString();
  guest.points += points;
  guest.recentBill = { at, amount_cents: amount, points, staff_name: staff.name };
  staff.lastUsedAt = at;
  const id = randomUUID();
  const attempt: Attempt = {
    slug: screen.slug,
    screenId: screen.id,
    staffId: staff.id,
    activity: {
      id,
      at,
      result: 'points',
      code: null,
      staff_name: staff.name,
      screen: screen.label,
      reward: null,
      guest_first_name: guest.firstName,
      points,
      amount_cents: amount,
      currency,
    },
  };
  state.attempts.unshift(attempt);
  const receipt: BillReceipt = {
    id,
    guest_first_name: guest.firstName,
    amount_cents: amount,
    order_cents: orderCents,
    currency,
    points,
    points_balance: guest.points,
    undo_until: inMinutes(BILL_UNDO_MINUTES),
    undone: false,
  };
  guest.orderCents = 0;
  guest.tableOrderCents = null;
  state.bills.push({ id, requestId: String(args.p_request_id), guest, attempt, receipt });
  return [200, { ok: true, bill: receipt }];
}

/** The screen's functions. `screen` is null when the caller is not an active Orders screen. */
export function answerRedeem(
  state: RedeemState,
  name: string,
  args: Record<string, unknown>,
  screen: MockScreen | null,
  profile: Profile | undefined,
  rewards: readonly MockReward[],
): Answer {
  const signedOut = [200, { ok: false, error: 'signed_out' }] as const;
  const active = screen !== null && profile !== undefined ? { screen, profile } : null;
  const staff =
    active === null
      ? undefined
      : state.staff.find((person) => person.id === state.unlocked.get(active.screen.id));
  switch (name) {
    case 'rpc/get_redeem_screen': {
      if (active === null) return [200, null];
      const { slug } = active.screen;
      return [
        200,
        {
          restaurant: {
            id: active.profile.id,
            slug,
            name: active.profile.name,
            logo_path: active.profile.logo_path,
            theme: active.profile.theme,
            timezone: active.profile.timezone,
            currency: active.profile.currency,
          },
          device: { id: active.screen.id, label: active.screen.label },
          staff: staff === undefined ? null : { id: staff.id, name: staff.name },
          staff_ready: withPin(state, slug).length > 0,
          locked_until:
            tries(state, active.screen, 'invalid_pin') >= PIN_LIMIT.tries
              ? inMinutes(PIN_LIMIT.minutes)
              : null,
          // A restaurant gives points unless it says not to; here every one does.
          cents_per_point: CENTS_PER_POINT,
          today: staff === undefined ? [] : today(state, slug),
          server_time: new Date().toISOString(),
        },
      ];
    }
    case 'rpc/unlock_redeem': {
      if (active === null) return signedOut;
      const { slug } = active.screen;
      if (withPin(state, slug).length === 0) return [200, { ok: false, error: 'no_staff' }];
      const limited = [
        200,
        { ok: false, error: 'rate_limited', retry_at: inMinutes(PIN_LIMIT.minutes) },
      ] as const;
      if (tries(state, active.screen, 'invalid_pin') >= PIN_LIMIT.tries) return limited;
      const person = withPin(state, slug).find((each) => each.pin === args.p_pin);
      if (person === undefined) {
        log(state, active.screen, 'invalid_pin');
        const left = PIN_LIMIT.tries - tries(state, active.screen, 'invalid_pin');
        return left === 0 ? limited : [200, { ok: false, error: 'invalid_pin', tries_left: left }];
      }
      state.unlocked.set(active.screen.id, person.id);
      person.lastUsedAt = new Date().toISOString();
      return [
        200,
        { ok: true, staff: { id: person.id, name: person.name }, today: today(state, slug) },
      ];
    }
    case 'rpc/lock_redeem': {
      return [200, active !== null && state.unlocked.delete(active.screen.id)];
    }
    case 'rpc/find_guest':
    case 'rpc/add_bill':
    case 'rpc/undo_bill': {
      if (active === null) return signedOut;
      if (staff === undefined) return [200, { ok: false, error: 'locked' }];
      return answerBill(state, name, args, active.screen, staff, String(active.profile.currency));
    }
    default: {
      // rpc/check_reward and rpc/redeem_reward
      if (active === null) return signedOut;
      if (staff === undefined) return [200, { ok: false, error: 'locked' }];
      const code = normalizeRewardCode(typeof args.p_code === 'string' ? args.p_code : '') ?? '';
      if (tries(state, active.screen, 'not_found') >= REWARD_CODE_LIMIT.tries) {
        const until = inMinutes(REWARD_CODE_LIMIT.minutes);
        return [200, { ok: false, error: 'rate_limited', retry_at: until }];
      }
      const reward = rewards.find((each) => each.code === code && each.slug === active.screen.slug);
      if (reward === undefined) {
        log(state, active.screen, 'not_found', { code, staff });
        return [200, { ok: false, error: 'not_found' }];
      }
      const now = new Date();
      const check = checkRedeemable(
        {
          status: reward.redeemedAt === null ? 'active' : 'redeemed',
          starts_at: reward.startsAt?.toISOString() ?? null,
          expires_at: reward.expiresAt.toISOString(),
          rules_snapshot: reward.rules,
        },
        now,
        localMoment(now, String(active.profile.timezone)),
      );
      if (!check.ok) {
        log(state, active.screen, check.reason, { code, staff, reward });
        return [200, { ok: false, error: check.reason, reward: staffReward(reward) }];
      }
      if (name === 'rpc/check_reward') return [200, { ok: true, reward: staffReward(reward) }];
      if ((reward.rules.minSpendCents ?? 0) > 0 && args.p_min_spend_confirmed !== true) {
        return [200, { ok: false, error: 'confirm_min_spend', reward: staffReward(reward) }];
      }
      const shown = { ...staffReward(reward), redeemed_at: now.toISOString() };
      reward.redeemedAt = now;
      reward.redeemedBy = staff.name;
      reward.guest.visits += 1;
      staff.lastUsedAt = now.toISOString();
      log(state, active.screen, 'redeemed', { code, staff, reward });
      return [
        200,
        {
          ok: true,
          reward: { ...shown, redeemed_by: staff.name },
        },
      ];
    }
  }
}

const refusedChange = (error: StaffError) => [200, { ok: false, error }] as const;

/** The Staff page's functions. `managed`: the restaurants the caller runs, by id. */
export function answerStaff(
  state: RedeemState,
  name: string,
  args: Record<string, unknown>,
  managed: ReadonlyMap<string, { slug: string; timezone: string }>,
): Answer {
  const notAllowed = [403, { code: '42501', message: 'permission denied' }] as const;
  const member = (person: MockStaff): StaffMember => ({
    id: person.id,
    name: person.name,
    active: person.pin !== null,
    has_pin: person.pin !== null,
    last_used_at: person.lastUsedAt,
    redeemed_30_days: state.attempts.filter(
      (attempt) => attempt.staffId === person.id && attempt.activity.result === 'redeemed',
    ).length,
  });
  const pin = typeof args.p_pin === 'string' ? args.p_pin : '';
  const pinProblem = (slug: string, id: string | null): StaffError | null => {
    if (!isStaffPin(pin)) return 'invalid_pin';
    if (isEasyPin(pin)) return 'easy_pin';
    const taken = withPin(state, slug).some((each) => each.pin === pin && each.id !== id);
    return taken ? 'pin_taken' : null;
  };
  const restaurant = managed.get(
    typeof args.p_restaurant_id === 'string' ? args.p_restaurant_id : '',
  );
  const slug = restaurant?.slug;
  const person = state.staff.find(
    (each) =>
      each.id === args.p_staff_id && [...managed.values()].some((run) => run.slug === each.slug),
  );
  switch (name) {
    case 'rpc/get_staff': {
      if (restaurant === undefined) return notAllowed;
      return [
        200,
        {
          timezone: restaurant.timezone,
          staff: state.staff
            .filter((each) => each.slug === slug)
            .map(member)
            .sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name)),
          activity: state.attempts
            .filter((attempt) => attempt.slug === slug)
            .slice(0, MAX_STAFF_ACTIVITY)
            .map((attempt) => attempt.activity),
          server_time: new Date().toISOString(),
        },
      ];
    }
    case 'rpc/add_staff': {
      if (slug === undefined) return notAllowed;
      const typed = typeof args.p_name === 'string' ? args.p_name.trim() : '';
      if (typed === '' || typed.length > MAX_STAFF_NAME_LENGTH)
        return refusedChange('invalid_name');
      const problem = pinProblem(slug, null);
      if (problem !== null) return refusedChange(problem);
      const added: MockStaff = { id: randomUUID(), slug, name: typed, pin, lastUsedAt: null };
      state.staff.push(added);
      return [200, { ok: true, staff: member(added) }];
    }
    case 'rpc/set_staff_pin': {
      if (person === undefined) return refusedChange('not_found');
      const problem = pinProblem(person.slug, person.id);
      if (problem !== null) return refusedChange(problem);
      person.pin = pin;
      break;
    }
    default: {
      // rpc/remove_staff
      if (person === undefined) return refusedChange('not_found');
      person.pin = null;
    }
  }
  for (const [screenId, id] of state.unlocked) {
    if (id === person.id) state.unlocked.delete(screenId);
  }
  return [200, { ok: true, staff: member(person) }];
}
