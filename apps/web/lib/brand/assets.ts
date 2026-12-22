/**
 * The Abar logo kit (the Table sun with the open seat), from the project's brand/logo/final/
 * folder. Never redraw the mark or retype "abar". scripts/export-brand-files.mjs takes the content
 * credentials out of the kit's SVGs and makes the few files the kit does not hold.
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
 * The symbol on its own: the table and its eight seats, yours pulled out a little. It stands in
 * for every animation when Reduce Motion is on.
 */
export const SYMBOL: Record<BrandTone, BrandAsset> = {
  light: { src: '/brand/abar-symbol-color.svg', width: 256, height: 256 },
  dark: { src: '/brand/abar-symbol-reversed.svg', width: 256, height: 256 },
};

/*
 * The animations: plain SVG and CSS, each starting when its picture loads. Never fade from the
 * loader to the still symbol: your seat is pulled out further in the loader, so it would jump.
 */

/** The loader, looping every 1.8 s: the seats stir one after another, yours stays pulled out. */
export const LOADER: Record<BrandTone, BrandAsset> = {
  light: { src: '/brand/abar-loader-on-cream.svg', width: 256, height: 256 },
  dark: { src: '/brand/abar-loader-on-tomato.svg', width: 256, height: 256 },
};

/** For arriving at a table, once, in 1.1 s: your seat is pulled out and slides in to the table. */
export const SEAT_IN: BrandAsset = {
  src: '/brand/abar-seat-in-after-scan-on-cream.svg',
  width: 256,
  height: 256,
};

/** For welcome screens, once, in 2.2 s: everyone arrives, and it ends on the still symbol. */
export const SYMBOL_ARRIVE: BrandAsset = {
  src: '/brand/abar-symbol-arrive-on-cream.svg',
  width: 256,
  height: 256,
};

/**
 * The horizontal logo as PNG, for emails: Gmail and Outlook do not show SVG. Half the size of
 * the SVGs, drawn from them by scripts/export-brand-files.mjs (never redrawn by hand), and shown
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
