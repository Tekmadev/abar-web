/**
 * The Abar logo kit ("Table sun"), as delivered in the project's brand/logo/final/ folder.
 * The files in public/brand are used as they are: never redraw the mark or retype "abar".
 * Width and height are each file's own size, so the browser keeps the right aspect ratio
 * before the image loads; CSS sets the size on screen.
 */
export interface BrandAsset {
  src: `/brand/${string}`;
  width: number;
  height: number;
}

/** Light backgrounds use the colour version; tomato or dark backgrounds the reversed one. */
export type BrandTone = 'light' | 'dark';

/** Horizontal lockup: the mark and the "abar" wordmark. */
export const LOGO: Record<BrandTone, BrandAsset> = {
  light: { src: '/brand/abar-logo-horizontal-color.svg', width: 846, height: 246 },
  dark: { src: '/brand/abar-logo-horizontal-reversed.svg', width: 846, height: 246 },
};

/**
 * The looping loader: the table is set, the seats arrive, your seat lands last, then everyone
 * leaves and comes back. Pure SVG and CSS, looping every 2.2 s.
 */
export const LOADER: Record<BrandTone, BrandAsset> = {
  light: { src: '/brand/abar-loader-on-cream.svg', width: 256, height: 256 },
  dark: { src: '/brand/abar-loader-on-tomato.svg', width: 256, height: 256 },
};

/**
 * The loader's resting frame (the full Table sun symbol), for Reduce Motion and for the moment a
 * welcome-screen loop settles. Browsers do not pass Reduce Motion into an SVG shown as an image,
 * so the page swaps in this still itself instead of relying on the loader's own media query.
 */
export const LOADER_STILL: Record<BrandTone, BrandAsset> = {
  light: { src: '/brand/abar-symbol-color.svg', width: 256, height: 256 },
  dark: { src: '/brand/abar-symbol-reversed.svg', width: 256, height: 256 },
};

/**
 * The horizontal logo as PNG, for emails: Gmail and Outlook do not show SVG. Half the size of
 * the SVGs, drawn from them by scripts/export-email-logos.mjs (never redrawn by hand), and shown
 * at a third of that so it stays sharp on high-density screens.
 */
export const EMAIL_LOGO: Record<BrandTone, BrandAsset> = {
  light: { src: '/brand/abar-logo-horizontal-color.png', width: 423, height: 123 },
  dark: { src: '/brand/abar-logo-horizontal-reversed.png', width: 423, height: 123 },
};

/** Open Graph and large social card image. */
export const OG_IMAGE: BrandAsset = { src: '/brand/og-image.png', width: 1200, height: 630 };

/** Home screen icons for the web app manifest. */
export const MANIFEST_ICONS = {
  any192: { src: '/brand/icon-192.png', width: 192, height: 192 },
  any512: { src: '/brand/icon-512.png', width: 512, height: 512 },
  maskable512: { src: '/brand/maskable-512.png', width: 512, height: 512 },
} as const satisfies Record<string, BrandAsset>;
