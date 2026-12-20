import {
  MAX_IMPORT_FILE_BYTES,
  MAX_IMPORT_FILES,
  type MenuImportFileType,
} from '@tekmadev/abar-shared/menu-limits';
import type { MENU_IMPORT_START_ERRORS, MenuImportProgress } from '@tekmadev/abar-shared/schemas';

/**
 * Bringing in a menu (C2) apart from the screen: which files can be sent, and what the page shows
 * while they are read. The server and the database check everything again.
 */

// ---------------------------------------------------------------------------------------------
// What the server answers
// ---------------------------------------------------------------------------------------------

type NotDone = 'signed_out' | 'unavailable';
export type ImportStartError = (typeof MENU_IMPORT_START_ERRORS)[number] | 'invalid' | NotDone;

/** `uploads`: where each file goes, in the order given. Each address takes that one file. */
export type StartImportResult =
  { ok: true; uploads: string[] } | { ok: false; error: ImportStartError };
export type FollowImportResult =
  { ok: true; progress: MenuImportProgress } | { ok: false; error: 'not_found' | NotDone };
export type RetryImportResult = { ok: true } | { ok: false; error: 'not_found' | NotDone };

/** The last import of a restaurant, when its owner may be waiting for it. */
export interface RecentImport {
  id: string;
  status: 'reading' | 'failed';
}

// ---------------------------------------------------------------------------------------------
// The files
// ---------------------------------------------------------------------------------------------

const ENDINGS: Readonly<Record<string, MenuImportFileType>> = {
  pdf: 'pdf',
  jpg: 'jpg',
  jpeg: 'jpg',
  png: 'png',
  webp: 'webp',
  heic: 'heic',
  heif: 'heic',
  csv: 'csv',
  xlsx: 'xlsx',
};
/** For a photo a phone gives without an ending. */
const MEDIA_TYPES: Readonly<Record<string, MenuImportFileType>> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'image/heif': 'heic',
  'text/csv': 'csv',
};
/** A menu may well be in one of these, and every program that opens them can save a PDF. */
const CONVERTIBLE = ['doc', 'docx', 'xls', 'numbers', 'pages', 'odt', 'ods', 'ppt', 'pptx', 'rtf'];

/** What the file window offers. */
export const IMPORT_ACCEPT = [
  ...new Set([...Object.keys(ENDINGS).map((ending) => `.${ending}`), ...Object.keys(MEDIA_TYPES)]),
].join(',');

const endingOf = (name: string) => /\.([a-z0-9]+)$/i.exec(name.trim())?.[1]?.toLowerCase() ?? '';

export function importFileType(file: { name: string; type: string }): MenuImportFileType | null {
  return ENDINGS[endingOf(file.name)] ?? MEDIA_TYPES[file.type.toLowerCase()] ?? null;
}

export const importFileKind = (type: MenuImportFileType): 'pdf' | 'photo' | 'sheet' =>
  type === 'pdf' ? 'pdf' : type === 'csv' || type === 'xlsx' ? 'sheet' : 'photo';

export type ImportFileProblem = 'type' | 'convert' | 'large' | 'empty';

export function importFileProblem(file: {
  name: string;
  type: string;
  size: number;
}): ImportFileProblem | null {
  if (importFileType(file) === null) {
    return CONVERTIBLE.includes(endingOf(file.name)) ? 'convert' : 'type';
  }
  if (file.size === 0) return 'empty';
  return file.size > MAX_IMPORT_FILE_BYTES ? 'large' : null;
}

export interface ChosenFile {
  readonly id: string;
  readonly file: File;
  readonly type: MenuImportFileType;
}

/**
 * The files after some more are chosen: the ones that can be read, as many as fit, and what is
 * wrong with the others. A file that is there already is not added twice.
 */
export function addFiles(
  chosen: readonly ChosenFile[],
  more: readonly File[],
): {
  files: readonly ChosenFile[];
  problems: readonly { name: string; problem: ImportFileProblem }[];
  tooMany: boolean;
} {
  const files = [...chosen];
  const problems: { name: string; problem: ImportFileProblem }[] = [];
  let tooMany = false;
  for (const file of more) {
    const problem = importFileProblem(file);
    const type = importFileType(file);
    if (problem !== null || type === null) {
      problems.push({ name: file.name, problem: problem ?? 'type' });
      continue;
    }
    const isThere = files.some(
      (each) =>
        each.file.name === file.name &&
        each.file.size === file.size &&
        each.file.lastModified === file.lastModified,
    );
    if (isThere) continue;
    if (files.length >= MAX_IMPORT_FILES) {
      tooMany = true;
      break;
    }
    files.push({ id: crypto.randomUUID(), file, type });
  }
  return { files, problems, tooMany };
}

/** What a file is called where its name is kept: short, and without what a name cannot hold. */
export function importFileName(file: File): string {
  // eslint-disable-next-line no-control-regex -- the database refuses control characters
  const name = file.name.replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
  if (name === '') return 'menu';
  // The ending says what it is, so a long name loses its middle.
  return name.length <= 200 ? name : `${name.slice(0, 150)}…${name.slice(-40)}`;
}

/** "1.4", never "0.0". */
export const megabytes = (bytes: number) => Math.max(0.1, bytes / (1024 * 1024)).toFixed(1);

/** What was sent, for analytics. */
export function importKind(files: readonly ChosenFile[]): 'pdf' | 'photo' | 'sheet' | 'mixed' {
  const [first, ...others] = new Set(files.map(({ type }) => importFileKind(type)));
  return first === undefined || others.length > 0 ? 'mixed' : first;
}

// ---------------------------------------------------------------------------------------------
// While it is read
// ---------------------------------------------------------------------------------------------

export const isReading = (progress: MenuImportProgress | null) =>
  progress === null || progress.status === 'queued' || progress.status === 'processing';

export const sectionsRead = (progress: MenuImportProgress) =>
  progress.sections.filter((section) => section.read).length;

/** Whether reading the same files again can turn out differently. */
export const canReadAgain = (progress: MenuImportProgress) =>
  progress.can_retry && (progress.error === 'busy' || progress.error === 'unreadable');
