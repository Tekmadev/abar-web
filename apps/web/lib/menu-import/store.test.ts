// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';

import { importStore } from './store';

const ID = '00000000-0000-4000-8000-000000000001';
const BASE = 'https://exampleprodref.supabase.co';
const cost = { model: 'claude-test', cents: 12, durationMs: 90_000 };

afterEach(() => {
  vi.unstubAllGlobals();
});

function storeThatAnswers(respond: () => Response) {
  const fetch = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(() =>
    Promise.resolve(respond()),
  );
  vi.stubGlobal('fetch', fetch);
  const sent = () => {
    const [url, init] = fetch.mock.calls[0] ?? [];
    return {
      url,
      method: init?.method,
      headers: new Headers(init?.headers),
      body: typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined,
    };
  };
  return { store: importStore({ supabaseUrl: `${BASE}/`, secretKey: 'sb_secret_test' }), sent };
}
const nothing = () => new Response(null, { status: 204 });

describe('the import in the database', () => {
  it('is taken with the secret key in the apikey header alone', async () => {
    const lease = {
      id: ID,
      restaurant_id: ID,
      restaurant_name: 'Bella Casa',
      currency: 'CAD',
      files: [`${ID}/${ID}/1.pdf`],
      file_names: ['menu.pdf'],
      created_at: '2026-12-20T08:00:00.123+00:00',
      parts: [],
    };
    const { store, sent } = storeThatAnswers(() => Response.json(lease));
    expect(await store.lease(ID)).toMatchObject({ id: ID, files: lease.files });
    expect(sent()).toMatchObject({
      url: `${BASE}/rest/v1/rpc/lease_menu_import`,
      method: 'POST',
      body: { p_import_id: ID },
    });
    expect(sent().headers.get('apikey')).toBe('sb_secret_test');
    expect(sent().headers.get('authorization')).toBeNull();
  });

  it('may be somebody else’s', async () => {
    const { store } = storeThatAnswers(() => Response.json(null));
    expect(await store.lease(ID)).toBeNull();
  });

  it('is held, let go, kept and ended', async () => {
    const held = storeThatAnswers(() => Response.json(false));
    expect(await held.store.hold(ID)).toBe(false);

    const released = storeThatAnswers(nothing);
    await released.store.release(ID);
    expect(released.sent().url).toContain('release_menu_import');

    const saved = storeThatAnswers(nothing);
    await saved.store.saveParts(ID, []);
    expect(saved.sent().body).toEqual({ p_import_id: ID, p_parts: [] });

    const result = { menus: [], notes: [] };
    const finished = storeThatAnswers(() => Response.json([ID]));
    await finished.store.finish(ID, result, cost);
    expect(finished.sent().body).toEqual({
      p_import_id: ID,
      p_result: result,
      p_model: 'claude-test',
      p_cost_cents: 12,
      p_duration_ms: 90_000,
    });

    const failed = storeThatAnswers(nothing);
    await failed.store.fail(ID, 'file_locked', cost);
    expect(failed.sent().body).toMatchObject({ p_error: 'file_locked', p_cost_cents: 12 });
  });

  it('says which function failed, and how, but not what it answered', async () => {
    const { store } = storeThatAnswers(() => Response.json({ message: 'Secret' }, { status: 404 }));
    await expect(store.lease(ID)).rejects.toMatchObject({
      name: 'ImportStoreError',
      message: 'lease_menu_import answered 404',
      status: 404,
    });
    const odd = storeThatAnswers(() => Response.json({ id: 'Secret' }));
    await expect(odd.store.lease(ID)).rejects.toThrow(/^lease_menu_import .* unexpected result$/);
    vi.stubGlobal('fetch', () => Promise.reject(new Error('Secret')));
    await expect(odd.store.hold(ID)).rejects.toThrow('hold_menu_import did not answer');
  });
});

describe('the files in storage', () => {
  const path = `${ID}/${ID}/1.pdf`;

  it('are read, or found missing', async () => {
    const { store, sent } = storeThatAnswers(() => new Response('PDF'));
    expect((await store.download(path))?.toString()).toBe('PDF');
    expect(sent().url).toBe(`${BASE}/storage/v1/object/menu-imports/${path}`);
    for (const status of [400, 404]) {
      expect(
        await storeThatAnswers(() => Response.json({}, { status })).store.download(path),
      ).toBeNull();
    }
    await expect(
      storeThatAnswers(() => Response.json({}, { status: 500 })).store.download(path),
    ).rejects.toThrow('Storage answered 500');
  });

  it('get an address to be sent to', async () => {
    const signed = `/object/upload/sign/menu-imports/${path}?token=t`;
    const { store, sent } = storeThatAnswers(() => Response.json({ url: signed }));
    expect(await store.uploadUrl(path)).toBe(`${BASE}/storage/v1${signed}`);
    expect(sent().url).toBe(`${BASE}/storage/v1/object/upload/sign/menu-imports/${path}`);
    for (const bad of [
      () => Response.json({ url: 'https://elsewhere.example' }),
      () => Response.json({ url: signed }, { status: 500 }),
      () => new Response('no'),
    ]) {
      await expect(storeThatAnswers(bad).store.uploadUrl(path)).rejects.toThrow('upload address');
    }
  });

  it('are deleted once they are old, and the database hears of it', async () => {
    const old = storeThatAnswers(() => Response.json([{ import_id: ID, files: [path] }]));
    expect(await old.store.oldFiles()).toEqual([{ import_id: ID, files: [path] }]);

    const deleted = storeThatAnswers(() => Response.json([]));
    await deleted.store.deleteFiles([path]);
    expect(deleted.sent()).toMatchObject({
      url: `${BASE}/storage/v1/object/menu-imports`,
      method: 'DELETE',
      body: { prefixes: [path] },
    });
    await expect(
      storeThatAnswers(() => Response.json({}, { status: 500 })).store.deleteFiles([path]),
    ).rejects.toThrow('Storage answered 500');

    const none = storeThatAnswers(nothing);
    await none.store.deleteFiles([]);
    expect(none.sent().url).toBeUndefined();

    const forgotten = storeThatAnswers(nothing);
    await forgotten.store.forgetFiles([ID]);
    expect(forgotten.sent().body).toEqual({ p_import_ids: [ID] });
  });
});
