// @vitest-environment node
import { APIConnectionError, APIUserAbortError } from '@anthropic-ai/sdk';
import { MenuImportResult } from '@tekmadev/abar-shared/schemas';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { answer, dish, pdfOf } from '@/test/menu-import-fixture';

import type { Answer, OutlineSection } from './answer';
import type { Answered, Ask } from './claude';
import { plan, readImport } from './read';
import type { ImportLease, ImportPart, ImportStore } from './store';

const ID = '00000000-0000-4000-8000-000000000001';

const outline = (name: string, dishes: number, pages = [1], menu = ''): OutlineSection => ({
  menu,
  name,
  description: '',
  pages,
  dishes,
});

const answered = (json: unknown, over: Partial<Answered> = {}): Answered => ({
  json: JSON.stringify(json),
  ended: 'end',
  model: 'claude-test',
  usage: { input: 1000, cacheRead: 2000, cacheWrite: 0, output: 500 },
  ...over,
});

/** Claude with a menu: gives its outline, then the dishes of the sections it is asked for. */
function reader(sections: OutlineSection[], over: Partial<Answer> = {}) {
  return (question: string): Answered => {
    if (question.startsWith('Give the outline')) {
      return answered(answer({ outline: sections, ...over }));
    }
    return answered(
      answer({
        sections: [
          ...question.matchAll(/^Section (\d+): .*?(?:only its dishes on page (\d+))?$/gm),
        ].map(([, number, page]) => {
          const section = sections[Number(number) - 1];
          const count = page === undefined ? (section?.dishes ?? 0) : 2;
          return {
            number: Number(number),
            choices_for_all: [],
            dishes: Array.from({ length: count }, (_, i) =>
              dish(`${section?.name ?? ''} ${page ?? ''}${String(i + 1)}`, '12', {
                allergens: [{ code: 'dairy', how: 'contains', printed: true }],
              }),
            ),
          };
        }),
      }),
    );
  };
}

function setUp(
  respond: (question: string, call: number) => Answered | Promise<Answered>,
  over: { files?: Record<string, Buffer | null>; parts?: ImportPart[]; held?: boolean } = {},
) {
  const parts = new Map<string, ImportPart>();
  const saved: ImportPart[][] = [];
  const questions: string[] = [];
  const files = over.files ?? {};
  const store = {
    lease: vi.fn<ImportStore['lease']>(() =>
      Promise.resolve({
        id: ID,
        restaurant_id: ID,
        currency: 'CAD',
        files: Object.keys(files),
        file_names: Object.keys(files).map((path) => `My ${path}`),
        created_at: new Date(Date.now() - 5000).toISOString(),
        parts: over.parts ?? [],
      } satisfies ImportLease),
    ),
    hold: vi.fn<ImportStore['hold']>(() => Promise.resolve(over.held ?? true)),
    release: vi.fn<ImportStore['release']>(() => Promise.resolve()),
    saveParts: vi.fn<ImportStore['saveParts']>((_, list) => {
      saved.push(structuredClone([...list]));
      for (const part of list) {
        parts.set(
          `${String(part.file_group)} ${part.kind} ${String(part.position)}`,
          structuredClone(part),
        );
      }
      return Promise.resolve();
    }),
    finish: vi.fn<ImportStore['finish']>(() => Promise.resolve()),
    fail: vi.fn<ImportStore['fail']>(() => Promise.resolve()),
    download: vi.fn<ImportStore['download']>((path) => Promise.resolve(files[path] ?? null)),
    uploadUrl: vi.fn<ImportStore['uploadUrl']>(),
    oldFiles: vi.fn<ImportStore['oldFiles']>(),
    deleteFiles: vi.fn<ImportStore['deleteFiles']>(),
    forgetFiles: vi.fn<ImportStore['forgetFiles']>(),
  } satisfies ImportStore;
  const ask = vi.fn<Ask>(async (_, question, signal) => {
    questions.push(question);
    const said = await respond(question, questions.length);
    signal.throwIfAborted();
    return said;
  });
  const reportError = vi.fn<(error: unknown) => Promise<void>>(() => Promise.resolve());
  const read = (timeLimitMs = 60_000) => readImport(ID, { store, ask, reportError, timeLimitMs });
  const menus = () => MenuImportResult.parse(store.finish.mock.calls[0]?.[1]);
  return { store, ask, reportError, read, menus, questions, parts, saved };
}

let pdf: Buffer;
beforeEach(async () => {
  pdf = await pdfOf(2);
});
afterEach(() => {
  vi.useRealTimers();
});

describe('splitting a menu into questions', () => {
  const numbers = (sections: OutlineSection[]) =>
    plan(sections).map((asked) => asked.map(({ number, pages }) => [number, ...(pages ?? [])]));

  it('asks for about thirty dishes at a time, in order', () => {
    expect(
      numbers([
        outline('A', 12),
        outline('B', 12),
        outline('C', 10),
        outline('D', 40),
        outline('E', 3),
      ]),
    ).toEqual([[[1], [2]], [[3]], [[4]], [[5]]]);
  });

  it('reads a long section page by page', () => {
    expect(numbers([outline('A', 5), outline('Wine', 90, [2, 3, 3, 4]), outline('B', 5)])).toEqual([
      [[1]],
      [[2, 2]],
      [[2, 3]],
      [[2, 4]],
      [[3]],
    ]);
    expect(numbers([outline('Wine', 90, [2])])).toEqual([[[1]]]);
    expect(numbers([])).toEqual([]);
  });
});

describe('reading an import', () => {
  it('asks for the outline, then the dishes, and writes the drafts', async () => {
    const menu = [outline('Starters', 20), outline('Mains', 25, [1, 2])];
    const { store, read, menus, questions, saved, reportError } = setUp(
      reader(menu, { notes: ['Page 2 is cut off.'] }),
      {
        files: { 'a/1.pdf': pdf },
      },
    );
    await read();
    expect(questions).toEqual([
      'Give the outline of this menu.',
      'Read the dishes of this section.\n\nSection 1: "Starters", page 1, about 20 dishes',
      'Read the dishes of this section.\n\nSection 2: "Mains", page 1 and 2, about 25 dishes',
    ]);
    // The owner's page knows the sections before they are read.
    expect(saved[1]?.map(({ sections, status }) => [sections, status])).toEqual([
      [['Starters'], 'waiting'],
      [['Mains'], 'waiting'],
    ]);
    expect(menus().menus[0]?.sections.map(({ name, items }) => [name, items.length])).toEqual([
      ['Starters', 20],
      ['Mains', 25],
    ]);
    expect(menus().notes).toEqual(['Page 2 is cut off.']);
    // Three answers of 1,000 tokens in, 2,000 from the cache and 500 out.
    const cost = store.finish.mock.calls[0]?.[2];
    expect(cost).toMatchObject({ model: 'claude-test', cents: 5 });
    expect(cost?.durationMs).toBeGreaterThanOrEqual(5000);
    expect(store.fail).not.toHaveBeenCalled();
    expect(reportError).not.toHaveBeenCalled();
  });

  it('puts several files into one menu, and reads a plain spreadsheet without Claude', async () => {
    const { read, menus, ask, store } = setUp(reader([outline('Mains', 2)]), {
      files: { 'a/1.pdf': pdf, 'a/2.csv': Buffer.from('Category,Item,Price\nWine,Rosso,9\n') },
    });
    await read();
    expect(menus().menus[0]?.sections.map(({ name }) => name)).toEqual(['Mains', 'Wine']);
    expect(ask).toHaveBeenCalledTimes(2);
    expect(store.finish).toHaveBeenCalledOnce();
  });

  it('costs nothing for only a plain spreadsheet', async () => {
    const { read, ask, store } = setUp(reader([]), {
      files: { 'a/1.csv': Buffer.from('Item,Price\nRosso,9\n') },
    });
    await read();
    expect(ask).not.toHaveBeenCalled();
    expect(store.finish.mock.calls[0]?.[2]).toMatchObject({ model: null, cents: 0 });
  });

  it('asks a few questions at once, not all', async () => {
    let now = 0;
    let most = 0;
    const answerTo = reader(Array.from({ length: 12 }, (_, i) => outline(`S${String(i)}`, 25)));
    const { read, questions } = setUp(
      async (question) => {
        now += 1;
        most = Math.max(most, now);
        await new Promise((done) => setTimeout(done, 2));
        now -= 1;
        return answerTo(question);
      },
      { files: { 'a/1.pdf': pdf } },
    );
    await read();
    expect(questions).toHaveLength(13);
    expect(most).toBe(6);
  });

  it('does nothing when another server has it', async () => {
    const { store, read, ask } = setUp(reader([]));
    store.lease.mockResolvedValue(null);
    await read();
    expect(ask).not.toHaveBeenCalled();
    expect(store.release).not.toHaveBeenCalled();
  });

  it('goes on from what another server read', async () => {
    const menu = [outline('Starters', 20), outline('Mains', 25)];
    const first = setUp(reader(menu), { files: { 'a/1.pdf': pdf } });
    await first.read();
    const kept = [...first.parts.values()].map((part) =>
      part.sections[0] === 'Mains' ? { ...part, status: 'waiting' as const, answer: null } : part,
    );
    const second = setUp(reader(menu), { files: { 'a/1.pdf': pdf }, parts: kept });
    await second.read();
    expect(second.questions).toEqual([first.questions[2]]);
    expect(second.menus().menus[0]?.sections).toHaveLength(2);
  });

  it('lets go when its time is over, and keeps what it has', async () => {
    const answerTo = reader([outline('Starters', 20), outline('Mains', 25)]);
    const { store, read, parts, reportError } = setUp(
      async (question) => {
        if (question.includes('Mains')) await new Promise((done) => setTimeout(done, 400));
        return answerTo(question);
      },
      { files: { 'a/1.pdf': pdf } },
    );
    await read(200);
    expect(store.release).toHaveBeenCalledOnce();
    expect(store.finish).not.toHaveBeenCalled();
    expect(store.fail).not.toHaveBeenCalled();
    expect(reportError).not.toHaveBeenCalled();
    expect([...parts.values()].map(({ sections, status }) => [...sections, status])).toEqual([
      ['read'],
      ['Starters', 'read'],
      ['Mains', 'waiting'],
    ]);
  });

  it('holds the import while it reads, and stops when it ended', async () => {
    vi.useFakeTimers();
    const { store, read, reportError } = setUp(
      () =>
        new Promise((done) =>
          setTimeout(() => {
            done(answered(answer()));
          }, 45_000),
        ),
      { files: { 'a/1.csv': Buffer.from('Soup,S,L\nPho,12,15\n') } },
    );
    store.hold.mockRejectedValueOnce(new Error('No answer')).mockResolvedValueOnce(false);
    const reading = read(270_000);
    await vi.advanceTimersByTimeAsync(50_000);
    await reading;
    expect(store.hold).toHaveBeenCalledTimes(2);
    expect(store.finish).not.toHaveBeenCalled();
    expect(store.fail).not.toHaveBeenCalled();
    expect(reportError).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('when something goes wrong', () => {
  const menu = [outline('Starters', 20), outline('Mains', 25)];
  const files = () => ({ 'a/1.pdf': pdf });
  const busy = () => new APIConnectionError({ message: 'No line' });

  it('asks again', async () => {
    const answerTo = reader(menu);
    const { read, menus, store, parts } = setUp(
      (question, call) => {
        if (call === 1) return Promise.reject(busy());
        if (call === 3) return answered('', { json: '{"is_menu":' });
        if (call === 4) return answered({ is_menu: 'yes' });
        return answerTo(question);
      },
      { files: files() },
    );
    await read();
    expect(menus().menus[0]?.sections).toHaveLength(2);
    expect(store.fail).not.toHaveBeenCalled();
    expect(
      [...parts.values()].every(({ status, error }) => status === 'read' && error === null),
    ).toBe(true);
    expect([...parts.values()].reduce((sum, { attempts }) => sum + attempts, 0)).toBe(6);
  });

  it('says which section could not be read, and keeps the others', async () => {
    const answerTo = reader(menu);
    const { read, menus, reportError } = setUp(
      (question) =>
        question.includes('Mains') ? answered(answer(), { ended: 'refusal' }) : answerTo(question),
      { files: files() },
    );
    await read();
    expect(menus().menus[0]?.sections.map(({ name }) => name)).toEqual(['Starters']);
    expect(menus().notes[0]).toContain('“Mains”');
    expect(reportError).toHaveBeenCalledOnce();
    expect(reportError.mock.calls[0]?.[0]).toMatchObject({
      name: 'MenuAnswerError',
      message: 'refused',
    });
  });

  it('leaves it for later when Claude has no room, and keeps what was read', async () => {
    const answerTo = reader(menu);
    const { read, store, parts } = setUp(
      (question) => (question.includes('Mains') ? Promise.reject(busy()) : answerTo(question)),
      { files: files() },
    );
    await read();
    expect(store.fail).toHaveBeenCalledWith(ID, 'busy', expect.objectContaining({ cents: 3 }));
    expect(store.finish).not.toHaveBeenCalled();
    expect(parts.get('0 dishes 0')?.status).toBe('read');
  });

  it.each([
    ['not_a_menu', () => answered(answer({ is_menu: false }))],
    ['not_a_menu', () => answered(answer())],
    ['unreadable', () => answered(answer(), { ended: 'cut' })],
    ['unreadable', () => answered(answer(), { ended: 'mismatch' })],
    ['unreadable', () => Promise.reject(new APIUserAbortError())],
  ])('ends as %s', async (code, respond) => {
    const { read, store } = setUp(respond, { files: files() });
    await read();
    expect(store.fail).toHaveBeenCalledWith(ID, code, expect.anything());
    expect(store.finish).not.toHaveBeenCalled();
  });

  it('ends as too long when there is more than one import reads', async () => {
    const { read, store } = setUp(
      reader(Array.from({ length: 61 }, (_, i) => outline(`S${String(i)}`, 30))),
      { files: files() },
    );
    await read();
    expect(store.fail).toHaveBeenCalledWith(ID, 'too_long', expect.anything());
  });

  it.each([
    ['file_missing', { 'a/1.pdf': null }],
    ['file_missing', { 'a/1.pdf': Buffer.alloc(0) }],
    ['file_broken', { 'a/1.pdf': Buffer.from('no') }],
    ['file_broken', { 'a/1.exe': Buffer.from('no') }],
  ])('ends as %s before anything is asked', async (code, bad) => {
    const { read, store, ask, reportError } = setUp(reader([]), { files: bad });
    await read();
    expect(store.fail).toHaveBeenCalledWith(ID, code, expect.objectContaining({ cents: 0 }));
    expect(ask).not.toHaveBeenCalled();
    expect(reportError).not.toHaveBeenCalled();
  });

  it('stops the other questions when it cannot go on', async () => {
    const signals: AbortSignal[] = [];
    const { read, store, ask } = setUp(reader(menu), { files: files() });
    const answerTo = reader(menu);
    ask.mockImplementation((_, question, signal) => {
      signals.push(signal);
      if (!question.includes('Mains')) return Promise.resolve(answerTo(question));
      return new Promise((_done, stop) => {
        signal.addEventListener('abort', () => {
          stop(new APIUserAbortError());
        });
      });
    });
    store.saveParts.mockImplementation((_, [part]) =>
      part?.kind === 'dishes' && part.status === 'read'
        ? Promise.reject(new Error('save_menu_import_parts answered 500'))
        : Promise.resolve(),
    );
    await read();
    expect(store.fail).toHaveBeenCalledWith(ID, 'unreadable', expect.anything());
    expect(signals).toHaveLength(3);
    expect(signals.every(({ aborted }) => aborted)).toBe(true);
  });

  it('reports a database that does not answer, and never throws', async () => {
    const { read, store, reportError } = setUp(reader(menu), { files: files() });
    store.finish.mockRejectedValue(new Error('finish_menu_import answered 500'));
    await read();
    expect(reportError).toHaveBeenCalledOnce();
    expect(store.fail).toHaveBeenCalledWith(ID, 'unreadable', expect.anything());

    store.lease.mockRejectedValue(new Error('lease_menu_import answered 500'));
    await read();
    expect(reportError).toHaveBeenCalledTimes(2);
  });
});
