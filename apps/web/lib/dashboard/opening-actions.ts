'use server';

import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import { TableLabel, TableLabels, Uuid, WelcomeGiftInput } from '@tekmadev/abar-shared/schemas';
import { refresh } from 'next/cache';

import { answerAs } from '@/lib/auth/answer-as';
import { currentSession } from '@/lib/auth/server';

import {
  addCounterCode,
  addTables,
  openRestaurant,
  removeTable,
  renameTable,
  saveWelcomeGift,
} from './opening-api';
import type { OpeningActionResult } from './opening-flow';
import { getRestaurantSetup } from './setup-api';

/**
 * The server actions of the QR codes page and of setup's last steps. Each is a public POST
 * endpoint: every input is checked here, Postgres decides who may do what, and none throws to the
 * browser. A change, and a sign-in that ended, bring the page back up to date in the same answer.
 */
async function change(
  run: (accessToken: string) => Promise<OpeningActionResult>,
): Promise<OpeningActionResult> {
  const result = await answerAs(currentSession, 'opening', run);
  if (result.ok || ['signed_out', 'not_found', 'not_ready'].includes(result.error)) refresh();
  return result;
}

const NOT_FOUND = { ok: false, error: 'not_found' } as const;
const INVALID = { ok: false, error: 'invalid' } as const;
/** What an offer's title holds in the database. A restaurant's own name can be as long. */
const MAX_TITLE = 80;

/** "Make the codes" and "Add tables". */
export async function addTablesAction(
  restaurantId: unknown,
  labels: unknown,
): Promise<OpeningActionResult> {
  const restaurant = Uuid.safeParse(restaurantId);
  const tables = TableLabels.safeParse(labels);
  if (!restaurant.success) return NOT_FOUND;
  if (!tables.success) return INVALID;
  return change((accessToken) => addTables(accessToken, restaurant.data, tables.data));
}

/** "Save" in a table's form. */
export async function renameTableAction(
  tableId: unknown,
  label: unknown,
): Promise<OpeningActionResult> {
  const table = Uuid.safeParse(tableId);
  const name = TableLabel.safeParse(label);
  if (!table.success) return NOT_FOUND;
  if (!name.success) return INVALID;
  return change((accessToken) => renameTable(accessToken, table.data, name.data));
}

/** "Remove this table", after the question. */
export async function removeTableAction(tableId: unknown): Promise<OpeningActionResult> {
  const table = Uuid.safeParse(tableId);
  if (!table.success) return NOT_FOUND;
  return change((accessToken) => removeTable(accessToken, table.data));
}

/** "Add a code for the whole restaurant". */
export async function addCounterCodeAction(restaurantId: unknown): Promise<OpeningActionResult> {
  const restaurant = Uuid.safeParse(restaurantId);
  if (!restaurant.success) return NOT_FOUND;
  return change((accessToken) => addCounterCode(accessToken, restaurant.data));
}

/** The gift step's "Save and continue". The gift's name comes from the restaurant's. */
export async function saveGiftAction(
  restaurantId: unknown,
  gift: unknown,
): Promise<OpeningActionResult> {
  const restaurant = Uuid.safeParse(restaurantId);
  const input = WelcomeGiftInput.safeParse(gift);
  if (!restaurant.success) return NOT_FOUND;
  if (!input.success) return INVALID;
  return change(async (accessToken) => {
    const setup = await getRestaurantSetup(accessToken, restaurant.data);
    if (setup === null) return NOT_FOUND;
    return saveWelcomeGift(accessToken, restaurant.data, {
      ...input.data,
      title: tStaff('setup.gift.name', { restaurant: setup.name }).slice(0, MAX_TITLE),
    });
  });
}

/** "Open now". */
export async function openRestaurantAction(restaurantId: unknown): Promise<OpeningActionResult> {
  const restaurant = Uuid.safeParse(restaurantId);
  if (!restaurant.success) return NOT_FOUND;
  return change((accessToken) => openRestaurant(accessToken, restaurant.data));
}
