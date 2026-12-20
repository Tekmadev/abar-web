import 'server-only';

import {
  CurrencyCode,
  MENU_IMPORTS_BUCKET,
  type MenuImportError,
  type MenuImportResult,
  Timestamp,
  Uuid,
} from '@tekmadev/abar-shared/schemas';
import { z } from 'zod';

/**
 * The reader's side of an import in the database and in storage (docs/DATA_MODEL.md, "Importing a
 * menu"): functions only server code may call, with the secret key, which travels in the `apikey`
 * header alone (as lib/leads/store.ts explains). Errors carry the function and a status, never what
 * a menu says.
 */

const TIMEOUT_MS = 15_000;
/** A file is up to 25 MB. */
const FILE_TIMEOUT_MS = 60_000;

export class ImportStoreError extends Error {
  override name = 'ImportStoreError';
  constructor(
    message: string,
    /** What it answered, when it answered. 404 while the migration is not in the database yet. */
    readonly status?: number,
  ) {
    super(message);
  }
}

/** One question to Claude and its answer, as `menu_import_parts` keeps them. */
const Part = z.object({
  file_group: z.int(),
  kind: z.enum(['outline', 'dishes']),
  position: z.int(),
  sections: z.array(z.string()),
  task: z.record(z.string(), z.unknown()),
  status: z.enum(['waiting', 'read', 'failed']),
  attempts: z.int(),
  answer: z.record(z.string(), z.unknown()).nullable(),
  error: z.string().nullable(),
  model: z.string().nullable(),
  input_tokens: z.int(),
  cache_read_tokens: z.int(),
  cache_write_tokens: z.int(),
  output_tokens: z.int(),
});
export type ImportPart = z.infer<typeof Part>;

const Lease = z.object({
  id: Uuid,
  restaurant_id: Uuid,
  currency: CurrencyCode,
  files: z.array(z.string()).min(1),
  file_names: z.array(z.string()),
  created_at: Timestamp,
  parts: z.array(Part),
});
export type ImportLease = z.infer<typeof Lease>;

/** What an import cost, kept on its row. */
export interface ImportCost {
  model: string | null;
  cents: number;
  durationMs: number;
}

export interface ImportStore {
  /** The import to read, or null when another server has it or it ended. */
  lease(importId: string): Promise<ImportLease | null>;
  /** False when the import ended meanwhile. */
  hold(importId: string): Promise<boolean>;
  release(importId: string): Promise<void>;
  saveParts(importId: string, parts: readonly ImportPart[]): Promise<void>;
  finish(importId: string, result: MenuImportResult, cost: ImportCost): Promise<void>;
  fail(importId: string, error: MenuImportError, cost: ImportCost): Promise<void>;
  /** Null when the file never arrived. */
  download(path: string): Promise<Buffer | null>;
  /** An address that takes one upload of this file, for two hours. */
  uploadUrl(path: string): Promise<string>;
  oldFiles(): Promise<{ import_id: string; files: string[] }[]>;
  deleteFiles(paths: readonly string[]): Promise<void>;
  forgetFiles(importIds: readonly string[]): Promise<void>;
}

export function importStore(config: { supabaseUrl: string; secretKey: string }): ImportStore {
  const base = config.supabaseUrl.replace(/\/+$/, '');

  async function request(
    what: string,
    path: string,
    init: RequestInit,
    timeout = TIMEOUT_MS,
  ): Promise<Response> {
    try {
      return await fetch(`${base}/${path}`, {
        ...init,
        headers: { apikey: config.secretKey, ...(init.headers as Record<string, string>) },
        cache: 'no-store',
        signal: AbortSignal.timeout(timeout),
      });
    } catch {
      throw new ImportStoreError(`${what} did not answer`);
    }
  }

  const json = (method: 'POST' | 'DELETE', body: unknown): RequestInit => ({
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  async function call<T>(name: string, body: unknown, schema: z.ZodType<T>): Promise<T> {
    const response = await request(name, `rest/v1/rpc/${name}`, json('POST', body));
    if (!response.ok) {
      throw new ImportStoreError(`${name} answered ${String(response.status)}`, response.status);
    }
    // A function that returns nothing answers with an empty body.
    const answer: unknown =
      response.status === 204 ? null : await response.json().catch(() => undefined);
    const parsed = schema.safeParse(answer);
    if (!parsed.success) throw new ImportStoreError(`${name} answered with an unexpected result`);
    return parsed.data;
  }

  const costs = ({ model, cents, durationMs }: ImportCost) => ({
    p_model: model,
    p_cost_cents: cents,
    p_duration_ms: durationMs,
  });
  const fileAt = (path: string) =>
    `${MENU_IMPORTS_BUCKET}/${path.split('/').map(encodeURIComponent).join('/')}`;

  return {
    lease: (importId) => call('lease_menu_import', { p_import_id: importId }, Lease.nullable()),
    hold: (importId) => call('hold_menu_import', { p_import_id: importId }, z.boolean()),
    release: async (importId) => {
      await call('release_menu_import', { p_import_id: importId }, z.null());
    },
    saveParts: async (importId, parts) => {
      await call('save_menu_import_parts', { p_import_id: importId, p_parts: parts }, z.null());
    },
    finish: async (importId, result, cost) => {
      await call(
        'finish_menu_import',
        { p_import_id: importId, p_result: result, ...costs(cost) },
        z.array(Uuid).nullable(),
      );
    },
    fail: async (importId, error, cost) => {
      await call(
        'fail_menu_import',
        { p_import_id: importId, p_error: error, ...costs(cost) },
        z.null(),
      );
    },

    download: async (path) => {
      const response = await request(
        'Storage',
        `storage/v1/object/${fileAt(path)}`,
        { method: 'GET' },
        FILE_TIMEOUT_MS,
      );
      // Storage answers 400 for a file that is not there, with 404 in its message.
      if (response.status === 400 || response.status === 404) return null;
      if (!response.ok) {
        throw new ImportStoreError(`Storage answered ${String(response.status)} (download)`);
      }
      return Buffer.from(await response.arrayBuffer());
    },
    uploadUrl: async (path) => {
      const response = await request(
        'Storage',
        `storage/v1/object/upload/sign/${fileAt(path)}`,
        // A page that tries again writes over what it sent before.
        { method: 'POST', headers: { 'x-upsert': 'true' } },
      );
      const answer = z
        .object({ url: z.string().startsWith('/') })
        .safeParse(await response.json().catch(() => undefined));
      if (!response.ok || !answer.success) {
        throw new ImportStoreError(`Storage answered ${String(response.status)} (upload address)`);
      }
      return `${base}/storage/v1${answer.data.url}`;
    },
    oldFiles: () =>
      call(
        'old_menu_import_files',
        {},
        z.array(z.object({ import_id: Uuid, files: z.array(z.string()) })),
      ),
    deleteFiles: async (paths) => {
      if (paths.length === 0) return;
      const response = await request(
        'Storage',
        `storage/v1/object/${MENU_IMPORTS_BUCKET}`,
        json('DELETE', { prefixes: paths }),
      );
      if (!response.ok) {
        throw new ImportStoreError(`Storage answered ${String(response.status)} (delete)`);
      }
    },
    forgetFiles: async (importIds) => {
      await call('forget_menu_import_files', { p_import_ids: importIds }, z.null());
    },
  };
}
