// Exports the horizontal logo as PNG for emails, which cannot show SVG (Gmail, Outlook).
// The PNGs are the kit's own SVGs drawn at half size with a transparent background: nothing is
// redrawn. Run from apps/web after a change to the SVGs, then commit both PNGs:
//
//   node scripts/export-email-logos.mjs
//
// lib/brand/assets.test.ts checks that each PNG has the size EMAIL_LOGO declares.
import { readFile, writeFile } from 'node:fs/promises';

import { chromium } from '@playwright/test';

const WIDTH = 423;
const HEIGHT = 123;
const FILES = ['abar-logo-horizontal-color', 'abar-logo-horizontal-reversed'];

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT } });
  for (const name of FILES) {
    const svg = await readFile(new URL(`../public/brand/${name}.svg`, import.meta.url));
    const src = `data:image/svg+xml;base64,${svg.toString('base64')}`;
    await page.setContent(
      `<style>html,body{margin:0;background:transparent}img{display:block}</style>` +
        `<img src="${src}" width="${WIDTH}" height="${HEIGHT}" alt="">`,
    );
    await page.locator('img').evaluate((img) => img.decode());
    const png = await page.screenshot({
      omitBackground: true,
      clip: { x: 0, y: 0, width: WIDTH, height: HEIGHT },
    });
    await writeFile(new URL(`../public/brand/${name}.png`, import.meta.url), png);
    console.log(`public/brand/${name}.png`);
  }
} finally {
  await browser.close();
}
