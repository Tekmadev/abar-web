import { BackendError, supabaseBackend } from './backend.ts';
import { claudeWith } from './claude.ts';
import { type Deps, handleMenuChat } from './handler.ts';

/** Supabase gives a function its keys as JSON, by name; a local stack gives one of each. */
function keysFrom(names: string, name: string): string[] {
  const several = Deno.env.get(names);
  const keys = several === undefined ? [] : Object.values(JSON.parse(several) as Record<string, string>);
  const one = Deno.env.get(name);
  return [...keys, ...(one === undefined ? [] : [one])].filter((key) => key !== '');
}

function required<T>(value: T | undefined, name: string): T {
  if (value === undefined) throw new Error(`menu-chat needs ${name}`);
  return value;
}

const keys = {
  publishable: keysFrom('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_PUBLISHABLE_KEY'),
  secret: keysFrom('SUPABASE_SECRET_KEYS', 'SUPABASE_SECRET_KEY'),
};

const deps: Deps = {
  keys,
  backend: supabaseBackend({
    url: required(Deno.env.get('SUPABASE_URL'), 'SUPABASE_URL'),
    secretKey: required(keys.secret[0], 'a Supabase secret key'),
    publishableKey: required(keys.publishable[0], 'a Supabase publishable key'),
  }),
  askClaude: claudeWith(required(Deno.env.get('ANTHROPIC_API_KEY'), 'ANTHROPIC_API_KEY')),
  now: () => new Date(),
  logError: (what, error) => console.error(`${what} failed: ${describe(error)}`),
};

/** What went wrong, without its message: an API error's can repeat what a guest wrote. */
function describe(error: unknown): string {
  if (error instanceof BackendError) return error.message;
  if (!(error instanceof Error)) return 'unknown error';
  return 'status' in error && typeof error.status === 'number'
    ? `${error.constructor.name}, HTTP ${error.status}`
    : error.constructor.name;
}

Deno.serve((request) => handleMenuChat(request, deps));
