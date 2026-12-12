// Writes dist/tokens.css, dist/tokens.json and src/tokens/tokens.json from the built tokens.
// Runs after tsup (see the "build" script), so it reads the compiled module in dist/.
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const { buildTokensCss, buildTokensJson } = await import(`${root}dist/tokens/index.js`);

const css = buildTokensCss();
const json = buildTokensJson();

await Promise.all([
  writeFile(`${root}dist/tokens.css`, css),
  writeFile(`${root}dist/tokens.json`, json),
  writeFile(`${root}src/tokens/tokens.json`, json),
]);

console.log('emit-assets: wrote dist/tokens.css, dist/tokens.json, src/tokens/tokens.json');
