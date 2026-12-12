#!/usr/bin/env node
// Keeps supabase/migrations safe to deploy. CI runs it on every pull request:
//
//   node scripts/check-migrations.mjs <base-sha> <head-sha>
//
// 1. Merged migrations never change: a pull request may only add files. The deploy job applies
//    migrations by version, so an edited one would never reach abar-dev (or abar-prod) and CI
//    would test SQL the databases don't have. Fix a mistake with a new migration.
// 2. New migrations sort after every migration already on the base branch. The deploy job
//    refuses a migration older than the newest one it applied, so a late timestamp would block
//    every later deploy. Fix it by renaming the new file with a fresh timestamp.
// 3. File names are `<14-digit timestamp>_<snake_case>.sql`, as `supabase migration new` makes.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const MIGRATIONS_DIR = 'supabase/migrations';
const NAME = /^(\d{14})_[a-z0-9_]+\.sql$/;

/**
 * @param {{ baseFiles: string[], changes: { status: string, path: string }[] }} input
 *   baseFiles: migration file names on the base branch. changes: `git diff --name-status`
 *   entries under the migrations folder, between the merge base and the pull request's head.
 * @returns {string[]} problems, empty when the pull request is fine
 */
export function checkMigrations({ baseFiles, changes }) {
  const problems = [];
  const newest = baseFiles
    .map((file) => NAME.exec(file)?.[1])
    .filter(Boolean)
    .sort()
    .at(-1);

  for (const { status, path } of changes) {
    const file = path.slice(path.lastIndexOf('/') + 1);
    if (status !== 'A') {
      problems.push(
        `${path}: merged migrations are append-only (git status ${status}). Undo this change and write a new migration instead.`,
      );
      continue;
    }
    const match = NAME.exec(file);
    if (!match) {
      problems.push(
        `${path}: name it <14-digit timestamp>_<snake_case>.sql (use \`pnpm exec supabase migration new <name>\`).`,
      );
      continue;
    }
    if (newest && match[1] <= newest) {
      problems.push(
        `${path}: its timestamp must come after ${newest}, the newest migration on the base branch. Rename it with a fresh timestamp.`,
      );
    }
  }
  return problems;
}

function git(...args) {
  return execFileSync('git', args, { encoding: 'utf8' }).trim();
}

function main([base, head]) {
  if (!base || !head) {
    console.error('Usage: node scripts/check-migrations.mjs <base-sha> <head-sha>');
    process.exit(2);
  }
  const baseFiles = git('ls-tree', '--name-only', base, `${MIGRATIONS_DIR}/`)
    .split('\n')
    .filter(Boolean)
    .map((path) => path.slice(path.lastIndexOf('/') + 1));
  // Three dots: only what the pull request changed since it branched off.
  const changes = git(
    'diff',
    '--name-status',
    '--no-renames',
    `${base}...${head}`,
    '--',
    MIGRATIONS_DIR,
  )
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [status, path] = line.split('\t');
      return { status, path };
    });

  const problems = checkMigrations({ baseFiles, changes });
  if (problems.length) {
    for (const problem of problems) console.error(`::error::${problem}`);
    process.exit(1);
  }
  const added = changes.length;
  console.log(
    added
      ? `${added} new migration${added === 1 ? '' : 's'}, all after the newest on the base branch.`
      : 'No migration changes.',
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
