import { MAX_ITEM_QUANTITY } from '@tekmadev/abar-shared/constants';
import type { CartLineInput } from '@tekmadev/abar-shared/schemas';
import { useSyncExternalStore } from 'react';

/**
 * The diner's order on the web, kept in this browser only (localStorage), like the app's cart:
 * one restaurant at a time, lines in the order they were added. Nothing here is sent anywhere
 * yet: ordering from the phone comes later (W6), and the server will price every line again.
 */

export interface CartLine {
  /** Same dish with the same choices: same key, so adding it again adds to its quantity. */
  readonly key: string;
  readonly itemId: string;
  readonly variantId: string | null;
  readonly optionIds: readonly string[];
  readonly quantity: number;
}

export interface Cart {
  readonly slug: string;
  /** Shown when the diner starts an order at another restaurant ("Your order at X..."). */
  readonly restaurantName: string;
  readonly lines: readonly CartLine[];
}

export const CART_STORAGE_KEY = 'abar.order.v1';

export function lineKey(line: Pick<CartLineInput, 'itemId' | 'variantId' | 'optionIds'>): string {
  // Option order matters: the first free picks of a group are the first ones picked.
  return [line.itemId, line.variantId ?? '', line.optionIds.join(',')].join('|');
}

function isString(value: unknown): value is string {
  return typeof value === 'string';
}

/** A saved cart, or null when there is none or it is not one we wrote (never trust storage). */
export function parseCart(raw: string | null): Cart | null {
  if (raw === null) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof value !== 'object' || value === null) return null;
  const { slug, restaurantName, lines } = value as Record<string, unknown>;
  if (!isString(slug) || !isString(restaurantName) || !Array.isArray(lines)) return null;
  const parsed: CartLine[] = [];
  for (const entry of lines as unknown[]) {
    if (typeof entry !== 'object' || entry === null) return null;
    const { itemId, variantId, optionIds, quantity } = entry as Record<string, unknown>;
    if (
      !isString(itemId) ||
      !(variantId === null || isString(variantId)) ||
      !Array.isArray(optionIds) ||
      !optionIds.every(isString) ||
      typeof quantity !== 'number' ||
      !Number.isInteger(quantity) ||
      quantity < 1 ||
      quantity > MAX_ITEM_QUANTITY
    ) {
      return null;
    }
    const line = { itemId, variantId, optionIds, quantity };
    parsed.push({ ...line, key: lineKey(line) });
  }
  return { slug, restaurantName, lines: parsed };
}

// The store: one cart for the whole site, shared by every component that shows it.
const listeners = new Set<() => void>();
let cached: { raw: string | null; cart: Cart | null } | undefined;

function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    // Storage can be switched off (private modes, strict settings): the order then lasts
    // until the page closes.
    return null;
  }
}

let memory: string | null = null;

function readRaw(): string | null {
  const store = storage();
  if (store === null) return memory;
  try {
    return store.getItem(CART_STORAGE_KEY);
  } catch {
    return memory;
  }
}

function writeCart(cart: Cart | null): void {
  const raw = cart === null || cart.lines.length === 0 ? null : JSON.stringify(cart);
  memory = raw;
  const store = storage();
  try {
    if (raw === null) store?.removeItem(CART_STORAGE_KEY);
    else store?.setItem(CART_STORAGE_KEY, raw);
  } catch {
    // Full or blocked storage: the order is still kept in memory for this page.
  }
  for (const listener of listeners) listener();
}

export function getCart(): Cart | null {
  const raw = readRaw();
  if (cached?.raw !== raw) cached = { raw, cart: parseCart(raw) };
  return cached.cart;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    // Another tab changed the order.
    if (event.key === CART_STORAGE_KEY || event.key === null) listener();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

/** The saved order. Null on the server and during hydration, so both render the same page. */
export function useCart(): Cart | null {
  return useSyncExternalStore(subscribe, getCart, () => null);
}

export interface CartRestaurant {
  readonly slug: string;
  readonly name: string;
}

/** Whether adding at `slug` would first clear an order started at another restaurant. */
export function needsNewOrder(cart: Cart | null, slug: string): boolean {
  return cart !== null && cart.slug !== slug && cart.lines.length > 0;
}

/** Adds a dish, or more of the same dish with the same choices. Starts over at a new restaurant. */
export function addToCart(restaurant: CartRestaurant, input: CartLineInput): void {
  const current = getCart();
  const lines = current?.slug === restaurant.slug ? [...current.lines] : [];
  const line = {
    itemId: input.itemId,
    variantId: input.variantId,
    optionIds: [...input.optionIds],
  };
  const key = lineKey(line);
  const index = lines.findIndex((existing) => existing.key === key);
  const existing = index === -1 ? undefined : lines[index];
  if (existing === undefined) {
    lines.push({ ...line, key, quantity: Math.min(input.quantity, MAX_ITEM_QUANTITY) });
  } else {
    lines[index] = {
      ...existing,
      quantity: Math.min(existing.quantity + input.quantity, MAX_ITEM_QUANTITY),
    };
  }
  writeCart({ slug: restaurant.slug, restaurantName: restaurant.name, lines });
}

/** Sets a line's quantity; 0 removes it. */
export function setLineQuantity(key: string, quantity: number): void {
  const current = getCart();
  if (current === null) return;
  const lines = current.lines
    .map((line) =>
      line.key === key
        ? { ...line, quantity: Math.min(Math.max(Math.round(quantity), 0), MAX_ITEM_QUANTITY) }
        : line,
    )
    .filter((line) => line.quantity > 0);
  writeCart({ ...current, lines });
}

export function clearCart(): void {
  writeCart(null);
}

/** Only for tests: forget what the store has read. */
export function resetCartCache(): void {
  cached = undefined;
  memory = null;
}
