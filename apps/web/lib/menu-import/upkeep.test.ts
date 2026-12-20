import { describe, expect, it, vi } from 'vitest';

import { type ImportStore, ImportStoreError } from './store';
import { deleteOldFiles } from './upkeep';

const old = [
  { import_id: 'one', files: ['a/one/1.pdf', 'a/one/2.jpg'] },
  { import_id: 'two', files: ['b/two/1.csv'] },
];

function setUp(importOn = true) {
  const store = {
    oldFiles: vi.fn<ImportStore['oldFiles']>(() => Promise.resolve(old)),
    deleteFiles: vi.fn<ImportStore['deleteFiles']>(() => Promise.resolve()),
    forgetFiles: vi.fn<ImportStore['forgetFiles']>(() => Promise.resolve()),
  };
  const reportError = vi.fn<(error: unknown) => Promise<void>>(() => Promise.resolve());
  return { store, reportError, run: () => deleteOldFiles({ store, importOn, reportError }) };
}

describe('the files of old imports', () => {
  it('are deleted, and then the database hears of it', async () => {
    const { store, run, reportError } = setUp();
    await run();
    expect(store.deleteFiles).toHaveBeenCalledWith(['a/one/1.pdf', 'a/one/2.jpg', 'b/two/1.csv']);
    expect(store.forgetFiles).toHaveBeenCalledWith(['one', 'two']);
    expect(reportError).not.toHaveBeenCalled();
  });

  it('stay for the next day when storage does not delete them', async () => {
    const { store, run, reportError } = setUp();
    store.deleteFiles.mockRejectedValue(new ImportStoreError('Storage answered 500 (delete)', 500));
    await run();
    expect(store.forgetFiles).not.toHaveBeenCalled();
    expect(reportError).toHaveBeenCalledOnce();
  });

  it('are nothing most days', async () => {
    const { store, run } = setUp();
    store.oldFiles.mockResolvedValue([]);
    await run();
    expect(store.deleteFiles).not.toHaveBeenCalled();
    expect(store.forgetFiles).not.toHaveBeenCalled();
  });

  it('may be unknown to the database while the import is off', async () => {
    const missing = new ImportStoreError('old_menu_import_files answered 404', 404);
    for (const [importOn, reports] of [
      [false, 0],
      [true, 1],
    ] as const) {
      const { store, run, reportError } = setUp(importOn);
      store.oldFiles.mockRejectedValue(missing);
      await run();
      expect(reportError).toHaveBeenCalledTimes(reports);
    }
  });
});
