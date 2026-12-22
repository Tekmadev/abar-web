// Makes the brand files that the kit does not hold, from the kit's own drawings. Nothing is
// redrawn: a drawing is only recoloured, taken apart or saved in another format. Run it from
// apps/web after new SVGs from the kit are in public/brand and app, then commit what changed:
//
//   node scripts/export-brand-files.mjs
//
// 1. Every SVG of the kit, without its content credentials. They are 8 KB in each file, more than
//    the drawing, and say nothing to a phone that waits for it.
// 2. The horizontal logos as PNG, for emails: Gmail and Outlook do not show SVG.
// 3. For the mobile app: the reversed wordmark on its own, and Android's notification icon.
//
// lib/brand/assets.test.ts checks each file.
import { readdir, readFile, writeFile } from 'node:fs/promises';

import { chromium } from '@playwright/test';

const BRAND = new URL('../public/brand/', import.meta.url);
const ICON = new URL('../app/icon.svg', import.meta.url);

/** Android asks for a white shape on transparency, whatever the brand's colours are. */
const NOTIFICATION_WHITE = '#FFFFFF';
const NOTIFICATION_SIZE = 96;

const read = (name) => readFile(new URL(name, BRAND), 'utf8');
const pathsOf = (svg) =>
  [...svg.matchAll(/<path\b[^>]*>/g)].map(([tag]) => ({
    fill: /\sfill="([^"]*)"/.exec(tag)[1],
    d: /\sd="([^"]*)"/.exec(tag)[1],
  }));

async function save(name, content) {
  await writeFile(new URL(name, BRAND), content);
  console.log(`public/brand/${name}`);
}

const svgs = (await readdir(BRAND)).filter((name) => name.endsWith('.svg'));
for (const file of [...svgs.map((name) => new URL(name, BRAND)), ICON]) {
  const svg = await readFile(file, 'utf8');
  await writeFile(
    file,
    svg.replace(/<metadata>.*?<\/metadata>/s, '').replace(/ xmlns:c2pa="[^"]*"/, ''),
  );
}

// The horizontal logo draws the Table sun first and the wordmark last.
const wordmark = pathsOf(await read('abar-logo-horizontal-reversed.svg')).at(-1);
await save(
  'abar-wordmark-reversed.svg',
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="287.4 11 558 190" width="558" height="190" role="img" aria-labelledby="t">' +
    `<title id="t">Abar logo</title><path fill="${wordmark.fill}" d="${wordmark.d}"/></svg>\n`,
);

// All the symbol's shapes in one path, so they make one silhouette.
const outline = pathsOf(await read('abar-symbol-color.svg'))
  .map(({ d }) => d)
  .join('');
const notificationIcon =
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="${NOTIFICATION_SIZE}" height="${NOTIFICATION_SIZE}" role="img" aria-labelledby="t">` +
  `<title id="t">Abar logo</title><path fill="${NOTIFICATION_WHITE}" d="${outline}"/></svg>\n`;
await save('abar-notification-icon.svg', notificationIcon);

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const png = async (svg, width, height) => {
    await page.setViewportSize({ width, height });
    await page.setContent(
      `<style>html,body{margin:0;background:transparent}img{display:block}</style>` +
        `<img src="data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}" width="${width}" height="${height}" alt="">`,
    );
    await page.locator('img').evaluate((img) => img.decode());
    return page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width, height } });
  };
  for (const name of ['abar-logo-horizontal-color', 'abar-logo-horizontal-reversed']) {
    await save(`${name}.png`, await png(await read(`${name}.svg`), 423, 123));
  }
  await save(
    'abar-notification-icon-96.png',
    await png(notificationIcon, NOTIFICATION_SIZE, NOTIFICATION_SIZE),
  );
} finally {
  await browser.close();
}
