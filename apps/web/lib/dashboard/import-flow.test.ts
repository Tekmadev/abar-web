import { MAX_IMPORT_FILE_BYTES, MAX_IMPORT_FILES } from '@tekmadev/abar-shared/menu-limits';
import { MenuImportFile } from '@tekmadev/abar-shared/schemas';
import { describe, expect, it } from 'vitest';

import { fakeProgress } from '@/test/menu-import-fixture';

import {
  addFiles,
  canReadAgain,
  IMPORT_ACCEPT,
  importFileKind,
  importFileName,
  importFileProblem,
  importFileType,
  importKind,
  isReading,
  megabytes,
  sectionsRead,
} from './import-flow';

const file = (name: string, { type = '', size = 4, at = 1 } = {}) =>
  new File(['x'.repeat(size)], name, { type, lastModified: at });

describe('the files of a menu', () => {
  it.each([
    ['Dinner.PDF', '', 'pdf'],
    ['page 1.jpeg', 'image/jpeg', 'jpg'],
    ['IMG_0042.HEIC', '', 'heic'],
    ['prices.xlsx', '', 'xlsx'],
    // A phone can leave the ending out.
    ['image', 'image/heif', 'heic'],
    ['menu.docx', '', null],
    ['song.mp3', 'audio/mpeg', null],
  ])('are known by their ending, else by what the browser says: %s', (name, type, expected) => {
    expect(importFileType({ name, type })).toBe(expected);
  });

  it('are a PDF, a photo or a spreadsheet', () => {
    expect((['pdf', 'heic', 'png', 'csv', 'xlsx'] as const).map(importFileKind)).toEqual([
      'pdf',
      'photo',
      'photo',
      'sheet',
      'sheet',
    ]);
    expect(IMPORT_ACCEPT.split(',')).toEqual(expect.arrayContaining(['.pdf', '.heic', '.xlsx']));
  });

  it.each([
    ['menu.docx', 10, 'convert'],
    ['menu.numbers', 10, 'convert'],
    ['song.mp3', 10, 'type'],
    ['menu.pdf', 0, 'empty'],
    ['menu.pdf', MAX_IMPORT_FILE_BYTES + 1, 'large'],
    ['menu.pdf', MAX_IMPORT_FILE_BYTES, null],
  ])('say what is wrong with %s of %i bytes', (name, size, problem) => {
    expect(importFileProblem({ name, type: '', size })).toBe(problem);
  });

  it('are added once each, without those that cannot be read', () => {
    const first = addFiles([], [file('a.pdf'), file('b.doc'), file('empty.pdf', { size: 0 })]);
    expect(first.files.map(({ file: { name }, type }) => [name, type])).toEqual([['a.pdf', 'pdf']]);
    expect(first.problems).toEqual([
      { name: 'b.doc', problem: 'convert' },
      { name: 'empty.pdf', problem: 'empty' },
    ]);
    // The same file again, and another one with its name.
    const second = addFiles(first.files, [file('a.pdf'), file('a.pdf', { at: 2 })]);
    expect(second.files).toHaveLength(2);
    expect(second.files[0]).toBe(first.files[0]);
  });

  it('stop at the most one import takes', () => {
    const many = Array.from({ length: MAX_IMPORT_FILES + 2 }, (_, n) => file(`${String(n)}.jpg`));
    const { files, tooMany } = addFiles([], many);
    expect([files.length, tooMany]).toEqual([MAX_IMPORT_FILES, true]);
  });

  it('have names the database takes', () => {
    const long = `${'Dinner '.repeat(40)}.pdf`;
    for (const name of [importFileName(file(long)), importFileName(file('a\tb\u0007.pdf'))]) {
      expect(MenuImportFile.safeParse({ name, type: 'pdf' }).success).toBe(true);
    }
    expect(importFileName(file('a\tb.pdf'))).toBe('a b.pdf');
    expect(importFileName(file(long))).toMatch(/^Dinner .*….*\.pdf$/);
    expect(importFileName(file(' '))).toBe('menu');
  });

  it('say their size, and what kind was sent', () => {
    expect([megabytes(1), megabytes(1_500_000), megabytes(MAX_IMPORT_FILE_BYTES)]).toEqual([
      '0.1',
      '1.4',
      '25.0',
    ]);
    const chosen = (...names: string[]) =>
      addFiles(
        [],
        names.map((name) => file(name)),
      ).files;
    expect(importKind(chosen('a.jpg', 'b.heic'))).toBe('photo');
    expect(importKind(chosen('a.pdf'))).toBe('pdf');
    expect(importKind(chosen('a.pdf', 'b.csv'))).toBe('mixed');
  });
});

describe('an import', () => {
  it('is being read until it ends', () => {
    expect(isReading(null)).toBe(true);
    expect(isReading(fakeProgress({ status: 'queued' }))).toBe(true);
    expect(isReading(fakeProgress())).toBe(true);
    expect(isReading(fakeProgress({ status: 'needs_review' }))).toBe(false);
    expect(isReading(fakeProgress({ status: 'failed' }))).toBe(false);
  });

  it('counts the sections that were read', () => {
    const sections = [
      { name: 'Pizze', read: true },
      { name: 'Drinks', read: false },
    ];
    expect(sectionsRead(fakeProgress({ sections }))).toBe(1);
  });

  it('is read again only when that can help', () => {
    const failed = (error: 'busy' | 'unreadable' | 'file_locked', can_retry = true) =>
      canReadAgain(fakeProgress({ status: 'failed', error, can_retry }));
    expect([failed('busy'), failed('unreadable')]).toEqual([true, true]);
    expect([failed('file_locked'), failed('busy', false)]).toEqual([false, false]);
  });
});
