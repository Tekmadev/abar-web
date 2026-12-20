import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { crc32 } from 'node:zlib';

import type { MenuImportProgress } from '@tekmadev/abar-shared/schemas';
import { PDFDocument } from 'pdf-lib';

import type { Answer, ReadDish } from '@/lib/menu-import/answer';

/** Files and answers for the menu import's tests. Every menu here is made up. */

export const dish = (name: string, price = '', over: Partial<ReadDish> = {}): ReadDish => ({
  name,
  description: '',
  price,
  sizes: [],
  choices: [],
  diets: [],
  allergens: [],
  marks: [],
  portion: '',
  pairing: '',
  unsure: [],
  ...over,
});

export const answer = (over: Partial<Answer> = {}): Answer => ({
  is_menu: true,
  outline: [],
  sections: [],
  notes: [],
  ...over,
});

export async function pdfOf(pages: number): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  for (let page = 0; page < pages; page += 1) pdf.addPage([200, 300]);
  return Buffer.from(await pdf.save());
}

/** A PDF that asks for a password. */
export async function lockedPdf(): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  pdf.addPage([200, 300]);
  const plain = Buffer.from(await pdf.save({ useObjectStreams: false })).toString('latin1');
  return Buffer.from(
    plain.replace(
      /trailer\s*<</,
      'trailer\n<< /Encrypt << /Filter /Standard /V 1 /R 2 /O (x) /U (x) /P -4 >>',
    ),
    'latin1',
  );
}

/** 80 by 60, red on the left and blue on the right, as an iPhone stores a photo. */
export const heicPhoto = (): Buffer =>
  readFileSync(fileURLToPath(new URL('./two-colours.heic', import.meta.url)));

/** A zip file that packs nothing. `claims` is how big the first file says it is unpacked. */
function zip(files: Readonly<Record<string, string>>, claims?: number): Buffer {
  const parts: Buffer[] = [];
  const list: Buffer[] = [];
  let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const data = Buffer.from(text);
    const size = list.length === 0 && claims !== undefined ? claims : data.length;
    const about = Buffer.alloc(26);
    about.writeUInt16LE(20, 0);
    about.writeUInt32LE(crc32(data), 10);
    about.writeUInt32LE(data.length, 14);
    about.writeUInt32LE(size, 18);
    about.writeUInt16LE(name.length, 22);
    const entry = Buffer.concat([
      Buffer.from('PK\x03\x04', 'latin1'),
      about,
      Buffer.from(name),
      data,
    ]);
    const where = Buffer.alloc(14);
    where.writeUInt32LE(at, 10);
    list.push(
      Buffer.concat([Buffer.from('PK\x01\x02\x14\x00', 'latin1'), about, where, Buffer.from(name)]),
    );
    parts.push(entry);
    at += entry.length;
  }
  const directory = Buffer.concat(list);
  const end = Buffer.alloc(18);
  end.writeUInt16LE(list.length, 4);
  end.writeUInt16LE(list.length, 6);
  end.writeUInt32LE(directory.length, 8);
  end.writeUInt32LE(at, 12);
  return Buffer.concat([...parts, directory, Buffer.from('PK\x05\x06', 'latin1'), end]);
}

const escape = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

/** An Excel file with these sheets. */
export function xlsxOf(
  sheets: Readonly<Record<string, readonly (readonly (string | number | null)[])[]>>,
  claims?: number,
): Buffer {
  const names = Object.keys(sheets);
  const office = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const packages = 'http://schemas.openxmlformats.org/package/2006';
  const files: Record<string, string> = {
    '[Content_Types].xml': `<?xml version="1.0"?><Types xmlns="${packages}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/></Types>`,
    '_rels/.rels': `<?xml version="1.0"?><Relationships xmlns="${packages}/relationships"><Relationship Id="rId1" Type="${office}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `<?xml version="1.0"?><workbook xmlns="${main}" xmlns:r="${office}"><sheets>${names
      .map(
        (name, i) =>
          `<sheet name="${escape(name)}" sheetId="${String(i + 1)}" r:id="rId${String(i + 1)}"/>`,
      )
      .join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<?xml version="1.0"?><Relationships xmlns="${packages}/relationships">${names
      .map(
        (_, i) =>
          `<Relationship Id="rId${String(i + 1)}" Type="${office}/worksheet" Target="worksheets/sheet${String(i + 1)}.xml"/>`,
      )
      .join('')}</Relationships>`,
  };
  for (const [index, rows] of Object.values(sheets).entries()) {
    const lines = rows.map((row, r) => {
      const cells = row.map((cell, c) => {
        const ref = `${String.fromCharCode(65 + c)}${String(r + 1)}`;
        if (cell === null) return '';
        return typeof cell === 'number'
          ? `<c r="${ref}"><v>${String(cell)}</v></c>`
          : `<c r="${ref}" t="inlineStr"><is><t>${escape(cell)}</t></is></c>`;
      });
      return `<row r="${String(r + 1)}">${cells.join('')}</row>`;
    });
    files[`xl/worksheets/sheet${String(index + 1)}.xml`] =
      `<?xml version="1.0"?><worksheet xmlns="${main}"><sheetData>${lines.join('')}</sheetData></worksheet>`;
  }
  return zip(files, claims);
}

export const IMPORT_ID = '6d2e3f4a-5b6c-4d7e-8f90-000000000001';

/** How an import is doing, as the owner's page gets it. */
export const fakeProgress = (fields: Partial<MenuImportProgress> = {}): MenuImportProgress => ({
  id: IMPORT_ID,
  restaurant_id: '7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d',
  status: 'processing',
  error: null,
  file_names: ['Dinner.pdf'],
  notes: [],
  waiting: false,
  can_retry: false,
  sections: [],
  menus: [],
  ...fields,
});
