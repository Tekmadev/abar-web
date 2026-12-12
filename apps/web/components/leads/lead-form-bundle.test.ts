/** @vitest-environment node */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

// With the switch on, the opening-soon page loads the lead form's code while it starts, inside
// a 170 KB JavaScript budget (Lighthouse CI checks it on /dev/opening-soon). These are what
// took it over: each is fine on other screens, but none may enter the form's code.
const KEPT_OUT_PACKAGES = [
  '@tekmadev/abar-shared/copy', // the page passes every string in (lib/leads/text.ts)
  '@tekmadev/abar-shared/schemas', // validation runs on the server
  'zod',
  'tailwind-merge',
  'radix-ui',
];
const KEPT_OUT_FILES = [
  'lib/cn.ts', // tailwind-merge with Abar's tokens
];

const appRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

function resolveLocal(specifier: string, from: string): string | undefined {
  let base: string;
  if (specifier.startsWith('@/')) base = join(appRoot, specifier.slice(2));
  else if (specifier.startsWith('.')) base = resolve(dirname(from), specifier);
  else return undefined;
  for (const candidate of [`${base}.ts`, `${base}.tsx`, join(base, 'index.ts')]) {
    if (existsSync(candidate)) return candidate;
  }
  throw new Error(`Cannot resolve ${specifier} from ${relative(appRoot, from)}`);
}

/**
 * The app files and packages that the file at `entry` reaches through runtime imports, each
 * with the file that imports it. `import type` is erased; anything else stays (with
 * verbatimModuleSyntax an import of types only still loads the module). A 'use server'
 * module reaches the browser only as a reference to the action, so its own imports are not
 * followed.
 */
function runtimeImports(entry: string) {
  const files = new Map<string, string>();
  const packages = new Map<string, string>();
  const queue: [string, string][] = [[entry, '']];
  for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
    const [file, importer] = next;
    const name = relative(appRoot, file);
    if (files.has(name)) continue;
    files.set(name, importer);
    const source = readFileSync(file, 'utf8');
    if (/^\s*'use server';/.test(source)) continue;
    const found = [
      ...source.matchAll(/^import\s+(?!type\s)[^'";]*?from\s+'([^']+)'/gm),
      ...source.matchAll(/^import\s+'([^']+)'/gm),
      ...source.matchAll(/\bimport\(\s*'([^']+)'\s*\)/g),
    ].map((match) => match[1] ?? '');
    for (const specifier of found) {
      const local = resolveLocal(specifier, file);
      if (local === undefined) packages.set(specifier, name);
      else queue.push([local, name]);
    }
  }
  return { files, packages };
}

describe('the lead form code the opening-soon page loads', () => {
  const { files, packages } = runtimeImports(
    join(appRoot, 'components/leads/lead-form-loader.tsx'),
  );

  it('follows the whole form', () => {
    expect([...files.keys()]).toEqual(
      expect.arrayContaining([
        'components/leads/lead-form.tsx',
        'components/leads/lead-form-view.tsx',
        'components/ui/field-base.tsx',
        'lib/leads/action.ts',
        'lib/leads/state.ts',
      ]),
    );
    // The strings, and the links in them, come from the page: the copy-reading module is not
    // part of the form's code.
    expect([...files.keys()]).not.toContain('lib/leads/text.ts');
    expect([...packages.keys()]).toContain('react');
  });

  it.each(KEPT_OUT_PACKAGES)('does not load %s', (specifier) => {
    expect(packages.get(specifier), `imported by ${packages.get(specifier) ?? ''}`).toBeUndefined();
  });

  it.each(KEPT_OUT_FILES)('does not load %s', (file) => {
    expect(files.get(file), `imported by ${files.get(file) ?? ''}`).toBeUndefined();
  });
});
