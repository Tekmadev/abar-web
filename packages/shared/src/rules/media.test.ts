import { describe, expect, it } from 'vitest';

import { isMediaPath, MEDIA_SIZES, RESTAURANT_MEDIA_BUCKET, restaurantMediaUrl } from './media';

const SUPABASE_URL = 'https://example-ref.supabase.co';
const PHOTO = '0b9f2c1e-5d4a-4e3b-8c2d-1a0f9e8d7c6b/items/3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f';

describe('restaurantMediaUrl', () => {
  it('points at one size in the public bucket', () => {
    expect(restaurantMediaUrl(SUPABASE_URL, PHOTO, 'card')).toBe(
      `${SUPABASE_URL}/storage/v1/object/public/restaurant-media/${PHOTO}/card.webp`,
    );
    expect(restaurantMediaUrl(`${SUPABASE_URL}/`, PHOTO, 'sheet')).toBe(
      `${SUPABASE_URL}/storage/v1/object/public/${RESTAURANT_MEDIA_BUCKET}/${PHOTO}/sheet.webp`,
    );
  });

  it('gives null when there is no photo, so the no-photo tile shows', () => {
    expect(restaurantMediaUrl(SUPABASE_URL, null, 'card')).toBeNull();
    expect(restaurantMediaUrl(SUPABASE_URL, undefined, 'logo')).toBeNull();
    expect(restaurantMediaUrl(SUPABASE_URL, '', 'logo')).toBeNull();
  });

  it('never leaves the bucket', () => {
    for (const path of [
      '../secret/items/x',
      'a/../../b',
      '/abs/items/x',
      'a/b/',
      'a//b',
      'only-one-segment',
      'a/b?download',
      'a/b#x',
      'a b/c',
      'a/b/c/d/e/f/g',
      `a/${'x'.repeat(101)}`,
    ]) {
      expect(isMediaPath(path), path).toBe(false);
      expect(restaurantMediaUrl(SUPABASE_URL, path, 'card'), path).toBeNull();
    }
    expect(isMediaPath(PHOTO)).toBe(true);
  });

  it('stores item photos at 4:3 and logos square', () => {
    for (const size of [MEDIA_SIZES.card, MEDIA_SIZES.sheet]) {
      expect(size.width * 3).toBe(size.height * 4);
    }
    expect(MEDIA_SIZES.logo.width).toBe(MEDIA_SIZES.logo.height);
  });
});
