import { z } from 'zod';

import {
  CODE_ALPHABET,
  GROUP_CODE_LENGTH,
  MAX_ITEM_NOTES_LENGTH,
  MAX_ITEM_QUANTITY,
  MAX_SUBTOTAL_CENTS,
  MAX_TABLE_LABEL_LENGTH,
} from '../constants';
import { Cents, CurrencyCode, Timestamp, Uuid } from './common';
import { ORDER_STATUSES, PlacedOrder, PlaceOrderIssue } from './orders';

/**
 * Group orders (docs/GROUP_ORDERING.md): friends at one table order together from their own
 * phones. The server holds the shared order; a phone shows `Group` and asks for it again when
 * `GroupBroadcast` says that it changed.
 */

/** `locked`: the host is checking the order, until `locked_until`. */
export const GROUP_STATUSES = ['open', 'locked', 'closed'] as const;
export type GroupStatus = (typeof GROUP_STATUSES)[number];

/** Someone's place in a group. `declined` and `removed` can ask again from the table's code. */
export const GROUP_MEMBER_STATUSES = ['asking', 'in', 'declined', 'left', 'removed'] as const;
export type GroupMemberStatus = (typeof GROUP_MEMBER_STATUSES)[number];

/** Who pays: the host all of it, everyone the same, or everyone what they had. */
export const GROUP_SPLITS = ['host', 'even', 'own'] as const;
export type GroupSplit = (typeof GROUP_SPLITS)[number];

/**
 * Why a group function did nothing. Each has copy under `groups.errors` (`/copy/app`), except the
 * ones a phone acts on: `sign_up_first`, `changed`, `issues` and `already_sent`.
 */
export const GROUP_ERRORS = [
  /** The guest has not finished signing up. */
  'sign_up_first',
  /** No such group, or the caller is not in it (any more). */
  'not_found',
  /** The host or the staff ended the group, or nothing changed in it for GROUP_IDLE_HOURS. */
  'closed',
  /** Only the host does this. The host can change: read the group again. */
  'not_host',
  /** The guest is in another open group. From `start_group_order` with that group. */
  'in_another_group',
  'full',
  /** The host took them out, so the link does not let them in. They can ask from the table. */
  'removed',
  /** With `retry_at`, but for starting groups (ten an hour). */
  'too_soon',
  'restaurant_unavailable',
  'ordering_off',
  'restaurant_closed',
  'too_many_orders',
  'table_not_found',
  /** The host is checking the order. */
  'locked',
  /** Another member's dish. */
  'not_yours',
  /** The dish is in a round that was sent. Nothing to tell the guest: read the group again. */
  'already_sent',
  'too_many_lines',
  'nothing_to_send',
  /** The order is not the one the host checked: lock it again and show it. */
  'changed',
  /** The kitchen cannot take the round as it is: see `issues`. */
  'issues',
  'invalid_amount',
  /** Staff ticked someone as paid, so the way of splitting stays. */
  'someone_paid',
  'member_not_found',
] as const;
export type GroupError = (typeof GROUP_ERRORS)[number];

export const GroupMember = z.object({
  id: Uuid,
  /** Null once the guest's account is deleted. */
  first_name: z.string().nullable(),
  /**
   * 0 for who started the group, then up in the order they came in. It never changes and is never
   * used again, so a member's color can follow it. Null while asking for the first time.
   */
  seat: z.int().min(0).nullable(),
  status: z.enum(GROUP_MEMBER_STATUSES),
  ready: z.boolean(),
});
export type GroupMember = z.infer<typeof GroupMember>;

/** A dish of the round being chosen. The app prices it for show, as a line of its own cart. */
export const GroupLine = z.object({
  id: Uuid,
  /** Who added it. */
  member_id: Uuid,
  for_everyone: z.boolean(),
  /** There is a note. `line.notes` holds it only for who wrote it, and the host while checking. */
  has_note: z.boolean(),
  line: z.object({
    itemId: Uuid,
    variantId: Uuid.nullable(),
    optionIds: z.array(Uuid),
    quantity: z.int().min(1).max(MAX_ITEM_QUANTITY),
    notes: z.string().max(MAX_ITEM_NOTES_LENGTH).nullable(),
  }),
});
export type GroupLine = z.infer<typeof GroupLine>;

/** A round the kitchen has. All of it is `get_my_order(order_id)`. */
export const GroupRound = z.object({
  order_id: Uuid,
  /** Counts from 1. */
  round: z.int().min(1),
  daily_number: z.int().min(1),
  status: z.enum(ORDER_STATUSES),
  subtotal_cents: z.int().min(0).max(MAX_SUBTOTAL_CENTS),
  created_at: Timestamp,
});
export type GroupRound = z.infer<typeof GroupRound>;

/** Who owes what, worked out by the server. Cancelled rounds are not on it. */
export const GroupBill = z.object({
  split: z.enum(GROUP_SPLITS),
  /** The rounds by Abar's prices, before tax and tip. */
  subtotal_cents: z.int().min(0),
  /** The paper bill's total as the host typed it. Another round, or a cancelled one, clears it. */
  total_cents: Cents.nullable(),
  /**
   * In the order of their seats: everyone in the group and those who left after they had
   * something. They add up to `total_cents`, or to `subtotal_cents` while that is null.
   */
  parts: z.array(
    z.object({
      member_id: Uuid,
      cents: z.int().min(0),
      /** What staff ticked as paid. A part can grow after it, so compare the two. */
      paid_cents: z.int().min(0),
    }),
  ),
});
export type GroupBill = z.infer<typeof GroupBill>;

export const GroupRestaurant = z.object({
  id: Uuid,
  slug: z.string().min(1),
  name: z.string().min(1),
  currency: CurrencyCode,
});
export type GroupRestaurant = z.infer<typeof GroupRestaurant>;

const GroupTable = z.string().min(1).max(MAX_TABLE_LABEL_LENGTH);

/** A group as one of its members sees it. */
export const Group = z.object({
  id: Uuid,
  /** Goes up with every change. A `GroupBroadcast` with a newer one means: read it again. */
  version: z.int().min(0),
  /** Goes up when a dish comes, goes or changes. `send_group_order` takes the one checked. */
  cart_version: z.int().min(0),
  status: z.enum(GROUP_STATUSES),
  started_at: Timestamp,
  /** While `locked`: when the lock ends by itself. */
  locked_until: Timestamp.nullable(),
  /** When the group ends if nothing changes, or when it ended. */
  closes_at: Timestamp,
  restaurant: GroupRestaurant,
  table_label: GroupTable,
  /** For `groupLink()`. Only the host has it, while the group is open. */
  code: z
    .string()
    .regex(new RegExp(`^[${CODE_ALPHABET}]{${String(GROUP_CODE_LENGTH)}}$`))
    .nullable(),
  /** Member ids. */
  me: Uuid,
  host: Uuid,
  /**
   * In the order of their seats: who is in, and who left or was taken out after a round. The host
   * also gets who is asking, at the end.
   */
  members: z.array(GroupMember),
  lines: z.array(GroupLine),
  rounds: z.array(GroupRound),
  bill: GroupBill,
});
export type Group = z.infer<typeof Group>;

const Answered = z.object({
  ok: z.literal(true),
  group_id: Uuid,
  /** The caller's own place in the group. */
  status: z.enum(GROUP_MEMBER_STATUSES),
  /** Where the group is, also for someone who waits to be let in. */
  restaurant: GroupRestaurant,
  table_label: GroupTable,
  /** Null unless `status` is `in`. */
  group: Group.nullable(),
});
const Refused = z.object({
  ok: z.literal(false),
  error: z.enum(GROUP_ERRORS),
  /** With `too_soon`, when it can be tried again. */
  retry_at: Timestamp.optional(),
  /** As in an answer without an error, for someone who is or was in the group. */
  group_id: Uuid.optional(),
  status: z.enum(GROUP_MEMBER_STATUSES).optional(),
  restaurant: GroupRestaurant.optional(),
  table_label: GroupTable.optional(),
  group: Group.nullable().optional(),
});

/** What every group function answers. `lock_group_order` and `send_group_order` add to it. */
export const GroupResult = z.discriminatedUnion('ok', [Answered, Refused]);
export type GroupResult = z.infer<typeof GroupResult>;

/** A problem with a group's round, as `PlaceOrderIssue`. `line_id` is null for all of it. */
export const GroupOrderIssue = PlaceOrderIssue.omit({ line: true }).extend({
  line_id: Uuid.nullable(),
});
export type GroupOrderIssue = z.infer<typeof GroupOrderIssue>;

/** `lock_group_order()`: the server's prices, and everything that is in the way of sending it. */
export const LockGroupResult = z.discriminatedUnion('ok', [
  Answered.extend({
    check: z.object({
      issues: z.array(GroupOrderIssue),
      /** The lines that can be priced. */
      lines: z.array(
        z.object({
          line_id: Uuid,
          unit_price_cents: Cents,
          line_total_cents: z.int().min(0),
        }),
      ),
      subtotal_cents: z.int().min(0),
    }),
  }),
  Refused,
]);
export type LockGroupResult = z.infer<typeof LockGroupResult>;

/**
 * `send_group_order()`. `replayed` is true when the request id was already used: the answer is the
 * order placed the first time.
 */
export const SendGroupResult = z.discriminatedUnion('ok', [
  Answered.extend({ replayed: z.boolean(), order: PlacedOrder }),
  Refused.extend({ issues: z.array(GroupOrderIssue).min(1).optional() }),
]);
export type SendGroupResult = z.infer<typeof SendGroupResult>;

/** `find_table_groups()`: the open groups at a table, newest first. */
export const TableGroups = z.array(z.object({ id: Uuid, started_at: Timestamp }));
export type TableGroups = z.infer<typeof TableGroups>;

/**
 * What Realtime sends on `group:<group id>`, as the events `changed` and `nudge`. `nudge` is for
 * the members in `member_ids`. Also read the group again after every reconnect.
 */
export const GroupBroadcast = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('changed'), version: z.int().min(0) }),
  z.object({ kind: z.literal('nudge'), version: z.int().min(0), member_ids: z.array(Uuid) }),
]);
export type GroupBroadcast = z.infer<typeof GroupBroadcast>;

/** The private Realtime topic of a group, for its members and those asking to join. */
export const groupTopic = (groupId: string): string => `group:${groupId}`;
