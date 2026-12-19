/** @vitest-environment node */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const serverVars = { SUPABASE_SECRET_KEY: 'sb_secret_fake' as string | undefined };
vi.mock('@/lib/env/server', () => ({ serverEnv: serverVars }));
vi.mock('@/lib/env/public', () => ({
  publicEnv: { NEXT_PUBLIC_SUPABASE_URL: 'https://exampleprodref.supabase.co/' },
}));
const reportServerError = vi.fn((_error: unknown, _area: string) => Promise.resolve());
vi.mock('@/lib/report-server-error', () => ({ reportServerError }));

const { sendOrderAlert } = await import('./order-alerts');

const ORDER = '1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f';
const PHONE = '2c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f';
const TABLET = '3c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f';

function alertFor(status: string) {
  return {
    order_id: ORDER,
    status,
    daily_number: 12,
    restaurant_name: 'Bella Casa',
    phones: [
      { id: PHONE, token: 'ExponentPushToken[phone]', platform: 'android', app_version: '0.6.0' },
      { id: TABLET, token: 'ExponentPushToken[tablet]', platform: 'ios', app_version: '0.5.11' },
    ],
  };
}

interface Call {
  to: string;
  body: unknown;
  headers: Headers;
}
let calls: Call[];
/** What each address answers, by the last part of it. A list is used up one by one. */
let answers: Record<string, (() => Response | Promise<Response>)[]>;

const json =
  (body: unknown, status = 200) =>
  () =>
    Response.json(body, { status });
const nothing = () => new Response(null, { status: 204 });

beforeEach(() => {
  vi.useFakeTimers();
  calls = [];
  reportServerError.mockClear();
  serverVars.SUPABASE_SECRET_KEY = 'sb_secret_fake';
  answers = {
    begin_order_alert: [json(alertFor('ready'))],
    send: [
      json({
        data: [
          { status: 'ok', id: 'ticket-1' },
          { status: 'ok', id: 'ticket-2' },
        ],
      }),
    ],
    record_push_tickets: [nothing],
    get_due_push_tickets: [json([])],
    getReceipts: [],
    finish_push_tickets: [nothing],
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: { body: string; headers: HeadersInit }) => {
      const to = url.split('/').at(-1) ?? '';
      calls.push({
        to,
        body: JSON.parse(init.body) as unknown,
        headers: new Headers(init.headers),
      });
      const next = answers[to]?.shift();
      if (next === undefined) throw new Error(`Unexpected call to ${url}`);
      return next();
    }),
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function send(status: string) {
  const sent = sendOrderAlert(ORDER, status);
  await vi.runAllTimersAsync();
  await sent;
}

const called = () => calls.map((call) => call.to);
const bodyOf = (to: string) => calls.find((call) => call.to === to)?.body;
const reported = () => reportServerError.mock.calls.map(([error]) => (error as Error).message);

describe('an order that is ready', () => {
  it('rings like a pager on a phone whose app can, and as usual on an older one', async () => {
    await send('ready');
    const same = {
      title: 'Your order is ready',
      body: 'Bella Casa, order #12',
      data: { type: 'order', order_id: ORDER, status: 'ready', rings: true },
      priority: 'high',
      ttl: 3600,
      interruptionLevel: 'time-sensitive',
      collapseId: `order-${ORDER}`,
      tag: `order-${ORDER}`,
    };
    expect(bodyOf('send')).toEqual([
      {
        ...same,
        to: 'ExponentPushToken[phone]',
        channelId: 'order-ready',
        sound: 'order_ready.wav',
      },
      { ...same, to: 'ExponentPushToken[tablet]', channelId: 'orders', sound: 'default' },
    ]);
    expect(reportServerError).not.toHaveBeenCalled();
  });

  it("rings on the host's phone only when it is a group's order", async () => {
    const alert = alertFor('ready');
    answers.begin_order_alert = [
      json({
        ...alert,
        phones: alert.phones.map((phone, index) => ({
          ...phone,
          app_version: '0.8.0',
          pager: index === 0,
        })),
      }),
    ];
    await send('ready');
    expect(bodyOf('send')).toMatchObject([
      {
        channelId: 'order-ready',
        sound: 'order_ready.wav',
        interruptionLevel: 'time-sensitive',
        data: { rings: true },
      },
      {
        channelId: 'orders',
        sound: 'default',
        interruptionLevel: 'active',
        data: { rings: false },
      },
    ]);
  });

  it('asks the database whom to tell, and keeps the tickets', async () => {
    await send('ready');
    expect(called()).toEqual([
      'begin_order_alert',
      'send',
      'record_push_tickets',
      'get_due_push_tickets',
    ]);
    expect(bodyOf('begin_order_alert')).toEqual({ p_order_id: ORDER, p_status: 'ready' });
    expect(bodyOf('record_push_tickets')).toEqual({
      p_tickets: [
        { ticket_id: 'ticket-1', push_token_id: PHONE },
        { ticket_id: 'ticket-2', push_token_id: TABLET },
      ],
      p_unregistered: [],
    });
  });

  it('gives the secret key to the database only', async () => {
    await send('ready');
    for (const { to, headers } of calls) {
      expect(headers.get('apikey'), to).toBe(to === 'send' ? null : 'sb_secret_fake');
      expect(headers.get('authorization'), to).toBeNull();
    }
  });
});

describe('the other steps', () => {
  it.each([
    ['accepted', 'Your order is being made', 'Bella Casa, order #12'],
    ['cancelled', 'Your order was cancelled', 'Bella Casa, order #12. Open Abar to see why.'],
  ])('%s is an ordinary notification on every phone', async (status, title, body) => {
    answers.begin_order_alert = [json(alertFor(status))];
    await send(status);
    const pushes = bodyOf('send') as Record<string, unknown>[];
    expect(pushes).toHaveLength(2);
    for (const push of pushes) {
      expect(push).toMatchObject({
        title,
        body,
        channelId: 'orders',
        sound: 'default',
        interruptionLevel: 'active',
      });
    }
  });

  it.each(['new', 'preparing', 'served'])('%s is not news', async (status) => {
    await send(status);
    expect(calls).toEqual([]);
  });

  it('sends nothing when the database has nobody to tell, but still reads receipts', async () => {
    answers.begin_order_alert = [json(null)];
    await send('ready');
    expect(called()).toEqual(['begin_order_alert', 'get_due_push_tickets']);
    expect(reportServerError).not.toHaveBeenCalled();
  });
});

describe('when it cannot send', () => {
  it('does nothing without the secret key, as on a preview', async () => {
    serverVars.SUPABASE_SECRET_KEY = undefined;
    await send('ready');
    expect(calls).toEqual([]);
    expect(reportServerError).not.toHaveBeenCalled();
  });

  it('stays quiet while the migration is not approved yet', async () => {
    answers.begin_order_alert = [json({ code: 'PGRST202' }, 404)];
    await send('ready');
    expect(called()).toEqual(['begin_order_alert']);
    expect(reportServerError).not.toHaveBeenCalled();
  });

  it('reports a database that fails or says something odd, and never throws', async () => {
    answers.begin_order_alert = [json({ message: 'ExponentPushToken[phone]' }, 500)];
    await send('ready');
    answers.begin_order_alert = [json({ phones: ['ExponentPushToken[phone]'] })];
    answers.get_due_push_tickets = [() => Promise.reject(new TypeError('fetch failed'))];
    await send('ready');
    expect(reported()).toEqual([
      'begin_order_alert answered 500',
      'begin_order_alert answered with an unexpected result',
      'get_due_push_tickets did not answer',
    ]);
    expect(reportServerError).toHaveBeenCalledWith(expect.any(Error), 'order-alerts');
  });

  it('tries again while Expo is busy or silent', async () => {
    const took = answers.send ?? [];
    answers.send = [json({}, 429), () => Promise.reject(new TypeError('fetch failed')), ...took];
    await send('ready');
    expect(called().filter((to) => to === 'send')).toHaveLength(3);
    expect(reportServerError).not.toHaveBeenCalled();
  });

  it('gives up after three tries, and at once when Expo refuses the request', async () => {
    answers.send = [json({}, 503), json({}, 503), json({}, 503)];
    await send('ready');
    answers = {
      ...answers,
      begin_order_alert: [json(alertFor('ready'))],
      send: [json({ errors: [{ message: 'ExponentPushToken[phone]' }] }, 400)],
      get_due_push_tickets: [json([])],
    };
    await send('ready');
    expect(reported()).toEqual([
      "Expo's push service answered 503 to send",
      "Expo's push service answered 400 to send",
    ]);
    expect(called()).not.toContain('record_push_tickets');
  });
});

describe('phones that no longer have the app', () => {
  it('are turned off as soon as Expo says so, which is no error', async () => {
    answers.send = [
      json({
        data: [
          { status: 'ok', id: 'ticket-1' },
          {
            status: 'error',
            message: '"ExponentPushToken[tablet]" is not a registered push notification recipient',
            details: { error: 'DeviceNotRegistered' },
          },
        ],
      }),
    ];
    await send('ready');
    expect(bodyOf('record_push_tickets')).toEqual({
      p_tickets: [{ ticket_id: 'ticket-1', push_token_id: PHONE }],
      p_unregistered: [TABLET],
    });
    expect(reportServerError).not.toHaveBeenCalled();
  });

  it('are turned off later, when a receipt says so', async () => {
    answers.begin_order_alert = [json(null)];
    answers.get_due_push_tickets = [json(['old-1', 'old-2', 'old-3'])];
    answers.getReceipts = [
      json({
        data: {
          'old-1': { status: 'ok' },
          'old-2': { status: 'error', details: { error: 'DeviceNotRegistered' } },
        },
      }),
    ];
    await send('ready');
    expect(bodyOf('getReceipts')).toEqual({ ids: ['old-1', 'old-2', 'old-3'] });
    // old-3 has no receipt yet, so it is asked for again.
    expect(bodyOf('finish_push_tickets')).toEqual({
      p_checked: ['old-1', 'old-2'],
      p_unregistered: ['old-2'],
    });
    expect(reportServerError).not.toHaveBeenCalled();
  });

  it('are not mixed up with a setup that is wrong, which is reported without any token', async () => {
    answers.send = [
      json({
        data: [
          {
            status: 'error',
            message: 'ExponentPushToken[phone]',
            details: { error: 'InvalidCredentials' },
          },
          { status: 'error', message: 'ExponentPushToken[tablet]' },
        ],
      }),
    ];
    answers.get_due_push_tickets = [json(['old-1'])];
    answers.getReceipts = [
      json({ data: { 'old-1': { status: 'error', details: { error: 'MismatchSenderId' } } } }),
    ];
    await send('ready');
    expect(bodyOf('record_push_tickets')).toEqual({ p_tickets: [], p_unregistered: [] });
    expect(reported()).toEqual([
      '2 of 2 notifications were refused by Expo: InvalidCredentials, unknown',
      '1 of 1 notifications did not reach Apple or Google: MismatchSenderId',
    ]);
  });
});
