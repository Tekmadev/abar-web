/** @vitest-environment node */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type * as UserApi from '@/lib/auth/user-api';
import { UserApiError } from '@/lib/auth/user-api';
import { fakeSession } from '@/test/auth-fixture';
import { fakeProgress, IMPORT_ID } from '@/test/menu-import-fixture';

vi.mock('server-only', () => ({}));
const later = vi.hoisted(() => [] as (() => unknown)[]);
vi.mock('next/server', () => ({
  after: (task: () => unknown) => {
    later.push(task);
  },
}));
const api = vi.hoisted(() => ({
  startMenuImport: vi.fn(),
  getMenuImport: vi.fn(),
  retryMenuImport: vi.fn(),
}));
vi.mock('./import-api', () => api);
const currentSession = vi.hoisted(() => vi.fn());
vi.mock('@/lib/auth/server', () => ({ currentSession }));
vi.mock('@/lib/auth/user-api', async (original) => ({
  UserApiError: (await original<typeof UserApi>()).UserApiError,
}));
const reportServerError = vi.hoisted(() => vi.fn());
vi.mock('@/lib/report-server-error', () => ({ reportServerError }));
const reader = vi.hoisted(() => ({ menuImportConfig: vi.fn(), readImportHere: vi.fn() }));
vi.mock('@/lib/menu-import/config', () => reader);

const actions = await import('./import-actions');

const OWNER = fakeSession();
const TOKEN = OWNER.accessToken;
const RESTAURANT = fakeProgress().restaurant_id;
const FILES = [
  { name: 'Dinner.pdf', type: 'pdf' },
  { name: 'drinks.jpg', type: 'jpg' },
];
const uploadUrl = vi.fn((path: string) => Promise.resolve(`https://storage.test/${path}?token=t`));

beforeEach(() => {
  later.length = 0;
  for (const mock of Object.values(api)) mock.mockReset();
  api.startMenuImport.mockResolvedValue({ ok: true, files: ['1.pdf', '2.jpg'] });
  api.getMenuImport.mockResolvedValue(fakeProgress());
  api.retryMenuImport.mockResolvedValue({ ok: true });
  reportServerError.mockReset();
  uploadUrl.mockClear();
  reader.readImportHere.mockReset();
  reader.menuImportConfig.mockReset().mockReturnValue({ store: { uploadUrl } });
  currentSession.mockReset().mockResolvedValue(OWNER);
});

const start = (files: unknown = FILES) =>
  actions.startMenuImportAction(RESTAURANT, IMPORT_ID, files);

describe('starting an import', () => {
  it('gives each file an address of its own', async () => {
    await expect(start()).resolves.toEqual({
      ok: true,
      uploads: ['https://storage.test/1.pdf?token=t', 'https://storage.test/2.jpg?token=t'],
    });
    expect(api.startMenuImport).toHaveBeenCalledWith(TOKEN, {
      restaurantId: RESTAURANT,
      importId: IMPORT_ID,
      files: FILES,
    });
  });

  it('asks the database nothing about what cannot be right, or while it is off', async () => {
    const invalid = { ok: false, error: 'invalid' };
    await expect(start([])).resolves.toEqual(invalid);
    await expect(start([{ name: 'menu.doc', type: 'doc' }])).resolves.toEqual(invalid);
    await expect(actions.startMenuImportAction('bella', IMPORT_ID, FILES)).resolves.toEqual(
      invalid,
    );
    reader.menuImportConfig.mockReturnValue(undefined);
    await expect(start()).resolves.toEqual({ ok: false, error: 'unavailable' });
    expect(api.startMenuImport).not.toHaveBeenCalled();
  });

  it('gives no address when the database says no, or knows the import with other files', async () => {
    api.startMenuImport.mockResolvedValue({ ok: false, error: 'daily_limit' });
    await expect(start()).resolves.toEqual({ ok: false, error: 'daily_limit' });
    api.startMenuImport.mockResolvedValue({ ok: true, files: ['1.pdf'] });
    await expect(start()).resolves.toEqual({ ok: false, error: 'invalid' });
    expect(uploadUrl).not.toHaveBeenCalled();
  });

  it('never throws to the browser', async () => {
    uploadUrl.mockRejectedValueOnce(new Error('Storage answered 500'));
    await expect(start()).resolves.toEqual({ ok: false, error: 'unavailable' });
    for (const task of later) await task();
    expect(reportServerError).toHaveBeenCalledWith(expect.any(Error), 'menu-import');
    currentSession.mockResolvedValue(null);
    await expect(start()).resolves.toEqual({ ok: false, error: 'signed_out' });
    currentSession.mockResolvedValue(OWNER);
    api.startMenuImport.mockRejectedValue(new UserApiError('signed_out', 'no'));
    await expect(start()).resolves.toEqual({ ok: false, error: 'signed_out' });
    api.startMenuImport.mockRejectedValue(new UserApiError('unavailable', 'offline'));
    await expect(start()).resolves.toEqual({ ok: false, error: 'unavailable' });
  });
});

describe('following an import', () => {
  it('reads it after the answer, only while nobody else does', async () => {
    await expect(actions.followMenuImportAction(IMPORT_ID)).resolves.toEqual({
      ok: true,
      progress: fakeProgress(),
    });
    expect(later).toHaveLength(0);
    api.getMenuImport.mockResolvedValue(fakeProgress({ waiting: true }));
    await actions.followMenuImportAction(IMPORT_ID);
    expect(reader.readImportHere).not.toHaveBeenCalled();
    for (const task of later) await task();
    expect(reader.readImportHere).toHaveBeenCalledWith(IMPORT_ID);
  });

  it('says when there is no such import', async () => {
    const gone = { ok: false, error: 'not_found' };
    await expect(actions.followMenuImportAction('1')).resolves.toEqual(gone);
    api.getMenuImport.mockResolvedValue(null);
    await expect(actions.followMenuImportAction(IMPORT_ID)).resolves.toEqual(gone);
  });

  it('tries again from the same files', async () => {
    await expect(actions.retryMenuImportAction(IMPORT_ID)).resolves.toEqual({ ok: true });
    expect(api.retryMenuImport).toHaveBeenCalledWith(TOKEN, IMPORT_ID);
    api.retryMenuImport.mockResolvedValue({ ok: false, error: 'too_many' });
    const no = { ok: false, error: 'not_found' };
    await expect(actions.retryMenuImportAction(IMPORT_ID)).resolves.toEqual(no);
    await expect(actions.retryMenuImportAction(null)).resolves.toEqual(no);
  });
});
