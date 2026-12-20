import 'server-only';

import { MAX_IMPORT_PAGES, type MenuImportFileType } from '@tekmadev/abar-shared/menu-limits';
import type { MenuImportError } from '@tekmadev/abar-shared/schemas';
import decodeHeic from 'heic-decode';
import Papa from 'papaparse';
import { PDFDocument } from 'pdf-lib';
import readXlsxFile from 'read-excel-file/node';
import sharp, { type Sharp } from 'sharp';

import type { ReadSection } from './merge';
import { readSheets, type Sheet, sheetText } from './sheet';

/**
 * Opens the files an owner uploaded and makes them ready for Claude, in groups that are read
 * together: all the photos, each PDF, each spreadsheet. What a file is comes from what is in it.
 * A file that does not open fails the import here, before anything is paid for.
 */

/** What Claude sees of a picture at most; more pixels cost time and say nothing more. */
const PHOTO_SIDE = 2576;
/** Stops a small file that unpacks into a huge picture. Phones take up to 50 megapixels. */
const MAX_PIXELS = 100_000_000;
const MAX_TEXT = 200_000;
/** A spreadsheet is a zip file: this is how big it may be unpacked. */
const MAX_UNZIPPED = 60 * 1024 * 1024;

export class ImportFileError extends Error {
  override name = 'ImportFileError';
  constructor(readonly code: MenuImportError) {
    super(`A menu file cannot be read: ${code}`);
  }
}

export type FileBlock =
  | { kind: 'pdf'; name: string; base64: string }
  | { kind: 'photo'; name: string; base64: string }
  | { kind: 'text'; name: string; text: string };

export interface FileGroup {
  blocks: FileBlock[];
  /** Pages or photos; none for a spreadsheet. */
  pages: number;
  /** What code could read by itself, so that Claude is not asked. */
  read?: ReadSection[];
}

export interface UploadedFile {
  name: string;
  type: MenuImportFileType;
  bytes: Buffer;
}

async function pagesOf(bytes: Buffer): Promise<number> {
  try {
    const pdf = await PDFDocument.load(new Uint8Array(bytes), { updateMetadata: false });
    return pdf.getPageCount();
  } catch {
    // A protected PDF says so in plain letters, wherever opening it went wrong.
    throw new ImportFileError(bytes.includes('/Encrypt') ? 'file_locked' : 'file_broken');
  }
}

const isHeic = (bytes: Buffer) =>
  bytes.toString('latin1', 4, 8) === 'ftyp' &&
  /^(heic|heix|hevc|heim|heis|mif1|msf1)$/.test(bytes.toString('latin1', 8, 12));

/** A photo as a phone takes it: turned the right way up, and no bigger than Claude looks at. */
async function photo(bytes: Buffer): Promise<string> {
  try {
    let picture: Sharp;
    if (isHeic(bytes)) {
      const { width, height, data } = await decodeHeic({ buffer: new Uint8Array(bytes) });
      picture = sharp(new Uint8Array(data), {
        raw: { width, height, channels: 4 },
        limitInputPixels: MAX_PIXELS,
      });
    } else {
      picture = sharp(bytes, { limitInputPixels: MAX_PIXELS }).rotate();
    }
    const jpeg = await picture
      .resize(PHOTO_SIDE, PHOTO_SIDE, { fit: 'inside', withoutEnlargement: true })
      .flatten({ background: 'white' })
      .jpeg({ quality: 85 })
      .toBuffer();
    return jpeg.toString('base64');
  } catch {
    throw new ImportFileError('file_broken');
  }
}

/** The size of a zip file's contents, from the list at its end. */
function unzippedSize(zip: Buffer): number {
  let size = 0;
  for (let at = zip.indexOf('PK\x01\x02', 0, 'latin1'); at !== -1 && at + 28 <= zip.length;) {
    size += zip.readUInt32LE(at + 24);
    at = zip.indexOf('PK\x01\x02', at + 4, 'latin1');
  }
  return size;
}

function cellText(cell: unknown): string {
  if (typeof cell === 'number') return String(Math.round(cell * 1e6) / 1e6);
  return typeof cell === 'string' ? cell : typeof cell === 'boolean' ? String(cell) : '';
}

async function sheetsOf({ name, type, bytes }: UploadedFile): Promise<Sheet[]> {
  try {
    if (type === 'csv') {
      // Excel writes CSV files in the old Windows letters unless it is told otherwise.
      const utf8 = new TextDecoder('utf-8').decode(bytes);
      const text = utf8.includes('\uFFFD') ? new TextDecoder('windows-1252').decode(bytes) : utf8;
      return [{ name, rows: Papa.parse<string[]>(text, { skipEmptyLines: true }).data }];
    }
    if (unzippedSize(bytes) > MAX_UNZIPPED) throw new ImportFileError('too_long');
    const sheets = await readXlsxFile(bytes);
    return sheets
      .map(({ sheet, data }) => ({ name: sheet, rows: data.map((row) => row.map(cellText)) }))
      .filter(({ rows }) => rows.some((row) => row.some((cell) => cell.trim() !== '')));
  } catch (error) {
    throw error instanceof ImportFileError ? error : new ImportFileError('file_broken');
  }
}

export async function openFiles(files: readonly UploadedFile[]): Promise<FileGroup[]> {
  const groups: FileGroup[] = [];
  const photos: FileGroup = { blocks: [], pages: 0 };
  // One at a time: a photo is big once it is unpacked.
  for (const file of files) {
    if (file.type === 'pdf') {
      const pages = await pagesOf(file.bytes);
      groups.push({
        blocks: [{ kind: 'pdf', name: file.name, base64: file.bytes.toString('base64') }],
        pages,
      });
    } else if (file.type === 'csv' || file.type === 'xlsx') {
      const sheets = await sheetsOf(file);
      const read = readSheets(sheets);
      const text = sheetText(sheets);
      if (text.length > MAX_TEXT) throw new ImportFileError('too_long');
      groups.push({
        blocks: [{ kind: 'text', name: file.name, text }],
        pages: 0,
        ...(read === null ? {} : { read }),
      });
    } else {
      if (photos.pages === 0) groups.push(photos);
      photos.blocks.push({ kind: 'photo', name: file.name, base64: await photo(file.bytes) });
      photos.pages += 1;
    }
  }
  if (groups.reduce((sum, group) => sum + group.pages, 0) > MAX_IMPORT_PAGES) {
    throw new ImportFileError('too_long');
  }
  return groups;
}
