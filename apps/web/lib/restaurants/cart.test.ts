import { MAX_ITEM_QUANTITY } from '@tekmadev/abar-shared/constants';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  addToCart,
  CART_STORAGE_KEY,
  clearCart,
  getCart,
  lineKey,
  needsNewOrder,
  parseCart,
  resetCartCache,
  setLineQuantity,
  useCart,
} from './cart';

const bella = { slug: 'bella-casa', name: 'Bella Casa' };
const noir = { slug: 'noir', name: 'Noir' };
const tiramisu = { itemId: 'tiramisu', variantId: null, optionIds: [], quantity: 1 };
const margherita = {
  itemId: 'margherita',
  variantId: null,
  optionIds: ['classic', 'basil'],
  quantity: 1,
};

beforeEach(() => {
  window.localStorage.clear();
  resetCartCache();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the order in this browser', () => {
  it('adds dishes, and more of the same dish with the same choices to its line', () => {
    addToCart(bella, tiramisu);
    addToCart(bella, margherita);
    addToCart(bella, { ...tiramisu, quantity: 2 });
    const cart = getCart();
    expect(cart?.slug).toBe('bella-casa');
    expect(cart?.restaurantName).toBe('Bella Casa');
    expect(cart?.lines.map((line) => [line.itemId, line.quantity])).toEqual([
      ['tiramisu', 3],
      ['margherita', 1],
    ]);
    expect(JSON.parse(window.localStorage.getItem(CART_STORAGE_KEY) ?? '{}')).toMatchObject({
      slug: 'bella-casa',
    });
  });

  it('keeps the same dish with other choices on its own line', () => {
    addToCart(bella, margherita);
    addToCart(bella, { ...margherita, optionIds: ['basil', 'classic'] });
    expect(getCart()?.lines).toHaveLength(2);
    expect(lineKey(margherita)).toBe('margherita||classic,basil');
  });

  it('never goes over the most of one dish', () => {
    addToCart(bella, { ...tiramisu, quantity: MAX_ITEM_QUANTITY + 5 });
    addToCart(bella, tiramisu);
    expect(getCart()?.lines[0]?.quantity).toBe(MAX_ITEM_QUANTITY);
  });

  it('starts over at another restaurant, after asking', () => {
    addToCart(bella, tiramisu);
    expect(needsNewOrder(getCart(), 'bella-casa')).toBe(false);
    expect(needsNewOrder(getCart(), 'noir')).toBe(true);
    expect(needsNewOrder(null, 'noir')).toBe(false);
    addToCart(noir, margherita);
    expect(getCart()?.slug).toBe('noir');
    expect(getCart()?.lines).toHaveLength(1);
  });

  it('changes a quantity, removes a line at 0, and forgets an empty order', () => {
    addToCart(bella, tiramisu);
    addToCart(bella, margherita);
    const key = lineKey(tiramisu);
    setLineQuantity(key, 4);
    expect(getCart()?.lines[0]?.quantity).toBe(4);
    setLineQuantity(key, MAX_ITEM_QUANTITY + 1);
    expect(getCart()?.lines[0]?.quantity).toBe(MAX_ITEM_QUANTITY);
    setLineQuantity(key, 0);
    expect(getCart()?.lines.map((line) => line.itemId)).toEqual(['margherita']);
    setLineQuantity(lineKey(margherita), 0);
    expect(getCart()).toBeNull();
    expect(window.localStorage.getItem(CART_STORAGE_KEY)).toBeNull();
    // Nothing to change without an order.
    setLineQuantity(key, 2);
    expect(getCart()).toBeNull();
  });

  it('clears the order', () => {
    addToCart(bella, tiramisu);
    clearCart();
    expect(getCart()).toBeNull();
  });
});

describe('parseCart', () => {
  it('reads only what this page wrote', () => {
    expect(parseCart(null)).toBeNull();
    expect(parseCart('not json')).toBeNull();
    expect(parseCart('"a string"')).toBeNull();
    expect(parseCart('null')).toBeNull();
    expect(parseCart(JSON.stringify({ slug: 'bella-casa', lines: [] }))).toBeNull();
    const saved = { slug: 'bella-casa', restaurantName: 'Bella Casa' };
    expect(parseCart(JSON.stringify({ ...saved, lines: [tiramisu] }))?.lines[0]?.key).toBe(
      'tiramisu||',
    );
    for (const line of [
      null,
      { ...tiramisu, itemId: 4 },
      { ...tiramisu, variantId: 4 },
      { ...tiramisu, optionIds: 'basil' },
      { ...tiramisu, optionIds: [4] },
      { ...tiramisu, quantity: 0 },
      { ...tiramisu, quantity: 1.5 },
      { ...tiramisu, quantity: MAX_ITEM_QUANTITY + 1 },
      { ...tiramisu, quantity: '1' },
    ]) {
      expect(parseCart(JSON.stringify({ ...saved, lines: [line] }))).toBeNull();
    }
  });
});

describe('useCart', () => {
  it('follows changes on this page and in other tabs', () => {
    const { result } = renderHook(() => useCart());
    expect(result.current).toBeNull();
    act(() => {
      addToCart(bella, tiramisu);
    });
    expect(result.current?.lines).toHaveLength(1);

    // Another tab saved a different order.
    act(() => {
      window.localStorage.setItem(
        CART_STORAGE_KEY,
        JSON.stringify({ slug: 'noir', restaurantName: 'Noir', lines: [margherita] }),
      );
      window.dispatchEvent(new StorageEvent('storage', { key: CART_STORAGE_KEY }));
    });
    expect(result.current?.slug).toBe('noir');

    // Changes to other keys are not ours.
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'something-else' }));
    });
    expect(result.current?.slug).toBe('noir');
  });

  it('keeps the order for the page when storage is switched off', () => {
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });
    addToCart(bella, tiramisu);
    expect(getCart()?.lines).toHaveLength(1);
  });

  it('keeps the order for the page when storage is full or will not read', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Full', 'QuotaExceededError');
    });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });
    addToCart(bella, tiramisu);
    expect(getCart()?.lines).toHaveLength(1);
  });
});
