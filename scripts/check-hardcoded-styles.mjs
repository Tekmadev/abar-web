#!/usr/bin/env node
// Fails when web code uses a raw color or a raw size instead of a design token
// (build plan section 14: "tokens only"). Tokens live in packages/shared/src/tokens and
// reach the web as CSS variables (--abar-*) and Tailwind classes built on them.
//
// To allow a value on purpose, put `allow-hardcoded-style: <reason>` in a comment on the
// same line or the line above.

import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCAN_DIRS = ['apps/web/app', 'apps/web/components', 'apps/web/lib'];
const SCAN_FILES = ['apps/web/proxy.ts'];
const EXTENSIONS = new Set(['.ts', '.tsx', '.css', '.mts']);
const SKIP = /(\.test\.|\.spec\.|[\\/]e2e[\\/]|[\\/]node_modules[\\/]|[\\/]\.next[\\/])/;
const ALLOW = 'allow-hardcoded-style:';

export const RULES = [
  {
    name: 'hex color',
    pattern: /(?<![\w&/-])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![\w-])/g,
  },
  { name: 'color function', pattern: /\b(?:rgba?|hsla?|hwb|oklch|oklab|lab|lch)\(/g },
  { name: 'pixel value', pattern: /(?<![\w-])-?\d*\.?\d+px\b/g },
  { name: 'arbitrary rem or em value', pattern: /\[\s*-?\d*\.?\d+(?:rem|em)\s*\]/g },
  {
    // globals.css clears Tailwind's own radii (`--radius-*: initial`), so these classes make no
    // CSS at all: the corner silently stays square. Use a token radius such as rounded-card.
    name: 'radius that is not a token',
    pattern: /(?<![\w-])rounded(?:-[a-z]{1,2})?-(?:xs|sm|md|lg|xl|[2-4]xl)(?![\w-])/g,
  },
];

/** Replaces comments with spaces, keeping line numbers, and returns which lines allow raw values. */
export function stripComments(source) {
  const allowed = new Set();
  let out = '';
  let line = 1;
  let i = 0;
  let quote = null;
  while (i < source.length) {
    const ch = source[i];
    const next = source[i + 1];
    if (quote) {
      out += ch;
      if (ch === '\\') {
        out += next ?? '';
        i += 2;
        continue;
      }
      if (ch === quote) quote = null;
      if (ch === '\n') line += 1;
      i += 1;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      quote = ch;
      out += ch;
      i += 1;
      continue;
    }
    const lineComment = ch === '/' && next === '/' && source[i - 1] !== ':';
    const blockComment = ch === '/' && next === '*';
    if (lineComment || blockComment) {
      const end = lineComment ? source.indexOf('\n', i) : source.indexOf('*/', i + 2) + 2;
      const stop = end <= (lineComment ? -1 : 1) ? source.length : end;
      const comment = source.slice(i, stop);
      if (comment.includes(ALLOW)) {
        allowed.add(line);
        allowed.add(line + 1 + (comment.match(/\n/g)?.length ?? 0));
      }
      for (const c of comment) {
        out += c === '\n' ? '\n' : ' ';
        if (c === '\n') line += 1;
      }
      i = stop;
      continue;
    }
    if (ch === '\n') line += 1;
    out += ch;
    i += 1;
  }
  return { code: out, allowed };
}

/** Returns one finding per raw value in `source`. */
export function findHardcodedStyles(source) {
  const { code, allowed } = stripComments(source);
  const lines = code.split('\n');
  const findings = [];
  lines.forEach((text, index) => {
    const lineNumber = index + 1;
    if (allowed.has(lineNumber)) return;
    for (const rule of RULES) {
      for (const match of text.matchAll(rule.pattern)) {
        findings.push({
          line: lineNumber,
          column: (match.index ?? 0) + 1,
          rule: rule.name,
          value: match[0],
        });
      }
    }
  });
  return findings;
}

async function listFiles(dir) {
  const entries = await readdir(dir, { withFileTypes: true, recursive: true });
  return entries
    .filter((entry) => entry.isFile() && EXTENSIONS.has(path.extname(entry.name)))
    .map((entry) => path.join(entry.parentPath, entry.name))
    .filter((file) => !SKIP.test(file));
}

async function main() {
  const files = [
    ...(await Promise.all(SCAN_DIRS.map((dir) => listFiles(path.join(ROOT, dir))))).flat(),
    ...SCAN_FILES.map((file) => path.join(ROOT, file)),
  ];
  let count = 0;
  for (const file of files.sort()) {
    const findings = findHardcodedStyles(await readFile(file, 'utf8'));
    for (const finding of findings) {
      count += 1;
      console.error(
        `${path.relative(ROOT, file)}:${finding.line}:${finding.column}  ${finding.rule} "${finding.value}": use a design token instead`,
      );
    }
  }
  if (count > 0) {
    console.error(`\n${count} hard-coded style value(s). See CLAUDE.md, "Tokens only".`);
    process.exitCode = 1;
  } else {
    console.log(`No hard-coded colors or sizes in ${files.length} files.`);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main();
}
