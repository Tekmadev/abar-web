import 'server-only';

import { MENU_IMPORT_FILE_TYPES, type MenuImportFileType } from '@tekmadev/abar-shared/menu-limits';

import { Answer, type OutlineSection } from './answer';
import { type Answered, type Ask, costOf, isBusy } from './claude';
import { type FileGroup, ImportFileError, openFiles, type UploadedFile } from './files';
import { type ReadSection, toMenus } from './merge';
import { askDishes, type AskedSection, askOutline } from './prompt';
import type { ImportCost, ImportLease, ImportPart, ImportStore } from './store';

/**
 * Reads an import (docs/AI.md, "Menu import"). For each group of files Claude first gives the
 * outline, then the dishes of a few sections at a time, side by side, so that a long menu is done
 * in minutes. Every answer is kept as it comes. A server has five minutes: one that runs out of
 * them lets go of the import, and the next goes on from what was kept.
 */

/** Dishes in one question: more take longer than a server has, fewer cost more. */
const DISHES_PER_PART = 30;
/** A section longer than this is read page by page. */
const LONG_SECTION = 45;
const MAX_PARTS = 60;
const AT_ONCE = 6;
const ATTEMPTS = 3;
const HOLD_MS = 20_000;

export interface ReadDeps {
  store: ImportStore;
  ask: Ask;
  /** Reports a failure (Sentry). Nothing a menu says is in it. */
  reportError: (error: unknown) => Promise<void>;
  /** When this server has to stop, in milliseconds from now. */
  timeLimitMs: number;
  now?: () => number;
}

/** What Claude answered could not be used. The message says why, never what the answer was. */
export class MenuAnswerError extends Error {
  override name = 'MenuAnswerError';
}

const isFileType = (text: string): text is MenuImportFileType =>
  (MENU_IMPORT_FILE_TYPES as readonly string[]).includes(text);

const newPart = (
  group: number,
  kind: ImportPart['kind'],
  position: number,
  fields: Partial<ImportPart> = {},
): ImportPart => ({
  file_group: group,
  kind,
  position,
  sections: [],
  task: {},
  status: 'waiting',
  attempts: 0,
  answer: null,
  error: null,
  model: null,
  input_tokens: 0,
  cache_read_tokens: 0,
  cache_write_tokens: 0,
  output_tokens: 0,
  ...fields,
});

/** Splits the sections of an outline into questions of about the same size, in reading order. */
export function plan(outline: readonly OutlineSection[]): AskedSection[][] {
  const questions: AskedSection[][] = [];
  let open: AskedSection[] = [];
  let dishes = 0;
  const close = () => {
    if (open.length > 0) questions.push(open);
    open = [];
    dishes = 0;
  };
  for (const [index, section] of outline.entries()) {
    const number = index + 1;
    const pages = [...new Set(section.pages)];
    if (section.dishes > LONG_SECTION && pages.length > 1) {
      close();
      for (const page of pages) questions.push([{ number, section, pages: [page] }]);
      continue;
    }
    if (dishes + section.dishes > DISHES_PER_PART) close();
    open.push({ number, section });
    dishes += section.dishes;
  }
  close();
  return questions;
}

/** Lets so many tasks run at once; the others wait their turn. */
function limiter(atOnce: number) {
  const waiting: (() => void)[] = [];
  let running = 0;
  return async <T>(task: () => Promise<T>): Promise<T> => {
    if (running >= atOnce) await new Promise<void>((go) => waiting.push(go));
    else running += 1;
    try {
      return await task();
    } finally {
      const next = waiting.shift();
      if (next === undefined) running -= 1;
      else next();
    }
  };
}

const UNUSABLE = { cut: 'too long', refusal: 'refused', mismatch: 'another shape' } as const;

function usable(answered: Answered): Answer {
  if (answered.ended !== 'end') throw new MenuAnswerError(UNUSABLE[answered.ended]);
  let json: unknown;
  try {
    json = JSON.parse(answered.json);
  } catch {
    throw new MenuAnswerError('not JSON');
  }
  const answer = Answer.safeParse(json);
  if (!answer.success) throw new MenuAnswerError('another shape');
  return answer.data;
}

class Reader {
  private readonly parts: ImportPart[];
  private readonly stop = new AbortController();
  private readonly inTurn = limiter(AT_ONCE);

  constructor(
    private readonly lease: ImportLease,
    private readonly deps: ReadDeps,
  ) {
    this.parts = [...lease.parts];
  }

  get cost(): ImportCost {
    const now = this.deps.now ?? Date.now;
    const dollars = this.parts.reduce(
      (sum, part) =>
        sum +
        costOf({
          input: part.input_tokens,
          cacheRead: part.cache_read_tokens,
          cacheWrite: part.cache_write_tokens,
          output: part.output_tokens,
        }),
      0,
    );
    return {
      model: this.parts.find((part) => part.model !== null)?.model ?? null,
      cents: Math.ceil(dollars * 100),
      durationMs: Math.max(0, now() - Date.parse(this.lease.created_at)),
    };
  }

  /** Asks one question, again when that can help, and keeps how it went. */
  private async askPart(part: ImportPart, group: FileGroup, question: string): Promise<void> {
    const { store, ask, reportError } = this.deps;
    if (part.status !== 'waiting') return;
    while (part.status === 'waiting') {
      this.stop.signal.throwIfAborted();
      part.attempts += 1;
      try {
        const answered = await ask(group.blocks, question, this.stop.signal);
        // It is paid for, whether or not it can be used.
        part.model = answered.model;
        part.input_tokens += answered.usage.input;
        part.cache_read_tokens += answered.usage.cacheRead;
        part.cache_write_tokens += answered.usage.cacheWrite;
        part.output_tokens += answered.usage.output;
        part.answer = usable(answered);
        part.status = 'read';
        part.error = null;
      } catch (error) {
        this.stop.signal.throwIfAborted();
        part.error = isBusy(error) ? 'busy' : error instanceof Error ? error.name : 'unknown';
        if (part.attempts >= ATTEMPTS) {
          part.status = 'failed';
          await reportError(error);
        }
      }
    }
    await store.saveParts(this.lease.id, [part]);
  }

  private partsOf(group: number, kind: ImportPart['kind']): ImportPart[] {
    return this.parts.filter((part) => part.file_group === group && part.kind === kind);
  }

  /** The outline of a group of files, or null when it could not be read. */
  private async outline(index: number, group: FileGroup): Promise<Answer | null> {
    let [part] = this.partsOf(index, 'outline');
    if (part === undefined) {
      part = newPart(index, 'outline', 0);
      this.parts.push(part);
    }
    await this.askPart(part, group, askOutline());
    return part.answer === null ? null : Answer.parse(part.answer);
  }

  private async dishes(
    index: number,
    group: FileGroup,
    outline: readonly OutlineSection[],
  ): Promise<{ read: ReadSection[]; notes: string[] }> {
    const questions = plan(outline);
    if (questions.length > MAX_PARTS) throw new ImportFileError('too_long');
    const parts = questions.map((asked, position) => {
      const known = this.partsOf(index, 'dishes').find((part) => part.position === position);
      if (known !== undefined) return known;
      const part = newPart(index, 'dishes', position, {
        sections: asked.map(({ section }) => section.name),
      });
      this.parts.push(part);
      return part;
    });
    // The owner sees what there is to read before it is read.
    await this.deps.store.saveParts(
      this.lease.id,
      parts.filter((part) => part.status === 'waiting'),
    );
    await Promise.all(
      questions.map(async (asked, position) => {
        const part = parts[position];
        if (part === undefined) return;
        await this.inTurn(() => this.askPart(part, group, askDishes(asked)));
      }),
    );

    const notes: string[] = [];
    const read = questions.flatMap((asked, position): ReadSection[] => {
      const part = parts[position];
      const kept = part?.answer ?? null;
      const answer = kept === null ? null : Answer.parse(kept);
      notes.push(...(answer?.notes ?? []));
      return asked.map(({ number, section, pages }) => {
        const found = answer?.sections.filter((one) => one.number === number) ?? [];
        return {
          // Only a section read in one go can be compared with what the outline counted.
          section: pages === undefined ? section : { ...section, dishes: 0 },
          choicesForAll: found.flatMap((one) => one.choices_for_all),
          dishes: found.flatMap((one) => one.dishes),
          failed: answer === null,
        };
      });
    });
    return { read, notes };
  }

  private async files(): Promise<FileGroup[]> {
    const { store } = this.deps;
    const files: UploadedFile[] = [];
    for (const [index, path] of this.lease.files.entries()) {
      const type = path.slice(path.lastIndexOf('.') + 1);
      const bytes = await store.download(path);
      if (bytes === null || bytes.length === 0) throw new ImportFileError('file_missing');
      if (!isFileType(type)) throw new ImportFileError('file_broken');
      files.push({
        name: this.lease.file_names[index] ?? `File ${String(index + 1)}`,
        type,
        bytes,
      });
    }
    return openFiles(files);
  }

  private async read(): Promise<void> {
    const { store } = this.deps;
    const groups = await this.files();
    const results = await Promise.all(
      groups.map(async (group, index) => {
        if (group.read !== undefined) return { read: group.read, notes: [], isMenu: true };
        const outline = await this.outline(index, group);
        if (outline === null) return null;
        if (!outline.is_menu || outline.outline.length === 0) {
          return { read: [], notes: outline.notes, isMenu: false };
        }
        const { read, notes } = await this.dishes(index, group, outline.outline);
        return { read, notes: [...outline.notes, ...notes], isMenu: true };
      }),
    );
    // What was read is kept, so trying again when Claude has room goes on from there.
    if (this.parts.some((part) => part.status === 'failed' && part.error === 'busy')) {
      await store.fail(this.lease.id, 'busy', this.cost);
      return;
    }
    const opened = results.filter((result) => result !== null);
    const menus = toMenus(
      opened.flatMap(({ read }) => read),
      opened.flatMap(({ notes }) => notes),
    );
    if (menus !== null && opened.length === results.length) {
      await store.finish(this.lease.id, menus, this.cost);
      return;
    }
    const notAMenu = opened.length === results.length && opened.every(({ isMenu }) => !isMenu);
    await store.fail(this.lease.id, notAMenu ? 'not_a_menu' : 'unreadable', this.cost);
  }

  async run(): Promise<void> {
    const { store, reportError, timeLimitMs } = this.deps;
    const deadline = setTimeout(() => {
      this.stop.abort(new Error('Out of time'));
    }, timeLimitMs);
    const holding = setInterval(() => {
      store.hold(this.lease.id).then(
        (held) => {
          if (!held) this.stop.abort(new Error('The import ended'));
        },
        // The next one tries again, well before the minute is over.
        () => undefined,
      );
    }, HOLD_MS);
    try {
      await this.read();
    } catch (error) {
      if (this.stop.signal.aborted) {
        await store.release(this.lease.id);
      } else if (error instanceof ImportFileError) {
        await store.fail(this.lease.id, error.code, this.cost);
      } else {
        await reportError(error);
        await store.fail(this.lease.id, 'unreadable', this.cost);
      }
    } finally {
      clearTimeout(deadline);
      clearInterval(holding);
      // One question that failed ends the import: the others beside it stop costing money.
      this.stop.abort(new Error('The import ended'));
    }
  }
}

/** Reads an import unless somebody else is. Never throws: what goes wrong is reported. */
export async function readImport(importId: string, deps: ReadDeps): Promise<void> {
  try {
    const lease = await deps.store.lease(importId);
    if (lease !== null) await new Reader(lease, deps).run();
  } catch (error) {
    await deps.reportError(error);
  }
}
