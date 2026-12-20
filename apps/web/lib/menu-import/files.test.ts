// @vitest-environment node
import { MAX_IMPORT_PAGES, type MenuImportFileType } from '@tekmadev/abar-shared/menu-limits';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';

import { heicPhoto, lockedPdf, pdfOf, xlsxOf } from '@/test/menu-import-fixture';

import { openFiles } from './files';

const file = (type: MenuImportFileType, bytes: Buffer | string, name = `menu.${type}`) => ({
  name,
  type,
  bytes: typeof bytes === 'string' ? Buffer.from(bytes) : bytes,
});
const coloured = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: '#c00000' } });

const pictureIn = async (base64: string) => {
  const bytes = Buffer.from(base64, 'base64');
  const { format, width, height } = await sharp(bytes).metadata();
  const { data } = await sharp(bytes).raw().toBuffer({ resolveWithObject: true });
  return { format, width, height, first: [...data.subarray(0, 3)], last: [...data.subarray(-3)] };
};

describe('opening the files of an import', () => {
  it('reads each PDF by itself and all photos together', async () => {
    const jpg = await coloured(40, 30).jpeg().toBuffer();
    const groups = await openFiles([
      file('jpg', jpg, 'front.jpg'),
      file('pdf', await pdfOf(2), 'dinner.pdf'),
      file('png', await coloured(40, 30).png().toBuffer(), 'back.png'),
    ]);
    expect(
      groups.map(({ pages, blocks }) => [pages, blocks.map(({ kind, name }) => [kind, name])]),
    ).toEqual([
      [
        2,
        [
          ['photo', 'front.jpg'],
          ['photo', 'back.png'],
        ],
      ],
      [2, [['pdf', 'dinner.pdf']]],
    ]);
  });

  it('turns a photo the right way up and makes it no bigger than Claude looks at', async () => {
    const sideways = await coloured(3000, 1000).jpeg().withMetadata({ orientation: 6 }).toBuffer();
    const [group] = await openFiles([file('jpg', sideways)]);
    const [photo] = group?.blocks ?? [];
    if (photo?.kind !== 'photo') throw new Error('No photo');
    expect(await pictureIn(photo.base64)).toMatchObject({
      format: 'jpeg',
      width: 859,
      height: 2576,
    });
  });

  it('opens the photos of an iPhone, whatever they are called', async () => {
    const groups = await openFiles([file('heic', heicPhoto()), file('jpg', heicPhoto())]);
    for (const photo of groups[0]?.blocks ?? []) {
      if (photo.kind !== 'photo') throw new Error('No photo');
      const picture = await pictureIn(photo.base64);
      expect(picture).toMatchObject({ format: 'jpeg', width: 80, height: 60 });
      expect(picture.first[0]).toBeGreaterThan(150);
      expect(picture.last[2]).toBeGreaterThan(150);
    }
    expect(groups[0]?.blocks).toHaveLength(2);
  });

  it('reads a plain spreadsheet by itself and hands any other on as text', async () => {
    const groups = await openFiles([
      file('csv', 'Category,Item,Price\nMains,"Poutine, large",12.5\n'),
      file(
        'xlsx',
        xlsxOf({
          Food: [
            ['Item', 'Price'],
            ['Pâté & toast', 9.1],
          ],
          Empty: [],
        }),
      ),
      file(
        'xlsx',
        xlsxOf({
          Pizza: [
            ['', 'S', 'L'],
            ['Margherita', 12, 18],
          ],
        }),
      ),
    ]);
    expect(groups[0]?.read?.[0]?.dishes[0]).toMatchObject({
      name: 'Poutine, large',
      price: '12.5',
    });
    expect(groups[1]?.read?.[0]?.dishes[0]).toMatchObject({ name: 'Pâté & toast', price: '9.1' });
    expect(groups[2]?.read).toBeUndefined();
    expect(groups[2]?.blocks).toEqual([
      { kind: 'text', name: 'menu.xlsx', text: 'Sheet: Pizza\n\tS\tL\nMargherita\t12\t18' },
    ]);
  });

  it('reads the accents of a CSV file from an old Excel', async () => {
    const [group] = await openFiles([
      file('csv', Buffer.from('Item,Price\nCr\xe8me br\xfbl\xe9e,9\n', 'latin1')),
    ]);
    expect(group?.read?.[0]?.dishes[0]?.name).toBe('Crème brûlée');
  });

  it.each([
    ['file_locked', async () => file('pdf', await lockedPdf())],
    ['file_broken', async () => Promise.resolve(file('pdf', 'not a PDF'))],
    ['file_broken', async () => Promise.resolve(file('jpg', 'not a photo'))],
    ['file_broken', async () => Promise.resolve(file('heic', heicPhoto().subarray(0, 60)))],
    ['file_broken', async () => Promise.resolve(file('xlsx', 'not a spreadsheet'))],
    ['too_long', async () => file('pdf', await pdfOf(MAX_IMPORT_PAGES + 1))],
    [
      'too_long',
      async () => Promise.resolve(file('xlsx', xlsxOf({ A: [['Item', 'Price']] }, 2 ** 31))),
    ],
    ['too_long', async () => Promise.resolve(file('csv', 'A lot to read,'.repeat(20_000)))],
  ])('says %s', async (code, make) => {
    const bad = await make();
    await expect(openFiles([bad])).rejects.toMatchObject({ name: 'ImportFileError', code });
  });
});
