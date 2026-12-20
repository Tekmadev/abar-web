/**
 * Importing a menu in the Supabase stand-in (supabase-mock.ts): the functions of
 * docs/DATA_MODEL.md, "Importing a menu", the files in storage, and Claude, so that the pages are
 * tested with the real reader (lib/menu-import). Nothing is sent to Claude.
 *
 * Claude finds the same dinner menu in every PDF, and a short lunch menu in photos, except by the
 * file's name:
 * - "holiday": there is no menu in it.
 * - "busy": Claude has no room, until an import with a file of that name is tried again, so each test
 *   gives its file a name of its own.
 */
import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

import { MAX_IMPORTS_PER_DAY } from '@tekmadev/abar-shared/menu-limits';
import type {
  MenuImportFile,
  MenuImportProgress,
  MenuImportResult,
} from '@tekmadev/abar-shared/schemas';

import type { MenuEditorState } from './menu-editor-mock.ts';
import { addImportedMenus, importedMenus } from './menu-editor-mock.ts';

/** Where the Anthropic SDK sends its questions in a test is the stand-in itself. */
export const CLAUDE_MOCK_KEY = 'sk-ant-e2e-mock';

/** How long Claude "reads": the outline, then the dishes of each question, one after the other. */
const OUTLINE_MS = 600;
const DISHES_MS = 1500;

type Args = Record<string, unknown>;
type Answer = readonly [number, unknown];
type Part = Args & { file_group: number; kind: string; position: number; sections: string[] };

interface MockImport {
  id: string;
  restaurantId: string;
  status: MenuImportProgress['status'];
  error: MenuImportProgress['error'];
  files: string[];
  fileNames: string[];
  notes: string[];
  parts: Part[];
  retries: number;
  leaseUntil: number;
  createdAt: string;
}

export interface MenuImportState {
  imports: MockImport[];
  /** Files by their path in the bucket. */
  files: Map<string, Buffer>;
}
export const newMenuImportState = (): MenuImportState => ({ imports: [], files: new Map() });

export const MENU_IMPORT_ROUTES =
  'menu_imports|rpc/(?:start_menu_import|get_menu_import|retry_menu_import)';

/** What the owner's page calls, as the owner. */
export function answerMenuImport(
  state: MenuImportState,
  menus: MenuEditorState,
  /** The restaurants the caller runs. */
  restaurantIds: readonly string[],
  name: string,
  url: URL,
  args: Args,
): Answer {
  const found = state.imports.find(
    ({ id, restaurantId }) => id === args.p_import_id && restaurantIds.includes(restaurantId),
  );
  switch (name) {
    case 'menu_imports': {
      const restaurantId = url.searchParams.get('restaurant_id')?.replace(/^eq\./, '');
      const last = state.imports.findLast(
        (each) =>
          each.restaurantId === restaurantId &&
          restaurantIds.includes(each.restaurantId) &&
          each.status !== 'queued',
      );
      return [200, last === undefined ? [] : [{ id: last.id, status: last.status }]];
    }
    case 'rpc/start_menu_import': {
      const restaurantId = String(args.p_restaurant_id);
      if (!restaurantIds.includes(restaurantId)) {
        return [403, { code: '42501', message: 'permission denied' }];
      }
      if (found !== undefined) return [200, { ok: true, files: found.files }];
      const own = state.imports.filter((each) => each.restaurantId === restaurantId);
      if (own.length >= MAX_IMPORTS_PER_DAY) return [200, { ok: false, error: 'daily_limit' }];
      const id = String(args.p_import_id);
      const files = args.p_files as MenuImportFile[];
      const paths = files.map(
        ({ type }, index) => `${restaurantId}/${id}/${String(index + 1)}.${type}`,
      );
      state.imports.push({
        id,
        restaurantId,
        status: 'queued',
        error: null,
        files: paths,
        fileNames: files.map((file) => file.name),
        notes: [],
        parts: [],
        retries: 0,
        leaseUntil: 0,
        createdAt: new Date().toISOString(),
      });
      return [200, { ok: true, files: paths }];
    }
    case 'rpc/retry_menu_import': {
      if (found?.status !== 'failed') return [200, { ok: false, error: 'not_found' }];
      if (found.retries >= 3) return [200, { ok: false, error: 'too_many' }];
      found.parts = found.parts.filter((part) => part.status === 'read');
      Object.assign(found, {
        status: 'queued',
        error: null,
        retries: found.retries + 1,
        leaseUntil: 0,
      });
      return [200, { ok: true }];
    }
    default:
      return [200, found === undefined ? null : progressOf(found, menus)];
  }
}

const isOpen = ({ status }: MockImport) => status === 'queued' || status === 'processing';

function progressOf(found: MockImport, menus: MenuEditorState): MenuImportProgress {
  return {
    id: found.id,
    restaurant_id: found.restaurantId,
    status: found.status,
    error: found.error,
    file_names: found.fileNames,
    notes: found.notes,
    waiting: isOpen(found) && found.leaseUntil <= Date.now(),
    can_retry: found.status === 'failed' && found.retries < 3,
    sections: found.parts
      .filter(({ kind }) => kind === 'dishes')
      .toSorted((a, b) => a.file_group - b.file_group || a.position - b.position)
      .flatMap((part) => part.sections.map((name) => ({ name, read: part.status === 'read' }))),
    menus: importedMenus(menus, found.id),
  };
}

/** What the reader calls, with the secret key: the queue in the database. */
function answerReader(
  state: MenuImportState,
  menus: MenuEditorState,
  currencyOf: (restaurantId: string) => string,
  name: string,
  args: Args,
): Answer | undefined {
  const found = state.imports.find(({ id }) => id === args.p_import_id);
  const reading = found?.status === 'processing' ? found : undefined;
  const minute = () => Date.now() + 60_000;
  switch (name) {
    case 'lease_menu_import': {
      if (found === undefined || !isOpen(found) || found.leaseUntil > Date.now()) {
        return [200, null];
      }
      Object.assign(found, { status: 'processing', leaseUntil: minute() });
      return [
        200,
        {
          id: found.id,
          restaurant_id: found.restaurantId,
          currency: currencyOf(found.restaurantId),
          files: found.files,
          file_names: found.fileNames,
          created_at: found.createdAt,
          parts: found.parts,
        },
      ];
    }
    case 'hold_menu_import': {
      if (reading !== undefined) reading.leaseUntil = minute();
      return [200, reading !== undefined];
    }
    case 'release_menu_import': {
      if (reading !== undefined) reading.leaseUntil = 0;
      return [200, null];
    }
    case 'save_menu_import_parts': {
      for (const part of args.p_parts as Part[]) {
        const key = ({ file_group, kind, position }: Part) =>
          `${String(file_group)} ${kind} ${String(position)}`;
        const at = reading?.parts.findIndex((each) => key(each) === key(part)) ?? -1;
        if (at === -1) reading?.parts.push(part);
        else if (reading?.parts[at]?.status !== 'read') reading?.parts.splice(at, 1, part);
      }
      return [200, null];
    }
    case 'finish_menu_import': {
      if (reading === undefined) return [200, null];
      const result = args.p_result as MenuImportResult;
      const ids = addImportedMenus(menus, reading.restaurantId, reading.id, result);
      const review = importedMenus(menus, reading.id).some((menu) => menu.needs_review > 0);
      Object.assign(reading, {
        status: review ? 'needs_review' : 'done',
        notes: result.notes,
        parts: [],
        leaseUntil: 0,
      });
      return [200, ids];
    }
    case 'fail_menu_import': {
      if (reading !== undefined) {
        Object.assign(reading, { status: 'failed', error: args.p_error, leaseUntil: 0 });
      }
      return [200, null];
    }
    default:
      return undefined;
  }
}

const FILES = '/storage/v1/object/menu-imports/';
const UPLOADS = '/storage/v1/object/upload/sign/menu-imports/';

async function bytesOf(request: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks);
}

/** The reader's functions, the bucket and Claude. False when the request is none of these. */
export async function answerImportServices(
  state: MenuImportState,
  menus: MenuEditorState,
  currencyOf: (restaurantId: string) => string,
  secretKey: string,
  request: IncomingMessage,
  response: ServerResponse,
  url: URL,
): Promise<boolean> {
  const send = (status: number, body: unknown) => {
    response.writeHead(status, {
      'content-type': 'application/json',
      'access-control-allow-origin': '*',
      'access-control-allow-headers': 'apikey, content-type, x-upsert',
      'access-control-allow-methods': 'PUT',
    });
    response.end(JSON.stringify(body));
    return true;
  };
  const secret = request.headers.apikey === secretKey;

  if (url.pathname === '/v1/messages') {
    if (request.headers.authorization !== `Bearer ${CLAUDE_MOCK_KEY}`) return send(401, {});
    await answerClaude(state, JSON.parse((await bytesOf(request)).toString('utf8')), response);
    return true;
  }
  if (url.pathname.startsWith(UPLOADS)) {
    const path = url.pathname.slice(UPLOADS.length);
    // The browser asks first whether it may send a file to another site.
    if (request.method === 'OPTIONS') return send(200, {});
    const body = await bytesOf(request);
    if (request.method === 'POST') {
      return secret
        ? send(200, { url: `${UPLOADS.slice('/storage/v1'.length)}${path}?token=${randomUUID()}` })
        : send(403, {});
    }
    if (!url.searchParams.has('token')) return send(400, {});
    state.files.set(path, body);
    return send(200, { Key: `menu-imports/${path}` });
  }
  if (request.method === 'GET' && url.pathname.startsWith(FILES)) {
    const file = secret ? state.files.get(url.pathname.slice(FILES.length)) : undefined;
    if (file === undefined) return send(400, { statusCode: '404' });
    response.writeHead(200, { 'content-type': 'application/octet-stream' });
    response.end(file);
    return true;
  }
  const name = /^\/rest\/v1\/rpc\/((?:lease|hold|release|save|finish|fail)_menu_import(?:_parts)?)$/
    .exec(url.pathname)
    ?.at(1);
  if (name === undefined || !secret) return false;
  const args = JSON.parse((await bytesOf(request)).toString('utf8')) as Args;
  const answer = answerReader(state, menus, currencyOf, name, args);
  return answer === undefined ? false : send(...answer);
}

// Claude

interface Dish {
  name: string;
  description?: string;
  price?: string;
  sizes?: { name: string; price: string }[];
  choices?: object[];
  diets?: string[];
  allergens?: { code: string; how: string; printed: boolean }[];
  marks?: string[];
  portion?: string;
  unsure?: string[];
}

const has = (code: string, printed = false) => ({ code, how: 'contains', printed });
const DAIRY = has('dairy');
const GLUTEN = [has('wheat'), has('gluten')];

interface Section {
  name: string;
  description?: string;
  dishes: Dish[];
}

/** A made-up dinner menu: 33 dishes, so that Claude is asked twice, and seven to look at. */
const DINNER: Section[] = [
  {
    name: 'Starters',
    dishes: [
      {
        name: 'Truffle arancini',
        description: 'Crisp risotto balls, smoked mozzarella, truffle mayonnaise',
        price: '9',
        allergens: [DAIRY, has('egg')],
        unsure: ['price'],
      },
      {
        name: 'Burrata',
        description: 'Roasted tomato, basil oil',
        price: '17',
        diets: ['vegetarian'],
      },
      { name: 'Grilled octopus', description: 'Potato, capers, lemon', price: '19' },
      { name: 'Garlic bread', price: '8', allergens: GLUTEN },
      { name: 'Minestrone', description: 'White beans, kale', price: '11', diets: ['vegan'] },
      { name: 'Calamari', description: 'Fried, with lemon aioli', price: '16' },
    ],
  },
  {
    name: 'Pizza',
    description: 'From the wood oven, 12 inches',
    dishes: [
      {
        name: 'Margherita',
        description: 'Tomato, fior di latte, basil',
        price: '18',
        diets: ['vegetarian'],
        allergens: [DAIRY, ...GLUTEN],
        marks: ['popular'],
      },
      { name: 'Diavola', description: 'Spicy salami, chili honey', price: '21', marks: ['hot'] },
      { name: 'Funghi', description: 'Mushrooms, thyme, fontina', price: '20' },
      { name: 'Quattro formaggi', description: 'Four cheeses', price: '22' },
      { name: 'Prosciutto', description: 'Prosciutto di Parma, arugula', price: '23' },
      {
        name: 'Garden pizza',
        description: 'Zucchini, peppers, mozzarella',
        price: '20',
        diets: ['vegan'],
        allergens: [DAIRY, ...GLUTEN],
      },
      { name: 'Capricciosa', description: 'Ham, artichoke, olives', price: '22' },
      { name: 'Marinara', description: 'Tomato, garlic, oregano', price: '16' },
    ],
  },
  {
    name: 'Mains',
    dishes: [
      {
        name: 'Catch of the day',
        description: 'Ask your server for tonight’s fish',
        price: 'MP',
        allergens: [has('fish')],
      },
      {
        name: 'House burger',
        description: 'Aged beef, provolone, pickled onion',
        price: '21',
        allergens: [DAIRY, ...GLUTEN],
        choices: [
          {
            name: 'Side',
            at_least: 1,
            at_most: 1,
            options: [
              { name: 'Fries', extra: '' },
              { name: 'Green salad', extra: '' },
              { name: 'Truffle fries', extra: '4' },
            ],
          },
        ],
        unsure: ['choices'],
      },
      { name: 'Chicken Milanese', description: 'Arugula, parmesan', price: '26' },
      { name: 'Eggplant parmigiana', price: '22', allergens: [DAIRY] },
      { name: 'Tagliatelle al ragù', description: 'Slow-cooked beef and pork', price: '24' },
      { name: 'Seafood risotto', description: 'Shrimp, mussels, saffron', price: '29' },
      { name: 'Lamb chops', description: 'Rosemary potatoes', price: '38' },
    ],
  },
  {
    name: 'Desserts',
    dishes: [
      {
        name: 'Tiramisu',
        description: 'Espresso, mascarpone, cocoa, and a little',
        price: '11',
        allergens: [DAIRY, has('egg')],
        unsure: ['description'],
      },
      { name: 'Panna cotta', description: 'Sour cherry', price: '10' },
      { name: 'Lemon tart', price: '10' },
      { name: 'Gelato', description: 'Three scoops', price: '9' },
      { name: 'Affogato', price: '8' },
    ],
  },
  {
    name: 'Wine',
    dishes: [
      {
        name: 'House red',
        description: 'Montepulciano d’Abruzzo',
        sizes: [
          { name: 'Glass', price: '9' },
          { name: 'Bottle', price: '38' },
        ],
        unsure: ['sizes'],
      },
      { name: 'House white', price: '9' },
      { name: 'Prosecco', price: '11' },
      { name: 'Chianti Classico', price: '52' },
      { name: 'Barolo', price: '96' },
      { name: 'Vermentino', price: '44' },
      { name: 'Negroni', price: '15' },
    ],
  },
];

const LUNCH: Section[] = [
  {
    name: 'Sandwiches',
    dishes: [
      { name: 'Porchetta', description: 'Roast pork, salsa verde', price: '14' },
      { name: 'Caprese', description: 'Tomato, mozzarella, basil', price: '12' },
      { name: 'Soup and half sandwich', price: '13' },
    ],
  },
];

const asRead = (dish: Dish) => ({
  description: '',
  price: '',
  sizes: [],
  choices: [],
  diets: [],
  allergens: [],
  marks: [],
  portion: '',
  pairing: '',
  unsure: [],
  ...dish,
});

const NOTHING = { is_menu: true, outline: [], sections: [], notes: [] };

function answerTo(question: string, title: string): object {
  if (/holiday/i.test(title)) return { ...NOTHING, is_menu: false };
  const [menu, found] = title.startsWith('Photo') ? ['Lunch', LUNCH] : ['Dinner', DINNER];
  if (question.startsWith('Give the outline')) {
    return {
      ...NOTHING,
      outline: found.map(({ name, description = '', dishes }) => ({
        menu,
        name,
        description,
        pages: [1],
        dishes: dishes.length,
      })),
      notes: menu === 'Dinner' ? ['The bottom of the page is cut off, under the desserts.'] : [],
    };
  }
  const asked = [...question.matchAll(/^Section (\d+):/gm)].map((match) => Number(match[1]));
  return {
    ...NOTHING,
    sections: asked.map((number) => ({
      number,
      choices_for_all: [],
      dishes: (found[number - 1]?.dishes ?? []).map(asRead),
    })),
  };
}

async function answerClaude(
  state: MenuImportState,
  body: unknown,
  response: ServerResponse,
): Promise<void> {
  const { model, messages } = body as {
    model: string;
    messages: { content: { type: string; title?: string; text?: string }[] }[];
  };
  const content = messages[0]?.content ?? [];
  const question = content.at(-1)?.text ?? '';
  // A document carries its file's name as its title, a photo in the words before it.
  const title = content
    .slice(0, -1)
    .map((block) => block.title ?? block.text ?? '')
    .join(' ');
  const tried = state.imports.some(
    ({ fileNames, retries }) => retries > 0 && fileNames.some((name) => title.includes(name)),
  );
  if (/busy/i.test(title) && !tried) {
    // The SDK would ask again by itself, and wait between the times.
    response.writeHead(529, { 'content-type': 'application/json', 'x-should-retry': 'false' });
    response.end(
      JSON.stringify({ type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }),
    );
    return;
  }
  const outline = question.startsWith('Give the outline');
  const first = Number(/^Section (\d+):/m.exec(question)?.[1] ?? 1);
  await new Promise((resolve) =>
    setTimeout(resolve, outline ? OUTLINE_MS : DISHES_MS * (first > 1 ? 3 : 1)),
  );
  const events = [
    {
      type: 'message_start',
      message: {
        id: `msg_${randomUUID()}`,
        type: 'message',
        role: 'assistant',
        model,
        content: [],
        stop_reason: null,
        stop_sequence: null,
        usage: { input_tokens: 10, output_tokens: 1 },
      },
    },
    { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
    {
      type: 'content_block_delta',
      index: 0,
      delta: { type: 'text_delta', text: JSON.stringify(answerTo(question, title)) },
    },
    { type: 'content_block_stop', index: 0 },
    {
      type: 'message_delta',
      delta: { stop_reason: 'end_turn', stop_sequence: null },
      usage: { output_tokens: 40 },
    },
    { type: 'message_stop' },
  ];
  response.writeHead(200, { 'content-type': 'text/event-stream' });
  response.end(
    events.map((event) => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`).join(''),
  );
}
