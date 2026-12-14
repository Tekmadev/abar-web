/**
 * Restaurant logos and menu photos live in the public `restaurant-media` storage bucket.
 * `restaurants.logo_path` and `menu_items.photo_path` name a folder there, such as
 * `<restaurant id>/items/<photo id>`, and the folder holds one WebP file for each size below.
 * Supabase's free plan cannot resize images on request, so the sizes are made when a photo is
 * uploaded. A new photo gets a new folder, so a URL never changes what it shows and can be
 * cached for good.
 */
export const RESTAURANT_MEDIA_BUCKET = 'restaurant-media';

/** The stored sizes, in pixels. Item photos are 4:3, logos square. */
export const MEDIA_SIZES = {
  /** Item photo on a menu card or list row. */
  card: { width: 480, height: 360 },
  /** Item photo at the top of the item sheet. */
  sheet: { width: 1200, height: 900 },
  /** Restaurant logo, on the restaurant page and Home. */
  logo: { width: 256, height: 256 },
} as const;

export type MediaSize = keyof typeof MEDIA_SIZES;

// Two to six segments of letters, digits, '-' and '_', so a path can never leave the bucket.
const MEDIA_PATH_PATTERN = /^[A-Za-z0-9_-]{1,100}(\/[A-Za-z0-9_-]{1,100}){1,5}$/;

/** Whether `path` can be a logo or photo folder (`logo_path`, `photo_path`). */
export function isMediaPath(path: string): boolean {
  return path.length <= 500 && MEDIA_PATH_PATTERN.test(path);
}

/**
 * The public URL of one size of a logo or photo, or `null` when there is none (show the
 * no-photo tile instead). `supabaseUrl` is the project URL the app already has
 * (`https://<ref>.supabase.co`).
 */
export function restaurantMediaUrl(
  supabaseUrl: string,
  path: string | null | undefined,
  size: MediaSize,
): string | null {
  if (path === null || path === undefined || !isMediaPath(path)) return null;
  const base = supabaseUrl.replace(/\/+$/, '');
  return `${base}/storage/v1/object/public/${RESTAURANT_MEDIA_BUCKET}/${path}/${size}.webp`;
}
