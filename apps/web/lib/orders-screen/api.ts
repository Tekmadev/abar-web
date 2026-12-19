import 'server-only';

import {
  CloseGroupResult,
  DevicePairingResult,
  type ManagedRestaurant,
  ManagedRestaurants,
  OrdersBoard,
  type SetGroupMemberPaidInput,
  SetGroupMemberPaidResult,
  type SetOrderStatusInput,
  SetOrderStatusResult,
} from '@tekmadev/abar-shared/schemas';
import { z } from 'zod';

import { parse, request } from '@/lib/auth/user-api';

/**
 * The Orders screen's database calls (docs/DATA_MODEL.md, "Orders screens"), as the caller whose
 * token is given: an owner or manager setting a screen up, or the screen's own session. Postgres
 * checks who may do what; answers are checked against the shared schemas here. Failures throw a
 * `UserApiError` (lib/auth/user-api.ts): `signed_out` when the database refuses the caller.
 */

/** The restaurants the signed-in person runs, as owner or manager. */
export async function getManagedRestaurants(accessToken: string): Promise<ManagedRestaurant[]> {
  const answer = await request('rpc/get_managed_restaurants', accessToken, {
    method: 'POST',
    body: {},
  });
  return parse(ManagedRestaurants, answer, 'get_managed_restaurants');
}

const PairingCode = z.string().regex(/^[0-9a-f]{64}$/);

/** A one-time code, good for ten minutes, that makes one session the restaurant's screen. */
export async function startDevicePairing(
  accessToken: string,
  restaurantId: string,
  label: string,
): Promise<string> {
  const answer = await request('rpc/start_device_pairing', accessToken, {
    method: 'POST',
    body: { p_restaurant_id: restaurantId, p_label: label },
  });
  return parse(PairingCode, answer, 'start_device_pairing');
}

/** Run as the screen's new anonymous session: ties it to the restaurant. */
export async function completeDevicePairing(
  accessToken: string,
  code: string,
): Promise<DevicePairingResult> {
  const answer = await request('rpc/complete_device_pairing', accessToken, {
    method: 'POST',
    body: { p_code: code },
  });
  return parse(DevicePairingResult, answer, 'complete_device_pairing');
}

/** The screen's board, or null when the session is not an active screen (signed out). */
export async function getOrdersBoard(accessToken: string): Promise<OrdersBoard | null> {
  const answer = await request('rpc/get_orders_board', accessToken, { method: 'POST', body: {} });
  return parse(OrdersBoard.nullable(), answer, 'get_orders_board');
}

/** Moves an order one step, from the status the screen showed. */
export async function setOrderStatus(
  accessToken: string,
  input: SetOrderStatusInput,
): Promise<SetOrderStatusResult> {
  const answer = await request('rpc/set_order_status', accessToken, {
    method: 'POST',
    body: {
      p_order_id: input.orderId,
      p_from: input.from,
      p_to: input.to,
      p_reason: input.reason ?? null,
    },
  });
  return parse(SetOrderStatusResult, answer, 'set_order_status');
}

/** Ticks a guest's part of a group's bill as paid, or takes the tick back. */
export async function setGroupMemberPaid(
  accessToken: string,
  input: SetGroupMemberPaidInput,
): Promise<SetGroupMemberPaidResult> {
  const answer = await request('rpc/set_group_member_paid', accessToken, {
    method: 'POST',
    body: { p_group_id: input.groupId, p_member_id: input.memberId, p_cents: input.cents },
  });
  return parse(SetGroupMemberPaidResult, answer, 'set_group_member_paid');
}

/** Ends a group for its guests and takes its bill off the board. */
export async function closeGroup(accessToken: string, groupId: string): Promise<CloseGroupResult> {
  const answer = await request('rpc/close_group_from_screen', accessToken, {
    method: 'POST',
    body: { p_group_id: groupId },
  });
  return parse(CloseGroupResult, answer, 'close_group_from_screen');
}

/** Signs this screen out: it shows no orders until it is set up again. */
export async function leaveOrdersScreen(accessToken: string): Promise<boolean> {
  const answer = await request('rpc/leave_orders_screen', accessToken, {
    method: 'POST',
    body: {},
  });
  return parse(z.boolean(), answer, 'leave_orders_screen');
}
